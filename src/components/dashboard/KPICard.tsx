import { cn } from "@/lib/utils";
import { LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface KPICardProps {
  title: string;
  value: string | number;
  change?: number;
  changeLabel?: string;
  icon: LucideIcon;
  variant?: "default" | "success" | "warning" | "primary";
  className?: string;
  onClick?: () => void;
}

function useCountUp(target: number, duration = 600) {
  const [count, setCount] = useState(0);
  const ref = useRef(0);
  useEffect(() => {
    if (target === 0) { setCount(0); return; }
    const start = ref.current;
    const diff = target - start;
    const startTime = performance.now();
    function tick(now: number) {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(start + diff * eased);
      setCount(current);
      if (progress < 1) requestAnimationFrame(tick);
      else ref.current = target;
    }
    requestAnimationFrame(tick);
  }, [target, duration]);
  return count;
}

export function KPICard({
  title,
  value,
  change,
  changeLabel,
  icon: Icon,
  variant = "default",
  className,
  onClick,
}: KPICardProps) {
  const accentColors = {
    default: "border-l-muted-foreground/30",
    success: "border-l-success",
    warning: "border-l-warning",
    primary: "border-l-primary",
  };

  const iconVariants = {
    default: "bg-secondary text-secondary-foreground",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    primary: "bg-primary/10 text-primary",
  };

  const glowVariants = {
    default: "",
    success: "shadow-[0_0_12px_hsl(var(--success)/0.15)]",
    warning: "shadow-[0_0_12px_hsl(var(--warning)/0.15)]",
    primary: "shadow-[0_0_12px_hsl(var(--primary)/0.15)]",
  };

  const changeVariants = {
    positive: "text-success",
    negative: "text-destructive",
    neutral: "text-muted-foreground",
  };

  const changeType = change === undefined ? "neutral" : change >= 0 ? "positive" : "negative";

  const numericValue = typeof value === "number" ? value : null;
  const animatedValue = useCountUp(numericValue ?? 0);

  return (
    <div
      onClick={onClick}
      className={cn(
        "card-premium rounded-xl border-l-4 p-3 sm:p-5 flex flex-col justify-between min-h-[90px] sm:min-h-[110px]",
        accentColors[variant],
        onClick && "cursor-pointer hover:border-l-primary transition-colors",
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="space-y-1 min-w-0 flex-1">
          <p className="text-[11px] sm:text-sm font-medium text-muted-foreground leading-tight">{title}</p>
          <p className="text-xl sm:text-3xl font-bold tracking-tight animate-count-up">
            {numericValue !== null ? animatedValue : value}
          </p>
          {(change !== undefined || changeLabel) && (
            <p className={cn("text-[10px] sm:text-sm leading-tight", changeVariants[changeType])}>
              {change !== undefined && (
                <span>
                  {change >= 0 ? "+" : ""}
                  {change}%
                </span>
              )}
              {changeLabel && (
                <span className="text-muted-foreground">{changeLabel}</span>
              )}
            </p>
          )}
        </div>
        <div className={cn("rounded-full p-2 shrink-0", iconVariants[variant], glowVariants[variant])}>
          <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
        </div>
      </div>
    </div>
  );
}
