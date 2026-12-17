import { useBackendHealthCheck } from '@/hooks/useBackendHealthCheck';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { useState } from 'react';

export function BackendHealthBanner() {
  const { status } = useBackendHealthCheck();
  const [dismissed, setDismissed] = useState(false);

  // Reset dismissed when status changes back to down
  if (status === 'healthy' && dismissed) {
    setDismissed(false);
  }

  if (status === 'healthy' || status === 'checking' || dismissed) {
    return null;
  }

  const isDown = status === 'down';

  return (
    <div className="fixed top-0 left-0 right-0 z-[9999] px-4 py-2 text-center text-sm font-medium text-white bg-amber-600 flex items-center justify-center gap-2 safe-area-top"
      style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}
    >
      {isDown ? (
        <>
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Sistema temporariamente indisponível. Tentando reconectar...</span>
          <RefreshCw className="h-4 w-4 animate-spin shrink-0" />
        </>
      ) : (
        <>
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>Conexão instável. Verificando...</span>
        </>
      )}
      <button
        onClick={() => setDismissed(true)}
        className="ml-2 text-white/80 hover:text-white text-xs underline shrink-0"
      >
        Fechar
      </button>
    </div>
  );
}
