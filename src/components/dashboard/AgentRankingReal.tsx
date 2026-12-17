import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Trophy, Flame, Star, Loader2, Medal } from "lucide-react";
import { cn } from "@/lib/utils";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface AgentScore {
  user_id: string;
  total_points: number;
  level: number;
  streak: number;
  profile: {
    name: string;
    email: string | null;
    avatar_url: string | null;
  } | null;
}

const levelNames = ["", "Iniciante", "Bronze", "Prata", "Ouro", "Platina", "Diamante"];
const levelVariant: Record<number, "bronze" | "silver" | "gold" | "platinum" | "diamond" | "secondary"> = {
  1: "secondary",
  2: "bronze",
  3: "silver",
  4: "gold",
  5: "platinum",
  6: "diamond",
};

// Thresholds for level progress
const levelThresholds = [0, 0, 250, 800, 2000, 5000, 10000];

interface AgentRankingRealProps {
  currentUserId?: string | null;
  /** compact: used in agent sidebar without full-page treatment */
  compact?: boolean;
}

export function AgentRankingReal({ currentUserId, compact }: AgentRankingRealProps) {
  const [agents, setAgents] = useState<AgentScore[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchRanking() {
      const { data, error } = await supabase
        .from("agent_scores")
        .select(`
          user_id,
          total_points,
          level,
          streak,
          profiles!agent_scores_user_id_fkey (
            name,
            email,
            avatar_url,
            receives_leads
          )
        `)
        .order("total_points", { ascending: false })
        .limit(30);

      if (error) {
        console.error("AgentRankingReal error:", error);
      } else {
        setAgents(
          (data ?? [])
            .filter((row: any) => {
              const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
              return profile?.receives_leads !== false;
            })
            .map((row: any) => ({
              user_id: row.user_id,
              total_points: row.total_points,
              level: row.level,
              streak: row.streak,
              profile: Array.isArray(row.profiles) ? row.profiles[0] : row.profiles,
            }))
        );
      }
      setLoading(false);
    }
    fetchRanking();
  }, []);

  const currentUserIndex = currentUserId
    ? agents.findIndex((a) => a.user_id === currentUserId)
    : -1;
  const currentAgent = currentUserIndex >= 0 ? agents[currentUserIndex] : null;
  const currentUserRank = currentUserIndex + 1;

  // Visible agents: show top 10, always include current user if outside top 10
  const visibleAgents = agents.slice(0, compact ? 5 : 10);
  const currentUserOutsideVisible =
    currentUserId && currentUserIndex >= (compact ? 5 : 10);

  if (loading) {
    return (
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-4 border-b bg-muted/30 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">Ranking de Performance</h3>
        </div>
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  if (agents.length === 0) {
    return (
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-4 border-b bg-muted/30 flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">Ranking de Performance</h3>
        </div>
        <div className="p-8 text-center text-muted-foreground text-sm">
          Nenhum corretor com pontuação ainda. Complete tarefas para aparecer aqui!
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="p-4 border-b bg-muted/30 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">Ranking de Performance</h3>
        </div>
        {currentAgent && (
          <div className="flex items-center gap-2 text-sm">
            <Medal className="h-4 w-4 text-primary" />
            <span className="text-muted-foreground">Sua posição:</span>
            <span className="font-bold text-primary">#{currentUserRank}</span>
          </div>
        )}
      </div>

      {/* Current user hero card (agent view) */}
      {currentAgent && (
        <div className="p-4 border-b bg-gradient-to-r from-primary/10 via-accent/10 to-primary/5">
          <div className="flex items-center gap-3">
            {/* Position badge */}
            <div
              className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 shadow-md",
                currentUserRank === 1 && "bg-gradient-to-br from-yellow-400 to-amber-500 text-amber-900",
                currentUserRank === 2 && "bg-gradient-to-br from-slate-300 to-slate-400 text-slate-700",
                currentUserRank === 3 && "bg-gradient-to-br from-amber-600 to-amber-700 text-amber-100",
                currentUserRank > 3 && "bg-primary text-primary-foreground"
              )}
            >
              {currentUserRank === 1 ? <Trophy className="h-5 w-5" /> : `#${currentUserRank}`}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="font-semibold">{currentAgent.profile?.name ?? "Você"}</p>
                <Badge variant="outline" className="text-xs border-primary/40 text-primary">
                  Você
                </Badge>
                <Badge variant={levelVariant[currentAgent.level] ?? "secondary"} className="text-xs">
                  {levelNames[currentAgent.level] ?? `Nível ${currentAgent.level}`}
                </Badge>
                {currentAgent.streak > 0 && (
                  <span className="flex items-center gap-1 text-xs text-warning font-medium">
                    <Flame className="h-3 w-3" />
                    {currentAgent.streak} dias
                  </span>
                )}
              </div>
              {/* Progress to next level */}
              {currentAgent.level < 6 && (() => {
                const nextThreshold = levelThresholds[currentAgent.level + 1] ?? levelThresholds[6];
                const currThreshold = levelThresholds[currentAgent.level] ?? 0;
                const pct = Math.min(100, Math.round(((currentAgent.total_points - currThreshold) / (nextThreshold - currThreshold)) * 100));
                const remaining = nextThreshold - currentAgent.total_points;
                return (
                  <div className="mt-2 space-y-1">
                    <Progress value={pct} variant="gamification" size="sm" animated className="h-2" />
                    <p className="text-xs text-muted-foreground">
                      Faltam <strong>{remaining > 0 ? remaining.toLocaleString("pt-BR") : 0} pts</strong> para {levelNames[currentAgent.level + 1]}
                    </p>
                  </div>
                );
              })()}
            </div>
            <div className="text-right shrink-0">
              <div className="flex items-center gap-1 text-primary font-bold text-lg">
                <Star className="h-5 w-5" />
                {currentAgent.total_points.toLocaleString("pt-BR")}
              </div>
              <p className="text-xs text-muted-foreground">pontos</p>
            </div>
          </div>
        </div>
      )}

      <div className="divide-y">
        {visibleAgents.map((agent, index) => {
          const isCurrentUser = agent.user_id === currentUserId;
          return (
            <div
              key={agent.user_id}
              className={cn(
                "flex items-center gap-3 px-4 py-3 transition-colors",
                isCurrentUser
                  ? "bg-primary/5 border-l-2 border-primary"
                  : "hover:bg-muted/30",
                index === 0 && !isCurrentUser && "bg-accent/5"
              )}
            >
              {/* Position */}
              <div
                className={cn(
                  "w-7 h-7 rounded-full flex items-center justify-center font-bold text-xs shrink-0",
                  index === 0 && "bg-gradient-to-br from-yellow-400 to-amber-500 text-amber-900",
                  index === 1 && "bg-gradient-to-br from-slate-300 to-slate-400 text-slate-700",
                  index === 2 && "bg-gradient-to-br from-amber-600 to-amber-700 text-amber-100",
                  index > 2 && (isCurrentUser ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")
                )}
              >
                {index === 0 ? <Trophy className="h-3.5 w-3.5" /> : index + 1}
              </div>

              {/* Avatar */}
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage src={agent.profile?.avatar_url ?? undefined} alt={agent.profile?.name ?? ""} />
                <AvatarFallback className="text-xs font-semibold bg-muted">
                  {(agent.profile?.name ?? "?").split(" ").map(w => w[0]).join("").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>

              {/* Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <p className={cn("font-medium text-sm truncate", isCurrentUser && "text-primary")}>
                    {agent.profile?.name ?? "Corretor"}
                  </p>
                  {isCurrentUser && (
                    <span className="text-xs font-medium text-primary">← você</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                  <Badge variant={levelVariant[agent.level] ?? "secondary"} className="text-xs px-1.5 py-0">
                    {levelNames[agent.level] ?? `Nível ${agent.level}`}
                  </Badge>
                  {agent.streak > 0 && (
                    <span className="flex items-center gap-0.5 text-xs text-warning">
                      <Flame className="h-3 w-3" />
                      {agent.streak}d
                    </span>
                  )}
                </div>
              </div>

              {/* Points */}
              <div className="text-right shrink-0">
                <div className={cn("flex items-center gap-1 font-semibold text-sm", isCurrentUser ? "text-primary" : "text-accent")}>
                  <Star className="h-3.5 w-3.5" />
                  {agent.total_points.toLocaleString("pt-BR")}
                </div>
              </div>
            </div>
          );
        })}

        {/* Show current user if outside visible range */}
        {currentUserOutsideVisible && currentAgent && (
          <>
            <div className="px-4 py-2 bg-muted/20 flex items-center justify-center">
              <span className="text-xs text-muted-foreground">• • •</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-3 bg-primary/5 border-l-2 border-primary">
              <div className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-xs shrink-0">
                {currentUserRank}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="font-medium text-sm text-primary truncate">
                    {currentAgent.profile?.name ?? "Você"}
                  </p>
                  <span className="text-xs font-medium text-primary">← você</span>
                </div>
                <Badge variant={levelVariant[currentAgent.level] ?? "secondary"} className="text-xs px-1.5 py-0 mt-0.5">
                  {levelNames[currentAgent.level] ?? `Nível ${currentAgent.level}`}
                </Badge>
              </div>
              <div className="text-right shrink-0">
                <div className="flex items-center gap-1 text-primary font-semibold text-sm">
                  <Star className="h-3.5 w-3.5" />
                  {currentAgent.total_points.toLocaleString("pt-BR")}
                </div>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
