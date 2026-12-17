import { useState, useEffect, useCallback } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Trophy, Flame, Star, Target, Loader2, Zap, CheckSquare,
  TrendingUp, Users, Megaphone, BarChart3, CheckCircle2,
  CalendarCheck, PhoneCall, ShieldCheck, Award, History,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  CORRETOR_SEALS, MARKETING_SEALS, SealDefinition, UserSeals, SealGrid,
} from "@/components/gamification/Seals";

// ─── Shared Types ─────────────────────────────────────────────────────────────

const levelVariants: Record<number, "bronze" | "silver" | "gold" | "platinum" | "diamond" | "secondary"> = {
  1: "secondary", 2: "bronze", 3: "silver", 4: "gold", 5: "platinum", 6: "diamond",
};
const levelNames = ["", "Iniciante", "Bronze", "Prata", "Ouro", "Platina", "Diamante"];
const levelThresholds = [0, 0, 250, 800, 2000, 5000, 10000];

const MARKETING_LEVEL_LABELS: Record<number, { label: string; emoji: string }> = {
  1: { label: "Iniciante", emoji: "🥉" },
  2: { label: "Júnior", emoji: "🥈" },
  3: { label: "Pleno", emoji: "🥇" },
  4: { label: "Sênior", emoji: "💎" },
  5: { label: "Expert", emoji: "👑" },
  6: { label: "Master", emoji: "🌟" },
};

// ─── Hook para carregar config de selos ──────────────────────────────────────

async function loadSealConfig(type: "corretor" | "marketing"): Promise<SealDefinition[]> {
  const key = type === "corretor" ? "corretor_seals" : "marketing_seals";
  const defaults = type === "corretor" ? CORRETOR_SEALS : MARKETING_SEALS;
  const { data } = await supabase.from("gamification_settings").select("value").eq("key", key).maybeSingle();
  if (!data?.value || !Array.isArray(data.value)) return defaults;
  // merge saved config with defaults
  const saved = data.value as any[];
  return defaults.map((def) => {
    const s = saved.find((x) => x.id === def.id);
    return s ? { ...def, enabled: s.enabled, threshold: s.threshold ?? def.threshold } : def;
  });
}

// ─── Compute who gets each seal (corretores) ──────────────────────────────────

interface AgentScore {
  user_id: string;
  total_points: number;
  level: number;
  streak: number;
  name: string;
  avatar_url: string | null;
  task_count: number;
  task_done: number;
  presence: string;
  visits_month: number;
  followups_month: number;
  objections_month: number;
  wins_month: number;
  avg_task_hours: number;
}

function computeCorretorSeals(agents: AgentScore[], seals: SealDefinition[]): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  agents.forEach((a) => { result[a.user_id] = []; });

  seals.forEach((seal) => {
    if (!seal.enabled) return;

    let winners: string[] = [];

    switch (seal.id) {
      case "top_visits":
        if (agents.length > 0) {
          const max = Math.max(...agents.map((a) => a.visits_month));
          if (max >= seal.threshold) winners = agents.filter((a) => a.visits_month === max && a.visits_month > 0).map((a) => a.user_id);
        }
        break;
      case "speed_demon":
        if (agents.length > 0) {
          const max = Math.max(...agents.map((a) => a.task_done));
          if (max >= seal.threshold) winners = agents.filter((a) => a.task_done === max && a.task_done > 0).map((a) => a.user_id);
        }
        break;
      case "followup_king":
        if (agents.length > 0) {
          const max = Math.max(...agents.map((a) => a.followups_month));
          if (max >= seal.threshold) winners = agents.filter((a) => a.followups_month === max && a.followups_month > 0).map((a) => a.user_id);
        }
        break;
      case "closer":
        if (agents.length > 0) {
          const max = Math.max(...agents.map((a) => a.wins_month));
          if (max >= seal.threshold) winners = agents.filter((a) => a.wins_month === max && a.wins_month > 0).map((a) => a.user_id);
        }
        break;
      case "objection_breaker":
        if (agents.length > 0) {
          const max = Math.max(...agents.map((a) => a.objections_month));
          if (max >= seal.threshold) winners = agents.filter((a) => a.objections_month === max && a.objections_month > 0).map((a) => a.user_id);
        }
        break;
      case "streak_master":
        winners = agents.filter((a) => a.streak >= seal.threshold).map((a) => a.user_id);
        break;
    }
    winners.forEach((uid) => { if (result[uid]) result[uid].push(seal.id); });
  });

  return result;
}

function computeMarketingSeals(
  members: MarketingMember[],
  seals: SealDefinition[]
): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  members.forEach((m) => { result[m.user_id] = []; });

  seals.forEach((seal) => {
    if (!seal.enabled) return;
    let winners: string[] = [];

    switch (seal.id) {
      case "mkt_publisher":
        if (members.length > 0) {
          const max = Math.max(...members.map((m) => m.cards_published));
          if (max >= seal.threshold) winners = members.filter((m) => m.cards_published === max && m.cards_published > 0).map((m) => m.user_id);
        }
        break;
      case "mkt_task_master":
        if (members.length > 0) {
          const max = Math.max(...members.map((m) => m.tasks_done));
          if (max >= seal.threshold) winners = members.filter((m) => m.tasks_done === max && m.tasks_done > 0).map((m) => m.user_id);
        }
        break;
      case "mkt_speed":
        if (members.length > 0) {
          const max = Math.max(...members.map((m) => m.total_points));
          if (max >= seal.threshold) winners = members.filter((m) => m.total_points === max && m.total_points > 0).map((m) => m.user_id);
        }
        break;
      case "mkt_streak":
        winners = members.filter((m) => m.streak >= seal.threshold).map((m) => m.user_id);
        break;
    }
    winners.forEach((uid) => { if (result[uid]) result[uid].push(seal.id); });
  });

  return result;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Gamification() {
  const { role, loading, user } = useAuth();

  // Aguarda auth carregar para evitar flash do layout errado
  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  // Corretor → vê sua própria view + ranking do mês
  if (role === "corretor") {
    return (
      <AppLayout>
        <PageHeader title="Minha Gamificação" description="Acompanhe seu progresso, pontuação e conquistas" />
        <Tabs defaultValue="minha" className="space-y-6">
          <TabsList>
            <TabsTrigger value="minha" className="gap-2">
              <Star className="h-4 w-4" /> Meu Progresso
            </TabsTrigger>
            <TabsTrigger value="ranking" className="gap-2">
              <Trophy className="h-4 w-4" /> Ranking do Mês
            </TabsTrigger>
          </TabsList>
          <TabsContent value="minha">
            <CorretorSelfView userId={user?.id ?? null} />
          </TabsContent>
          <TabsContent value="ranking">
            <MonthlyRanking currentUserId={user?.id ?? null} />
          </TabsContent>
        </Tabs>
      </AppLayout>
    );
  }

  // Marketing simples (não marketing_lead) → só vê sua própria view de marketing
  if (role === "marketing") {
    return (
      <AppLayout>
        <MarketingMemberSelfView userId={user?.id ?? null} />
      </AppLayout>
    );
  }

  // Admin e marketing_lead → veem ranking completo com tabs
  return (
    <AppLayout>
      <PageHeader
        title="Gamificação"
        description="Dashboard de performance e pontuação da equipe"
      />
      <Tabs defaultValue="corretores" className="space-y-6">
        <TabsList>
          <TabsTrigger value="corretores" className="gap-2">
            <Users className="h-4 w-4" /> Corretores
          </TabsTrigger>
          <TabsTrigger value="ranking_mes" className="gap-2">
            <Trophy className="h-4 w-4" /> Ranking do Mês
          </TabsTrigger>
          <TabsTrigger value="marketing" className="gap-2">
            <Megaphone className="h-4 w-4" /> Marketing
          </TabsTrigger>
        </TabsList>
        <TabsContent value="corretores"><CorretoresDashboard /></TabsContent>
        <TabsContent value="ranking_mes"><MonthlyRanking currentUserId={null} /></TabsContent>
        <TabsContent value="marketing"><MarketingDashboard /></TabsContent>
      </Tabs>
    </AppLayout>
  );
}

// ─── Monthly Ranking ──────────────────────────────────────────────────────────

interface MonthlyScore {
  user_id: string;
  name: string;
  avatar_url: string | null;
  points_month: number;
  tasks_done: number;
  level: number;
  visits: number;
  followups: number;
  objections: number;
  wins: number;
  first_messages: number;
  proposals: number;
}

const CATEGORY_RANKINGS = [
  { key: "visits" as const, label: "Rei das Visitas", emoji: "📅", icon: CalendarCheck, color: "text-warning", bg: "bg-warning/10", desc: "Mais visitas agendadas" },
  { key: "followups" as const, label: "Rei do Follow-up", emoji: "📞", icon: PhoneCall, color: "text-success", bg: "bg-success/10", desc: "Mais follow-ups realizados" },
  { key: "objections" as const, label: "Quebra Objeções", emoji: "🛡️", icon: ShieldCheck, color: "text-primary", bg: "bg-primary/10", desc: "Mais objeções registradas" },
  { key: "first_messages" as const, label: "Primeiro Contato", emoji: "⚡", icon: Zap, color: "text-accent", bg: "bg-accent/10", desc: "Mais 1ª mensagens enviadas" },
  { key: "proposals" as const, label: "Propostas Enviadas", emoji: "📋", icon: Target, color: "text-violet-500", bg: "bg-violet-500/10", desc: "Mais propostas enviadas" },
  { key: "wins" as const, label: "Fechador", emoji: "🏆", icon: Award, color: "text-yellow-600", bg: "bg-yellow-500/10", desc: "Mais leads ganhos" },
];

type RankingPeriod = "month" | "quarter" | "semester" | "year" | "history";

function getDateRange(period: RankingPeriod, historyMonth?: string): { start: string; end: string; label: string } {
  const now = new Date();

  switch (period) {
    case "month": {
      const start = new Date(now.getFullYear(), now.getMonth(), 1);
      const end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
      return { start: start.toISOString(), end: end.toISOString(), label: now.toLocaleString("pt-BR", { month: "long", year: "numeric" }) };
    }
    case "quarter": {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      const start = new Date(now.getFullYear(), qMonth, 1);
      const end = new Date(now.getFullYear(), qMonth + 3, 0, 23, 59, 59);
      const q = Math.floor(qMonth / 3) + 1;
      return { start: start.toISOString(), end: end.toISOString(), label: `${q}º Trimestre ${now.getFullYear()}` };
    }
    case "semester": {
      const sMonth = now.getMonth() < 6 ? 0 : 6;
      const start = new Date(now.getFullYear(), sMonth, 1);
      const end = new Date(now.getFullYear(), sMonth + 6, 0, 23, 59, 59);
      return { start: start.toISOString(), end: end.toISOString(), label: `${sMonth === 0 ? "1º" : "2º"} Semestre ${now.getFullYear()}` };
    }
    case "year": {
      const start = new Date(now.getFullYear(), 0, 1);
      const end = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
      return { start: start.toISOString(), end: end.toISOString(), label: `Ano ${now.getFullYear()}` };
    }
    case "history": {
      if (historyMonth) {
        const [y, m] = historyMonth.split("-").map(Number);
        const start = new Date(y, m - 1, 1);
        const end = new Date(y, m, 0, 23, 59, 59);
        return { start: start.toISOString(), end: end.toISOString(), label: start.toLocaleString("pt-BR", { month: "long", year: "numeric" }) };
      }
      return getDateRange("month");
    }
    default:
      return getDateRange("month");
  }
}

function getAvailableMonths(): { value: string; label: string }[] {
  const months: { value: string; label: string }[] = [];
  const now = new Date();
  for (let i = 1; i <= 12; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleString("pt-BR", { month: "long", year: "numeric" }),
    });
  }
  return months;
}

const PERIOD_OPTIONS: { value: RankingPeriod; label: string }[] = [
  { value: "month", label: "Este Mês" },
  { value: "quarter", label: "Trimestre" },
  { value: "semester", label: "Semestre" },
  { value: "year", label: "Ano" },
  { value: "history", label: "Histórico" },
];

function MonthlyRanking({ currentUserId }: { currentUserId: string | null }) {
  const [ranking, setRanking] = useState<MonthlyScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<RankingPeriod>("month");
  const [historyMonth, setHistoryMonth] = useState<string>("");
  const [periodLabel, setPeriodLabel] = useState("");
  const availableMonths = getAvailableMonths();

  const fetchRanking = useCallback(async () => {
    setLoading(true);
    try {
      // For history mode, try snapshots first
      if (period === "history" && historyMonth) {
        const [y, m] = historyMonth.split("-").map(Number);
        const { data: snapshots } = await supabase
          .from("ranking_snapshots")
          .select("*")
          .eq("period_year", y)
          .eq("period_month", m)
          .order("rank_position", { ascending: true });

        if (snapshots && snapshots.length > 0) {
          // Get profiles for snapshot data
          const userIds = snapshots.map((s: any) => s.user_id);
          const { data: profiles } = await supabase.from("profiles").select("id, name, avatar_url").in("id", userIds);
          const profileMap: Record<string, any> = {};
          (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p; });

          const result: MonthlyScore[] = snapshots.map((s: any) => ({
            user_id: s.user_id,
            name: profileMap[s.user_id]?.name ?? "Corretor",
            avatar_url: profileMap[s.user_id]?.avatar_url ?? null,
            points_month: s.total_points,
            tasks_done: s.tasks_done,
            level: s.level,
            visits: s.visits,
            followups: s.followups,
            objections: s.objections,
            first_messages: s.first_messages,
            proposals: s.proposals,
            wins: s.wins,
          }));

          const d = new Date(y, m - 1, 1);
          setPeriodLabel(d.toLocaleString("pt-BR", { month: "long", year: "numeric" }));
          setRanking(result);
          setLoading(false);
          return;
        }
        // Fall through to live query if no snapshots
      }

      const range = getDateRange(period, historyMonth);
      setPeriodLabel(range.label);

      const [rolesRes, eventsRes, scoresRes, tasksRes, winsRes] = await Promise.all([
        supabase.from("user_roles").select("user_id").eq("role", "corretor"),
        supabase.from("score_events").select("user_id, points").gte("created_at", range.start).lte("created_at", range.end),
        supabase.from("agent_scores").select("user_id, level, profiles!agent_scores_user_id_fkey(name, avatar_url)"),
        supabase.from("lead_tasks").select("user_id, task_type").eq("status", "done").gte("completed_at", range.start).lte("completed_at", range.end),
        supabase.from("leads").select("assigned_to").eq("status", "won").gte("updated_at", range.start).lte("updated_at", range.end),
      ]);

      const corretorIds = new Set((rolesRes.data ?? []).map((r: any) => r.user_id));

      const pointsMap: Record<string, number> = {};
      (eventsRes.data ?? []).forEach((e: any) => {
        pointsMap[e.user_id] = (pointsMap[e.user_id] ?? 0) + (e.points ?? 0);
      });

      const tasksByUser: Record<string, { total: number; visits: number; followups: number; objections: number; first_messages: number; proposals: number }> = {};
      (tasksRes.data ?? []).forEach((t: any) => {
        if (!tasksByUser[t.user_id]) tasksByUser[t.user_id] = { total: 0, visits: 0, followups: 0, objections: 0, first_messages: 0, proposals: 0 };
        tasksByUser[t.user_id].total++;
        if (t.task_type === "VISIT_SCHEDULED") tasksByUser[t.user_id].visits++;
        if (t.task_type === "FOLLOWUP_DONE") tasksByUser[t.user_id].followups++;
        if (t.task_type === "OBJECTION_LOGGED") tasksByUser[t.user_id].objections++;
        if (t.task_type === "FIRST_MESSAGE_SENT") tasksByUser[t.user_id].first_messages++;
        if (t.task_type === "PROPOSAL_SENT") tasksByUser[t.user_id].proposals++;
      });

      const winsMap: Record<string, number> = {};
      (winsRes.data ?? []).forEach((l: any) => {
        if (l.assigned_to) winsMap[l.assigned_to] = (winsMap[l.assigned_to] ?? 0) + 1;
      });

      const scoresMap: Record<string, any> = {};
      (scoresRes.data ?? []).forEach((s: any) => { scoresMap[s.user_id] = s; });

      const missingIds = [...corretorIds].filter((id) => !scoresMap[id]);
      let extraProfiles: any[] = [];
      if (missingIds.length > 0) {
        const { data } = await supabase.from("profiles").select("id, name, avatar_url").in("id", missingIds);
        extraProfiles = data ?? [];
      }

      const allScores = [
        ...(scoresRes.data ?? []).filter((s: any) => corretorIds.has(s.user_id)),
        ...extraProfiles.map((p) => ({ user_id: p.id, level: 1, profiles: { name: p.name, avatar_url: p.avatar_url } })),
      ];

      const profile = (s: any) => Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;

      const result: MonthlyScore[] = allScores
        .map((s: any) => ({
          user_id: s.user_id,
          name: profile(s)?.name ?? "Corretor",
          avatar_url: profile(s)?.avatar_url ?? null,
          points_month: pointsMap[s.user_id] ?? 0,
          tasks_done: tasksByUser[s.user_id]?.total ?? 0,
          level: s.level ?? 1,
          visits: tasksByUser[s.user_id]?.visits ?? 0,
          followups: tasksByUser[s.user_id]?.followups ?? 0,
          objections: tasksByUser[s.user_id]?.objections ?? 0,
          first_messages: tasksByUser[s.user_id]?.first_messages ?? 0,
          proposals: tasksByUser[s.user_id]?.proposals ?? 0,
          wins: winsMap[s.user_id] ?? 0,
        }))
        .sort((a, b) => b.points_month - a.points_month || a.name.localeCompare(b.name));

      setRanking(result);
    } finally {
      setLoading(false);
    }
  }, [period, historyMonth]);

  useEffect(() => { fetchRanking(); }, [fetchRanking]);

  const medalColors = [
    "from-yellow-400 to-yellow-600 text-white",
    "from-slate-400 to-slate-600 text-white",
    "from-amber-600 to-amber-800 text-white",
  ];
  const medalEmojis = ["🥇", "🥈", "🥉"];

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  // Build category leaders
  const categoryLeaders = CATEGORY_RANKINGS.map((cat) => {
    const sorted = [...ranking].sort((a, b) => (b[cat.key] ?? 0) - (a[cat.key] ?? 0));
    const top3 = sorted.filter((a) => (a[cat.key] ?? 0) > 0).slice(0, 3);
    return { ...cat, top3 };
  }).filter((cat) => cat.top3.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Trophy className="h-5 w-5 text-warning" />
            Ranking {period === "history" ? "Histórico" : "do Período"}
          </h3>
          <p className="text-sm text-muted-foreground capitalize">{periodLabel}</p>
        </div>

        {/* Period filters */}
        <div className="flex items-center gap-2 flex-wrap">
          {PERIOD_OPTIONS.map((opt) => (
            <Button
              key={opt.value}
              variant={period === opt.value ? "default" : "outline"}
              size="sm"
              onClick={() => {
                setPeriod(opt.value);
                if (opt.value === "history" && !historyMonth && availableMonths.length > 0) {
                  setHistoryMonth(availableMonths[0].value);
                }
              }}
              className="text-xs"
            >
              {opt.value === "history" && <History className="h-3.5 w-3.5 mr-1" />}
              {opt.label}
            </Button>
          ))}
          {period === "history" && (
            <Select value={historyMonth} onValueChange={setHistoryMonth}>
              <SelectTrigger className="w-[180px] h-8 text-xs">
                <SelectValue placeholder="Selecione o mês" />
              </SelectTrigger>
              <SelectContent>
                {availableMonths.map((m) => (
                  <SelectItem key={m.value} value={m.value} className="text-xs capitalize">
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
      </div>

      {/* Category mini-rankings */}
      {categoryLeaders.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {categoryLeaders.map((cat) => {
            const Icon = cat.icon;
            return (
              <div key={cat.key} className="rounded-xl border bg-card p-4 hover:shadow-md transition-shadow">
                <div className="flex items-center gap-2 mb-3">
                  <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0", cat.bg)}>
                    <Icon className={cn("h-4 w-4", cat.color)} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{cat.emoji} {cat.label}</p>
                    <p className="text-xs text-muted-foreground">{cat.desc}</p>
                  </div>
                </div>
                <div className="space-y-2">
                  {cat.top3.map((agent, i) => {
                    const isMe = agent.user_id === currentUserId;
                    return (
                      <div
                        key={agent.user_id}
                        className={cn(
                          "flex items-center gap-2 py-1.5 px-2 rounded-lg",
                          isMe && "bg-primary/10",
                          i === 0 && !isMe && "bg-warning/5"
                        )}
                      >
                        <span className="text-sm font-bold w-5 shrink-0 text-center">
                          {i === 0 ? "👑" : i + 1}
                        </span>
                        {agent.avatar_url ? (
                          <img src={agent.avatar_url} alt="" className="w-6 h-6 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center text-[10px] font-bold shrink-0">
                            {agent.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <span className={cn("text-xs truncate flex-1", isMe && "font-semibold")}>
                          {agent.name.split(" ").slice(0, 2).join(" ")}
                          {isMe && <span className="ml-1 text-primary">(você)</span>}
                        </span>
                        <span className={cn("text-sm font-bold shrink-0", i === 0 ? cat.color : "text-foreground")}>
                          {agent[cat.key]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Main points ranking */}
      {ranking.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <div className="text-4xl mb-3">🏆</div>
          <p className="font-medium">Nenhuma pontuação neste período</p>
          <p className="text-sm text-muted-foreground mt-1">Complete tarefas para aparecer no ranking!</p>
        </div>
      ) : (
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-muted-foreground flex items-center gap-2">
            <Star className="h-4 w-4" /> Ranking Geral por Pontos
          </h4>
          {ranking.map((agent, idx) => {
            const isMe = agent.user_id === currentUserId;
            const isMedal = idx < 3;
            const levelName = levelNames[agent.level] ?? `Nível ${agent.level}`;
            const badgeVariant = levelVariants[agent.level] ?? "secondary";

            return (
              <div
                key={agent.user_id}
                className={cn(
                  "rounded-xl border p-4 flex items-center gap-4 transition-all",
                  isMe && "border-primary/40 bg-primary/5 ring-1 ring-primary/20",
                  !isMe && idx === 0 && "border-warning/30 bg-warning/5",
                  !isMe && "bg-card hover:bg-muted/30"
                )}
              >
                <div className={cn(
                  "w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold shrink-0",
                  isMedal
                    ? `bg-gradient-to-br ${medalColors[idx]}`
                    : "bg-muted text-muted-foreground"
                )}>
                  {isMedal ? medalEmojis[idx] : idx + 1}
                </div>

                {agent.avatar_url ? (
                  <img src={agent.avatar_url} alt={agent.name} className="w-10 h-10 rounded-full object-cover shrink-0" />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center font-bold text-sm shrink-0">
                    {agent.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                  </div>
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-sm truncate">{agent.name}</p>
                    {isMe && (
                      <span className="text-xs bg-primary text-primary-foreground px-1.5 py-0.5 rounded-full font-semibold">
                        Você
                      </span>
                    )}
                    <Badge variant={badgeVariant} className="text-xs">{levelName}</Badge>
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap text-xs text-muted-foreground">
                    <span>{agent.tasks_done} tarefas</span>
                    {agent.visits > 0 && <span>· {agent.visits} visitas</span>}
                    {agent.followups > 0 && <span>· {agent.followups} follow-ups</span>}
                    {agent.objections > 0 && <span>· {agent.objections} objeções</span>}
                    {agent.wins > 0 && <span>· {agent.wins} ganhos</span>}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <p className={cn(
                    "text-xl font-bold",
                    idx === 0 ? "text-warning" : idx === 1 ? "text-muted-foreground" : idx === 2 ? "text-accent" : "text-primary"
                  )}>
                    {agent.points_month.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-xs text-muted-foreground">pts</p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Corretor Self View ───────────────────────────────────────────────────────

function CorretorSelfView({ userId }: { userId: string | null }) {
  const [score, setScore] = useState<any>(null);
  const [recentEvents, setRecentEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [mySeals, setMySeals] = useState<string[]>([]);
  const [sealDefs, setSealDefs] = useState<SealDefinition[]>(CORRETOR_SEALS);

  useEffect(() => {
    if (userId) fetchMyData();
  }, [userId]);

  async function fetchMyData() {
    if (!userId) return;
    setLoading(true);
    try {
      const [scoreRes, tasksRes, eventsRes, sealsConfig] = await Promise.all([
        supabase.from("agent_scores").select("user_id, total_points, level, streak, profiles!agent_scores_user_id_fkey(name)").eq("user_id", userId).maybeSingle(),
        supabase.from("lead_tasks").select("status, task_type, created_at").eq("user_id", userId).neq("status", "cancelled"),
        supabase.from("score_events").select("reason, points, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(10),
        loadSealConfig("corretor"),
      ]);

      const s = scoreRes.data as any;
      const tasks = (tasksRes.data ?? []) as any[];
      const done = tasks.filter((t) => t.status === "done").length;
      const visits = tasks.filter((t) => t.task_type === "VISIT_SCHEDULED" && t.status === "done").length;
      const followups = tasks.filter((t) => t.task_type === "FOLLOWUP_DONE" && t.status === "done").length;
      const objections = tasks.filter((t) => t.task_type === "OBJECTION_LOGGED" && t.status === "done").length;

      setSealDefs(sealsConfig);

      // compute seals just for this user compared to themselves
      const fakeAgent: AgentScore = {
        user_id: userId,
        total_points: s?.total_points ?? 0,
        level: s?.level ?? 1,
        streak: s?.streak ?? 0,
        name: "",
        avatar_url: null,
        task_count: tasks.length,
        task_done: done,
        presence: "online",
        visits_month: visits,
        followups_month: followups,
        objections_month: objections,
        wins_month: 0,
        avg_task_hours: 0,
      };

      const computed = computeCorretorSeals([fakeAgent], sealsConfig);
      setMySeals(computed[userId] ?? []);

      setScore(s ? {
        ...s,
        profile: Array.isArray(s.profiles) ? s.profiles[0] : s.profiles,
        task_count: tasks.length,
        task_done: done,
      } : null);
      setRecentEvents((eventsRes.data ?? []) as any[]);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  const REASON_LABELS: Record<string, string> = {
    FIRST_MESSAGE_SENT: "1ª Mensagem Enviada",
    FOLLOWUP_SCHEDULED: "Follow-up Agendado",
    OBJECTION_LOGGED: "Objeção Registrada",
    VISIT_SCHEDULED: "Visita Agendada",
    FOLLOWUP_DONE: "Follow-up Realizado",
  };

  const level = score?.level ?? 1;
  const pts = score?.total_points ?? 0;
  const streak = score?.streak ?? 0;
  const taskCount = score?.task_count ?? 0;
  const taskDone = score?.task_done ?? 0;
  const badgeVariant = levelVariants[level] ?? "secondary";
  const levelName = levelNames[level] ?? `Nível ${level}`;
  const nextLevelPts = levelThresholds[level + 1] ?? null;
  const prevLevelPts = levelThresholds[level] ?? 0;
  const progressToNext = nextLevelPts
    ? Math.round(((pts - prevLevelPts) / (nextLevelPts - prevLevelPts)) * 100)
    : 100;

  return (
    <>
      <PageHeader title="Minha Gamificação" description="Acompanhe seu progresso, pontuação e conquistas" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl bg-gradient-to-br from-primary/10 via-accent/5 to-primary/5 border border-primary/20 p-6">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-primary/30 to-accent/30 flex items-center justify-center text-2xl font-bold text-primary shrink-0">
                {(score?.profile?.name ?? "?").split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <h2 className="text-lg font-bold">{score?.profile?.name ?? "Corretor"}</h2>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <Badge variant={badgeVariant}>{levelName}</Badge>
                  {streak > 0 && (
                    <span className="flex items-center gap-1 text-sm text-warning font-medium">
                      <Flame className="h-4 w-4" />{streak} dias seguidos
                    </span>
                  )}
                </div>
                {/* Selos */}
                {mySeals.length > 0 && (
                  <div className="mt-2">
                    <UserSeals userSeals={mySeals} allSeals={sealDefs} size="md" max={6} />
                  </div>
                )}
                <div className="flex items-center gap-2 mt-3">
                  <Star className="h-5 w-5 text-accent" />
                  <span className="text-2xl font-bold text-accent">{pts.toLocaleString("pt-BR")}</span>
                  <span className="text-sm text-muted-foreground">pontos totais</span>
                </div>
              </div>
            </div>
            {nextLevelPts && (
              <div className="mt-5">
                <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
                  <span>{levelName}</span><span>{levelNames[level + 1]}</span>
                </div>
                <Progress value={progressToNext} variant="success" size="lg" animated />
                <p className="text-xs text-muted-foreground mt-1.5 text-right">
                  {(nextLevelPts - pts).toLocaleString("pt-BR")} pts para o próximo nível
                </p>
              </div>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              { icon: <Trophy className="h-5 w-5 text-primary" />, label: "Nível Atual", value: level, bg: "bg-primary/10" },
              { icon: <Target className="h-5 w-5 text-success" />, label: "Tarefas Concluídas", value: `${taskDone}/${taskCount}`, bg: "bg-success/10" },
              { icon: <Flame className="h-5 w-5 text-warning" />, label: "Sequência", value: `${streak} dias`, bg: "bg-warning/10" },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4 flex items-center gap-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", kpi.bg)}>{kpi.icon}</div>
                <div>
                  <p className="text-xs text-muted-foreground">{kpi.label}</p>
                  <p className="text-xl font-bold">{kpi.value}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border bg-card p-4">
            <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-primary" /> Últimos Pontos Ganhos
            </h4>
            {recentEvents.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">Complete tarefas para ganhar pontos!</p>
            ) : (
              <div className="space-y-2">
                {recentEvents.map((ev, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5 border-b last:border-0">
                    <span className="text-xs text-muted-foreground truncate">{REASON_LABELS[ev.reason] ?? ev.reason}</span>
                    <span className="text-xs text-success font-bold shrink-0 ml-2">+{ev.points} pts</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Selos disponíveis */}
          <div className="rounded-xl border bg-card p-4">
            <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
              🏅 Meus Selos
              <span className="text-xs font-normal text-muted-foreground">(clique para ver como conquistar)</span>
            </h4>
            <SealGrid userSeals={mySeals} allSeals={sealDefs} />
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Corretores Dashboard ─────────────────────────────────────────────────────

function CorretoresDashboard() {
  const [agents, setAgents] = useState<AgentScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({ totalLeads: 0, tasksCompleted: 0, avgPts: 0, online: 0 });
  const [sealDefs, setSealDefs] = useState<SealDefinition[]>(CORRETOR_SEALS);
  const [agentSeals, setAgentSeals] = useState<Record<string, string[]>>({});

  useEffect(() => { fetchData(); }, []);

  async function fetchData() {
    setLoading(true);
    try {
      const [scoresRes, leadsRes, tasksRes, sealsConfig, presenceRes] = await Promise.all([
        supabase.from("agent_scores").select("user_id, total_points, level, streak, profiles!agent_scores_user_id_fkey(name, avatar_url)").order("total_points", { ascending: false }),
        supabase.from("leads").select("id, assigned_to, status").not("assigned_to", "is", null),
        supabase.from("lead_tasks").select("user_id, status, task_type").neq("status", "cancelled"),
        loadSealConfig("corretor"),
        supabase.from("corretor_presence").select("user_id, status, updated_at"),
      ]);

      const scores = (scoresRes.data ?? []) as any[];

      // Build presence map — consider online if updated_at < 5 min ago
      const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const presenceMap: Record<string, string> = {};
      (presenceRes.data ?? []).forEach((p: any) => {
        presenceMap[p.user_id] = (p.status === "online" && p.updated_at >= fiveMinAgo) ? "online" : "offline";
      });

      const tasksByAgent: Record<string, { total: number; done: number; visits: number; followups: number; objections: number }> = {};
      (tasksRes.data ?? []).forEach((t: any) => {
        if (!tasksByAgent[t.user_id]) tasksByAgent[t.user_id] = { total: 0, done: 0, visits: 0, followups: 0, objections: 0 };
        tasksByAgent[t.user_id].total++;
        if (t.status === "done") {
          tasksByAgent[t.user_id].done++;
          if (t.task_type === "VISIT_SCHEDULED") tasksByAgent[t.user_id].visits++;
          if (t.task_type === "FOLLOWUP_DONE") tasksByAgent[t.user_id].followups++;
          if (t.task_type === "OBJECTION_LOGGED") tasksByAgent[t.user_id].objections++;
        }
      });

      const winsByAgent: Record<string, number> = {};
      (leadsRes.data ?? []).filter((l: any) => l.status === "won").forEach((l: any) => {
        if (l.assigned_to) winsByAgent[l.assigned_to] = (winsByAgent[l.assigned_to] ?? 0) + 1;
      });

      const profile = (s: any) => Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
      const result: AgentScore[] = scores.map((s: any) => ({
        user_id: s.user_id,
        total_points: s.total_points,
        level: s.level,
        streak: s.streak,
        name: profile(s)?.name ?? "Corretor",
        avatar_url: profile(s)?.avatar_url ?? null,
        task_count: tasksByAgent[s.user_id]?.total ?? 0,
        task_done: tasksByAgent[s.user_id]?.done ?? 0,
        presence: presenceMap[s.user_id] ?? "offline",
        visits_month: tasksByAgent[s.user_id]?.visits ?? 0,
        followups_month: tasksByAgent[s.user_id]?.followups ?? 0,
        objections_month: tasksByAgent[s.user_id]?.objections ?? 0,
        wins_month: winsByAgent[s.user_id] ?? 0,
        avg_task_hours: 0,
      }));

      const seals = computeCorretorSeals(result, sealsConfig);

      setAgents(result);
      setSealDefs(sealsConfig);
      setAgentSeals(seals);
      setKpis({
        totalLeads: leadsRes.data?.length ?? 0,
        tasksCompleted: (tasksRes.data ?? []).filter((t: any) => t.status === "done").length,
        avgPts: result.length > 0 ? Math.round(result.reduce((a, b) => a + b.total_points, 0) / result.length) : 0,
        online: result.filter((a) => a.presence === "online").length,
      });
    } catch (e: any) {
      toast.error("Erro ao carregar: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  const presenceColors: Record<string, string> = { online: "bg-success", busy: "bg-warning", offline: "bg-muted-foreground" };
  const presenceLabels: Record<string, string> = { online: "Online", busy: "Ocupado", offline: "Offline" };

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: <Users className="h-5 w-5 text-success" />, label: "Corretores Online", value: kpis.online, bg: "bg-success/10" },
          { icon: <Target className="h-5 w-5 text-primary" />, label: "Leads Atribuídos", value: kpis.totalLeads, bg: "bg-primary/10" },
          { icon: <CheckCircle2 className="h-5 w-5 text-accent" />, label: "Tarefas Concluídas", value: kpis.tasksCompleted, bg: "bg-accent/10" },
          { icon: <Star className="h-5 w-5 text-warning" />, label: "Média de Pontos", value: kpis.avgPts.toLocaleString("pt-BR"), bg: "bg-warning/10" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border bg-card p-5 flex items-center gap-4">
            <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", kpi.bg)}>{kpi.icon}</div>
            <div>
              <p className="text-2xl font-bold">{kpi.value}</p>
              <p className="text-sm text-muted-foreground">{kpi.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Legend de selos */}
      <div className="rounded-xl border bg-card p-4">
        <p className="text-sm font-medium mb-1 flex items-center gap-2">🏅 Selos do Mês</p>
        <p className="text-xs text-muted-foreground mb-3">Passe o mouse ou clique em um selo para ver como conquistar</p>
        <SealGrid userSeals={[]} allSeals={sealDefs} />
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-5 border-b">
          <h3 className="font-semibold flex items-center gap-2"><Trophy className="h-4 w-4 text-primary" /> Ranking de Corretores</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Ordenado por pontuação total acumulada</p>
        </div>
        {agents.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Nenhum corretor com pontuação ainda.</div>
        ) : (
          <div className="divide-y">
            {agents.map((agent, idx) => {
              const taskProgress = agent.task_count > 0 ? Math.round((agent.task_done / agent.task_count) * 100) : 0;
              const badgeVariant = levelVariants[agent.level] ?? "secondary";
              const levelName = levelNames[agent.level] ?? `Nível ${agent.level}`;
              const seals = agentSeals[agent.user_id] ?? [];

              return (
                <div key={agent.user_id} className={cn("flex items-center gap-4 p-4", idx === 0 && "bg-warning/5")}>
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0",
                    idx === 0 ? "bg-warning/20 text-warning" : idx === 1 ? "bg-muted text-muted-foreground" : idx === 2 ? "bg-accent/20 text-accent" : "bg-muted/50 text-muted-foreground"
                  )}>
                    {idx < 3 ? <Trophy className="h-3.5 w-3.5" /> : idx + 1}
                  </div>

                  <div className="relative shrink-0">
                    {agent.avatar_url ? (
                      <img src={agent.avatar_url} alt={agent.name} className="w-10 h-10 rounded-full object-cover" />
                    ) : (
                      <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center font-bold text-sm">
                        {agent.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <span className={cn("absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-card", presenceColors[agent.presence] ?? "bg-muted")} />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1 flex-wrap">
                      <p className="font-semibold text-sm truncate">{agent.name}</p>
                      <Badge variant={badgeVariant} className="text-xs shrink-0">{levelName}</Badge>
                      {agent.streak > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-warning shrink-0">
                          <Flame className="h-3 w-3" />{agent.streak}
                        </span>
                      )}
                      {/* Selos animados */}
                      <UserSeals userSeals={seals} allSeals={sealDefs} size="sm" max={4} />
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1">
                        <Progress value={taskProgress} variant={taskProgress >= 80 ? "success" : "warning"} size="sm" className="h-1.5" />
                      </div>
                      <span className="text-xs text-muted-foreground shrink-0">{agent.task_done}/{agent.task_count}</span>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-primary">{agent.total_points.toLocaleString("pt-BR")}</p>
                    <p className="text-xs text-muted-foreground">{presenceLabels[agent.presence] ?? "Offline"}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Marketing Member Self View ───────────────────────────────────────────────

function MarketingMemberSelfView({ userId }: { userId: string | null }) {
  const [score, setScore] = useState<any>(null);
  const [recentEvents, setRecentEvents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [mySeals, setMySeals] = useState<string[]>([]);
  const [sealDefs, setSealDefs] = useState<SealDefinition[]>(MARKETING_SEALS);

  useEffect(() => { if (userId) fetchMyData(); }, [userId]);

  async function fetchMyData() {
    if (!userId) return;
    setLoading(true);
    try {
      const [scoreRes, tasksRes, cardsRes, eventsRes, sealsConfig] = await Promise.all([
        supabase.from("marketing_scores").select("user_id, total_points, level, streak").eq("user_id", userId).maybeSingle(),
        supabase.from("marketing_tasks").select("id, status").eq("assignee_id", userId),
        supabase.from("marketing_cards").select("id, status").eq("assignee_id", userId),
        supabase.from("marketing_score_events").select("reason, points, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(10),
        loadSealConfig("marketing"),
      ]);
      const s = scoreRes.data as any;
      const tasks = (tasksRes.data ?? []) as any[];
      const cards = (cardsRes.data ?? []) as any[];
      const tasksDone = tasks.filter((t) => t.status === "done").length;
      const cardsPublished = cards.filter((c) => c.status === "PUBLISHED").length;
      setSealDefs(sealsConfig);
      const fakeMember: MarketingMember = {
        user_id: userId, name: "",
        total_points: s?.total_points ?? 0,
        level: s?.level ?? 1, streak: s?.streak ?? 0,
        tasks_done: tasksDone, cards_published: cardsPublished,
      };
      const computed = computeMarketingSeals([fakeMember], sealsConfig);
      setMySeals(computed[userId] ?? []);
      setScore({ ...s, tasks_done: tasksDone, cards_published: cardsPublished, tasks_total: tasks.length });
      setRecentEvents((eventsRes.data ?? []) as any[]);
    } finally { setLoading(false); }
  }

  if (loading) return (
    <AppLayout><div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div></AppLayout>
  );

  const REASON_LABELS: Record<string, string> = {
    ON_TIME_PUBLISH: "Publicado no Prazo 🎯", LATE_PUBLISH: "Publicado com Atraso ⚠️",
    ALL_TASKS_DONE: "Todas as Tarefas Concluídas ✅",
  };

  const pts = score?.total_points ?? 0;
  const lvl = score?.level ?? 1;
  const streak = score?.streak ?? 0;
  const tasksDone = score?.tasks_done ?? 0;
  const tasksTotal = score?.tasks_total ?? 0;
  const cardsPublished = score?.cards_published ?? 0;
  const lvInfo = MARKETING_LEVEL_LABELS[lvl] ?? MARKETING_LEVEL_LABELS[1];

  return (
    <>
      <PageHeader title="Minha Gamificação" description="Acompanhe seu progresso e conquistas no time de marketing" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-xl bg-gradient-to-br from-primary/10 via-accent/5 to-primary/5 border border-primary/20 p-6">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-primary/30 to-accent/30 flex items-center justify-center text-3xl shrink-0">{lvInfo.emoji}</div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <Badge variant="secondary">{lvInfo.label}</Badge>
                  {streak > 0 && <span className="flex items-center gap-1 text-sm text-warning font-medium"><Zap className="h-4 w-4" />{streak} dias</span>}
                </div>
                {mySeals.length > 0 && <div className="mt-2"><UserSeals userSeals={mySeals} allSeals={sealDefs} size="md" max={6} /></div>}
                <div className="flex items-center gap-2 mt-3">
                  <Star className="h-5 w-5 text-accent" />
                  <span className="text-2xl font-bold text-accent">{pts.toLocaleString("pt-BR")}</span>
                  <span className="text-sm text-muted-foreground">pontos totais</span>
                </div>
              </div>
            </div>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              { icon: <Trophy className="h-5 w-5 text-primary" />, label: "Nível Atual", value: `${lvInfo.label}`, bg: "bg-primary/10" },
              { icon: <CheckCircle2 className="h-5 w-5 text-success" />, label: "Tarefas Entregues", value: `${tasksDone}/${tasksTotal}`, bg: "bg-success/10" },
              { icon: <Megaphone className="h-5 w-5 text-accent" />, label: "Cards Publicados", value: cardsPublished, bg: "bg-accent/10" },
            ].map((kpi) => (
              <div key={kpi.label} className="rounded-xl border bg-card p-4 flex items-center gap-3">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", kpi.bg)}>{kpi.icon}</div>
                <div><p className="text-xs text-muted-foreground">{kpi.label}</p><p className="text-xl font-bold">{kpi.value}</p></div>
              </div>
            ))}
          </div>
        </div>
        <div className="space-y-6">
          <div className="rounded-xl border bg-card p-4">
            <h4 className="font-semibold text-sm mb-3 flex items-center gap-2"><TrendingUp className="h-4 w-4 text-primary" /> Últimos Pontos</h4>
            {recentEvents.length === 0
              ? <p className="text-xs text-muted-foreground text-center py-4">Complete tarefas para ganhar pontos!</p>
              : <div className="space-y-2">{recentEvents.map((ev, i) => (
                  <div key={i} className="flex items-center justify-between py-1.5 border-b last:border-0">
                    <span className="text-xs text-muted-foreground truncate">{REASON_LABELS[ev.reason] ?? ev.reason}</span>
                    <span className={cn("text-xs font-bold shrink-0 ml-2", ev.points >= 0 ? "text-success" : "text-destructive")}>{ev.points >= 0 ? "+" : ""}{ev.points} pts</span>
                  </div>
                ))}</div>}
          </div>
          <div className="rounded-xl border bg-card p-4">
            <h4 className="font-semibold text-sm mb-1">🏅 Meus Selos</h4>
            <p className="text-xs text-muted-foreground mb-3">(clique para ver como conquistar)</p>
            <SealGrid userSeals={mySeals} allSeals={sealDefs} />
          </div>
        </div>
      </div>
    </>
  );
}

// ─── Marketing Dashboard ──────────────────────────────────────────────────────

interface MarketingMember {
  user_id: string;
  name: string;
  total_points: number;
  level: number;
  streak: number;
  tasks_done: number;
  cards_published: number;
}

function MarketingDashboard() {
  const [members, setMembers] = useState<MarketingMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({ totalCards: 0, published: 0, inProduction: 0, tasksCompleted: 0 });
  const [sealDefs, setSealDefs] = useState<SealDefinition[]>(MARKETING_SEALS);
  const [memberSeals, setMemberSeals] = useState<Record<string, string[]>>({});

  useEffect(() => { fetchData(); }, []);

  async function fetchData() {
    setLoading(true);
    try {
      const [cardsRes, tasksRes, scoresRes, rolesRes, sealsConfig] = await Promise.all([
        supabase.from("marketing_cards").select("id, status, assignee_id"),
        supabase.from("marketing_tasks").select("id, assignee_id, status"),
        supabase.from("marketing_scores").select("user_id, total_points, level, streak"),
        supabase.from("user_roles").select("user_id").in("role", ["marketing", "marketing_lead"]),
        loadSealConfig("marketing"),
      ]);

      const cards = cardsRes.data ?? [];
      const tasks = tasksRes.data ?? [];
      const scores = scoresRes.data ?? [];
      const roles = rolesRes.data ?? [];

      setKpis({
        totalCards: cards.length,
        published: cards.filter((c: any) => c.status === "PUBLISHED").length,
        inProduction: cards.filter((c: any) => ["PRODUCTION", "APPROVAL", "SCHEDULED"].includes(c.status)).length,
        tasksCompleted: tasks.filter((t: any) => t.status === "done").length,
      });

      const publishedByUser: Record<string, number> = {};
      cards.filter((c: any) => c.status === "PUBLISHED" && c.assignee_id).forEach((c: any) => {
        publishedByUser[c.assignee_id] = (publishedByUser[c.assignee_id] ?? 0) + 1;
      });

      if (roles.length > 0) {
        const userIds = roles.map((r: any) => r.user_id);
        const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", userIds);

        const profileMap: Record<string, string> = {};
        (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });

        const scoreMap: Record<string, any> = {};
        scores.forEach((s: any) => { scoreMap[s.user_id] = s; });

        const tasksDoneByUser: Record<string, number> = {};
        tasks.filter((t: any) => t.status === "done").forEach((t: any) => {
          if (t.assignee_id) tasksDoneByUser[t.assignee_id] = (tasksDoneByUser[t.assignee_id] ?? 0) + 1;
        });

        const result: MarketingMember[] = userIds.map((uid: string) => ({
          user_id: uid,
          name: profileMap[uid] ?? "Usuário",
          total_points: scoreMap[uid]?.total_points ?? 0,
          level: scoreMap[uid]?.level ?? 1,
          streak: scoreMap[uid]?.streak ?? 0,
          tasks_done: tasksDoneByUser[uid] ?? 0,
          cards_published: publishedByUser[uid] ?? 0,
        })).sort((a: MarketingMember, b: MarketingMember) => b.total_points - a.total_points);

        const seals = computeMarketingSeals(result, sealsConfig);
        setMembers(result);
        setSealDefs(sealsConfig);
        setMemberSeals(seals);
      }
    } catch (e: any) {
      toast.error("Erro ao carregar: " + e.message);
    } finally {
      setLoading(false);
    }
  }

  if (loading) return <div className="flex items-center justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: <BarChart3 className="h-5 w-5 text-primary" />, label: "Cards Totais", value: kpis.totalCards, bg: "bg-primary/10" },
          { icon: <CheckCircle2 className="h-5 w-5 text-success" />, label: "Publicados", value: kpis.published, bg: "bg-success/10" },
          { icon: <Zap className="h-5 w-5 text-warning" />, label: "Em Produção", value: kpis.inProduction, bg: "bg-warning/10" },
          { icon: <CheckSquare className="h-5 w-5 text-accent" />, label: "Tarefas Entregues", value: kpis.tasksCompleted, bg: "bg-accent/10" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border bg-card p-5 flex items-center gap-4">
            <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center shrink-0", kpi.bg)}>{kpi.icon}</div>
            <div>
              <p className="text-2xl font-bold">{kpi.value}</p>
              <p className="text-sm text-muted-foreground">{kpi.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Legenda de selos */}
      <div className="rounded-xl border bg-card p-4">
        <p className="text-sm font-medium mb-1 flex items-center gap-2">🏅 Selos de Marketing</p>
        <p className="text-xs text-muted-foreground mb-3">Passe o mouse ou clique em um selo para ver como conquistar</p>
        <SealGrid userSeals={[]} allSeals={sealDefs} />
      </div>

      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-5 border-b">
          <h3 className="font-semibold flex items-center gap-2"><Trophy className="h-4 w-4 text-primary" /> Ranking do Time de Marketing</h3>
          <p className="text-sm text-muted-foreground mt-0.5">Ordenado por pontuação acumulada</p>
        </div>
        {members.length === 0 ? (
          <div className="p-10 text-center text-sm text-muted-foreground">Nenhum membro com pontuação ainda.</div>
        ) : (
          <div className="divide-y">
            {members.map((m, idx) => {
              const lvInfo = MARKETING_LEVEL_LABELS[m.level] ?? MARKETING_LEVEL_LABELS[1];
              const seals = memberSeals[m.user_id] ?? [];
              return (
                <div key={m.user_id} className={cn("flex items-center gap-4 p-4", idx === 0 && "bg-warning/5")}>
                  <div className={cn(
                    "w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0",
                    idx === 0 ? "bg-warning/20 text-warning" : idx === 1 ? "bg-muted text-muted-foreground" : idx === 2 ? "bg-accent/20 text-accent" : "bg-muted/50 text-muted-foreground"
                  )}>
                    {idx < 3 ? <Trophy className="h-3.5 w-3.5" /> : idx + 1}
                  </div>

                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center font-bold text-sm shrink-0">
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                      <p className="font-semibold text-sm truncate">{m.name}</p>
                      <span className="text-base shrink-0">{lvInfo.emoji}</span>
                      <span className="text-xs text-muted-foreground shrink-0">{lvInfo.label}</span>
                      {m.streak > 0 && (
                        <span className="flex items-center gap-0.5 text-xs text-warning shrink-0">
                          <Zap className="h-3 w-3" />{m.streak}
                        </span>
                      )}
                      {/* Selos */}
                      <UserSeals userSeals={seals} allSeals={sealDefs} size="sm" max={4} />
                    </div>
                    <p className="text-xs text-muted-foreground">
                      ✅ {m.tasks_done} tarefas · 📢 {m.cards_published} publicados
                    </p>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="text-lg font-bold text-primary">{m.total_points.toLocaleString("pt-BR")}</p>
                    <p className="text-xs text-muted-foreground">pontos</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
