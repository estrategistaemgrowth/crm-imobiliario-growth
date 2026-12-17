/**
 * Sistema de Selos (Badges/Conquistas) para Gamificação
 */

import { useState } from "react";
import { cn } from "@/lib/utils";

// ─── Definição dos selos de Corretores ────────────────────────────────────────

export interface SealDefinition {
  id: string;
  emoji: string;
  label: string;
  description: string;
  howTo: string; // como conquistar o selo
  color: string;
  animation: string;
  enabled: boolean;
  threshold: number;
}

export const CORRETOR_SEALS: SealDefinition[] = [
  {
    id: "top_visits",
    emoji: "🗓️",
    label: "Agenda Cheia",
    description: "Quem mais agendou visitas no mês",
    howTo: "Seja o corretor com mais visitas agendadas no mês.",
    color: "ring-blue-400 bg-blue-50 text-blue-700",
    animation: "animate-bounce-slow",
    enabled: true,
    threshold: 1,
  },
  {
    id: "speed_demon",
    emoji: "⚡",
    label: "Relâmpago",
    description: "Mais rápido em executar tarefas",
    howTo: "Execute suas tarefas D0 mais rapidamente que todos os outros corretores no mês.",
    color: "ring-yellow-400 bg-yellow-50 text-yellow-700",
    animation: "animate-pulse-fast",
    enabled: true,
    threshold: 1,
  },
  {
    id: "followup_king",
    emoji: "📞",
    label: "Rei do Follow-up",
    description: "Mais follow-ups realizados",
    howTo: "Complete mais tarefas de Follow-up do que qualquer outro corretor no mês.",
    color: "ring-green-400 bg-green-50 text-green-700",
    animation: "animate-wiggle",
    enabled: true,
    threshold: 1,
  },
  {
    id: "closer",
    emoji: "🏆",
    label: "Fechador",
    description: "Mais ganhos (leads ganhos) no período",
    howTo: "Tenha o maior número de leads qualificados no mês.",
    color: "ring-amber-400 bg-amber-50 text-amber-700",
    animation: "animate-spin-slow",
    enabled: true,
    threshold: 1,
  },
  {
    id: "objection_breaker",
    emoji: "🛡️",
    label: "Quebra-Objeções",
    description: "Mais objeções registradas e superadas",
    howTo: "Registre mais objeções de leads do que qualquer outro corretor no mês.",
    color: "ring-purple-400 bg-purple-50 text-purple-700",
    animation: "animate-shake",
    enabled: true,
    threshold: 1,
  },
  {
    id: "streak_master",
    emoji: "🔥",
    label: "Em Chamas",
    description: "Maior sequência de dias ativos",
    howTo: "Mantenha a maior sequência de dias consecutivos ativos (mínimo 3 dias).",
    color: "ring-orange-400 bg-orange-50 text-orange-700",
    animation: "animate-pulse-fast",
    enabled: true,
    threshold: 3,
  },
];

export const MARKETING_SEALS: SealDefinition[] = [
  {
    id: "mkt_publisher",
    emoji: "📢",
    label: "Publisher",
    description: "Mais cards publicados no período",
    howTo: "Publique mais cards do que qualquer outro membro no mês.",
    color: "ring-pink-400 bg-pink-50 text-pink-700",
    animation: "animate-bounce-slow",
    enabled: true,
    threshold: 1,
  },
  {
    id: "mkt_task_master",
    emoji: "✅",
    label: "Task Master",
    description: "Mais tarefas entregues",
    howTo: "Conclua mais tarefas do que qualquer outro membro no mês.",
    color: "ring-emerald-400 bg-emerald-50 text-emerald-700",
    animation: "animate-wiggle",
    enabled: true,
    threshold: 1,
  },
  {
    id: "mkt_speed",
    emoji: "🚀",
    label: "Foguete",
    description: "Mais rápido em entregar cards",
    howTo: "Entregue cards antes do prazo consistentemente e mais rápido que os outros.",
    color: "ring-sky-400 bg-sky-50 text-sky-700",
    animation: "animate-pulse-fast",
    enabled: true,
    threshold: 1,
  },
  {
    id: "mkt_streak",
    emoji: "🔥",
    label: "Em Chamas",
    description: "Maior sequência de entregas",
    howTo: "Mantenha a maior sequência de dias com entregas consecutivas (mínimo 3 dias).",
    color: "ring-orange-400 bg-orange-50 text-orange-700",
    animation: "animate-pulse-fast",
    enabled: true,
    threshold: 3,
  },
];

// ─── Popover de Selo ───────────────────────────────────────────────────────────

interface SealPopoverProps {
  seal: SealDefinition;
  earned: boolean;
  children: React.ReactNode;
}

function SealPopover({ seal, earned, children }: SealPopoverProps) {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative" onMouseLeave={() => setOpen(false)}>
      <div
        onClick={() => setOpen((v) => !v)}
        onMouseEnter={() => setOpen(true)}
        className="cursor-pointer"
      >
        {children}
      </div>
      {open && (
        <div
          className={cn(
            "absolute z-50 bottom-full left-1/2 -translate-x-1/2 mb-2 w-52 rounded-xl border bg-popover shadow-lg p-3 text-popover-foreground",
            "animate-in fade-in-0 zoom-in-95 duration-150"
          )}
        >
          <div className="flex items-center gap-2 mb-2">
            <span className={cn(
              "w-8 h-8 rounded-full flex items-center justify-center text-lg ring-2 shrink-0",
              earned ? seal.color : "ring-border bg-muted"
            )}>
              {seal.emoji}
            </span>
            <div>
              <p className="text-xs font-bold leading-tight">{seal.label}</p>
              {earned
                ? <span className="text-[10px] text-success font-medium">✓ Conquistado</span>
                : <span className="text-[10px] text-muted-foreground">Não conquistado</span>
              }
            </div>
          </div>
          <p className="text-xs text-muted-foreground leading-snug border-t pt-2">
            <span className="font-semibold text-foreground block mb-0.5">Como conquistar:</span>
            {seal.howTo}
          </p>
          {/* seta */}
          <div className="absolute left-1/2 -translate-x-1/2 top-full w-0 h-0 border-l-4 border-r-4 border-t-4 border-l-transparent border-r-transparent border-t-border" />
        </div>
      )}
    </div>
  );
}

// ─── Componente de Selo Individual ────────────────────────────────────────────

interface SealBadgeProps {
  seal: SealDefinition;
  isWinner?: boolean;
  size?: "sm" | "md";
  showTooltip?: boolean;
}

export function SealBadge({ seal, isWinner = true, size = "sm", showTooltip = true }: SealBadgeProps) {
  if (!isWinner) return null;

  const sizeClasses = size === "sm"
    ? "w-6 h-6 text-xs ring-1"
    : "w-9 h-9 text-base ring-2";

  const badge = (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-full shrink-0",
        "transition-all hover:scale-125",
        sizeClasses,
        seal.color,
        seal.animation
      )}
      style={{ animationDuration: seal.animation.includes("bounce") ? "2s" : "1.5s" }}
    >
      {seal.emoji}
    </span>
  );

  if (!showTooltip) return badge;

  return (
    <SealPopover seal={seal} earned={isWinner}>
      {badge}
    </SealPopover>
  );
}

// ─── Lista de selos de um usuário ─────────────────────────────────────────────

interface UserSealsProps {
  userSeals: string[];
  allSeals: SealDefinition[];
  size?: "sm" | "md";
  max?: number;
}

export function UserSeals({ userSeals, allSeals, size = "sm", max = 3 }: UserSealsProps) {
  const earned = allSeals.filter((s) => s.enabled && userSeals.includes(s.id));
  const shown = earned.slice(0, max);
  const extra = earned.length - max;

  if (earned.length === 0) return null;

  return (
    <div className="flex items-center gap-1 flex-wrap">
      {shown.map((seal) => (
        <SealBadge key={seal.id} seal={seal} size={size} />
      ))}
      {extra > 0 && (
        <span className="text-xs text-muted-foreground font-medium">+{extra}</span>
      )}
    </div>
  );
}

// ─── Painel completo de selos (com popover) ───────────────────────────────────

interface UserSealsPanelProps {
  userSeals: string[];
  allSeals: SealDefinition[];
}

export function UserSealsPanel({ userSeals, allSeals }: UserSealsPanelProps) {
  const earned = allSeals.filter((s) => s.enabled && userSeals.includes(s.id));
  const notEarned = allSeals.filter((s) => s.enabled && !userSeals.includes(s.id));

  return (
    <div className="space-y-3">
      {earned.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Selos conquistados</p>
          <div className="flex flex-wrap gap-2">
            {earned.map((seal) => (
              <SealPopover key={seal.id} seal={seal} earned>
                <div className="flex items-center gap-1.5">
                  <span className={cn(
                    "w-7 h-7 text-sm ring-2 rounded-full inline-flex items-center justify-center",
                    seal.color, seal.animation
                  )}>
                    {seal.emoji}
                  </span>
                  <div>
                    <p className="text-xs font-semibold">{seal.label}</p>
                    <p className="text-xs text-muted-foreground">{seal.description}</p>
                  </div>
                </div>
              </SealPopover>
            ))}
          </div>
        </div>
      )}
      {notEarned.length > 0 && (
        <div>
          <p className="text-xs font-medium text-muted-foreground mb-2">Selos disponíveis</p>
          <div className="flex flex-wrap gap-2">
            {notEarned.map((seal) => (
              <SealPopover key={seal.id} seal={seal} earned={false}>
                <div className="flex items-center gap-1.5 opacity-40 grayscale cursor-pointer hover:opacity-60 transition-opacity">
                  <span className="w-7 h-7 text-sm ring-1 ring-border bg-muted rounded-full inline-flex items-center justify-center">
                    {seal.emoji}
                  </span>
                  <span className="text-xs text-muted-foreground">{seal.label}</span>
                </div>
              </SealPopover>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Grade de Selos com Popover (para self-views) ─────────────────────────────

interface SealGridProps {
  userSeals: string[];
  allSeals: SealDefinition[];
}

export function SealGrid({ userSeals, allSeals }: SealGridProps) {
  return (
    <div className="flex flex-wrap gap-4">
      {allSeals.filter((s) => s.enabled).map((seal) => {
        const earned = userSeals.includes(seal.id);
        return (
          <SealPopover key={seal.id} seal={seal} earned={earned}>
            <div className={cn(
              "flex flex-col items-center gap-1.5 cursor-pointer transition-all hover:scale-105",
              !earned && "opacity-35 grayscale"
            )}>
              <span className={cn(
                "w-11 h-11 rounded-full flex items-center justify-center text-xl ring-2",
                earned ? cn(seal.color, seal.animation) : "ring-border bg-muted"
              )}>
                {seal.emoji}
              </span>
              <span className="text-xs text-center leading-tight text-muted-foreground max-w-[64px] font-medium">
                {seal.label}
              </span>
            </div>
          </SealPopover>
        );
      })}
    </div>
  );
}
