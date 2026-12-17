import { useState, useEffect, useCallback } from "react";
import { WifiOff, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Shows a banner when the device goes offline.
 * Automatically hides when connection is restored.
 */
export function NetworkStatusBanner() {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showBanner, setShowBanner] = useState(false);

  useEffect(() => {
    const goOffline = () => { setIsOffline(true); setShowBanner(true); };
    const goOnline = () => {
      setIsOffline(false);
      // Keep banner briefly so user sees the "reconnected" state
      setTimeout(() => setShowBanner(false), 2000);
    };

    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  if (!showBanner) return null;

  return (
    <div
      className={cn(
        "fixed top-0 left-0 right-0 z-[60] flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium transition-colors",
        isOffline
          ? "bg-destructive text-destructive-foreground"
          : "bg-success text-success-foreground"
      )}
      style={{ paddingTop: 'max(env(safe-area-inset-top), 0.625rem)' }}
    >
      {isOffline ? (
        <>
          <WifiOff className="h-4 w-4" />
          Sem conexão — as alterações não serão salvas
        </>
      ) : (
        <>
          <RefreshCw className="h-4 w-4" />
          Conexão restaurada
        </>
      )}
    </div>
  );
}

/**
 * Wraps an async mutation with retry logic and clear error feedback.
 * Usage: const safeMutate = useNetworkSafeMutation();
 *        await safeMutate(() => supabase.from('x').update(...), "Salvando...");
 */
export function useNetworkSafeMutation() {
  return useCallback(async (
    fn: () => Promise<{ error: any }>,
    label = "operação",
    retries = 2
  ): Promise<{ success: boolean; error?: string }> => {
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        if (!navigator.onLine) {
          return { success: false, error: "Sem conexão com a internet. Verifique sua rede e tente novamente." };
        }
        const { error } = await fn();
        if (error) {
          // If it's a network error and we have retries left
          if (attempt < retries && (error.message?.includes("fetch") || error.message?.includes("network"))) {
            await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
            continue;
          }
          return { success: false, error: `Erro ao ${label}: ${error.message}` };
        }
        return { success: true };
      } catch {
        if (attempt < retries) {
          await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
        return { success: false, error: `Erro de conexão ao ${label}. Tente novamente.` };
      }
    }
    return { success: false, error: `Falha ao ${label} após múltiplas tentativas.` };
  }, []);
}
