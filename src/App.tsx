import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { SidebarProvider } from "@/contexts/SidebarContext";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/contexts/AuthContext";
import { useAuth, AppRole } from "@/hooks/useAuth";
import { Loader2 } from "lucide-react";
import { PWAInstallPrompt, PWAUpdatePrompt } from "@/components/pwa/PWAPrompts";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { NetworkStatusBanner } from "@/components/ui/network-status";
import { BackendHealthBanner } from "@/components/BackendHealthBanner";
import Index from "./pages/Index";
import PropertyListPublic from "./pages/PropertyListPublic";
import PropertyPublic from "./pages/PropertyPublic";
import LeadVault from "./pages/LeadVault";
import Agents from "./pages/Agents";
import Metrics from "./pages/Metrics";
import Gamification from "./pages/Gamification";
import Settings from "./pages/Settings";
import Auth from "./pages/Auth";
import NotFound from "./pages/NotFound";
import MarketingKanban from "./pages/marketing/MarketingKanban";
import MarketingCalendar from "./pages/marketing/MarketingCalendar";
import MarketingRanking from "./pages/marketing/MarketingRanking";
import MarketingSettings from "./pages/marketing/MarketingSettings";
import MarketingRequests from "./pages/marketing/MarketingRequests";
import MarketingMyPerformance from "./pages/marketing/MarketingMyPerformance";
import Properties from "./pages/Properties";
import CorretorCalendar from "./pages/CorretorCalendar";
import Sales from "./pages/Sales";
import Reports from "./pages/Reports";
import Privacy from "./pages/Privacy";
import Guide from "./pages/Guide";
import PropertyCatalog from "./pages/PropertyCatalog";
import CatalogThankYou from "./pages/CatalogThankYou";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (count, error: any) => {
        if ([401, 403, 404].includes(error?.status)) return false;
        return count < 2;
      },
    },
  },
});

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: AppRole[];
}) {
  const { user, loading, role, isMarketing, isMarketingLead } = useAuth();

  // Only show spinner on very first load (no user data yet)
  if (loading && !user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  // If allowedRoles specified, check role (only when role is loaded)
  if (allowedRoles && role && !allowedRoles.includes(role)) {
    if (isMarketing || isMarketingLead) return <Navigate to="/marketing" replace />;
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

function RootRedirect() {
  const { isMarketing, isMarketingLead } = useAuth();
  if (isMarketing || isMarketingLead) return <Navigate to="/marketing" replace />;
  return <Index />;
}

function AppRoutes() {
  return (
    <Routes>
      {/* Public routes outside SidebarProvider */}
      <Route path="/privacy" element={<Privacy />} />
      <Route path="/auth" element={<Auth />} />
      <Route path="/lista/:slug" element={<PropertyListPublic />} />
      <Route path="/catalog/imovel" element={<PropertyCatalog />} />
      <Route path="/catalog/obrigado" element={<CatalogThankYou />} />
      <Route path="/catalog/imovel/:code" element={<PropertyPublic />} />
      {/* Protected routes inside SidebarProvider */}
      <Route path="/*" element={
        <SidebarProvider>
          <Routes>
            <Route path="/" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><RootRedirect /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><LeadVault /></ProtectedRoute>} />
            <Route path="/agents" element={<ProtectedRoute allowedRoles={["admin"]}><Agents /></ProtectedRoute>} />
            <Route path="/metrics" element={<ProtectedRoute allowedRoles={["admin"]}><Metrics /></ProtectedRoute>} />
            <Route path="/monitor" element={<Navigate to="/metrics?tab=monitor" replace />} />
            <Route path="/integrations" element={<Navigate to="/settings?tab=integrations" replace />} />
            <Route path="/properties" element={<ProtectedRoute allowedRoles={["admin", "corretor", "marketing", "marketing_lead"]}><Properties /></ProtectedRoute>} />
            <Route path="/agenda" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><CorretorCalendar /></ProtectedRoute>} />
            <Route path="/gamification" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><Gamification /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute allowedRoles={["admin"]}><Settings /></ProtectedRoute>} />
            <Route path="/sales" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><Sales /></ProtectedRoute>} />
            <Route path="/reports" element={<ProtectedRoute allowedRoles={["admin"]}><Reports /></ProtectedRoute>} />
            <Route path="guia" element={<ProtectedRoute allowedRoles={["admin", "corretor", "marketing", "marketing_lead"]}><Guide /></ProtectedRoute>} />
            {/* Marketing Module */}
            <Route path="/marketing" element={<ProtectedRoute allowedRoles={["admin", "marketing", "marketing_lead"]}><MarketingKanban /></ProtectedRoute>} />
            <Route path="/marketing/lista" element={<Navigate to="/marketing" replace />} />
            <Route path="/marketing/pipeline" element={<Navigate to="/marketing" replace />} />
            <Route path="/marketing/list" element={<Navigate to="/marketing" replace />} />
            <Route path="/marketing/calendario" element={<ProtectedRoute allowedRoles={["admin", "marketing", "marketing_lead"]}><MarketingCalendar /></ProtectedRoute>} />
            <Route path="/marketing/ranking" element={<ProtectedRoute allowedRoles={["admin", "marketing", "marketing_lead"]}><MarketingRanking /></ProtectedRoute>} />
            <Route path="/marketing/settings" element={<ProtectedRoute allowedRoles={["admin", "marketing_lead"]}><MarketingSettings /></ProtectedRoute>} />
            <Route path="/marketing/requests" element={<ProtectedRoute allowedRoles={["admin", "corretor"]}><MarketingRequests /></ProtectedRoute>} />
            <Route path="/marketing/meu-desempenho" element={<ProtectedRoute allowedRoles={["admin", "marketing", "marketing_lead"]}><MarketingMyPerformance /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </SidebarProvider>
      } />
    </Routes>
  );
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner position="top-right" richColors />
        <PWAInstallPrompt />
        <PWAUpdatePrompt />
        <NetworkStatusBanner />
        <BackendHealthBanner />
        <BrowserRouter>
          <ErrorBoundary>
            <AuthProvider>
              <AppRoutes />
            </AuthProvider>
          </ErrorBoundary>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
