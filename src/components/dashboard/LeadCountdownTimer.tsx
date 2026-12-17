import { useState, useEffect, useCallback } from "react";
import { Timer, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

const TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos

interface Props {
  assignedAt: string; // ISO string — quando o lead foi atribuído
  onExpire: () => void;
}

export function LeadCountdownTimer({ assignedAt, onExpire }: Props) {
  const getRemaining = useCallback(() => {
    const elapsed = Date.now() - new Date(assignedAt).getTime();
    return Math.max(0, TIMEOUT_MS - elapsed);
  }, [assignedAt]);

  const [remaining, setRemaining] = useState(getRemaining());
  const [expired, setExpired] = useState(remaining === 0);

  useEffect(() => {
    if (remaining === 0) return;

    const id = setInterval(() => {
      const r = getRemaining();
      setRemaining(r);
      if (r === 0) {
        setExpired(true);
        clearInterval(id);
        onExpire();
      }
    }, 1000);

    return () => clearInterval(id);
  }, [getRemaining, onExpire, remaining]);

  const totalSecs = Math.ceil(remaining / 1000);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  const pct = remaining / TIMEOUT_MS; // 1 → 0

  const isUrgent = pct < 0.33; // últimos 5 min
  const isCritical = pct < 0.1;  // último 1.5 min

  if (expired) return null; // pai já lida com o estado expirado

  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold border transition-all",
        isCritical
          ? "bg-destructive/10 border-destructive/40 text-destructive animate-pulse"
          : isUrgent
          ? "bg-warning/10 border-warning/40 text-warning"
          : "bg-primary/8 border-primary/20 text-primary"
      )}
    >
      {isCritical ? (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      ) : (
        <Timer className="h-3.5 w-3.5 shrink-0" />
      )}

      {/* Arc / progress bar */}
      <div className="relative w-10 h-1.5 rounded-full bg-current/20 overflow-hidden">
        <div
          className="absolute left-0 top-0 h-full rounded-full bg-current transition-all duration-1000"
          style={{ width: `${pct * 100}%` }}
        />
      </div>

      <span className="tabular-nums">
        {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
      </span>
      <span className="opacity-70 font-normal">para contatar</span>
    </div>
  );
}
