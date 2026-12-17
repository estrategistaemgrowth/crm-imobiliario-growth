import { useState } from "react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CalendarIcon, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export type DateRangePreset = "1" | "7" | "30" | "90" | "custom";

interface DateRangeFilterProps {
  value: DateRangePreset;
  onChange: (value: DateRangePreset) => void;
  className?: string;
  customRange?: { from: Date; to: Date };
  onCustomRangeChange?: (range: { from: Date; to: Date }) => void;
}

const PRESETS: { value: DateRangePreset; label: string; shortLabel: string }[] = [
  { value: "1", label: "Hoje", shortLabel: "Hoje" },
  { value: "7", label: "7 dias", shortLabel: "7d" },
  { value: "30", label: "Mês", shortLabel: "Mês" },
];

export function DateRangeFilter({ value, onChange, className, customRange, onCustomRangeChange }: DateRangeFilterProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  // Pending range — only applied when user clicks "Filtrar"
  const [pendingRange, setPendingRange] = useState<{ from?: Date; to?: Date } | null>(null);

  const handleCalendarSelect = (range: { from?: Date; to?: Date } | undefined) => {
    if (!range?.from && !range?.to) {
      setPendingRange({ from: undefined, to: undefined });
      return;
    }
    let from = range?.from;
    let to = range?.to;
    // Auto-swap if user picked end before start
    if (from && to && to < from) {
      [from, to] = [to, from];
    }
    setPendingRange({ from, to });
  };

  const handleApply = () => {
    // Use pending selection; fall back to existing customRange so user can re-apply
    const source = pendingRange?.from ? pendingRange : (customRange ? { from: customRange.from, to: customRange.to } : null);
    const from = source?.from;
    if (!from) return;
    const to = source?.to ?? from;
    onCustomRangeChange?.({ from, to });
    if (value !== "custom") onChange("custom");
    setPendingRange(null);
    setPopoverOpen(false);
  };

  const displayRange = pendingRange ?? (customRange ? { from: customRange.from, to: customRange.to } : undefined);
  const canApply = !!(pendingRange?.from || customRange?.from);
  const needsEndDate = !!(pendingRange?.from && !pendingRange?.to);

  return (
    <div className={cn("flex items-center gap-1 rounded-lg border bg-muted/30 p-1", className)}>
      {PRESETS.map((preset) => (
        <button
          key={preset.value}
          className={cn(
            "px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap",
            value === preset.value
              ? "bg-primary text-primary-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground hover:bg-muted"
          )}
          onClick={() => onChange(preset.value)}
        >
          <span className="hidden sm:inline">{preset.label}</span>
          <span className="sm:hidden">{preset.shortLabel}</span>
        </button>
      ))}

      <Popover open={popoverOpen} onOpenChange={(open) => {
        setPopoverOpen(open);
        if (!open) setPendingRange(null);
      }}>
        <PopoverTrigger asChild>
          <button
            className={cn(
              "px-3 py-1.5 rounded-md text-xs font-medium transition-all whitespace-nowrap flex items-center gap-1.5",
              value === "custom"
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground hover:bg-muted"
            )}
            onClick={() => {
              setPopoverOpen(true);
            }}
          >
            <CalendarIcon className="h-3 w-3" />
            {value === "custom" && customRange ? (
              <span className="hidden sm:inline">
                {format(customRange.from, "dd/MM", { locale: ptBR })} – {format(customRange.to, "dd/MM", { locale: ptBR })}
              </span>
            ) : (
              <span className="hidden sm:inline">Personalizado</span>
            )}
            <span className="sm:hidden">
              {value === "custom" && customRange
                ? `${format(customRange.from, "dd/MM")}–${format(customRange.to, "dd/MM")}`
                : "Custom"}
            </span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="end" side="bottom" avoidCollisions={false}>
          <Calendar
            mode="range"
            selected={displayRange ? { from: displayRange.from, to: displayRange.to } : undefined}
            onSelect={handleCalendarSelect as any}
            numberOfMonths={1}
            disabled={(date) => date > new Date()}
            className={cn("p-3 pointer-events-auto")}
          />
          <div className="border-t px-3 py-2 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">
                {displayRange?.from
                  ? `${format(displayRange.from, "dd/MM/yyyy", { locale: ptBR })} – ${displayRange.to ? format(displayRange.to, "dd/MM/yyyy", { locale: ptBR }) : "..."}`
                  : "Selecione data inicial e final"}
              </span>
              <Button
                size="sm"
                onClick={handleApply}
                disabled={!canApply}
                className="gap-1.5 h-7 text-xs"
              >
                <Search className="h-3 w-3" />
                Filtrar
              </Button>
            </div>
            {needsEndDate && (
              <span className="text-[10px] text-amber-600 dark:text-amber-400">
                Clique em uma segunda data para definir o fim do intervalo
              </span>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
