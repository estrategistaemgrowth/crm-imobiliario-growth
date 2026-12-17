import { useState } from "react";
import pulseLogo from "@/assets/pulse-logo.png";
import { useSidebarCollapsed } from "@/contexts/SidebarContext";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  Users,
  Database,
  Settings,
  BarChart3,
  Trophy,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Loader2,
  LayoutGrid,
  Calendar,
  Megaphone,
  FileText,
  TrendingUp,
  Building2,
  Sun,
  Moon,
  DollarSign,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { HelpGuideButton } from "@/components/layout/HelpGuideDialog";
import { ProfileModal } from "@/components/layout/ProfileModal";
import { useIsTabletOrSmaller } from "@/hooks/use-mobile";
import { useTheme } from "next-themes";

const adminNavigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard, color: "text-blue-400" },
  { name: "Oportunidades", href: "/leads", icon: Database, color: "text-amber-400" },
  { name: "Imóveis", href: "/properties", icon: Building2, color: "text-emerald-400" },
  { name: "Corretores", href: "/agents", icon: Users, color: "text-violet-400" },
  { name: "Métricas", href: "/metrics", icon: BarChart3, color: "text-cyan-400" },
  { name: "Vendas", href: "/sales", icon: DollarSign, color: "text-green-500" },
  { name: "Relatórios", href: "/reports", icon: FileText, color: "text-teal-400" },
  { name: "Gamificação", href: "/gamification", icon: Trophy, color: "text-yellow-400" },
  { name: "Marketing", href: "/marketing", icon: Megaphone, color: "text-pink-400" },
  { name: "Calendário", href: "/marketing/calendario", icon: Calendar, color: "text-orange-400" },
  { name: "Configurações", href: "/settings", icon: Settings, color: "text-gray-400" },
];

const corretorNavigation = [
  { name: "Dashboard", href: "/", icon: LayoutDashboard, color: "text-blue-400" },
  { name: "Oportunidades", href: "/leads", icon: Database, color: "text-amber-400" },
  { name: "Minha Agenda", href: "/agenda", icon: Calendar, color: "text-orange-400" },
  { name: "Imóveis", href: "/properties", icon: Building2, color: "text-emerald-400" },
  { name: "Minhas Vendas", href: "/sales", icon: DollarSign, color: "text-green-500" },
  { name: "Minha Gamificação", href: "/gamification", icon: Trophy, color: "text-yellow-400" },
  { name: "Solicitações ao Marketing", href: "/marketing/requests", icon: FileText, color: "text-pink-400" },
];

const marketingNavigation = [
  { name: "Marketing", href: "/marketing", icon: LayoutGrid, color: "text-pink-400" },
  { name: "Calendário", href: "/marketing/calendario", icon: Calendar, color: "text-orange-400" },
  { name: "Imóveis", href: "/properties", icon: Building2, color: "text-emerald-400" },
  { name: "Ranking", href: "/marketing/ranking", icon: Trophy, color: "text-yellow-400" },
  { name: "Meu Desempenho", href: "/marketing/meu-desempenho", icon: TrendingUp, color: "text-emerald-400" },
];

const marketingLeadNavigation = [
  { name: "Marketing", href: "/marketing", icon: LayoutGrid, color: "text-pink-400" },
  { name: "Calendário", href: "/marketing/calendario", icon: Calendar, color: "text-orange-400" },
  { name: "Imóveis", href: "/properties", icon: Building2, color: "text-emerald-400" },
  { name: "Ranking", href: "/marketing/ranking", icon: Trophy, color: "text-yellow-400" },
  { name: "Meu Desempenho", href: "/marketing/meu-desempenho", icon: TrendingUp, color: "text-emerald-400" },
  { name: "Configurações", href: "/marketing/settings", icon: Settings, color: "text-gray-400" },
];

interface AppSidebarProps {
  onNavigate?: () => void;
}

export function AppSidebar({ onNavigate }: AppSidebarProps) {
  const { collapsed, toggle } = useSidebarCollapsed();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, profile, role, signOut, loading } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const isTabletOrSmaller = useIsTabletOrSmaller();
  const { theme, setTheme } = useTheme();

  const navigation = loading || !role
    ? []
    : role === "admin" ? adminNavigation
    : role === "marketing_lead" ? marketingLeadNavigation
    : role === "marketing" ? marketingNavigation
    : corretorNavigation;

  const initials = profile?.name
    ? profile.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()
    : "??";

  async function handleSignOut() {
    await signOut();
    navigate("/auth");
    toast.success("Sessão encerrada.");
  }

  // In mobile mode, sidebar renders inside a Sheet (no aside wrapper needed)
  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Logo + Toggle */}
      {!isTabletOrSmaller && (
        <div className="flex h-16 items-center justify-between border-b border-sidebar-border px-3">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <img src={pulseLogo} alt="Pulse" className="w-8 h-8 rounded-lg object-cover" />
              <span className="font-bold text-sidebar-foreground">Pulse</span>
            </div>
          )}
          <div className="flex items-center gap-0.5 ml-auto">
            {(role === "corretor" || role === "marketing" || role === "marketing_lead") && !collapsed && (
              <NotificationBell userId={user?.id ?? null} />
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={toggle}
              className="text-sidebar-foreground hover:bg-sidebar-accent"
            >
              {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}

      {/* Mobile header inside drawer */}
      {isTabletOrSmaller && (
        <div
          className="flex items-center gap-2 border-b border-sidebar-border px-4"
          style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 0.75rem)', paddingBottom: '0.75rem' }}
        >
          <img src={pulseLogo} alt="Pulse" className="w-8 h-8 rounded-lg object-cover" />
          <span className="font-bold text-sidebar-foreground">Pulse</span>
        </div>
      )}

      {/* Navigation */}
      <nav className="flex-1 space-y-1 p-3 overflow-y-auto">
        {/* Subtle separator line */}
        <div className="h-px bg-gradient-to-r from-transparent via-sidebar-border to-transparent mb-2" />
        {navigation.map((item) => {
          const isActive = location.pathname === item.href;
          return (
            <NavLink
              key={item.name}
              to={item.href}
              onClick={onNavigate}
              className={cn(
                "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200",
                isActive
                  ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-md sidebar-active-glow"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <item.icon className={cn("h-5 w-5 shrink-0 transition-transform duration-300 group-hover:scale-125 group-hover:rotate-6", isActive ? "" : item.color)} />
              {(!collapsed || isTabletOrSmaller) && <span className="flex-1">{item.name}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* User section */}
      <div className="border-t border-sidebar-border p-3">
        {loading ? (
          <div className="flex items-center justify-center p-2">
            <Loader2 className="h-5 w-5 animate-spin text-sidebar-foreground/50" />
          </div>
        ) : (collapsed && !isTabletOrSmaller) ? (
          <div className="flex flex-col items-center gap-2">
            <button
              onClick={() => setProfileOpen(true)}
              title="Editar perfil"
              className="w-9 h-9 rounded-full bg-gradient-to-br from-red-600 to-red-400 flex items-center justify-center text-white font-semibold text-sm avatar-premium-ring transition-all overflow-hidden"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="avatar" className="w-9 h-9 object-cover" />
              ) : initials}
            </button>
            {(role === "corretor" || role === "marketing" || role === "marketing_lead") && (
              <NotificationBell userId={user?.id ?? null} />
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              className="text-sidebar-foreground hover:bg-sidebar-accent"
              title={theme === "dark" ? "Modo claro" : "Modo escuro"}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleSignOut}
              className="text-sidebar-foreground hover:bg-sidebar-accent"
              title="Sair"
            >
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-lg p-2">
            <button
              onClick={() => setProfileOpen(true)}
              title="Editar perfil"
              className="w-9 h-9 rounded-full bg-gradient-to-br from-red-600 to-red-400 flex items-center justify-center text-white font-semibold text-sm shrink-0 avatar-premium-ring transition-all overflow-hidden"
            >
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="avatar" className="w-9 h-9 object-cover" />
              ) : initials}
            </button>
            <button
              onClick={() => setProfileOpen(true)}
              className="flex-1 min-w-0 text-left hover:opacity-80 transition-opacity"
            >
              <p className="text-sm font-medium text-sidebar-foreground truncate">
                {profile?.name ?? "Usuário"}
              </p>
              <p className="text-xs text-sidebar-foreground/60 capitalize">
                {role ?? "—"}
              </p>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <HelpGuideButton />
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="text-sidebar-foreground hover:bg-sidebar-accent"
                title={theme === "dark" ? "Modo claro" : "Modo escuro"}
              >
                {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={handleSignOut}
                className="text-sidebar-foreground hover:bg-sidebar-accent"
                title="Sair"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  // Mobile: content is rendered inside Sheet by AppLayout
  if (isTabletOrSmaller) {
    return (
      <>
        {sidebarContent}
        <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
      </>
    );
  }

  // Desktop: fixed sidebar
  return (
    <>
      <aside
        className={cn(
          "fixed left-0 top-0 z-40 h-screen transition-all duration-300 ease-in-out",
          collapsed ? "w-16" : "w-64"
        )}
        style={{
          background: "linear-gradient(180deg, hsl(0 0% 4%) 0%, hsl(0 0% 7%) 100%)",
        }}
      >
        {sidebarContent}
      </aside>

      <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
    </>
  );
}
