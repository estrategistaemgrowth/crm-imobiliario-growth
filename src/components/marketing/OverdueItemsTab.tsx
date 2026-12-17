import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, AlertTriangle, Calendar, CheckCircle2, FileText, ListTodo } from "lucide-react";
import { format, parseISO, startOfDay, differenceInDays } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface OverdueCard {
  id: string;
  title: string;
  status: string;
  due_date: string;
  assignee_name: string | null;
  channel: string;
  priority: string;
  _kind: "card";
}

interface OverdueEvent {
  id: string;
  title: string;
  event_date: string;
  event_time: string | null;
  event_type: string;
  status: string;
  assignee_name: string | null;
  created_by_name: string | null;
  color: string;
  _kind: "event";
}

interface OverdueTask {
  id: string;
  title: string;
  due_date: string;
  status: string;
  card_title: string;
  card_id: string;
  assignee_name: string | null;
  _kind: "task";
}

type OverdueItem = OverdueCard | OverdueEvent | OverdueTask;

const STATUS_LABELS: Record<string, string> = {
  BRIEFING: "Briefing",
  PRODUCTION: "Produção",
  APPROVAL: "Aprovação",
  SCHEDULED: "Agendado",
  INTERNAL_ACTION: "Ação Interna",
  pending: "Pendente",
};

const PRIORITY_COLORS: Record<string, string> = {
  LOW: "bg-muted text-muted-foreground",
  MEDIUM: "bg-warning/20 text-warning",
  HIGH: "bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300",
  URGENT: "bg-destructive/20 text-destructive",
};

interface Props {
  onOpenCard?: (cardId: string) => void;
  onOpenEvent?: (eventId: string) => void;
}

export function OverdueItemsTab({ onOpenCard, onOpenEvent }: Props) {
  const [items, setItems] = useState<OverdueItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchOverdue = useCallback(async () => {
    setLoading(true);
    try {
      const todayStr = format(new Date(), "yyyy-MM-dd");
      const todayISO = startOfDay(new Date()).toISOString();

      // Fetch marketing user IDs
      const { data: mktRoles } = await supabase
        .from("user_roles")
        .select("user_id")
        .in("role", ["marketing", "marketing_lead", "admin"]);
      const marketingUserIds = new Set((mktRoles ?? []).map((r) => r.user_id));

      const [cardsRes, eventsRes, tasksRes] = await Promise.all([
        supabase
          .from("marketing_cards")
          .select("id, title, status, due_date, channel, priority, assignee:profiles!marketing_cards_assignee_id_fkey(name)")
          .lt("due_date", todayISO)
          .not("status", "in", '("PUBLISHED","ARCHIVED","INTERNAL_ACTION")')
          .not("due_date", "is", null)
          .order("due_date", { ascending: true }),
        supabase
          .from("calendar_events")
          .select("id, title, event_date, event_time, event_type, status, color, created_by, assignee_id, creator:profiles!calendar_events_created_by_fkey(name), assignee:profiles!calendar_events_assignee_id_fkey(name)")
          .lt("event_date", todayStr)
          .not("status", "in", '("done","completed","cancelled")')
          .order("event_date", { ascending: true }),
        supabase
          .from("marketing_tasks")
          .select("id, title, due_date, status, card_id, assignee:profiles!marketing_tasks_assignee_id_fkey(name), card:marketing_cards!marketing_tasks_card_id_fkey(title)")
          .lt("due_date", todayISO)
          .not("status", "in", '("done","completed")')
          .not("due_date", "is", null)
          .order("due_date", { ascending: true }),
      ]);

      const overdueCards: OverdueCard[] = (cardsRes.data ?? []).map((c: any) => {
        const assignee = Array.isArray(c.assignee) ? c.assignee[0] : c.assignee;
        return { ...c, assignee_name: assignee?.name ?? null, _kind: "card" as const };
      });

      const overdueEvents: OverdueEvent[] = (eventsRes.data ?? [])
        .filter((e: any) => marketingUserIds.has(e.created_by) || (e.assignee_id && marketingUserIds.has(e.assignee_id)))
        .map((e: any) => {
          const creator = Array.isArray(e.creator) ? e.creator[0] : e.creator;
          const assignee = Array.isArray(e.assignee) ? e.assignee[0] : e.assignee;
          return {
            id: e.id,
            title: e.title,
            event_date: e.event_date,
            event_time: e.event_time,
            event_type: e.event_type,
            status: e.status,
            color: e.color,
            assignee_name: assignee?.name ?? null,
            created_by_name: creator?.name ?? null,
            _kind: "event" as const,
          };
        });

      const overdueTasks: OverdueTask[] = (tasksRes.data ?? []).map((t: any) => {
        const assignee = Array.isArray(t.assignee) ? t.assignee[0] : t.assignee;
        const card = Array.isArray(t.card) ? t.card[0] : t.card;
        return {
          id: t.id,
          title: t.title,
          due_date: t.due_date,
          status: t.status,
          card_id: t.card_id,
          card_title: card?.title ?? "",
          assignee_name: assignee?.name ?? null,
          _kind: "task" as const,
        };
      });

      // Combine and sort by date (most overdue first)
      const all: OverdueItem[] = [...overdueCards, ...overdueEvents, ...overdueTasks];
      all.sort((a, b) => {
        const dateA = a._kind === "event" ? a.event_date : a.due_date;
        const dateB = b._kind === "event" ? b.event_date : b.due_date;
        return dateA.localeCompare(dateB);
      });

      setItems(all);
    } catch (err: any) {
      toast.error("Erro ao carregar atrasados: " + err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchOverdue(); }, [fetchOverdue]);

  // Group items by date
  const grouped = items.reduce<Record<string, OverdueItem[]>>((acc, item) => {
    const date = item._kind === "event" ? item.event_date : item.due_date;
    const key = date.slice(0, 10); // yyyy-MM-dd
    if (!acc[key]) acc[key] = [];
    acc[key].push(item);
    return acc;
  }, {});

  const sortedDates = Object.keys(grouped).sort();

  async function markEventDone(eventId: string) {
    const { error } = await supabase.from("calendar_events").update({ status: "done" }).eq("id", eventId);
    if (error) { toast.error("Erro: " + error.message); return; }
    setItems((prev) => prev.filter((i) => !(i._kind === "event" && i.id === eventId)));
    toast.success("Evento concluído!");
  }

  async function markTaskDone(taskId: string) {
    const { error } = await supabase.from("marketing_tasks").update({ status: "done", completed_at: new Date().toISOString() }).eq("id", taskId);
    if (error) { toast.error("Erro: " + error.message); return; }
    setItems((prev) => prev.filter((i) => !(i._kind === "task" && i.id === taskId)));
    toast.success("Tarefa concluída!");
  }

  async function markCardDone(cardId: string) {
    // Marca como publicado e conclui todas as tarefas pendentes do card de uma vez,
    // sem obrigar o usuário a percorrer cada etapa do pipeline.
    const { error } = await supabase
      .from("marketing_cards")
      .update({ status: "PUBLISHED", updated_at: new Date().toISOString() })
      .eq("id", cardId);
    if (error) { toast.error("Erro: " + error.message); return; }
    await supabase
      .from("marketing_tasks")
      .update({ status: "done", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("card_id", cardId)
      .eq("status", "pending");
    setItems((prev) => prev.filter((i) => !((i._kind === "card" && i.id === cardId) || (i._kind === "task" && (i as OverdueTask).card_id === cardId))));
    toast.success("Card concluído!");
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-muted-foreground gap-3">
        <CheckCircle2 className="h-12 w-12 text-success" />
        <p className="text-lg font-medium">Tudo em dia! 🎉</p>
        <p className="text-sm">Não há itens atrasados no momento.</p>
      </div>
    );
  }

  const totalOverdue = items.length;

  return (
    <div className="space-y-6">
      {/* Summary */}
      <div className="flex items-center gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-4">
        <AlertTriangle className="h-5 w-5 text-destructive shrink-0" />
        <div>
          <p className="font-semibold text-destructive">
            {totalOverdue} {totalOverdue === 1 ? "item atrasado" : "itens atrasados"}
          </p>
          <p className="text-sm text-muted-foreground">
            Itens com prazo vencido que ainda não foram concluídos ou publicados
          </p>
        </div>
      </div>

      {/* Grouped by date */}
      {sortedDates.map((dateKey) => {
        const dateItems = grouped[dateKey];
        const daysLate = differenceInDays(startOfDay(new Date()), startOfDay(parseISO(dateKey)));
        const dateLabel = format(parseISO(dateKey), "EEEE, dd 'de' MMMM", { locale: ptBR });

        return (
          <div key={dateKey} className="space-y-2">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <h3 className="font-semibold text-sm capitalize">{dateLabel}</h3>
              <Badge variant="destructive" className="text-[10px] px-1.5 py-0">
                {daysLate} {daysLate === 1 ? "dia" : "dias"} atrás
              </Badge>
            </div>

            <div className="space-y-2 pl-6">
              {dateItems.map((item) => (
                <div
                  key={`${item._kind}-${item.id}`}
                  className="flex items-center gap-3 rounded-lg border p-3 bg-card hover:bg-accent/50 transition-colors cursor-pointer group"
                  onClick={() => {
                    if (item._kind === "card" && onOpenCard) onOpenCard(item.id);
                    if (item._kind === "task" && onOpenCard) onOpenCard(item.card_id);
                    if (item._kind === "event" && onOpenEvent) onOpenEvent(item.id);
                  }}
                >
                  {/* Icon */}
                  <div className={cn(
                    "rounded-lg p-2 shrink-0",
                    item._kind === "card" ? "bg-primary/10 text-primary" :
                    item._kind === "event" ? "bg-purple-100 dark:bg-purple-900/40 text-purple-600 dark:text-purple-300" :
                    "bg-warning/10 text-warning"
                  )}>
                    {item._kind === "card" ? <FileText className="h-4 w-4" /> :
                     item._kind === "event" ? <Calendar className="h-4 w-4" /> :
                     <ListTodo className="h-4 w-4" />}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm truncate">{item.title}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs text-muted-foreground">
                        {item._kind === "card" ? "Card" : item._kind === "event" ? "Evento" : "Tarefa"}
                      </span>
                      {item._kind === "card" && (
                        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0", PRIORITY_COLORS[item.priority])}>
                          {item.priority}
                        </Badge>
                      )}
                      {item._kind === "card" && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                          {STATUS_LABELS[item.status] ?? item.status}
                        </Badge>
                      )}
                      {item._kind === "task" && item.card_title && (
                        <span className="text-xs text-muted-foreground truncate max-w-[200px]">
                          → {item.card_title}
                        </span>
                      )}
                      {(item._kind === "card" || item._kind === "task") && item.assignee_name && (
                        <span className="text-xs text-muted-foreground">• {item.assignee_name}</span>
                      )}
                      {item._kind === "event" && (item.assignee_name || item.created_by_name) && (
                        <span className="text-xs text-muted-foreground">• {item.assignee_name || item.created_by_name}</span>
                      )}
                    </div>
                  </div>

                  {/* Quick actions — sempre visíveis (mobile-friendly) */}
                  {item._kind === "event" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 shrink-0"
                      onClick={(e) => { e.stopPropagation(); markEventDone(item.id); }}
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      <span className="hidden sm:inline">Concluir</span>
                    </Button>
                  )}
                  {item._kind === "task" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 shrink-0"
                      onClick={(e) => { e.stopPropagation(); markTaskDone(item.id); }}
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      <span className="hidden sm:inline">Concluir</span>
                    </Button>
                  )}
                  {item._kind === "card" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1.5 shrink-0"
                      onClick={(e) => { e.stopPropagation(); markCardDone(item.id); }}
                    >
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      <span className="hidden sm:inline">Concluir</span>
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
