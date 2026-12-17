import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export const PRIORITY_CONFIG = {
  LOW: { label: "Baixa", className: "bg-muted text-muted-foreground border-border" },
  MEDIUM: { label: "Média", className: "bg-warning/10 text-warning border-warning/30" },
  HIGH: { label: "Alta", className: "bg-orange-100 text-orange-700 border-orange-200" },
  URGENT: { label: "Urgente", className: "bg-destructive/10 text-destructive border-destructive/30" },
} as const;

export const STATUS_CONFIG = {
  BRIEFING: { label: "Briefing", className: "bg-cyan-100 text-cyan-700 border-cyan-200 dark:bg-cyan-900/30 dark:text-cyan-300 dark:border-cyan-800" },
  PRODUCTION: { label: "Produção", className: "bg-warning/10 text-warning border-warning/30" },
  APPROVAL: { label: "Aguardando Aprovação", className: "bg-purple-100 text-purple-700 border-purple-200" },
  SCHEDULED: { label: "Aprovado", className: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800" },
  PUBLISHED: { label: "Publicado", className: "bg-success/10 text-success border-success/30" },
  INTERNAL_ACTION: { label: "Ação Interna", className: "bg-pink-100 text-pink-700 border-pink-200 dark:bg-pink-900/30 dark:text-pink-300 dark:border-pink-800" },
  ARCHIVED: { label: "Arquivado", className: "bg-muted text-muted-foreground border-border" },
} as const;

export const TYPE_CONFIG = {
  CREATIVE: { label: "Criativo" },
  VIDEO: { label: "Vídeo" },
  PHOTO: { label: "Foto" },
  COPY: { label: "Copy" },
  EDIT: { label: "Edição" },
  POST: { label: "Post" },
  OTHER: { label: "Outro" },
} as const;

export const CHANNEL_CONFIG = {
  INSTAGRAM: { label: "Instagram", emoji: "📸" },
  TIKTOK: { label: "TikTok", emoji: "🎵" },
  YOUTUBE: { label: "YouTube", emoji: "▶️" },
  SITE: { label: "Site", emoji: "🌐" },
  PORTAIS: { label: "Portais", emoji: "🏠" },
  OTHER: { label: "Outro", emoji: "📢" },
} as const;

export const TASK_TYPE_CONFIG = {
  CAPTURE: { label: "Captação" },
  EDIT: { label: "Edição" },
  DESIGN: { label: "Design" },
  COPY: { label: "Copy" },
  APPROVAL: { label: "Aprovação" },
  SCHEDULE: { label: "Agendamento" },
  PUBLISH: { label: "Publicação" },
  OTHER: { label: "Outro" },
} as const;

interface PriorityBadgeProps {
  priority: keyof typeof PRIORITY_CONFIG;
  className?: string;
}

export function PriorityBadge({ priority, className }: PriorityBadgeProps) {
  const config = PRIORITY_CONFIG[priority] ?? PRIORITY_CONFIG.MEDIUM;
  return (
    <Badge variant="outline" className={cn("text-xs font-medium", config.className, className)}>
      {config.label}
    </Badge>
  );
}

interface StatusBadgeProps {
  status: keyof typeof STATUS_CONFIG;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.BRIEFING;
  return (
    <Badge variant="outline" className={cn("text-xs font-medium", config.className, className)}>
      {config.label}
    </Badge>
  );
}

interface ChannelBadgeProps {
  channel: keyof typeof CHANNEL_CONFIG;
  showEmoji?: boolean;
  className?: string;
}

export function ChannelBadge({ channel, showEmoji = true, className }: ChannelBadgeProps) {
  const config = CHANNEL_CONFIG[channel] ?? CHANNEL_CONFIG.OTHER;
  return (
    <Badge variant="outline" className={cn("text-xs", className)}>
      {showEmoji && <span className="mr-1">{config.emoji}</span>}
      {config.label}
    </Badge>
  );
}
