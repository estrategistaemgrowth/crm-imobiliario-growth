import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Trophy, Flame, Star } from "lucide-react";
import { cn } from "@/lib/utils";

interface LevelProgressProps {
  level: number;
  points: number;
  pointsToNextLevel: number;
  streak: number;
  className?: string;
}

const levelNames = ["Iniciante", "Bronze", "Prata", "Ouro", "Platina", "Diamante"];
const levelVariants: Record<number, "bronze" | "silver" | "gold" | "platinum" | "diamond"> = {
  1: "bronze",
  2: "bronze",
  3: "silver",
  4: "gold",
  5: "platinum",
  6: "diamond",
};

export function LevelProgress({
  level,
  points,
  pointsToNextLevel,
  streak,
  className,
}: LevelProgressProps) {
  const progress = Math.round((points / (points + pointsToNextLevel)) * 100);
  const levelName = levelNames[Math.min(level, levelNames.length - 1)];
  const badgeVariant = levelVariants[level] || "bronze";

  return (
    <div className={cn("rounded-xl border bg-card p-6", className)}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-accent to-emerald-400 flex items-center justify-center">
              <Trophy className="h-6 w-6 text-accent-foreground" />
            </div>
            <div className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-card border-2 border-accent flex items-center justify-center text-xs font-bold text-accent">
              {level}
            </div>
          </div>
          <div>
            <h3 className="font-semibold">Nível {level}</h3>
            <Badge variant={badgeVariant} className="mt-0.5">
              {levelName}
            </Badge>
          </div>
        </div>

        {streak > 0 && (
          <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-warning/10">
            <Flame className="h-5 w-5 text-warning" />
            <span className="font-bold text-warning">{streak}</span>
            <span className="text-sm text-muted-foreground">dias</span>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Progresso para Nível {level + 1}</span>
          <span className="font-medium">{progress}%</span>
        </div>
        <Progress 
          value={progress} 
          variant="gamification" 
          size="lg" 
          animated 
          className="h-3"
        />
        <div className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-1 text-accent font-medium">
            <Star className="h-4 w-4" />
            {points.toLocaleString('pt-BR')} pontos
          </span>
          <span className="text-muted-foreground">
            Faltam {pointsToNextLevel.toLocaleString('pt-BR')} pts
          </span>
        </div>
      </div>

      <div className="mt-4 p-3 rounded-lg bg-accent/5 border border-accent/20">
        <p className="text-sm text-center">
          <span className="text-muted-foreground">Faltam </span>
          <span className="font-semibold text-accent">{pointsToNextLevel.toLocaleString('pt-BR')} pts</span>
          <span className="text-muted-foreground"> para o próximo nível! 🚀</span>
        </p>
      </div>
    </div>
  );
}
