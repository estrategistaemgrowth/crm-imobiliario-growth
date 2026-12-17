import { Bell, Check, Trash2, Users, Clock, Timer, FileText, MessageSquare, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { useNotifications } from "@/hooks/useNotifications";
import { useMarketingNotifications } from "@/hooks/useMarketingNotifications";
import { useAuth } from "@/hooks/useAuth";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

interface NotificationBellProps {
  userId: string | null;
}

export function NotificationBell({ userId }: NotificationBellProps) {
  const { isMarketing, isMarketingLead } = useAuth();
  const isMarketingRole = isMarketing || isMarketingLead;
  const leadNotifs = useNotifications(isMarketingRole ? null : userId);
  const mktNotifs = useMarketingNotifications(isMarketingRole ? userId : null);

  const notifications = isMarketingRole ? mktNotifs.notifications : leadNotifs.notifications;
  const unreadCount = isMarketingRole ? mktNotifs.unreadCount : leadNotifs.unreadCount;
  const markAllRead = isMarketingRole ? mktNotifs.markAllRead : leadNotifs.markAllRead;
  const markRead = isMarketingRole ? mktNotifs.markRead : leadNotifs.markRead;
  const clearAll = isMarketingRole ? mktNotifs.clearAll : leadNotifs.clearAll;

  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  function handleNotifClick(notif: any) {
    markRead(notif.id);
    setOpen(false);
    if (notif.cardId && isMarketingRole) {
      navigate(`/marketing`);
    } else if (notif.leadId) {
      navigate(`/?leadId=${notif.leadId}`);
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative text-sidebar-foreground hover:bg-sidebar-accent"
          aria-label="Notificações"
        >
          <Bell className="h-5 w-5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground animate-pulse">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-80 p-0 shadow-xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-primary" />
            <span className="font-semibold text-sm">Notificações</span>
            {unreadCount > 0 && (
              <Badge variant="secondary" className="text-xs h-5 px-1.5">
                {unreadCount} nova{unreadCount !== 1 ? "s" : ""}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-1">
            {unreadCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs text-muted-foreground"
                onClick={markAllRead}
              >
                <Check className="h-3 w-3 mr-1" />
                Marcar lidas
              </Button>
            )}
            {notifications.length > 0 && (
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-muted-foreground"
                onClick={clearAll}
                title="Limpar tudo"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>

        {/* List */}
        <ScrollArea className="max-h-[380px]">
          {notifications.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-10 px-4 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/30 mb-2" />
              <p className="text-sm text-muted-foreground">Nenhuma notificação</p>
              <p className="text-xs text-muted-foreground/60 mt-1">
                Novos leads e tarefas aparecerão aqui
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {notifications.map((notif) => (
                <button
                  key={notif.id}
                  className={cn(
                    "w-full text-left px-4 py-3 transition-colors hover:bg-muted/50",
                    !notif.read && "bg-primary/5"
                  )}
                  onClick={() => handleNotifClick(notif)}
                >
                  <div className="flex items-start gap-3">
                    {/* Icon */}
                    <div
                      className={cn(
                        "mt-0.5 rounded-full p-1.5 shrink-0",
                        notif.type === "new_lead"
                          ? "bg-success/10 text-success"
                          : notif.type === "reminder" || notif.type === "due_soon"
                          ? "bg-primary/10 text-primary"
                          : notif.type === "daily_summary"
                          ? "bg-accent text-accent-foreground"
                          : notif.type === "comment"
                          ? "bg-primary/10 text-primary"
                          : notif.type === "card_assigned" || notif.type === "task_assigned"
                          ? "bg-secondary text-secondary-foreground"
                          : notif.type === "card_published"
                          ? "bg-success/10 text-success"
                          : "bg-warning/10 text-warning"
                      )}
                    >
                      {notif.type === "new_lead" ? (
                        <Users className="h-3.5 w-3.5" />
                      ) : notif.type === "daily_summary" ? (
                        <BarChart3 className="h-3.5 w-3.5" />
                      ) : notif.type === "reminder" || notif.type === "due_soon" ? (
                        <Timer className="h-3.5 w-3.5" />
                      ) : notif.type === "comment" ? (
                        <MessageSquare className="h-3.5 w-3.5" />
                      ) : notif.type === "card_assigned" || notif.type === "task_assigned" ? (
                        <FileText className="h-3.5 w-3.5" />
                      ) : (
                        <Clock className="h-3.5 w-3.5" />
                      )}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        {!notif.read && (
                          <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                        )}
                        <p className="text-sm font-medium leading-tight line-clamp-1">
                          {notif.title}
                        </p>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {notif.description}
                      </p>
                      <p className="text-[11px] text-muted-foreground/60 mt-1">
                        {formatDistanceToNow(new Date(notif.createdAt), {
                          addSuffix: true,
                          locale: ptBR,
                        })}
                      </p>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}
