import { useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Database,
  Calendar,
  Building2,
  BarChart3,
  DollarSign,
  LayoutGrid,
  Trophy,
  TrendingUp,
  MoreHorizontal,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import type { LucideIcon } from "lucide-react";

interface TabItem {
  label: string;
  href: string;
  icon: LucideIcon;
  color: string;
}

// Matching sidebar names, icons, and colors exactly
const corretorTabs: TabItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, color: "text-blue-400" },
  { label: "Oportunidades", href: "/leads", icon: Database, color: "text-amber-400" },
  { label: "Agenda", href: "/agenda", icon: Calendar, color: "text-orange-400" },
  { label: "Imóveis", href: "/properties", icon: Building2, color: "text-emerald-400" },
];

const adminTabs: TabItem[] = [
  { label: "Dashboard", href: "/", icon: LayoutDashboard, color: "text-blue-400" },
  { label: "Oportunidades", href: "/leads", icon: Database, color: "text-amber-400" },
  { label: "Métricas", href: "/metrics", icon: BarChart3, color: "text-cyan-400" },
  { label: "Vendas", href: "/sales", icon: DollarSign, color: "text-green-500" },
];

const marketingTabs: TabItem[] = [
  { label: "Marketing", href: "/marketing", icon: LayoutGrid, color: "text-pink-400" },
  { label: "Calendário", href: "/marketing/calendario", icon: Calendar, color: "text-orange-400" },
  { label: "Ranking", href: "/marketing/ranking", icon: Trophy, color: "text-yellow-400" },
  { label: "Desempenho", href: "/marketing/meu-desempenho", icon: TrendingUp, color: "text-emerald-400" },
];

interface MobileBottomNavProps {
  onMoreClick: () => void;
}

export function MobileBottomNav({ onMoreClick }: MobileBottomNavProps) {
  const { role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  let tabs: TabItem[];
  switch (role) {
    case "admin":
      tabs = adminTabs;
      break;
    case "marketing":
    case "marketing_lead":
      tabs = marketingTabs;
      break;
    default:
      tabs = corretorTabs;
  }

  const isActive = (href: string) => {
    if (href === "/") return location.pathname === "/";
    return location.pathname.startsWith(href);
  };

  return (
    <nav
      className="sticky bottom-0 z-50 border-t bg-sidebar/95 backdrop-blur-md shrink-0"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="flex items-stretch justify-around h-14">
        {tabs.map((tab) => {
          const active = isActive(tab.href);
          return (
            <button
              key={tab.href}
              onClick={() => navigate(tab.href)}
              className={cn(
                "relative flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 transition-colors",
                active
                  ? tab.color
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <tab.icon className="h-5 w-5" />
              <span className={cn(
                "text-[10px] leading-tight truncate max-w-full px-0.5",
                active ? "font-semibold" : "font-medium"
              )}>
                {tab.label}
              </span>
              {active && (
                <span className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-0.5 bg-current rounded-full" />
              )}
            </button>
          );
        })}
        {/* More button for drawer */}
        <button
          onClick={onMoreClick}
          className="flex flex-col items-center justify-center gap-0.5 flex-1 min-w-0 text-muted-foreground hover:text-foreground transition-colors"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span className="text-[10px] leading-tight font-medium">Mais</span>
        </button>
      </div>
    </nav>
  );
}
