import { ReactNode, useState } from "react";
import { useLocation } from "react-router-dom";
import pulseLogo from "@/assets/pulse-logo.png";
import { AppSidebar } from "./AppSidebar";
import { MobileBottomNav } from "./MobileBottomNav";
import { useSidebarCollapsed } from "@/contexts/SidebarContext";
import { useIsMobile, useIsTabletOrSmaller } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { HelpGuideButton } from "@/components/layout/HelpGuideDialog";
import { FloatingAIChat } from "@/components/layout/FloatingAIChat";
import { PendingPhoneBanner } from "@/components/layout/PendingPhoneBanner";
import { useAuth } from "@/hooks/useAuth";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { PushPermissionBanner } from "@/components/pwa/PushPermissionBanner";
import { useSlaTimeoutAlert } from "@/hooks/useSlaTimeoutAlert";
import { usePresence } from "@/hooks/usePresence";

interface AppLayoutProps {
  children: ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const { collapsed } = useSidebarCollapsed();
  const isMobile = useIsMobile();
  const isTabletOrSmaller = useIsTabletOrSmaller();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { user, role } = useAuth();
  const location = useLocation();
  const showPendingBanner = role === "admin" && location.pathname.startsWith("/leads");
  const { showBanner, requestPermission, dismissBanner } = usePushNotifications(user?.id ?? null);
  useSlaTimeoutAlert(user?.id ?? null);
  usePresence(user?.id ?? null);

  if (isTabletOrSmaller) {
    return (
      <div className="flex h-screen h-[100dvh] min-h-0 max-w-[100vw] flex-col overflow-hidden bg-background">
        {/* Mobile/Tablet Header */}
        <header
          className="sticky top-0 z-50 flex shrink-0 items-center justify-between border-b bg-sidebar px-3"
          style={{ paddingTop: 'env(safe-area-inset-top, 0px)', minHeight: 'calc(3.25rem + env(safe-area-inset-top, 0px))' }}
        >
          <div className="flex items-center gap-1.5">
            <img src={pulseLogo} alt="Pulse" className="w-6 h-6 rounded-md object-cover" />
            <span className="font-bold text-sidebar-foreground text-sm">Pulse</span>
          </div>
          <div className="flex items-center gap-1">
            <HelpGuideButton />
            {(role === "corretor" || role === "marketing" || role === "marketing_lead") && <NotificationBell userId={user?.id ?? null} />}
          </div>
        </header>

        {showPendingBanner && <PendingPhoneBanner />}

        {/* Drawer for secondary navigation */}
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetContent side="left" className="w-64 border-sidebar-border bg-sidebar p-0" style={{ paddingTop: 0 }}>
            <AppSidebar onNavigate={() => setMobileOpen(false)} />
          </SheetContent>
        </Sheet>

        {/* Scrollable content */}
        <main
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain min-w-0"
          style={{
            paddingTop: isMobile ? "0.75rem" : "1.25rem",
            paddingBottom: isMobile ? "0.75rem" : "1.5rem",
            paddingLeft: isMobile ? "max(env(safe-area-inset-left), 0.75rem)" : "1.25rem",
            paddingRight: isMobile ? "max(env(safe-area-inset-right), 0.75rem)" : "1.25rem",
          }}
        >
          {children}
        </main>

        {/* Bottom Tab Bar */}
        <MobileBottomNav onMoreClick={() => setMobileOpen(true)} />

        {showBanner && <PushPermissionBanner onAllow={requestPermission} onDismiss={dismissBanner} />}
        <FloatingAIChat />
      </div>
    );
  }

  return (
    <div className="h-screen h-[100dvh] overflow-hidden bg-background">
      <AppSidebar />
      <main
        className={cn(
          "h-full overflow-y-auto overflow-x-hidden overscroll-y-contain transition-all duration-300",
          collapsed ? "pl-16" : "pl-64"
        )}
      >
        <div className="min-h-full p-6 lg:p-8">
          {showPendingBanner && <PendingPhoneBanner />}
          {children}
        </div>
      </main>
      <FloatingAIChat />
    </div>
  );
}

interface PageHeaderProps {
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function PageHeader({ title, description, action, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4 sm:mb-8 accent-line pt-3 sm:pt-4", className)}>
      <div className="min-w-0">
        <h1 className="text-lg sm:text-2xl font-extrabold tracking-tighter lg:text-3xl truncate">{title}</h1>
        {description && (
          <p className="text-muted-foreground mt-0.5 text-xs sm:text-sm line-clamp-2">{description}</p>
        )}
      </div>
      {action && <div className="shrink-0 w-full sm:w-auto overflow-x-auto scrollbar-hide">{action}</div>}
    </div>
  );
}
