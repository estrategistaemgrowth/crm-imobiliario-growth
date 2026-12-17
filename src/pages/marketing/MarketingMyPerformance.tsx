import { useState, useEffect } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Zap, CheckCircle2, Clock, TrendingUp, BarChart3, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { subDays, subMonths, startOfDay } from "date-fns";

type Period = "week" | "month" | "all";

const PERIOD_LABELS: Record<Period, string> = {
  week: "Esta semana",
  month: "Este mês",
  all: "Geral",
};

const LEVEL_LABELS: Record<number, { label: string; emoji: string; color: string }> = {
  1: { label: "Iniciante", emoji: "🥉", color: "text-amber-600" },
  2: { label: "Júnior", emoji: "🥈", color: "text-slate-500" },
  3: { label: "Pleno", emoji: "🥇", color: "text-yellow-500" },
  4: { label: "Sênior", emoji: "💎", color: "text-blue-500" },
  5: { label: "Expert", emoji: "👑", color: "text-purple-500" },
  6: { label: "Master", emoji: "🌟", color: "text-primary" },
};

const MARKETING_LEVELS = [
  { level: 1, label: "Iniciante", min: 0 },
  { level: 2, label: "Júnior", min: 250 },
  { level: 3, label: "Pleno", min: 800 },
  { level: 4, label: "Sênior", min: 2000 },
  { level: 5, label: "Expert", min: 5000 },
  { level: 6, label: "Master", min: 10000 },
];

const REASON_LABELS: Record<string, string> = {
  CAPTURE: "Captação", EDIT: "Edição", DESIGN: "Design",
  COPY: "Copy", APPROVAL: "Aprovação", SCHEDULE: "Agendamento",
  PUBLISH: "Publicação", OTHER: "Outro",
  ON_TIME_PUBLISH: "Publicação no Prazo",
  LATE_PUBLISH: "Publicação Atrasada",
  ALL_TASKS_DONE: "Todas as Tarefas",
  card_assigned: "Card Atribuído",
};

interface ScoreEvent {
  id: string;
  points: number;
  reason: string;
  created_at: string;
  card_id: string | null;
}

interface CompletedTask {
  id: string;
  title: string;
  task_type: string;
  completed_at: string | null;
  card?: { title: string };
}

interface MarketingMember {
  id: string;
  name: string;
}

export default function MarketingMyPerformance() {
  const { user, role } = useAuth();
  const isAdmin = role === "admin";
  const [period, setPeriod] = useState<Period>("month");
  const [score, setScore] = useState<{ total_points: number; level: number; streak: number } | null>(null);
  const [events, setEvents] = useState<ScoreEvent[]>([]);
  const [tasks, setTasks] = useState<CompletedTask[]>([]);
  const [rankPosition, setRankPosition] = useState<number | null>(null);
  const [rankTotal, setRankTotal] = useState(0);
  const [loading, setLoading] = useState(true);

  // Admin: member selector
  const [members, setMembers] = useState<MarketingMember[]>([]);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const targetUserId = isAdmin && selectedUserId ? selectedUserId : user?.id;

  // Load marketing members for admin
  useEffect(() => {
    if (!isAdmin) return;
    (async () => {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .in("role", ["marketing", "marketing_lead"]);
      const ids = (roles ?? []).map((r: any) => r.user_id);
      if (ids.length === 0) { setMembers([]); return; }
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name")
        .in("id", ids);
      setMembers((profiles ?? []) as MarketingMember[]);
      if (!selectedUserId && profiles && profiles.length > 0) {
        setSelectedUserId(profiles[0].id);
      }
    })();
  }, [isAdmin]);

  useEffect(() => {
    if (targetUserId) fetchData();
  }, [targetUserId, period]);

  async function fetchData() {
    if (!targetUserId) return;
    setLoading(true);
    try {
      let dateFilter: Date | null = null;
      if (period === "week") dateFilter = subDays(new Date(), 7);
      else if (period === "month") dateFilter = subMonths(new Date(), 1);

      const [scoreRes, eventsRes, allScoresRes, tasksRes] = await Promise.all([
        supabase
          .from("marketing_scores")
          .select("total_points, level, streak")
          .eq("user_id", targetUserId)
          .maybeSingle(),
        supabase
          .from("marketing_score_events")
          .select("id, points, reason, created_at, card_id")
          .eq("user_id", targetUserId)
          .order("created_at", { ascending: false })
          .then((r) => {
            if (!dateFilter || !r.data) return r;
            return { ...r, data: r.data.filter((e: any) => new Date(e.created_at) >= startOfDay(dateFilter!)) };
          }),
        supabase
          .from("marketing_score_events")
          .select("user_id, points, created_at"),
        supabase
          .from("marketing_tasks")
          .select("id, title, task_type, completed_at, card:card_id(title)")
          .eq("assignee_id", targetUserId)
          .eq("status", "done")
          .order("completed_at", { ascending: false })
          .limit(20),
      ]);

      setScore(scoreRes.data ?? null);
      setEvents((eventsRes.data ?? []) as ScoreEvent[]);
      setTasks((tasksRes.data ?? []) as CompletedTask[]);

      // Calcular posição no ranking
      const allEvents = allScoresRes.data ?? [];
      const pointsByUser: Record<string, number> = {};
      allEvents.forEach((e: any) => {
        if (dateFilter && new Date(e.created_at) < startOfDay(dateFilter)) return;
        pointsByUser[e.user_id] = (pointsByUser[e.user_id] ?? 0) + e.points;
      });
      const sorted = Object.entries(pointsByUser).sort(([, a], [, b]) => b - a);
      const pos = sorted.findIndex(([uid]) => uid === targetUserId);
      setRankPosition(pos >= 0 ? pos + 1 : sorted.length + 1);
      setRankTotal(sorted.length);

    } finally {
      setLoading(false);
    }
  }

  const selectedName = members.find(m => m.id === selectedUserId)?.name;
  const levelInfo = LEVEL_LABELS[score?.level ?? 1] ?? LEVEL_LABELS[1];

  // Calcular progresso até próximo nível
  const currentPts = score?.total_points ?? 0;
  const currentLevelData = MARKETING_LEVELS.find((l) => l.level === (score?.level ?? 1));
  const nextLevelData = MARKETING_LEVELS.find((l) => l.level === (score?.level ?? 1) + 1);
  const ptsInLevel = currentPts - (currentLevelData?.min ?? 0);
  const ptsNeeded = (nextLevelData?.min ?? currentLevelData?.min ?? currentPts) - (currentLevelData?.min ?? 0);
  const levelProgress = nextLevelData ? Math.min(100, Math.round((ptsInLevel / ptsNeeded) * 100)) : 100;

  // Agrupar pontos por tipo no período
  const pointsByReason: Record<string, number> = {};
  events.forEach((e) => {
    if (e.points > 0) {
      const key = REASON_LABELS[e.reason] ?? e.reason;
      pointsByReason[key] = (pointsByReason[key] ?? 0) + e.points;
    }
  });
  const periodPoints = events.reduce((acc, e) => acc + e.points, 0);

  return (
    <AppLayout>
      <PageHeader
        title={isAdmin ? "Desempenho Marketing" : "Meu Desempenho"}
        description={isAdmin ? "Visualize o desempenho dos membros do marketing" : "Acompanhe seus pontos, nível e tarefas entregues"}
        action={
          <div className="flex flex-wrap gap-2 items-center">
            {isAdmin && members.length > 0 && (
              <Select value={selectedUserId ?? ""} onValueChange={setSelectedUserId}>
                <SelectTrigger className="w-[200px]">
                  <Users className="h-4 w-4 mr-2 text-muted-foreground" />
                  <SelectValue placeholder="Selecionar membro" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
              <Button
                key={p}
                size="sm"
                variant={period === p ? "default" : "outline"}
                onClick={() => setPeriod(p)}
              >
                {PERIOD_LABELS[p]}
              </Button>
            ))}
          </div>
        }
      />

      {isAdmin && members.length === 0 && !loading ? (
        <div className="text-center p-12 rounded-xl border bg-card">
          <Users className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
          <p className="font-semibold mb-1">Nenhum membro do marketing encontrado</p>
          <p className="text-sm text-muted-foreground">Adicione usuários com o papel de marketing para visualizar o desempenho.</p>
        </div>
      ) : loading ? (
        <div className="flex items-center justify-center p-16">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Hero card */}
          <div className="rounded-2xl border bg-gradient-to-br from-primary/5 via-card to-accent/5 p-6">
            <div className="flex flex-col md:flex-row items-start md:items-center gap-6">
              {/* Avatar + nível */}
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center text-2xl">
                  {levelInfo.emoji}
                </div>
                <div>
                  <p className={cn("text-lg font-bold", levelInfo.color)}>{levelInfo.label}</p>
                  <p className="text-sm text-muted-foreground">Nível {score?.level ?? 1}</p>
                  {isAdmin && selectedName && (
                    <p className="text-xs text-muted-foreground">{selectedName}</p>
                  )}
                  {score?.streak && score.streak > 0 ? (
                    <div className="flex items-center gap-1 text-warning mt-0.5">
                      <Zap className="h-3.5 w-3.5" />
                      <span className="text-xs font-semibold">{score.streak} dias seguidos</span>
                    </div>
                  ) : null}
                </div>
              </div>

              {/* Separador */}
              <div className="hidden md:block h-16 w-px bg-border" />

              {/* Stats grid */}
              <div className="grid grid-cols-3 gap-4 flex-1">
                <div className="text-center">
                  <p className="text-2xl font-bold text-primary">{currentPts.toLocaleString("pt-BR")}</p>
                  <p className="text-xs text-muted-foreground">Pontos totais</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold">{periodPoints > 0 ? `+${periodPoints}` : "0"}</p>
                  <p className="text-xs text-muted-foreground">No período</p>
                </div>
                <div className="text-center">
                  <p className="text-2xl font-bold">
                    {rankPosition !== null ? `#${rankPosition}` : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {rankTotal > 0 ? `de ${rankTotal} no ranking` : "no ranking"}
                  </p>
                </div>
              </div>
            </div>

            {/* Progresso até próximo nível */}
            {nextLevelData && (
              <div className="mt-5">
                <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
                  <span>{currentLevelData?.label}</span>
                  <span>{ptsInLevel}/{ptsNeeded} pts para {nextLevelData.label}</span>
                </div>
                <Progress value={levelProgress} size="sm" className="h-2" />
              </div>
            )}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            {/* Pontos por categoria */}
            <div className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2 mb-4">
                <BarChart3 className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-sm">Pontos por categoria</h3>
                <Badge variant="outline" className="ml-auto text-xs">{PERIOD_LABELS[period]}</Badge>
              </div>
              {Object.keys(pointsByReason).length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">Nenhum ponto neste período</p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(pointsByReason)
                    .sort(([, a], [, b]) => b - a)
                    .map(([reason, pts]) => {
                      const max = Math.max(...Object.values(pointsByReason));
                      return (
                        <div key={reason}>
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-muted-foreground">{reason}</span>
                            <span className="font-semibold text-primary">+{pts}</span>
                          </div>
                          <Progress value={Math.round((pts / max) * 100)} size="sm" className="h-1.5" />
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            {/* Histórico de eventos */}
            <div className="rounded-xl border bg-card p-5">
              <div className="flex items-center gap-2 mb-4">
                <TrendingUp className="h-4 w-4 text-primary" />
                <h3 className="font-semibold text-sm">Histórico de pontos</h3>
                <Badge variant="outline" className="ml-auto text-xs">{PERIOD_LABELS[period]}</Badge>
              </div>
              {events.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-6">Nenhum evento neste período</p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {events.slice(0, 15).map((ev) => (
                    <div key={ev.id} className="flex items-center justify-between gap-3 py-1.5 border-b last:border-0">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{REASON_LABELS[ev.reason] ?? ev.reason}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(ev.created_at), "dd MMM, HH:mm", { locale: ptBR })}
                        </p>
                      </div>
                      <span className={cn(
                        "text-sm font-bold shrink-0",
                        ev.points > 0 ? "text-success" : "text-destructive"
                      )}>
                        {ev.points > 0 ? `+${ev.points}` : ev.points}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Tarefas entregues */}
          <div className="rounded-xl border bg-card p-5">
            <div className="flex items-center gap-2 mb-4">
              <CheckCircle2 className="h-4 w-4 text-success" />
              <h3 className="font-semibold text-sm">Tarefas entregues</h3>
              <Badge variant="secondary" className="ml-auto">{tasks.length}</Badge>
            </div>
            {tasks.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-6">Nenhuma tarefa concluída ainda</p>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {tasks.map((task) => (
                  <div key={task.id} className="flex items-start gap-3 p-3 rounded-lg border bg-muted/30">
                    <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{task.title}</p>
                      {task.card && (
                        <p className="text-xs text-muted-foreground truncate">📋 {task.card.title}</p>
                      )}
                      {task.completed_at && (
                        <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
                          <Clock className="h-3 w-3" />
                          {format(new Date(task.completed_at), "dd MMM, HH:mm", { locale: ptBR })}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
