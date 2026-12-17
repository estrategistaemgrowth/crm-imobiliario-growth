import { useState, useEffect, useCallback } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, Trophy, Zap } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { subDays, subMonths, startOfDay } from "date-fns";

type Period = "week" | "month" | "all";

interface RankingEntry {
  user_id: string;
  name: string;
  total_points: number;
  level: number;
  streak: number;
  breakdown: Record<string, number>;
}

const LEVEL_LABELS: Record<number, { label: string; className: string }> = {
  1: { label: "Iniciante", className: "badge-bronze" },
  2: { label: "Júnior", className: "badge-silver" },
  3: { label: "Pleno", className: "badge-gold" },
  4: { label: "Sênior", className: "badge-platinum" },
  5: { label: "Expert", className: "badge-diamond" },
  6: { label: "Master", className: "badge-diamond" },
};

const PERIOD_LABELS: Record<Period, string> = {
  week: "Esta semana",
  month: "Este mês",
  all: "Geral",
};

export default function MarketingRanking() {
  const [period, setPeriod] = useState<Period>("month");
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRanking = useCallback(async () => {
    setLoading(true);
    try {
      let dateFilter: Date | null = null;
      if (period === "week") dateFilter = subDays(new Date(), 7);
      else if (period === "month") dateFilter = subMonths(new Date(), 1);

      // Buscar score_events com filtro de período
      let eventsQuery = supabase
        .from("marketing_score_events")
        .select("user_id, points, reason");
      if (dateFilter) {
        eventsQuery = eventsQuery.gte("created_at", startOfDay(dateFilter).toISOString());
      }
      const { data: events, error: eventsError } = await eventsQuery;
      if (eventsError) throw eventsError;

      // Buscar scores base
      const { data: scores, error: scoresError } = await supabase
        .from("marketing_scores")
        .select("user_id, total_points, level, streak");
      if (scoresError) throw scoresError;

      // Buscar perfis
      const userIds = [...new Set([
        ...(scores ?? []).map((s: any) => s.user_id),
        ...(events ?? []).map((e: any) => e.user_id),
      ])];

      if (userIds.length === 0) {
        setRanking([]);
        setLoading(false);
        return;
      }

      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name")
        .in("id", userIds);

      const profileMap: Record<string, string> = {};
      (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });

      const scoreMap: Record<string, any> = {};
      (scores ?? []).forEach((s: any) => { scoreMap[s.user_id] = s; });

      // Agrupar eventos por usuário
      const pointsByUser: Record<string, { total: number; breakdown: Record<string, number> }> = {};
      (events ?? []).forEach((e: any) => {
        if (!pointsByUser[e.user_id]) pointsByUser[e.user_id] = { total: 0, breakdown: {} };
        pointsByUser[e.user_id].total += e.points;
        pointsByUser[e.user_id].breakdown[e.reason] = (pointsByUser[e.user_id].breakdown[e.reason] ?? 0) + e.points;
      });

      // Para all-time, usar total de marketing_scores
      const result: RankingEntry[] = userIds.map((uid) => {
        const pts = period === "all"
          ? (scoreMap[uid]?.total_points ?? 0)
          : (pointsByUser[uid]?.total ?? 0);
        return {
          user_id: uid,
          name: profileMap[uid] ?? "Usuário",
          total_points: pts,
          level: scoreMap[uid]?.level ?? 1,
          streak: scoreMap[uid]?.streak ?? 0,
          breakdown: pointsByUser[uid]?.breakdown ?? {},
        };
      }).filter((r) => r.total_points > 0)
        .sort((a, b) => b.total_points - a.total_points);

      setRanking(result);
    } catch (err: any) {
      toast.error("Erro ao carregar ranking: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchRanking(); }, [fetchRanking]);

  const medalColors = ["text-yellow-500", "text-slate-400", "text-amber-600"];

  return (
    <AppLayout>
      <PageHeader
        title="Marketing — Ranking"
        description="Performance da equipe de marketing"
      />

      {/* Period selector */}
      <div className="flex gap-2 mb-6">
        {(Object.keys(PERIOD_LABELS) as Period[]).map((p) => (
          <Button
            key={p}
            variant={period === p ? "default" : "outline"}
            size="sm"
            onClick={() => setPeriod(p)}
          >
            {PERIOD_LABELS[p]}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : ranking.length === 0 ? (
        <div className="text-center p-12 rounded-xl border bg-card">
          <Trophy className="h-12 w-12 mx-auto text-muted-foreground/40 mb-3" />
          <p className="font-semibold mb-1">Nenhum dado ainda</p>
          <p className="text-sm text-muted-foreground">Complete tarefas para aparecer no ranking!</p>
        </div>
      ) : (
        <div className="space-y-3">
          {ranking.map((entry, idx) => {
            const levelInfo = LEVEL_LABELS[entry.level] ?? LEVEL_LABELS[1];
            const isTop3 = idx < 3;

            return (
              <div
                key={entry.user_id}
                className={cn(
                  "flex items-center gap-4 p-4 rounded-xl border bg-card transition-all",
                  isTop3 && "shadow-md",
                  idx === 0 && "border-yellow-200 bg-yellow-50/50"
                )}
              >
                {/* Posição */}
                <div className={cn(
                  "w-8 h-8 rounded-full flex items-center justify-center font-bold text-sm shrink-0",
                  idx === 0 ? "bg-yellow-100 text-yellow-700" :
                  idx === 1 ? "bg-slate-100 text-slate-600" :
                  idx === 2 ? "bg-amber-100 text-amber-700" :
                  "bg-muted text-muted-foreground"
                )}>
                  {idx < 3 ? <Trophy className={cn("h-4 w-4", medalColors[idx])} /> : idx + 1}
                </div>

                {/* Avatar */}
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold shrink-0">
                  {entry.name.slice(0, 2).toUpperCase()}
                </div>

                {/* Info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <p className="font-semibold truncate">{entry.name}</p>
                    <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium", levelInfo.className)}>
                      {levelInfo.label}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(entry.breakdown).slice(0, 4).map(([reason, pts]) => (
                      <span key={reason} className="text-xs text-muted-foreground">
                        {reason}: <strong>{pts > 0 ? `+${pts}` : pts}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Pontos */}
                <div className="text-right shrink-0">
                  <p className="text-xl font-bold text-primary">{entry.total_points}</p>
                  <p className="text-xs text-muted-foreground">pontos</p>
                </div>

                {/* Streak */}
                {entry.streak > 0 && (
                  <div className="flex items-center gap-1 text-warning shrink-0">
                    <Zap className="h-4 w-4" />
                    <span className="text-sm font-semibold">{entry.streak}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </AppLayout>
  );
}
