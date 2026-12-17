import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Download, X, RefreshCw } from "lucide-react";
import { useRegisterSW } from "virtual:pwa-register/react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

const DISMISS_KEY = "pwa-install-dismissed";
const DISMISS_DAYS = 7;

function isDismissed(): boolean {
  try {
    const val = localStorage.getItem(DISMISS_KEY);
    if (!val) return false;
    const ts = parseInt(val, 10);
    if (isNaN(ts)) return false;
    return Date.now() - ts < DISMISS_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as NavigatorWithStandalone).standalone === true;
}

// Global ref to prevent duplicate intervals across re-registrations
let _updateIntervalId: ReturnType<typeof setInterval> | null = null;

// Auto-increment: uses build timestamp so every deploy forces cache purge
declare const __BUILD_TIMESTAMP__: string;
const FORCE_UPDATE_VERSION = typeof __BUILD_TIMESTAMP__ !== "undefined" ? __BUILD_TIMESTAMP__ : "v5-2026-05-06-cache-bust";

function shouldForceUpdate(): boolean {
  try {
    return localStorage.getItem("pulse-force-sw-update") !== FORCE_UPDATE_VERSION;
  } catch {
    return false;
  }
}

function markForceUpdateDone() {
  try { localStorage.setItem("pulse-force-sw-update", FORCE_UPDATE_VERSION); } catch { return; }
}

export function PWAInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isStandalone() || isDismissed()) {
      setDismissed(true);
      return;
    }
    const handler = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  if (!deferredPrompt || dismissed) return null;

  async function handleInstall() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setDeferredPrompt(null);
    }
  }

  function handleDismiss() {
    try { localStorage.setItem(DISMISS_KEY, Date.now().toString()); } catch { return; }
    setDismissed(true);
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-50 animate-slide-up" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="bg-card border shadow-lg rounded-xl p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <Download className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Instalar Pulse</p>
          <p className="text-xs text-muted-foreground">Acesse diretamente do seu celular</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" onClick={handleInstall} className="h-8 px-3 text-xs">
            Instalar
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={handleDismiss}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export function PWAUpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, registration) {
      if (registration && shouldForceUpdate()) {
        // Force cache purge + SW update
        caches.keys().then(names => Promise.all(names.map(n => caches.delete(n)))).catch(() => {});
        registration.update().finally(markForceUpdateDone);
      }

      // Check for updates every 5 min
      if (registration && !_updateIntervalId) {
        _updateIntervalId = setInterval(() => { registration.update(); }, 5 * 60 * 1000);
      }
    },
  });

  if (!needRefresh) return null;

  return (
    <div className="fixed top-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-80 z-50 animate-slide-up" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <div className="bg-card border shadow-lg rounded-xl p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-success/10 flex items-center justify-center shrink-0">
          <RefreshCw className="h-5 w-5 text-success" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Nova versão disponível</p>
          <p className="text-xs text-muted-foreground">Atualize para obter as melhorias</p>
        </div>
        <Button
          size="sm"
          variant="outline"
          className="h-8 px-3 text-xs shrink-0"
          onClick={() => updateServiceWorker(true)}
        >
          Atualizar
        </Button>
      </div>
    </div>
  );
}
