import { Bell, X } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PushPermissionBannerProps {
  onAllow: () => void;
  onDismiss: () => void;
}

export function PushPermissionBanner({ onAllow, onDismiss }: PushPermissionBannerProps) {
  return (
    <div
      className="fixed bottom-20 left-3 right-3 sm:left-auto sm:right-4 sm:w-80 z-50 animate-slide-up"
      style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}
    >
      <div className="bg-card border shadow-lg rounded-xl p-4 flex items-center gap-3">
        <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <Bell className="h-5 w-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium">Ativar notificações</p>
          <p className="text-xs text-muted-foreground">
            Receba alertas de novos leads e tarefas
          </p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button size="sm" onClick={onAllow} className="h-8 px-3 text-xs">
            Ativar
          </Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={onDismiss}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
