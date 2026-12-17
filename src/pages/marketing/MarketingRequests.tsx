import { useState, useEffect, useCallback } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PriorityBadge, ChannelBadge, STATUS_CONFIG } from "@/components/marketing/CardBadge";
import { CardDetailDrawer } from "@/components/marketing/CardDetailDrawer";
import { MarketingRequestModal } from "@/components/marketing/MarketingRequestModal";
import { Plus, Loader2, Clock, Megaphone, CheckCircle } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

interface Card {
  id: string;
  title: string;
  type: string;
  priority: string;
  status: string;
  due_date?: string;
  channel: string;
  tags: string[];
  property_code?: string;
  requester_id: string;
  assignee_id?: string;
  description?: string;
  created_at: string;
  assignee?: { name: string };
  tasksDone?: number;
  tasksTotal?: number;
}

// Pipeline steps in order (excluding ARCHIVED)
const PIPELINE_STEPS = ["BRIEFING", "PRODUCTION", "APPROVAL", "SCHEDULED", "PUBLISHED", "INTERNAL_ACTION"] as const;

function PipelineStepper({ currentStatus }: { currentStatus: string }) {
  const currentIdx = PIPELINE_STEPS.indexOf(currentStatus as any);
  const isArchived = currentStatus === "ARCHIVED";

  return (
    <div className="flex items-center gap-0 w-full mt-2">
      {PIPELINE_STEPS.map((step, idx) => {
        const config = STATUS_CONFIG[step];
        const isPast = idx < currentIdx;
        const isCurrent = idx === currentIdx;
        const isFuture = idx > currentIdx;

        return (
          <div key={step} className="flex items-center flex-1 min-w-0">
            <div className="flex flex-col items-center flex-1 min-w-0">
              <div
                className={cn(
                  "h-3 w-3 rounded-full border-2 shrink-0 transition-all",
                  isPast && "bg-success border-success",
                  isCurrent && !isArchived && "bg-primary border-primary ring-2 ring-primary/20",
                  isFuture && "bg-muted border-border",
                  isArchived && "bg-muted border-border"
                )}
              >
                {isPast && <CheckCircle className="h-3 w-3 text-success-foreground" />}
              </div>
              <span
                className={cn(
                  "text-[10px] mt-0.5 text-center leading-tight truncate w-full",
                  isCurrent && !isArchived ? "text-primary font-semibold" : "text-muted-foreground"
                )}
              >
                {config?.label ?? step}
              </span>
            </div>
            {idx < PIPELINE_STEPS.length - 1 && (
              <div
                className={cn(
                  "h-0.5 w-full min-w-1 -mt-3",
                  idx < currentIdx ? "bg-success" : "bg-border"
                )}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function MarketingRequests() {
  const { user, isMarketing, isAdmin } = useAuth();
  const [cards, setCards] = useState<Card[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCardOpen, setNewCardOpen] = useState(false);

  const fetchCards = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      let query = supabase
        .from("marketing_cards")
        .select(`*, assignee:profiles!marketing_cards_assignee_id_fkey(name)`)
        .order("created_at", { ascending: false });

      // Corretores veem apenas seus próprios; marketing/admin veem todos
      if (!isMarketing && !isAdmin) {
        query = query.eq("requester_id", user.id);
      }

      const { data, error } = await query;
      if (error) throw error;

      const cardList = (data ?? []).map((c: any) => ({
        ...c,
        assignee: Array.isArray(c.assignee) ? c.assignee[0] : c.assignee,
      }));

      // Fetch task progress for all cards
      if (cardList.length > 0) {
        const cardIds = cardList.map((c: any) => c.id);
        const { data: tasks } = await supabase
          .from("marketing_tasks")
          .select("card_id, status")
          .in("card_id", cardIds);

        const taskMap: Record<string, { total: number; done: number }> = {};
        (tasks ?? []).forEach((t: any) => {
          if (!taskMap[t.card_id]) taskMap[t.card_id] = { total: 0, done: 0 };
          taskMap[t.card_id].total++;
          if (t.status === "done") taskMap[t.card_id].done++;
        });

        cardList.forEach((c: any) => {
          const stats = taskMap[c.id];
          c.tasksDone = stats?.done ?? 0;
          c.tasksTotal = stats?.total ?? 0;
        });
      }

      setCards(cardList);
    } catch (err: any) {
      toast.error("Erro ao carregar: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [user, isMarketing, isAdmin]);

  useEffect(() => { fetchCards(); }, [fetchCards]);

  return (
    <AppLayout>
      <PageHeader
        title="Solicitações ao Marketing"
        description="Acompanhe o status das demandas enviadas ao marketing"
        action={
          <Button className="gap-2" onClick={() => setNewCardOpen(true)}>
            <Plus className="h-4 w-4" /> Nova Solicitação
          </Button>
        }
      />

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : cards.length === 0 ? (
        <div className="text-center p-12 rounded-xl border bg-card">
          <Megaphone className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
          <p className="font-semibold mb-1">Nenhuma solicitação ainda</p>
          <p className="text-sm text-muted-foreground mb-4">Solicite criação de conteúdo para o time de marketing.</p>
          <Button onClick={() => setNewCardOpen(true)} className="gap-2">
            <Plus className="h-4 w-4" /> Nova Solicitação
          </Button>
        </div>
      ) : (
        <div className="space-y-3">
          {cards.map((card) => {
            const dueDate = card.due_date ? new Date(card.due_date) : null;
            if (dueDate) dueDate.setHours(0, 0, 0, 0);
            const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
            const overdue = dueDate && dueDate < todayStart && !["PUBLISHED","ARCHIVED","INTERNAL_ACTION"].includes(card.status);
            const taskPct = card.tasksTotal ? Math.round((card.tasksDone! / card.tasksTotal) * 100) : 0;
            return (
              <div
                key={card.id}
                onClick={() => { setSelectedCard(card); setDrawerOpen(true); }}
                className="p-4 rounded-xl border bg-card hover:shadow-md transition-all cursor-pointer group"
              >
                <div className="flex items-start gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <p className="font-medium truncate">{card.title}</p>
                      {overdue && (
                        <Badge variant="destructive" className="text-xs shrink-0">Atrasado</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={card.priority as any} />
                      <ChannelBadge channel={card.channel as any} />
                      {card.property_code && (
                        <Badge variant="outline" className="text-xs">{card.property_code}</Badge>
                      )}
                      {card.tasksTotal! > 0 && (
                        <span className="text-xs text-muted-foreground">
                          📋 {card.tasksDone}/{card.tasksTotal} tarefas ({taskPct}%)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {card.assignee?.name && (
                      <p className="text-xs text-muted-foreground mb-1">
                        👤 <strong>{card.assignee.name}</strong>
                      </p>
                    )}
                    {card.due_date && (
                      <span className={cn("flex items-center justify-end gap-1 text-xs", overdue ? "text-destructive" : "text-muted-foreground")}>
                        <Clock className="h-3 w-3" />
                        {format(new Date(card.due_date), "dd/MM/yyyy")}
                      </span>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      Criado em {format(new Date(card.created_at), "dd/MM/yyyy")}
                    </p>
                  </div>
                </div>

                {/* Pipeline stepper */}
                <PipelineStepper currentStatus={card.status} />
              </div>
            );
          })}
        </div>
      )}

      <CardDetailDrawer card={selectedCard} open={drawerOpen} onOpenChange={setDrawerOpen} onUpdate={fetchCards} />
      <MarketingRequestModal open={newCardOpen} onOpenChange={setNewCardOpen} onSuccess={fetchCards} />
    </AppLayout>
  );
}
