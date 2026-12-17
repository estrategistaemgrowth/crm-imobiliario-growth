import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLeadDistribution } from "@/hooks/useLeadDistribution";

import { Card, CardContent } from "@/components/ui/card";
import { KPICard } from "@/components/dashboard/KPICard";
import { SystemHealth } from "@/components/dashboard/SystemHealth";
import { AdminInsightsCards } from "@/components/dashboard/AdminInsightsCards";
import { SourceChart } from "@/components/dashboard/SourceChart";
import { resolveLeadOrigin, sourceLabels as sourceLabelsMap } from "@/components/leads/LeadConstants";
import { AdminSalesMetrics } from "@/components/dashboard/AdminSalesMetrics";
import { MyLeadsSection } from "@/components/dashboard/MyLeadsSection";
import { TaskCompleteModal } from "@/components/dashboard/TaskCompleteModal";
import type { PendingTask } from "@/components/dashboard/TaskCompleteModal";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Users,
  Target,
  Clock,
  Zap,
  LayoutDashboard,
  AlertTriangle,
  CheckCircle,
  Loader2,
  TrendingUp,
  Plus,
  List,
  UserCircle,
  ChevronDown,
  ChevronRight,
  Megaphone,
  Trophy,
  BarChart3,
  Star,
  Flame,
  HelpCircle,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { subDays, startOfDay, startOfMonth } from "date-fns";
import { DateRangeFilter, type DateRangePreset } from "@/components/metrics/DateRangeFilter";

interface CorretorProfile {
  id: string;
  name: string;
  email: string | null;
}


export default function Dashboard() {
  const { user, profile, isAdmin, loading: authLoading } = useAuth();
  const [searchParams] = useSearchParams();
  const initialLeadId = searchParams.get("leadId");
  const [view, setView] = useState<"admin" | "agent" | "marketing">("agent");
  const [corretores, setCorretores] = useState<CorretorProfile[]>([]);
  const [selectedCorretorId, setSelectedCorretorId] = useState<string | null>(null);

  // If navigated with leadId, ensure we're on agent view
  useEffect(() => {
    if (initialLeadId && view !== "agent") {
      setView("agent");
    }
  }, [initialLeadId]);

  useEffect(() => {
    if (isAdmin) {
      setView("admin");
      fetchCorretores();
    } else {
      setView("agent");
    }
  }, [isAdmin]);

  async function fetchCorretores() {
    const { data: roles } = await supabase
      .from("user_roles")
      .select("user_id")
      .eq("role", "corretor");

    if (!roles || roles.length === 0) return;

    const ids = roles.map((r) => r.user_id);
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, email")
      .in("id", ids)
      .order("name");

    setCorretores((profiles as CorretorProfile[]) ?? []);
  }

  const agentUserId = isAdmin
    ? (selectedCorretorId ?? user?.id ?? null)
    : (user?.id ?? null);

  const selectedCorretor = corretores.find((c) => c.id === selectedCorretorId);

  if (authLoading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      </AppLayout>
    );
  }

  const agentTitle = isAdmin && selectedCorretor
    ? `Visão de ${selectedCorretor.name}`
    : isAdmin
    ? `Olá, ${profile?.name ?? "Admin"}!`
    : `Olá, ${profile?.name ?? "Corretor"}!`;

  return (
    <AppLayout>
      <PageHeader
        title={
          view === "admin" ? "Dashboard — Vendas"
          : view === "marketing" ? "Dashboard — Marketing"
          : agentTitle
        }
        description={
          view === "admin"
            ? "Visão geral de leads, campanhas e performance do time de vendas"
            : view === "marketing"
            ? "KPIs do time de marketing: cards, tarefas e pontuação"
            : isAdmin && selectedCorretor
            ? `Visualizando dashboard do corretor ${selectedCorretor.name}`
            : "Confira sua cota de leads e próximas tarefas"
        }
        action={
          isAdmin ? (
            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2 sm:gap-3 w-full sm:w-auto">
              {/* Seletor de corretor — aparece só na aba Corretor */}
              {view === "agent" && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <UserCircle className="h-4 w-4 text-muted-foreground shrink-0 hidden sm:block" />
                  <Select
                    value={selectedCorretorId ?? "__self__"}
                    onValueChange={(v) => setSelectedCorretorId(v === "__self__" ? null : v)}
                  >
                    <SelectTrigger className="w-full sm:w-[200px] h-9 text-sm">
                      <SelectValue placeholder="Selecionar corretor" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__self__">
                        <span className="text-muted-foreground italic">Minha visão</span>
                      </SelectItem>
                      {corretores.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}

              <Tabs value={view} onValueChange={(v) => setView(v as "admin" | "agent" | "marketing")}>
                <TabsList className="h-9">
                  <TabsTrigger value="agent" className="gap-1.5 text-xs sm:text-sm px-2.5 sm:px-3">
                    <Target className="h-3.5 w-3.5" />
                    Corretor
                  </TabsTrigger>
                  <TabsTrigger value="admin" className="gap-1.5 text-xs sm:text-sm px-2.5 sm:px-3">
                    <LayoutDashboard className="h-3.5 w-3.5" />
                    Vendas
                  </TabsTrigger>
                  <TabsTrigger value="marketing" className="gap-1.5 text-xs sm:text-sm px-2.5 sm:px-3">
                    <Megaphone className="h-3.5 w-3.5" />
                    Marketing
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          ) : null
        }
      />

      {/* Banner informativo quando admin visualiza corretor */}
      {isAdmin && view === "agent" && selectedCorretor && (
        <div className="mb-4 flex items-center gap-3 rounded-lg border border-primary/30 bg-primary/5 px-4 py-3">
          <UserCircle className="h-4 w-4 text-primary shrink-0" />
          <p className="text-sm text-primary font-medium">
            Você está visualizando o dashboard de <strong>{selectedCorretor.name}</strong>
            {selectedCorretor.email && <span className="text-primary/70 font-normal"> · {selectedCorretor.email}</span>}
          </p>
          <button
            className="ml-auto text-xs text-primary/70 hover:text-primary underline"
            onClick={() => setSelectedCorretorId(null)}
          >
            Voltar para minha visão
          </button>
        </div>
      )}

      {view === "admin" ? (
        <AdminDashboard />
      ) : view === "marketing" ? (
        <MarketingAdminDashboard />
      ) : (
        <AgentDashboard
          userId={agentUserId}
          isAdminViewing={isAdmin && selectedCorretorId !== null}
          initialLeadId={initialLeadId}
        />
      )}
    </AppLayout>
  );
}

// ─── Admin Dashboard ────────────────────────────────────────────────────────

type LeadRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  source: string;
  created_at: string;
  assigned_to: string | null;
  assigned_name?: string;
};

type ModalFilter = "total" | "today" | "qualified" | "em_atendimento" | "corretores" | "sla_losses" | null;

function AdminDashboard() {
  const [stats, setStats] = useState({
    totalLeads: 0,
    newToday: 0,
    qualified: 0,
    avgCpl: 0,
    onlineBrokers: 0,
    totalBrokers: 0,
    slaLossesToday: 0,
    emAtendimento: 0,
  });
  const [sourceData, setSourceData] = useState<Record<string, number>>({});
  const [slaRanking, setSlaRanking] = useState<{ user_id: string; name: string; count: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalFilter, setModalFilter] = useState<ModalFilter>(null);
  const [modalLeads, setModalLeads] = useState<LeadRow[]>([]);
  const [modalLoading, setModalLoading] = useState(false);

  // Date range filter state
  const [datePreset, setDatePreset] = useState<DateRangePreset>("1");
  const [customRange, setCustomRange] = useState<{ from: Date; to: Date }>({
    from: new Date(),
    to: new Date(),
  });

  const dateFrom = useMemo(() => {
    const now = new Date();
    if (datePreset === "1") return startOfDay(now).toISOString();
    if (datePreset === "7") return startOfDay(subDays(now, 6)).toISOString();
    if (datePreset === "30") return startOfMonth(now).toISOString();
    if (datePreset === "custom") return startOfDay(customRange.from).toISOString();
    return startOfDay(now).toISOString();
  }, [datePreset, customRange.from?.getTime()]);

  const dateTo = useMemo(() => {
    if (datePreset === "custom") {
      const end = new Date(customRange.to);
      end.setHours(23, 59, 59, 999);
      return end.toISOString();
    }
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return end.toISOString();
  }, [datePreset, customRange.to?.getTime()]);

  useEffect(() => {
    async function fetchStats() {
      setLoading(true);
      try {
        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
        const [allLeads, todayLeads, qualifiedLeads, metaSpend, presenceRes, brokersRes, slaRes, emAtendRes, slaByAgent] = await Promise.all([
          supabase.from("leads").select("id, cpl, source, created_at")
            .gte("created_at", dateFrom).lte("created_at", dateTo),
          supabase.from("leads").select("id", { count: "exact" }).gte("created_at", today),
          supabase.from("leads").select("id", { count: "exact" }).eq("status", "qualificado")
            .gte("created_at", dateFrom).lte("created_at", dateTo),
          supabase.from("meta_campaigns").select("campaign_id, spend, date_start")
            .gte("date_start", dateFrom.split("T")[0])
            .lte("date_start", dateTo.split("T")[0]),
          supabase.from("corretor_presence").select("user_id").gte("updated_at", today),
          supabase.from("user_roles").select("user_id", { count: "exact" }).eq("role", "corretor"),
          supabase.from("audit_events").select("id", { count: "exact", head: true })
            .eq("action", "SLA_TIMEOUT").gte("created_at", dateFrom).lte("created_at", dateTo),
          supabase.from("leads").select("id", { count: "exact", head: true })
            .eq("status", "em_atendimento"),
          supabase.from("audit_events").select("user_id")
            .eq("action", "SLA_TIMEOUT").gte("created_at", dateFrom).lte("created_at", dateTo),
        ]);

        const leads = allLeads.data ?? [];
        const metaRows = (metaSpend.data ?? []) as any[];
        // With daily granularity, simply sum all daily rows (no deduplication needed)
        const totalSpend = metaRows.reduce((s: number, r: any) => s + (Number(r.spend) || 0), 0);
        const nonManualLeads = leads.filter((l: any) => l.source !== 'manual').length;
        const avgCpl = nonManualLeads > 0 && totalSpend > 0 ? totalSpend / nonManualLeads : 0;

        const bySource: Record<string, number> = {};
        leads.forEach((l: any) => {
          const originKey = resolveLeadOrigin(l);
          const label = sourceLabelsMap[originKey] || originKey;
          bySource[label] = (bySource[label] ?? 0) + 1;
        });

        setStats({
          totalLeads: leads.length,
          newToday: todayLeads.count ?? 0,
          qualified: qualifiedLeads.count ?? 0,
          avgCpl,
          onlineBrokers: (presenceRes.data ?? []).length,
          totalBrokers: brokersRes.count ?? 0,
          slaLossesToday: slaRes.count ?? 0,
          emAtendimento: emAtendRes.count ?? 0,
        });
        setSourceData(bySource);

        // SLA ranking by agent
        const slaAgentCount: Record<string, number> = {};
        (slaByAgent.data ?? []).forEach((e: any) => {
          if (e.user_id) slaAgentCount[e.user_id] = (slaAgentCount[e.user_id] ?? 0) + 1;
        });
        const slaAgentIds = Object.keys(slaAgentCount);
        if (slaAgentIds.length > 0) {
          const { data: slaProfiles } = await supabase.from("profiles").select("id, name").in("id", slaAgentIds);
          const slaProfileMap: Record<string, string> = {};
          (slaProfiles ?? []).forEach((p: any) => { slaProfileMap[p.id] = p.name; });
          const ranking = Object.entries(slaAgentCount)
            .map(([user_id, count]) => ({ user_id, name: slaProfileMap[user_id] ?? "Corretor", count }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 10);
          setSlaRanking(ranking);
        } else {
          setSlaRanking([]);
        }
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, [dateFrom, dateTo]);

  async function openModal(filter: ModalFilter) {
    setModalFilter(filter);
    setModalLoading(true);
    try {
      if (filter === "corretores") {
        // Fetch online agents (presence within 90s) + all agents who logged in today
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const onlineThreshold = new Date(Date.now() - 90_000).toISOString();

        const [onlineRes, allCorretores] = await Promise.all([
          supabase.from("corretor_presence").select("user_id, status, updated_at").gte("updated_at", today.toISOString()),
          supabase.from("profiles").select("id, name, email, phone, avatar_url").in("id",
            (await supabase.from("user_roles").select("user_id").eq("role", "corretor")).data?.map((r: any) => r.user_id) ?? []
          ),
        ]);

        const presenceMap = new Map<string, { status: string; updated_at: string }>();
        (onlineRes.data ?? []).forEach((p: any) => presenceMap.set(p.user_id, p));

        const rows = (allCorretores.data ?? []).filter((p: any) => presenceMap.has(p.id)).map((p: any) => {
          const presence = presenceMap.get(p.id)!;
          const isOnlineNow = presence.status === "online" && new Date(presence.updated_at) >= new Date(onlineThreshold);
          return {
            id: p.id, name: p.name, email: p.email, phone: p.phone,
            status: isOnlineNow ? "online" : "offline",
            source: "", created_at: presence.updated_at, assigned_to: null, assigned_name: undefined,
            _isOnline: isOnlineNow, _lastSeen: presence.updated_at,
          };
        }).sort((a: any, b: any) => (a._isOnline === b._isOnline ? 0 : a._isOnline ? -1 : 1));

        setModalLeads(rows as any);
        return;
      }

      if (filter === "sla_losses") {
        // Fetch SLA_TIMEOUT + subsequent LEAD_DISTRIBUTED to show who lost and who received
        const [slaRes2, distRes] = await Promise.all([
          supabase.from("audit_events")
            .select("id, lead_id, user_id, metadata, created_at")
            .eq("action", "SLA_TIMEOUT")
            .gte("created_at", dateFrom).lte("created_at", dateTo)
            .order("created_at", { ascending: false }),
          supabase.from("audit_events")
            .select("lead_id, metadata, created_at")
            .eq("action", "LEAD_DISTRIBUTED")
            .gte("created_at", dateFrom).lte("created_at", dateTo)
            .order("created_at", { ascending: true }),
        ]);

        // Build map: lead_id -> first redistribution after each SLA timeout
        const distByLead = new Map<string, { from: string | null; to: string | null }>();
        (distRes.data ?? []).forEach((d: any) => {
          if (d.lead_id && !distByLead.has(d.lead_id)) {
            distByLead.set(d.lead_id, { from: d.metadata?.from ?? null, to: d.metadata?.to ?? null });
          }
        });

        const userIds = [...new Set((slaRes2.data ?? []).filter((e: any) => e.user_id).map((e: any) => e.user_id))];
        const profileMap: Record<string, string> = {};
        if (userIds.length > 0) {
          const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", userIds);
          (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });
        }

        // Fetch current lead status + source
        const leadIds = [...new Set((slaRes2.data ?? []).filter((e: any) => e.lead_id).map((e: any) => e.lead_id))];
        const leadInfoMap: Record<string, { status: string; source: string; phone: string | null }> = {};
        if (leadIds.length > 0) {
          const { data: leadInfos } = await supabase.from("leads").select("id, status, source, phone").in("id", leadIds);
          (leadInfos ?? []).forEach((l: any) => { leadInfoMap[l.id] = { status: l.status, source: l.source, phone: l.phone }; });
        }

        const rows = (slaRes2.data ?? []).map((evt: any) => {
          const dist = evt.lead_id ? distByLead.get(evt.lead_id) : null;
          const leadInfo = evt.lead_id ? leadInfoMap[evt.lead_id] : null;
          return {
            id: evt.id,
            name: evt.metadata?.lead_name ?? "Lead",
            phone: leadInfo?.phone ?? null,
            email: null,
            status: leadInfo?.status ?? "timeout",
            source: leadInfo?.source ?? "",
            created_at: evt.created_at,
            assigned_to: evt.user_id,
            assigned_name: profileMap[evt.user_id] ?? "—",
            _lost_by: dist?.from ?? profileMap[evt.user_id] ?? "—",
            _received_by: dist?.to ?? null,
          };
        });

        setModalLeads(rows as any);
        return;
      }

      const today = new Date().toISOString().split("T")[0];
      let query = supabase
        .from("leads")
        .select("id, name, email, phone, status, source, created_at, assigned_to")
        .order("created_at", { ascending: false });

      if (filter === "today") query = query.gte("created_at", today);
      if (filter === "qualified") query = query.eq("status", "qualificado");
      if (filter === "em_atendimento") query = query.eq("status", "em_atendimento");

      const { data: leads } = await query;
      const rows = (leads ?? []) as LeadRow[];

      const agentIds = [...new Set(rows.filter(l => l.assigned_to).map(l => l.assigned_to!))] ;
      const profileMap: Record<string, string> = {};
      if (agentIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, name")
          .in("id", agentIds);
        (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });
      }

      setModalLeads(rows.map(l => ({ ...l, assigned_name: l.assigned_to ? profileMap[l.assigned_to] ?? "Sem nome" : undefined })));
    } finally {
      setModalLoading(false);
    }
  }

  const modalTitle: Record<string, string> = {
    total: "Todos os Leads",
    today: "Leads de Hoje",
    qualified: "Leads Qualificados",
    em_atendimento: "Leads em Atendimento",
    sla_losses: "Leads Perdidos por SLA",
    corretores: "Corretores Ativos Hoje",
  };

  const STATUS_LABELS: Record<string, string> = {
    novo: "Novo",
    em_atendimento: "Em Atendimento",
    qualificado: "Visita agendada",
    perdido: "Perdido",
    duplicado: "Duplicado",
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Date Range Filter */}
      <div className="flex items-center justify-between">
        <SystemHealth />
      </div>

      <div className="flex justify-end">
        <DateRangeFilter
          value={datePreset}
          onChange={setDatePreset}
          customRange={customRange}
          onCustomRangeChange={(range) => {
            setCustomRange(range);
            setDatePreset("custom");
          }}
        />
      </div>

      {/* KPI Cards animadas */}
      <div className="grid grid-cols-2 gap-2 sm:gap-3 md:grid-cols-3 xl:grid-cols-6 auto-rows-fr">
        {[
          { title: "Leads", value: stats.totalLeads, icon: Users, variant: "primary" as const, filter: "total" as ModalFilter, delay: "0ms" },
          { title: "Novos Hoje", value: stats.newToday, icon: TrendingUp, variant: "success" as const, filter: "today" as ModalFilter, delay: "60ms" },
          { title: "Qualificados", value: stats.qualified, icon: Target, variant: "success" as const, filter: "qualified" as ModalFilter, delay: "120ms" },
          { title: "Em Atendimento", value: stats.emAtendimento, icon: Clock, variant: "primary" as const, filter: "em_atendimento" as ModalFilter, delay: "180ms" },
          { title: "Perdidos SLA", value: stats.slaLossesToday, icon: AlertTriangle, variant: stats.slaLossesToday > 0 ? "warning" as const : "success" as const, filter: "sla_losses" as ModalFilter, delay: "210ms" },
          { title: "Corretores", value: stats.onlineBrokers, icon: Zap, variant: "warning" as const, filter: "corretores" as ModalFilter, delay: "240ms", changeLabel: `${stats.totalBrokers} total · ativos hoje` },
        ].map((kpi) => (
          <div
            key={kpi.title}
            className="animate-slide-up"
            style={{ animationDelay: kpi.delay, animationFillMode: "both" }}
           >
             <KPICard title={kpi.title} value={kpi.value} icon={kpi.icon} variant={kpi.variant} changeLabel={(kpi as any).changeLabel} onClick={() => kpi.filter && openModal(kpi.filter!)} className="h-full" />
          </div>
        ))}
      </div>

      {/* Insights Cards */}
      <div className="animate-slide-up" style={{ animationDelay: "200ms", animationFillMode: "both" }}>
        <AdminInsightsCards dateFrom={dateFrom} dateTo={dateTo} />
      </div>

      {/* Sales Metrics: Visitas, Perdas, Objeções, Ganhos, Imóveis, Origens */}
      <div className="animate-slide-up" style={{ animationDelay: "240ms", animationFillMode: "both" }}>
        <AdminSalesMetrics dateFrom={dateFrom} dateTo={dateTo} />
      </div>

      {Object.keys(sourceData).length > 0 && (
        <div className="animate-slide-up" style={{ animationDelay: "280ms", animationFillMode: "both" }}>
          <SourceChart data={sourceData} />
        </div>
      )}

      {/* Ranking SLA Losses por Corretor */}
      {slaRanking.length > 0 && (
        <div className="animate-slide-up" style={{ animationDelay: "320ms", animationFillMode: "both" }}>
          <Card>
            <CardContent className="p-4 sm:p-6">
              <div className="flex items-center gap-2 mb-4">
                <AlertTriangle className="h-5 w-5 text-destructive" />
                <h3 className="font-semibold text-sm sm:text-base">Corretores com mais perdas por SLA</h3>
              </div>
              <div className="space-y-2">
                {slaRanking.map((agent, idx) => {
                  const maxCount = slaRanking[0]?.count ?? 1;
                  const pct = Math.round((agent.count / maxCount) * 100);
                  return (
                    <div key={agent.user_id} className="flex items-center gap-3">
                      <span className={cn(
                        "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                        idx === 0 ? "bg-destructive/15 text-destructive" :
                        idx === 1 ? "bg-warning/15 text-warning" :
                        idx === 2 ? "bg-warning/10 text-warning/80" :
                        "bg-muted text-muted-foreground"
                      )}>
                        {idx + 1}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between mb-1">
                          <p className="text-sm font-medium truncate">{agent.name}</p>
                          <span className="text-sm font-bold text-destructive shrink-0 ml-2">{agent.count}x</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                          <div
                            className={cn(
                              "h-full rounded-full transition-all",
                              idx === 0 ? "bg-destructive" : idx < 3 ? "bg-warning" : "bg-muted-foreground/40"
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={modalFilter !== null} onOpenChange={(open) => { if (!open) setModalFilter(null); }}>
        <DialogContent className="sm:max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>{modalFilter ? modalTitle[modalFilter] : ""}</DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            {modalLoading ? (
              <div className="flex items-center justify-center h-32">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
              </div>
            ) : modalLeads.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                {modalFilter === "corretores" ? "Nenhum corretor ativo hoje." : "Nenhum lead encontrado."}
              </p>
            ) : modalFilter === "corretores" ? (
              <div className="space-y-2">
                {modalLeads.map((agent: any) => (
                  <div key={agent.id} className="rounded-lg border bg-muted/30 p-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="relative shrink-0">
                        <div className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-bold">
                          {agent.name?.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()}
                        </div>
                        <span className={cn(
                          "absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-background",
                          agent._isOnline ? "bg-success" : "bg-muted-foreground/40"
                        )} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-sm truncate">{agent.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{agent.email ?? agent.phone ?? "—"}</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={cn(
                        "inline-block text-xs px-2 py-0.5 rounded-full font-medium",
                        agent._isOnline ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
                      )}>
                        {agent._isOnline ? "Online agora" : "Offline"}
                      </span>
                      <p className="text-[10px] text-muted-foreground mt-0.5">
                        Último acesso: {new Date(agent._lastSeen).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            ) : modalFilter === "sla_losses" ? (
              <div className="space-y-2">
                {modalLeads.map((lead: any) => (
                  <div key={lead.id} className="rounded-lg border bg-muted/30 p-3 space-y-2">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{lead.name}</p>
                        <p className="text-xs text-muted-foreground">{lead.phone ?? "—"}</p>
                        <p className="text-xs text-muted-foreground">
                          Origem: <span className="font-medium">{lead.source}</span>
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="inline-block text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                          {STATUS_LABELS[lead.status] ?? lead.status}
                        </span>
                        <p className="text-[10px] text-muted-foreground mt-1">
                          {new Date(lead.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs border-t pt-2 border-border/50">
                      <div className="flex items-center gap-1 text-destructive">
                        <AlertTriangle className="h-3 w-3" />
                        <span>Perdeu: <strong>{lead._lost_by}</strong></span>
                      </div>
                      {lead._received_by ? (
                        <div className="flex items-center gap-1 text-success">
                          <CheckCircle className="h-3 w-3" />
                          <span>Recebeu: <strong>{lead._received_by}</strong></span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic">Retornou ao pool</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {modalLeads.map((lead) => (
                  <div key={lead.id} className="rounded-lg border bg-muted/30 p-3 flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{lead.name}</p>
                      <p className="text-xs text-muted-foreground">{lead.phone ?? lead.email ?? "—"}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Origem: <span className="font-medium">{lead.source}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <div>
                        <span className="inline-block text-xs px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium">
                          {STATUS_LABELS[lead.status] ?? lead.status}
                        </span>
                      </div>
                      {lead.assigned_name ? (
                        <p className="text-xs text-muted-foreground">
                          👤 {lead.assigned_name}
                        </p>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">Sem corretor</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <DialogFooter className="pt-2">
            <Button variant="outline" onClick={() => setModalFilter(null)}>Fechar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ─── Agent Dashboard ────────────────────────────────────────────────────────

function AgentDashboard({ userId, isAdminViewing = false, initialLeadId }: { userId: string | null; isAdminViewing?: boolean; initialLeadId?: string | null }) {
  const { quota, pendingTasks, loading, canReceiveMore, refresh, completeTask } =
    useLeadDistribution(userId);
  const [requesting, setRequesting] = useState(false);
  const [activeTask, setActiveTask] = useState<PendingTask | null>(null);
  const [blockModal, setBlockModal] = useState<{ open: boolean; error: string; message: string; tasks: any[] }>({
    open: false,
    error: "",
    message: "",
    tasks: [],
  });
  const [taskBlockModal, setTaskBlockModal] = useState(false);
  const [taskBlockReason, setTaskBlockReason] = useState<string | undefined>(undefined);
  const [taskStats, setTaskStats] = useState<{ total: number; done: number; pct: number } | null>(null);
  const [leadNames, setLeadNames] = useState<Record<string, string>>({});
  const [taskPage, setTaskPage] = useState(0);
  const [collapsedLeads, setCollapsedLeads] = useState<Record<string, boolean>>({});
  const [openLeadsCount, setOpenLeadsCount] = useState(0);
  const [poolCount, setPoolCount] = useState(0);
  const [assignmentsToday, setAssignmentsToday] = useState(0);
  const [slaLossesToday, setSlaLossesToday] = useState(0);
  const [emAtendimentoCount, setEmAtendimentoCount] = useState(0);
  const [gamification, setGamification] = useState<{ level: number; total_points: number; streak: number } | null>(null);
  const [gamificationSheet, setGamificationSheet] = useState(false);
  const [recentScoreEvents, setRecentScoreEvents] = useState<any[]>([]);
  const [quotaSettings, setQuotaSettings] = useState<{ base_limit: number; min_completion_pct: number }>({ base_limit: 15, min_completion_pct: 50 });
  const TASKS_PER_PAGE = 3; // leads por página

  // Fetch quota settings from gamification_settings
  useEffect(() => {
    supabase
      .from("gamification_settings")
      .select("key, value")
      .eq("key", "quota")
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) {
          const v = data.value as any;
          setQuotaSettings({
            base_limit: v.base_limit ?? 15,
            min_completion_pct: v.min_completion_pct ?? 50,
          });
        }
      });
  }, []);

  // Fetch open leads count + pool count
  useEffect(() => {
    if (!userId) return;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    let isMounted = true;

    async function fetchCounts() {
      const todayStr = new Date().toISOString().split("T")[0];
      const todayISO = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()).toISOString();
      const [openRes, poolRes, quotaRes, slaRes, emAtendRes] = await Promise.all([
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("assigned_to", userId)
          .in("status", ["novo", "em_atendimento"]),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .is("assigned_to", null)
          .eq("status", "novo"),
        supabase
          .from("daily_quota")
          .select("released_count")
          .eq("user_id", userId)
          .eq("date", todayStr)
          .maybeSingle(),
        supabase
          .from("audit_events")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .eq("action", "SLA_TIMEOUT")
          .gte("created_at", todayISO),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("assigned_to", userId)
          .eq("status", "em_atendimento"),
      ]);
      if (!isMounted) return;
      setOpenLeadsCount(openRes.count ?? 0);
      setPoolCount(poolRes.count ?? 0);
      setAssignmentsToday(quotaRes.data?.released_count ?? 0);
      setSlaLossesToday(slaRes.count ?? 0);
      setEmAtendimentoCount(emAtendRes.count ?? 0);
    }
    fetchCounts();

    // Realtime: debounced refresh to avoid flickering during SLA cascades
    function debouncedRefresh() {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        if (!isMounted) return;
        fetchCounts();
        refresh({ silent: true });
      }, 350);
    }

    const channel = supabase
      .channel(`dashboard-leads-${userId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "leads" },
        debouncedRefresh
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "lead_tasks" },
        debouncedRefresh
      )
      .subscribe();

    return () => {
      isMounted = false;
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  // Fetch gamification data
  useEffect(() => {
    if (!userId) return;
    async function fetchGamification() {
      const [scoreRes, eventsRes] = await Promise.all([
        supabase.from("agent_scores").select("level, total_points, streak").eq("user_id", userId).maybeSingle(),
        supabase.from("score_events").select("reason, points, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(8),
      ]);
      setGamification(scoreRes.data ?? { level: 1, total_points: 0, streak: 0 });
      setRecentScoreEvents(eventsRes.data ?? []);
    }
    fetchGamification();
  }, [userId]);

  // Auto-push removed — leads are now distributed automatically regardless of presence

  function toggleLeadCollapse(leadId: string) {
    setCollapsedLeads((prev) => ({ ...prev, [leadId]: prev[leadId] === false ? true : false }));
  }

  // Fetch lead names whenever pendingTasks changes
  useEffect(() => {
    const ids = [...new Set(pendingTasks.map((t) => t.lead_id).filter(Boolean))];
    if (ids.length === 0) return;
    supabase
      .from("leads")
      .select("id, name")
      .in("id", ids)
      .then(({ data }) => {
        if (!data) return;
        const map: Record<string, string> = {};
        data.forEach((l) => { map[l.id] = l.name; });
        setLeadNames(map);
      });
  }, [pendingTasks]);

  // Check if corretor can request more leads using saved unlock rules
  async function checkTaskCompletion(): Promise<{ allowed: boolean; total: number; done: number; pct: number; reason?: string }> {
    if (!userId) return { allowed: false, total: 0, done: 0, pct: 0 };

    // Fetch all non-cancelled lead_tasks for this user
    const { data: tasks } = await supabase
      .from("lead_tasks")
      .select("status")
      .eq("user_id", userId)
      .in("status", ["pending", "done"]);

    const all = (tasks ?? []) as { status: string }[];
    const total = all.length;
    const done = all.filter((t) => t.status === "done").length;
    const pct = total === 0 ? 100 : Math.round((done / total) * 100);

    // No tasks → allowed
    if (total === 0) return { allowed: true, total, done, pct };

    // Dynamic completion % from settings
    if (pct < quotaSettings.min_completion_pct) {
      return { 
        allowed: false, total, done, pct, 
        reason: `Complete pelo menos ${quotaSettings.min_completion_pct}% das tarefas para solicitar mais leads (atual: ${pct}%)` 
      };
    }

    return { allowed: true, total, done, pct };
  }

  async function handleRequestLead() {
    if (!userId) return;
    setRequesting(true);
    console.log("[RequestLead] Iniciando solicitação para userId:", userId);
    try {
      // ── Rule: check unlock rules from gamification settings ──
      const { allowed, total, done, pct, reason } = await checkTaskCompletion();
      console.log("[RequestLead] checkTaskCompletion:", { allowed, total, done, pct, reason });
      if (!allowed) {
        setTaskStats({ total, done, pct });
        setTaskBlockReason(reason);
        setTaskBlockModal(true);
        setRequesting(false);
        return;
      }

      console.log("[RequestLead] Chamando release_next_lead...");
      const { data, error } = await supabase.rpc("release_next_lead", {
        p_user_id: userId,
      });

      console.log("[RequestLead] Resultado:", { data, error });

      if (error) throw error;

      const result = data as any;

      if (result?.success) {
        const leadName = result.lead?.name ?? "Novo lead";
        toast.success(`Lead atribuído: ${leadName}! 🎉`, {
          description: "Acesse Oportunidades para ver os detalhes e registrar as tarefas D0.",
        });
        refresh();
      } else {
        console.warn("[RequestLead] Bloqueado:", result);
        setBlockModal({
          open: true,
          error: result?.error ?? "unknown",
          message: result?.message ?? "Não foi possível obter um lead.",
          tasks: result?.pending_tasks ?? [],
        });
      }
    } catch (err: any) {
      console.error("[RequestLead] Erro:", err);
      toast.error("Erro ao solicitar lead: " + (err.message ?? "erro desconhecido"));
    } finally {
      setRequesting(false);
    }
  }

  // Safety timeout: if loading takes >8s, force render anyway
  const [forceShow, setForceShow] = useState(false);
  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setForceShow(true), 8000);
    return () => clearTimeout(timer);
  }, [loading]);

  if (loading && !forceShow) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const TASK_LABELS: Record<string, string> = {
    FIRST_MESSAGE_SENT: "1ª Mensagem Enviada",
    FOLLOWUP_SCHEDULED: "Follow-up Agendado",
    OBJECTION_LOGGED: "Objeção Registrada",
    FOLLOWUP_DONE: "Follow-up Realizado",
    VISIT_SCHEDULED: "Visita Agendada",
  };


  const quotaEmoji = openLeadsCount === 0 ? "🚀" : openLeadsCount >= 5 ? "🔥" : "💪";
  const motivationalMsg = openLeadsCount === 0
    ? "Solicite seu próximo lead!"
    : openLeadsCount >= 5
    ? "Vários leads em aberto, foco total!"
    : "Bom ritmo! Atenda seus leads!";

  return (
    <div className="space-y-5 min-w-0 max-w-full overflow-x-hidden">

      {/* ── Hero Banner motivacional ── */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary via-blue-600 to-accent p-4 sm:p-6 text-white animate-slide-up max-w-full">
        {/* Decoração de fundo — clipped by parent overflow-hidden */}
        <div className="absolute -top-8 -right-8 w-32 sm:w-40 h-32 sm:h-40 rounded-full bg-white/5 animate-float" />
        <div className="absolute -bottom-6 -left-4 w-24 sm:w-28 h-24 sm:h-28 rounded-full bg-white/5 animate-float" style={{ animationDelay: "1s" }} />
        <div className="relative flex items-center justify-between gap-3 flex-wrap min-w-0">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-2xl animate-float">{quotaEmoji}</span>
              <p className="text-white/80 text-sm font-medium">{motivationalMsg}</p>
            </div>
            <h2 className="text-2xl font-bold">
              {openLeadsCount} <span className="text-white/60">lead{openLeadsCount !== 1 ? "s" : ""} em aberto</span>
              <TooltipProvider delayDuration={200}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <HelpCircle className="inline h-4 w-4 text-white/50 hover:text-white/80 transition-colors cursor-help ml-1" />
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="max-w-[240px] text-xs">
                    Total de leads atribuídos a você com status "Novo" ou "Em Atendimento" (acumulado, não apenas do dia).
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-3">
              {quota?.bonus_limit ? (
                <span className="inline-flex items-center gap-1 bg-white/20 text-white text-xs px-2.5 py-1 rounded-full font-semibold">
                  <Zap className="h-3 w-3" /> +{quota.bonus_limit} bônus ativo!
                </span>
              ) : null}
              {poolCount > 0 && (
                <span className="inline-flex items-center gap-1 bg-white/20 text-white text-xs px-2.5 py-1 rounded-full font-semibold">
                  📦 {poolCount} lead{poolCount !== 1 ? "s" : ""} no pool
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-col items-end gap-2">
            <div className="w-20 h-20 shrink-0 rounded-full bg-white/15 flex items-center justify-center">
              <span className="text-white font-bold text-2xl">{openLeadsCount}</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── BOTÃO SOLICITAR LEAD ── */}
      <div className="animate-slide-up" style={{ animationDelay: "100ms", animationFillMode: "both" }}>
          <Button
            className={cn(
              "w-full h-14 text-base font-bold gap-3 rounded-xl transition-all duration-200",
              "bg-gradient-to-r from-primary to-blue-600 hover:from-primary/90 hover:to-blue-600/90",
              "shadow-lg hover:shadow-xl hover:-translate-y-0.5",
              "btn-glow animate-glow-pulse",
              requesting && "opacity-60"
            )}
            size="lg"
            onClick={handleRequestLead}
            disabled={requesting}
          >
            {requesting ? (
              <><Loader2 className="h-5 w-5 animate-spin" /> Buscando lead...</>
            ) : (
              <><Plus className="h-5 w-5 animate-bounce" /> Solicitar Próximo Lead 🚀</>
            )}
          </Button>
          <p className="text-center text-xs text-muted-foreground mt-2 animate-fade-in">
            💡 Complete {quotaSettings.min_completion_pct}% das tarefas para solicitar leads extras
          </p>
        </div>

      <div className="grid gap-5 lg:grid-cols-3 min-w-0 max-w-full">
        {/* ── Coluna esquerda ── */}
        <div className="lg:col-span-2 space-y-5 min-w-0 max-w-full overflow-hidden">

          {/* Quick stats */}
          <div className="grid gap-2 sm:gap-3 grid-cols-2 md:grid-cols-4 min-w-0">
            {[
              { label: "Leads Liberados", mobileLabel: "Liberados", value: assignmentsToday, color: "from-primary/20 to-blue-400/20", textColor: "text-primary", delay: "120ms", tooltip: "Quantidade de leads atribuídos a você hoje (inclui redistribuições por SLA)." },
              { label: "Em Atendimento", mobileLabel: "Atendendo", value: emAtendimentoCount, color: "from-blue-400/20 to-cyan-400/20", textColor: "text-primary", delay: "150ms", tooltip: "Leads que você está atendendo ativamente (status 'Em Atendimento')." },
              { label: "Perdidos por SLA", mobileLabel: "Perdidos SLA", value: slaLossesToday, color: slaLossesToday > 0 ? "from-destructive/20 to-red-400/20" : "from-success/20 to-emerald-400/20", textColor: slaLossesToday > 0 ? "text-destructive" : "text-success", delay: "180ms", tooltip: "Leads redistribuídos hoje porque o SLA de 10 min expirou sem primeiro contato." },
              { label: "Tarefas Pendentes", mobileLabel: "Pendentes", value: pendingTasks.length, color: pendingTasks.length > 0 ? "from-warning/20 to-orange-400/20" : "from-success/20 to-emerald-400/20", textColor: pendingTasks.length > 0 ? "text-warning" : "text-success", delay: "210ms", tooltip: "Tarefas pendentes de todos os seus leads." },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className={cn("rounded-xl p-3 sm:p-4 bg-gradient-to-br border card-hover animate-slide-up overflow-hidden", kpi.color)}
                style={{ animationDelay: kpi.delay, animationFillMode: "both" }}
              >
                <div className="flex items-center gap-1.5 mb-1">
                  <p className="text-[10px] sm:text-xs text-muted-foreground font-medium truncate">
                    <span className="sm:hidden">{kpi.mobileLabel}</span>
                    <span className="hidden sm:inline">{kpi.label}</span>
                  </p>
                  <TooltipProvider delayDuration={200}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <HelpCircle className="h-3 w-3 text-muted-foreground/50 hover:text-muted-foreground transition-colors cursor-help shrink-0" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="max-w-[220px] text-xs">
                        {kpi.tooltip}
                      </TooltipContent>
                    </Tooltip>
                  </TooltipProvider>
                </div>
                <p className={cn("text-xl sm:text-2xl font-bold animate-count-up", kpi.textColor)}>{kpi.value}</p>
              </div>
            ))}
          </div>




          {/* ── Meus Leads ── */}
          {userId && (
            <div className="animate-slide-up" style={{ animationDelay: "260ms", animationFillMode: "both" }}>
              <MyLeadsSection userId={userId} onRefresh={refresh} initialLeadId={initialLeadId} suppressSlaToasts={isAdminViewing} />
            </div>
          )}

          {/* Pending Tasks */}
          {(() => {
            const grouped: Record<string, typeof pendingTasks> = {};
            pendingTasks.forEach((t) => {
              if (!grouped[t.lead_id]) grouped[t.lead_id] = [];
              grouped[t.lead_id].push(t);
            });
            const leadGroups = Object.entries(grouped);
            const totalPages = Math.ceil(leadGroups.length / TASKS_PER_PAGE);
            const paginated = leadGroups.slice(taskPage * TASKS_PER_PAGE, (taskPage + 1) * TASKS_PER_PAGE);

            return (
              <div className="animate-slide-up" style={{ animationDelay: "320ms", animationFillMode: "both" }}>
                <div className="flex items-center justify-between mb-3">
                  <h2 id="tarefas-pendentes" className="text-lg font-semibold flex items-center gap-2">
                    {pendingTasks.length > 0 ? "⏳" : "✅"} Tarefas Pendentes
                  </h2>
                  <span className={cn(
                    "text-xs px-2.5 py-1 rounded-full font-semibold",
                    pendingTasks.length > 0 ? "bg-warning/15 text-warning" : "bg-success/15 text-success"
                  )}>
                    {pendingTasks.length} pendente{pendingTasks.length !== 1 ? "s" : ""}
                  </span>
                </div>

                {pendingTasks.length === 0 ? (
                  <div className="rounded-xl border bg-gradient-to-br from-success/5 to-emerald-50 p-8 text-center animate-pop">
                    <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/15 flex items-center justify-center animate-float">
                      <CheckCircle className="h-8 w-8 text-success" />
                    </div>
                    <h3 className="font-bold mb-1 text-success">Incrível! Tudo em dia! 🎉</h3>
                    <p className="text-sm text-muted-foreground">Continue assim para manter o bônus de leads.</p>
                  </div>
                ) : (
                  <>
                    <div className="space-y-3">
                      {paginated.map(([leadId, tasks], groupIdx) => {
                        const leadName = leadNames[leadId] ?? "Carregando...";
                        const isCollapsed = collapsedLeads[leadId] !== false;
                        return (
                          <div
                            key={leadId}
                            className="rounded-xl border bg-card overflow-hidden card-hover animate-slide-up"
                            style={{ animationDelay: `${groupIdx * 60}ms`, animationFillMode: "both" }}
                          >
                            <button
                              className="w-full flex items-center gap-2 sm:gap-3 px-3 sm:px-4 py-3 bg-gradient-to-r from-muted/40 to-transparent border-b hover:from-muted/60 transition-all text-left min-w-0"
                              onClick={() => toggleLeadCollapse(leadId)}
                            >
                              <div className="w-7 h-7 rounded-full bg-primary/15 flex items-center justify-center shrink-0">
                                <List className="h-3.5 w-3.5 text-primary" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-sm truncate">{leadName}</p>
                              </div>
                              <Badge variant="outline" className="text-xs shrink-0 bg-warning/10 border-warning/30 text-warning">
                                {tasks.length} tarefa{tasks.length !== 1 ? "s" : ""}
                              </Badge>
                              <div className="ml-1 text-muted-foreground transition-transform duration-200" style={{ transform: isCollapsed ? "rotate(-90deg)" : "rotate(0deg)" }}>
                                <ChevronDown className="h-4 w-4" />
                              </div>
                            </button>

                            {!isCollapsed && (
                              <div className="divide-y divide-border/50">
                                {tasks.map((task) => (
                                  <button
                                    key={task.id}
                                    className="w-full px-4 py-3 flex items-center justify-between hover:bg-primary/5 transition-all text-left group cursor-pointer"
                                    onClick={() => setActiveTask(task as PendingTask)}
                                  >
                                    <div className="flex items-center gap-3">
                                      <div className="w-7 h-7 rounded-full bg-warning/10 flex items-center justify-center group-hover:bg-primary/10 group-hover:scale-110 transition-all shrink-0">
                                        <Clock className="h-3.5 w-3.5 text-warning group-hover:text-primary transition-colors" />
                                      </div>
                                      <div>
                                        <p className="font-medium text-sm">
                                          {TASK_LABELS[task.task_type] ?? task.task_type.replace(/_/g, " ")}
                                        </p>
                                        <p className="text-xs text-muted-foreground">
                                          {task.required_day_offset === 0 ? "📅 D0 — Hoje" : `📆 D+${task.required_day_offset} — Dia seguinte`}
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="text-xs text-primary opacity-0 group-hover:opacity-100 transition-all font-semibold translate-x-2 group-hover:translate-x-0">
                                        Registrar →
                                      </span>
                                    </div>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {totalPages > 1 && (
                      <div className="flex items-center justify-between mt-4">
                        <button
                          disabled={taskPage === 0}
                          onClick={() => setTaskPage((p) => p - 1)}
                          className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border bg-background hover:bg-muted/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-105"
                        >
                          ← Anterior
                        </button>
                        <span className="text-xs text-muted-foreground">
                          {taskPage + 1} / {totalPages} · {leadGroups.length} leads
                        </span>
                        <button
                          disabled={taskPage >= totalPages - 1}
                          onClick={() => setTaskPage((p) => p + 1)}
                          className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border bg-background hover:bg-muted/50 disabled:opacity-40 disabled:cursor-not-allowed transition-all hover:scale-105"
                        >
                          Próxima →
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })()}

          {/* Marketing Tasks assigned to this corretor */}
          {userId && <MarketingTasksSection userId={userId} />}
        </div>

        {/* ── Coluna direita ── */}
        <div className="space-y-5">
          {/* Motivação contextual */}
          <div className={cn(
            "rounded-xl p-5 border animate-slide-up relative overflow-hidden",
            canReceiveMore
              ? "bg-gradient-to-br from-primary/10 via-blue-50/50 to-accent/10 border-primary/20"
              : "bg-gradient-to-br from-success/10 to-emerald-50/50 border-success/20"
          )} style={{ animationDelay: "140ms", animationFillMode: "both" }}>
            <div className="absolute top-2 right-2 text-3xl animate-float opacity-30">
              {canReceiveMore ? "🎯" : "🏆"}
            </div>
            <div className="flex items-start gap-3">
              <div className={cn(
                "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                canReceiveMore ? "bg-primary/20" : "bg-success/20"
              )}>
                <TrendingUp className={cn("h-5 w-5", canReceiveMore ? "text-primary" : "text-success")} />
              </div>
              <div>
                <h4 className="font-semibold text-sm mb-1">
                  {canReceiveMore ? "🚀 Você pode receber mais leads!" : "✅ Cota completa hoje!"}
                </h4>
                <p className="text-xs text-muted-foreground">
                  {canReceiveMore
                    ? "Complete as tarefas D0 para liberar +5 leads bônus."
                    : "Você deu o máximo hoje. Conclua D+1 para manter bônus amanhã."}
                </p>
              </div>
            </div>
          </div>

          {/* Como funciona — compacto */}
          <div className="rounded-xl border bg-card p-5 animate-slide-up" style={{ animationDelay: "200ms", animationFillMode: "both" }}>
            <h3 className="font-semibold text-sm mb-4 flex items-center gap-2">
              <span className="text-base">📋</span> Como funciona a cota
            </h3>
            <div className="space-y-3">
               {[
                { num: "1", color: "bg-primary/10 text-primary", title: "Distribuição automática", desc: `Leads chegam e são distribuídos aleatoriamente até ${quotaSettings.base_limit}/dia por corretor.` },
                { num: "⏱", color: "bg-warning/10 text-warning", title: "SLA: 10 minutos", desc: "Chame no WhatsApp e registre a 1ª mensagem em até 10 min ou o lead será redistribuído." },
                { num: "🔓", color: "bg-success/10 text-success", title: "Solicitar mais leads", desc: `Complete pelo menos ${quotaSettings.min_completion_pct}% das tarefas para desbloquear o botão de solicitar mais leads.` },
                { num: "!", color: "bg-destructive/10 text-destructive", title: "Penalidade D+1", desc: "Menos de 50% das tarefas = limite cai para 5 no dia seguinte." },
              ].map((item) => (
                <div key={item.num} className="flex items-start gap-3 group">
                  <div className={cn("w-6 h-6 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-xs font-bold transition-transform group-hover:scale-110", item.color)}>
                    {item.num}
                  </div>
                  <div>
                    <p className="font-medium text-xs text-foreground">{item.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Atalho para Oportunidades */}
          <a
            href="/leads"
            className="flex items-center gap-3 rounded-xl border bg-card p-4 group card-hover animate-slide-up"
            style={{ animationDelay: "260ms", animationFillMode: "both" }}
          >
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
              <List className="h-5 w-5 text-primary" />
            </div>
            <div className="flex-1">
              <p className="font-medium text-sm group-hover:text-primary transition-colors">Ir para Oportunidades</p>
              <p className="text-xs text-muted-foreground">Ver todos os leads e tarefas</p>
            </div>
            <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all" />
          </a>

          {/* Ranking removido — ver módulo Gamificação */}
        </div>
      </div>

      {/* ── Modais ── */}
      <TaskCompleteModal
        task={activeTask}
        open={activeTask !== null}
        onClose={() => setActiveTask(null)}
        onComplete={completeTask}
      />

      <Dialog open={taskBlockModal} onOpenChange={setTaskBlockModal}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-warning">
              <AlertTriangle className="h-5 w-5" />
              Tarefas pendentes bloqueiam novos leads
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <p className="text-sm text-muted-foreground">
              Para solicitar um novo lead, você precisa cumprir as{" "}
              <strong>regras mínimas de tarefas do dia</strong>.
            </p>
            {taskBlockReason && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
                <AlertTriangle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
                <p className="text-sm text-destructive font-medium">{taskBlockReason}</p>
              </div>
            )}
            {taskStats && (
              <div className="rounded-lg bg-muted/40 p-4 space-y-2">
                <div className="flex justify-between text-sm font-medium">
                  <span>Progresso de tarefas</span>
                  <span className={cn(taskStats.pct >= 50 ? "text-success" : "text-destructive")}>
                    {taskStats.pct}%
                  </span>
                </div>
                <Progress value={taskStats.pct} variant={taskStats.pct >= 50 ? "success" : "default"} size="lg" />
                <p className="text-xs text-muted-foreground text-right">
                  {taskStats.done} de {taskStats.total} tarefas concluídas
                </p>
              </div>
            )}
            <div className="flex items-start gap-3 p-3 rounded-lg border border-warning/30 bg-warning/5">
              <AlertTriangle className="h-4 w-4 text-warning mt-0.5 shrink-0" />
              <p className="text-xs text-muted-foreground">
                Acesse <strong>Oportunidades</strong> para concluir tarefas antes de solicitar novos leads.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTaskBlockModal(false)}>Fechar</Button>
            <Button onClick={() => { setTaskBlockModal(false); document.getElementById("tarefas-pendentes")?.scrollIntoView({ behavior: "smooth" }); }}>Ver Tarefas Pendentes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={blockModal.open} onOpenChange={(open) => setBlockModal((s) => ({ ...s, open }))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-warning" />
              {blockModal.error === "quota_reached" ? "Cota atingida" : blockModal.error === "no_leads_available" ? "Aguarde novos leads" : "Sem leads disponíveis"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {blockModal.error === "no_leads_available"
              ? "Não há leads disponíveis no pool no momento. Assim que novos leads chegarem, eles serão distribuídos automaticamente para você. Fique atento! 🚀"
              : blockModal.message}
          </p>
          {blockModal.tasks.length > 0 && (
            <div className="mt-2">
              <p className="text-sm font-medium mb-2">Tarefas pendentes:</p>
              <div className="space-y-2 max-h-48 overflow-y-auto">
                {blockModal.tasks.slice(0, 8).map((t: any, i: number) => (
                  <div key={i} className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 text-sm">
                    <Clock className="h-4 w-4 text-warning shrink-0" />
                    <span>{TASK_LABELS[t.task_type] ?? t.task_type}</span>
                    <Badge variant="secondary" className="ml-auto text-xs">
                      {t.required_day_offset === 0 ? "D0" : "D+1"}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlockModal((s) => ({ ...s, open: false }))}>Fechar</Button>
            <Button onClick={() => { setBlockModal((s) => ({ ...s, open: false })); document.getElementById("tarefas-pendentes")?.scrollIntoView({ behavior: "smooth" }); }}>Ver Tarefas Pendentes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Sheet Gamificação ── */}
      <Sheet open={gamificationSheet} onOpenChange={setGamificationSheet}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-warning" />
              Minha Gamificação
            </SheetTitle>
          </SheetHeader>

          <div className="space-y-6 mt-6">
            {/* Level & Points */}
            <div className="rounded-xl bg-gradient-to-br from-warning/10 via-accent/5 to-primary/5 border border-warning/20 p-5">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-gradient-to-br from-warning/30 to-accent/30 flex items-center justify-center text-2xl font-bold text-warning shrink-0">
                  {gamification?.level ?? 1}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-muted-foreground">Nível Atual</p>
                  <p className="text-xl font-bold">Nível {gamification?.level ?? 1}</p>
                  {(gamification?.streak ?? 0) > 0 && (
                    <span className="flex items-center gap-1 text-sm text-warning font-medium mt-1">
                      <Flame className="h-4 w-4" />{gamification?.streak} dias seguidos
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 mt-4">
                <Star className="h-5 w-5 text-accent" />
                <span className="text-2xl font-bold text-accent">{(gamification?.total_points ?? 0).toLocaleString("pt-BR")}</span>
                <span className="text-sm text-muted-foreground">pontos totais</span>
              </div>
            </div>

            {/* Quick Stats */}
            <div className="grid gap-3 grid-cols-3">
              {[
                { icon: <Trophy className="h-4 w-4 text-primary" />, label: "Nível", value: gamification?.level ?? 1, bg: "bg-primary/10" },
                { icon: <Star className="h-4 w-4 text-accent" />, label: "Pontos", value: (gamification?.total_points ?? 0).toLocaleString("pt-BR"), bg: "bg-accent/10" },
                { icon: <Flame className="h-4 w-4 text-warning" />, label: "Sequência", value: `${gamification?.streak ?? 0}d`, bg: "bg-warning/10" },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border bg-card p-3 text-center">
                  <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center mx-auto mb-1.5", kpi.bg)}>{kpi.icon}</div>
                  <p className="text-xs text-muted-foreground">{kpi.label}</p>
                  <p className="text-lg font-bold">{kpi.value}</p>
                </div>
              ))}
            </div>

            {/* Recent Score Events */}
            <div>
              <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
                <Zap className="h-4 w-4 text-primary" /> Pontuações Recentes
              </h4>
              {recentScoreEvents.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-4">Nenhuma pontuação ainda</p>
              ) : (
                <div className="space-y-2">
                  {recentScoreEvents.map((evt: any, i: number) => {
                    const REASON_LABELS: Record<string, string> = {
                      FIRST_MESSAGE_SENT: "1ª Mensagem Enviada",
                      FOLLOWUP_SCHEDULED: "Follow-up Agendado",
                      OBJECTION_LOGGED: "Objeção Registrada",
                      VISIT_SCHEDULED: "Visita Agendada",
                      FOLLOWUP_DONE: "Follow-up Realizado",
                    };
                    return (
                      <div key={i} className="flex items-center justify-between p-2.5 rounded-lg bg-muted/40 border text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-6 h-6 rounded-full bg-success/10 flex items-center justify-center shrink-0">
                            <Star className="h-3 w-3 text-success" />
                          </div>
                          <span className="truncate">{REASON_LABELS[evt.reason] ?? evt.reason}</span>
                        </div>
                        <span className="font-bold text-success shrink-0 ml-2">+{evt.points}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Link to full gamification page */}
            <a
              href="/gamificacao"
              className="flex items-center gap-3 rounded-xl border bg-card p-4 group card-hover"
            >
              <div className="w-9 h-9 rounded-lg bg-warning/10 flex items-center justify-center group-hover:bg-warning/20 transition-colors">
                <Trophy className="h-5 w-5 text-warning" />
              </div>
              <div className="flex-1">
                <p className="font-medium text-sm group-hover:text-warning transition-colors">Ver Gamificação Completa</p>
                <p className="text-xs text-muted-foreground">Ranking, selos e histórico detalhado</p>
              </div>
              <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-warning group-hover:translate-x-1 transition-all" />
            </a>
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

// ─── Marketing Admin Dashboard ──────────────────────────────────────────────

interface MarketingMemberStats {
  user_id: string;
  name: string;
  total_points: number;
  level: number;
  tasks_done: number;
  cards_published: number;
  cards_assigned: number;
  avg_hours: number;
  late_count: number;
  on_time_count: number;
}

const MARKETING_LEVEL_LABELS: Record<number, string> = {
  1: "Iniciante", 2: "Júnior", 3: "Pleno", 4: "Sênior", 5: "Expert", 6: "Master",
};

const TYPE_LABELS_MKT: Record<string, string> = {
  POST: "Post", STORY: "Story", REEL: "Reels", VIDEO: "Vídeo",
  BANNER: "Banner", FLYER: "Flyer", EMAIL: "E-mail", OTHER: "Outro", CREATIVE: "Criativo",
};

const STATUS_LABELS_MKT: Record<string, string> = {
  BRIEFING: "Briefing", PRODUCTION: "Produção", APPROVAL: "Aguardando Aprovação",
  SCHEDULED: "Aprovado", PUBLISHED: "Publicado", ARCHIVED: "Arquivado",
};

const STATUS_COLORS_MKT: Record<string, { bar: string; badge: string }> = {
  BRIEFING:   { bar: "[&>div]:bg-cyan-500",    badge: "bg-cyan-100 text-cyan-700 border-cyan-200 dark:bg-cyan-900/30 dark:text-cyan-300" },
  PRODUCTION: { bar: "[&>div]:bg-amber-500",   badge: "bg-warning/10 text-warning border-warning/30" },
  APPROVAL:   { bar: "[&>div]:bg-purple-500",  badge: "bg-purple-100 text-purple-700 border-purple-200" },
  SCHEDULED:  { bar: "[&>div]:bg-blue-500",    badge: "bg-blue-100 text-blue-700 border-blue-200" },
  PUBLISHED:  { bar: "[&>div]:bg-green-500",   badge: "bg-success/10 text-success border-success/30" },
  ARCHIVED:   { bar: "[&>div]:bg-gray-400",    badge: "bg-muted text-muted-foreground border-border" },
};

function MarketingAdminDashboard() {
  const [stats, setStats] = useState({
    totalCards: 0,
    published: 0,
    inProduction: 0,
    tasksCompleted: 0,
    openTasks: 0,
    avgCompletionHours: 0,
    avgCardHours: 0,
    delayRate: 0,
    lateCards: 0,
    onTimeCards: 0,
    cardsByType: {} as Record<string, number>,
    cardsByStatus: {} as Record<string, number>,
  });
  const [members, setMembers] = useState<MarketingMemberStats[]>([]);
  const [allTasks, setAllTasks] = useState<any[]>([]);
  const [allCards, setAllCards] = useState<any[]>([]);
  const [selectedMember, setSelectedMember] = useState<MarketingMemberStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetch() {
      try {
        const [cardsRes, tasksRes, scoresRes, rolesRes] = await Promise.all([
          supabase.from("marketing_cards").select("id, title, status, type, channel, created_at, updated_at, due_date, assignee_id"),
          supabase.from("marketing_tasks").select("id, title, assignee_id, status, completed_at, created_at, task_type, card_id"),
          supabase.from("marketing_scores").select("user_id, total_points, level"),
          supabase.from("user_roles").select("user_id").in("role", ["marketing", "marketing_lead"]),
        ]);

        const cards = cardsRes.data ?? [];
        const tasks = tasksRes.data ?? [];
        const scores = scoresRes.data ?? [];
        const roles = rolesRes.data ?? [];

        // Cards by type and status
        const cardsByType: Record<string, number> = {};
        const cardsByStatus: Record<string, number> = {};
        cards.forEach((c: any) => {
          cardsByType[c.type] = (cardsByType[c.type] ?? 0) + 1;
          cardsByStatus[c.status] = (cardsByStatus[c.status] ?? 0) + 1;
        });

        // Avg task completion time (hours)
        const doneTasks = tasks.filter((t: any) => t.status === "done" && t.completed_at && t.created_at);
        let avgTaskHours = 0;
        if (doneTasks.length > 0) {
          const totalMs = doneTasks.reduce((acc: number, t: any) => {
            return acc + (new Date(t.completed_at).getTime() - new Date(t.created_at).getTime());
          }, 0);
          avgTaskHours = totalMs / doneTasks.length / (1000 * 60 * 60);
        }

        // Avg card completion time (created_at → PUBLISHED updated_at)
        const publishedCards = cards.filter((c: any) => c.status === "PUBLISHED");
        let avgCardHours = 0;
        if (publishedCards.length > 0) {
          const totalMs = publishedCards.reduce((acc: number, c: any) => {
            return acc + (new Date(c.updated_at).getTime() - new Date(c.created_at).getTime());
          }, 0);
          avgCardHours = totalMs / publishedCards.length / (1000 * 60 * 60);
        }

        // Delay rate: cards with due_date that are late
        // For non-published cards: late if due_date < now
        // For published cards: on-time (they were delivered)
        const todayStr = new Date().toLocaleDateString("en-CA"); // "YYYY-MM-DD" local
        const cardsWithDue = cards.filter((c: any) => c.due_date);
        let lateCards = 0;
        let onTimeCards = 0;
        cardsWithDue.forEach((c: any) => {
          const dueDateStr = (c.due_date as string).slice(0, 10);
          if (c.status === "PUBLISHED" || c.status === "ARCHIVED") {
            onTimeCards++;
          } else if (dueDateStr < todayStr) {
            lateCards++;
          } else {
            onTimeCards++;
          }
        });
        const delayRate = cardsWithDue.length > 0 ? Math.round((lateCards / cardsWithDue.length) * 100) : 0;

        const openTasks = tasks.filter((t: any) => t.status !== "done").length;

        setStats({
          totalCards: cards.length,
          published: publishedCards.length,
          inProduction: cards.filter((c: any) => ["PRODUCTION", "APPROVAL", "SCHEDULED"].includes(c.status)).length,
          tasksCompleted: doneTasks.length,
          openTasks,
          avgCompletionHours: avgTaskHours,
          avgCardHours,
          delayRate,
          lateCards,
          onTimeCards,
          cardsByType,
          cardsByStatus,
        });

        // Store raw data for member detail modal
        setAllTasks(tasks);
        setAllCards(cards);

        if (roles.length > 0) {
          const userIds = roles.map((r: any) => r.user_id);
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id, name")
            .in("id", userIds);

          const profileMap: Record<string, string> = {};
          (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });

          const scoreMap: Record<string, any> = {};
          scores.forEach((s: any) => { scoreMap[s.user_id] = s; });

          // Tasks done by user
          const tasksDoneByUser: Record<string, number> = {};
          const taskHoursByUser: Record<string, { totalMs: number; count: number }> = {};
          doneTasks.forEach((t: any) => {
            if (t.assignee_id) {
              tasksDoneByUser[t.assignee_id] = (tasksDoneByUser[t.assignee_id] ?? 0) + 1;
              if (!taskHoursByUser[t.assignee_id]) taskHoursByUser[t.assignee_id] = { totalMs: 0, count: 0 };
              taskHoursByUser[t.assignee_id].totalMs += new Date(t.completed_at).getTime() - new Date(t.created_at).getTime();
              taskHoursByUser[t.assignee_id].count++;
            }
          });

          // Cards per user (assignee)
          const cardsAssignedByUser: Record<string, number> = {};
          const cardsPublishedByUser: Record<string, number> = {};
          const lateByUser: Record<string, number> = {};
          const onTimeByUser: Record<string, number> = {};
          cards.forEach((c: any) => {
            if (c.assignee_id) {
              cardsAssignedByUser[c.assignee_id] = (cardsAssignedByUser[c.assignee_id] ?? 0) + 1;
              if (c.status === "PUBLISHED") {
                cardsPublishedByUser[c.assignee_id] = (cardsPublishedByUser[c.assignee_id] ?? 0) + 1;
              }
              if (c.due_date) {
                const dueDateStr2 = (c.due_date as string).slice(0, 10);
                if (c.status === "PUBLISHED" || c.status === "ARCHIVED") {
                  onTimeByUser[c.assignee_id] = (onTimeByUser[c.assignee_id] ?? 0) + 1;
                } else if (dueDateStr2 < todayStr) {
                  lateByUser[c.assignee_id] = (lateByUser[c.assignee_id] ?? 0) + 1;
                } else {
                  onTimeByUser[c.assignee_id] = (onTimeByUser[c.assignee_id] ?? 0) + 1;
                }
              }
            }
          });

          const result = userIds.map((uid: string) => ({
            user_id: uid,
            name: profileMap[uid] ?? "Usuário",
            total_points: scoreMap[uid]?.total_points ?? 0,
            level: scoreMap[uid]?.level ?? 1,
            tasks_done: tasksDoneByUser[uid] ?? 0,
            cards_published: cardsPublishedByUser[uid] ?? 0,
            cards_assigned: cardsAssignedByUser[uid] ?? 0,
            avg_hours: taskHoursByUser[uid] ? taskHoursByUser[uid].totalMs / taskHoursByUser[uid].count / (1000 * 60 * 60) : 0,
            late_count: lateByUser[uid] ?? 0,
            on_time_count: onTimeByUser[uid] ?? 0,
          })).sort((a: MarketingMemberStats, b: MarketingMemberStats) => b.total_points - a.total_points);

          setMembers(result);
        }
      } finally {
        setLoading(false);
      }
    }
    fetch();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const formatHours = (h: number) => {
    if (h <= 0) return "—";
    if (h < 1) return `${Math.round(h * 60)}min`;
    if (h < 24) return `${h.toFixed(1)}h`;
    return `${(h / 24).toFixed(1)}d`;
  };

  return (
    <div className="space-y-6">
      {/* Hero banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-accent via-emerald-500 to-primary p-6 text-white animate-slide-up">
        <div className="absolute -top-6 -right-6 w-32 h-32 rounded-full bg-white/5 animate-float" />
        <div className="absolute -bottom-4 -left-4 w-24 h-24 rounded-full bg-white/5 animate-float" style={{ animationDelay: "1.5s" }} />
        <div className="relative">
          <p className="text-white/70 text-sm mb-1 flex items-center gap-2"><Megaphone className="h-4 w-4" /> Time de Marketing</p>
          <h2 className="text-2xl font-bold mb-3">📣 Dashboard Marketing</h2>
          <div className="flex flex-wrap gap-3">
            {[
              { v: stats.totalCards, label: "Cards", emoji: "📋" },
              { v: stats.published, label: "Publicados", emoji: "✅" },
              { v: stats.inProduction, label: "Em produção", emoji: "⚙️" },
              { v: stats.tasksCompleted, label: "Tarefas entregues", emoji: "⚡" },
              { v: stats.openTasks, label: "Tarefas abertas", emoji: "📌" },
            ].map((s) => (
              <div key={s.label} className="bg-white/15 backdrop-blur-sm rounded-xl px-4 py-2 text-center">
                <span className="text-lg">{s.emoji}</span>
                <p className="text-xl font-bold leading-none">{s.v}</p>
                <p className="text-white/70 text-xs">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Performance KPI cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4 animate-slide-up" style={{ animationDelay: "60ms", animationFillMode: "both" }}>
        {[
          { title: "Tempo Médio / Card", value: formatHours(stats.avgCardHours), icon: Clock, color: "text-blue-600", bg: "bg-blue-500/10", desc: "Criação → Publicação" },
          { title: "Tempo Médio / Tarefa", value: formatHours(stats.avgCompletionHours), icon: Zap, color: "text-emerald-600", bg: "bg-emerald-500/10", desc: "Criação → Conclusão" },
          { title: "Taxa de Atraso", value: `${stats.delayRate}%`, icon: AlertTriangle, color: stats.delayRate > 30 ? "text-destructive" : "text-warning", bg: stats.delayRate > 30 ? "bg-destructive/10" : "bg-warning/10", desc: `${stats.lateCards} atrasados / ${stats.lateCards + stats.onTimeCards} com prazo` },
          { title: "No Prazo", value: stats.onTimeCards, icon: CheckCircle, color: "text-success", bg: "bg-success/10", desc: `${stats.onTimeCards + stats.lateCards > 0 ? Math.round((stats.onTimeCards / (stats.onTimeCards + stats.lateCards)) * 100) : 0}% dos cards com prazo` },
        ].map((kpi) => (
          <Card key={kpi.title} className="animate-slide-up">
            <CardContent className="p-4">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">{kpi.title}</p>
                  <p className="text-2xl font-bold mt-1">{kpi.value}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5">{kpi.desc}</p>
                </div>
                <div className={cn("rounded-xl p-2.5", kpi.bg)}>
                  <kpi.icon className={cn("h-5 w-5", kpi.color)} />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Demand breakdown */}
      <div className="grid md:grid-cols-2 gap-6 animate-slide-up" style={{ animationDelay: "120ms", animationFillMode: "both" }}>
        {/* By type */}
        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <BarChart3 className="h-4 w-4 text-primary" />
            <h3 className="font-semibold text-sm">Demandas por Tipo</h3>
            <Badge variant="outline" className="ml-auto text-xs">{stats.totalCards} total</Badge>
          </div>
          {Object.keys(stats.cardsByType).length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Nenhuma demanda ainda</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(stats.cardsByType)
                .sort(([, a], [, b]) => b - a)
                .map(([type, count]) => {
                  const max = Math.max(...Object.values(stats.cardsByType));
                  return (
                    <div key={type}>
                      <div className="flex justify-between text-sm mb-1">
                        <span className="text-muted-foreground">{TYPE_LABELS_MKT[type] ?? type}</span>
                        <span className="font-semibold text-primary">{count}</span>
                      </div>
                      <Progress value={Math.round((count / max) * 100)} size="sm" className="h-1.5" />
                    </div>
                  );
                })}
            </div>
          )}
        </div>

        {/* By status */}
        <div className="rounded-xl border bg-card p-5">
          <div className="flex items-center gap-2 mb-4">
            <Clock className="h-4 w-4 text-primary" />
            <h3 className="font-semibold text-sm">Demandas por Status</h3>
          </div>
          {Object.keys(stats.cardsByStatus).length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Nenhuma demanda ainda</p>
          ) : (
            <div className="space-y-3">
              {Object.entries(stats.cardsByStatus)
                .sort(([, a], [, b]) => b - a)
                .map(([status, count]) => {
                  const max = Math.max(...Object.values(stats.cardsByStatus));
                  return (
                    <div key={status}>
                      <div className="flex justify-between text-sm mb-1">
                        <div className="flex items-center gap-2">
                          <span className={cn("w-2.5 h-2.5 rounded-full", STATUS_COLORS_MKT[status]?.bar.replace("[&>div]:","") ?? "bg-muted-foreground")} />
                          <span className="text-muted-foreground">{STATUS_LABELS_MKT[status] ?? status}</span>
                        </div>
                        <span className="font-semibold">{count}</span>
                      </div>
                      <Progress value={Math.round((count / max) * 100)} size="sm" className={cn("h-1.5", STATUS_COLORS_MKT[status]?.bar)} />
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* Productivity per member */}
      <div className="rounded-xl border bg-card p-6 animate-slide-up" style={{ animationDelay: "180ms", animationFillMode: "both" }}>
        <div className="flex items-center gap-2 mb-5">
          <Users className="h-5 w-5 text-primary" />
          <h3 className="font-semibold">📊 Produtividade por Membro</h3>
          <Badge variant="outline" className="ml-auto">{members.length} membros</Badge>
        </div>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Nenhum membro de marketing encontrado.</p>
        ) : (
          <div className="space-y-3">
            {members.map((m, idx) => {
              const efficiency = m.cards_assigned > 0 ? Math.round((m.cards_published / m.cards_assigned) * 100) : 0;
              return (
                <div
                  key={m.user_id}
                  onClick={() => setSelectedMember(m)}
                  className={cn(
                    "flex items-center gap-4 p-4 rounded-xl border transition-all card-hover animate-slide-up cursor-pointer",
                    idx === 0 && "border-warning/40 bg-gradient-to-r from-warning/10 to-transparent shadow-md",
                    idx === 1 && "border-muted bg-muted/20",
                    idx === 2 && "border-accent/30 bg-accent/5"
                  )}
                  style={{ animationDelay: `${idx * 60 + 150}ms`, animationFillMode: "both" }}
                >
                  <div className={cn(
                    "w-9 h-9 rounded-full flex items-center justify-center font-bold text-sm shrink-0",
                    idx === 0 ? "bg-gradient-to-br from-yellow-400 to-amber-500 text-amber-900 shadow-md" :
                    idx === 1 ? "bg-gradient-to-br from-slate-300 to-slate-400 text-slate-700" :
                    idx === 2 ? "bg-gradient-to-br from-amber-600 to-amber-700 text-amber-100" :
                    "bg-muted text-muted-foreground"
                  )}>
                    {idx < 3 ? <Trophy className="h-4 w-4" /> : idx + 1}
                  </div>
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center font-bold text-sm shrink-0">
                    {m.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-sm truncate">{m.name}</p>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs text-muted-foreground">Nv {m.level} — {MARKETING_LEVEL_LABELS[m.level] ?? "Iniciante"}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-1.5 flex-wrap text-xs">
                      <span className="text-muted-foreground">✅ {m.tasks_done} tarefas</span>
                      <span className="text-muted-foreground">📋 {m.cards_published}/{m.cards_assigned} cards</span>
                      {m.avg_hours > 0 && <span className="text-muted-foreground">⏱️ {formatHours(m.avg_hours)}/tarefa</span>}
                      {m.late_count > 0 && (
                        <span className="text-destructive/80">⚠️ {m.late_count} atrasado{m.late_count !== 1 ? "s" : ""}</span>
                      )}
                      {efficiency > 0 && (
                        <span className={cn(
                          "px-1.5 py-0.5 rounded-full text-[10px] font-medium",
                          efficiency >= 80 ? "bg-success/10 text-success" : efficiency >= 50 ? "bg-warning/10 text-warning" : "bg-destructive/10 text-destructive"
                        )}>
                          {efficiency}% eficiência
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0 flex flex-col items-end gap-1">
                    <p className="text-lg font-bold text-primary">{m.total_points.toLocaleString("pt-BR")}</p>
                    <p className="text-xs text-muted-foreground">pontos</p>
                    <ChevronRight className="h-4 w-4 text-muted-foreground/50" />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Member Detail Sheet */}
      <Sheet open={!!selectedMember} onOpenChange={(o) => !o && setSelectedMember(null)}>
        <SheetContent className="sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              {selectedMember?.name}
            </SheetTitle>
          </SheetHeader>
          {selectedMember && (
            <MemberDetailContent
              member={selectedMember}
              tasks={allTasks}
              cards={allCards}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

/* ─── Member Detail Content ─── */
function MemberDetailContent({ member, tasks, cards }: {
  member: MarketingMemberStats;
  tasks: any[];
  cards: any[];
}) {
  const memberTasks = tasks.filter((t: any) => t.assignee_id === member.user_id);
  const doneTasks = memberTasks.filter((t: any) => t.status === "done");
  const pendingTasks = memberTasks.filter((t: any) => t.status === "pending");
  const memberCards = cards.filter((c: any) => c.assignee_id === member.user_id);
  const publishedCards = memberCards.filter((c: any) => c.status === "PUBLISHED");
  const inProgressCards = memberCards.filter((c: any) => ["PRODUCTION", "APPROVAL", "SCHEDULED"].includes(c.status));

  const TASK_TYPE_LABELS: Record<string, string> = {
    DESIGN: "Design", COPY: "Copywriting", REVIEW: "Revisão", APPROVAL: "Aprovação",
    SCHEDULE: "Agendamento", PUBLISH: "Publicação", OTHER: "Outro", CREATIVE: "Criativo",
  };

  return (
    <div className="space-y-6 py-4">
      {/* Summary */}
      <div className="grid grid-cols-3 gap-3 text-center">
        <div className="rounded-lg bg-muted/50 p-3">
          <p className="text-xl font-bold">{doneTasks.length}</p>
          <p className="text-xs text-muted-foreground">Tarefas feitas</p>
        </div>
        <div className="rounded-lg bg-success/10 p-3">
          <p className="text-xl font-bold text-success">{publishedCards.length}</p>
          <p className="text-xs text-muted-foreground">Cards publicados</p>
        </div>
        <div className="rounded-lg bg-warning/10 p-3">
          <p className="text-xl font-bold text-warning">{member.late_count}</p>
          <p className="text-xs text-muted-foreground">Atrasados</p>
        </div>
      </div>

      {/* Completed tasks */}
      <div>
        <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
          <CheckCircle className="h-4 w-4 text-success" />
          Tarefas Concluídas ({doneTasks.length})
        </h4>
        {doneTasks.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">Nenhuma tarefa concluída</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {doneTasks
              .sort((a: any, b: any) => new Date(b.completed_at).getTime() - new Date(a.completed_at).getTime())
              .map((t: any) => (
                <div key={t.id} className="flex items-center gap-3 p-2.5 rounded-lg border bg-card text-sm">
                  <CheckCircle className="h-3.5 w-3.5 text-success shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="truncate font-medium">{t.title || TASK_TYPE_LABELS[t.task_type] || t.task_type}</p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(t.completed_at).toLocaleDateString("pt-BR")} · {TASK_TYPE_LABELS[t.task_type] ?? t.task_type}
                    </p>
                  </div>
                </div>
              ))}
          </div>
        )}
      </div>

      {/* Pending tasks */}
      {pendingTasks.length > 0 && (
        <div>
          <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-warning" />
            Tarefas Pendentes ({pendingTasks.length})
          </h4>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {pendingTasks.map((t: any) => (
              <div key={t.id} className="flex items-center gap-3 p-2.5 rounded-lg border bg-card text-sm">
                <Clock className="h-3.5 w-3.5 text-warning shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="truncate font-medium">{t.title || TASK_TYPE_LABELS[t.task_type] || t.task_type}</p>
                  <p className="text-xs text-muted-foreground">
                    Criada em {new Date(t.created_at).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Published cards */}
      <div>
        <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
          <Star className="h-4 w-4 text-primary" />
          Cards Publicados ({publishedCards.length})
        </h4>
        {publishedCards.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">Nenhum card publicado</p>
        ) : (
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {publishedCards
              .sort((a: any, b: any) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
              .map((c: any) => {
                const isLate = c.due_date && new Date(c.updated_at) > new Date(c.due_date);
                return (
                  <div key={c.id} className="flex items-center gap-3 p-2.5 rounded-lg border bg-card text-sm">
                    <CheckCircle className={cn("h-3.5 w-3.5 shrink-0", isLate ? "text-destructive" : "text-success")} />
                    <div className="flex-1 min-w-0">
                      <p className="truncate font-medium">{c.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {TYPE_LABELS_MKT[c.type] ?? c.type} · Publicado em {new Date(c.updated_at).toLocaleDateString("pt-BR")}
                        {isLate && <span className="text-destructive ml-1">· Atrasado</span>}
                      </p>
                    </div>
                  </div>
                );
              })}
          </div>
        )}
      </div>

      {/* In progress cards */}
      {inProgressCards.length > 0 && (
        <div>
          <h4 className="font-semibold text-sm mb-3 flex items-center gap-2">
            <Zap className="h-4 w-4 text-primary" />
            Cards em Andamento ({inProgressCards.length})
          </h4>
          <div className="space-y-2 max-h-40 overflow-y-auto">
            {inProgressCards.map((c: any) => (
              <div key={c.id} className="flex items-center gap-3 p-2.5 rounded-lg border bg-card text-sm">
                <Zap className="h-3.5 w-3.5 text-primary shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="truncate font-medium">{c.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {TYPE_LABELS_MKT[c.type] ?? c.type}
                    {c.due_date && ` · Prazo: ${new Date(c.due_date).toLocaleDateString("pt-BR")}`}
                  </p>
                </div>
                <span className={cn("text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0", STATUS_COLORS_MKT[c.status]?.badge ?? "bg-muted text-muted-foreground border-border")}>
                  {STATUS_LABELS_MKT[c.status] ?? c.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/* ─── Marketing Tasks assigned to a corretor ─── */
function MarketingTasksSection({ userId }: { userId: string }) {
  const [mktTasks, setMktTasks] = useState<any[]>([]);
  const [cardNames, setCardNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState(true);

  useEffect(() => {
    fetchMktTasks();

    const channel = supabase
      .channel(`mkt-tasks-corretor-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "marketing_tasks" }, () => {
        fetchMktTasks();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [userId]);

  async function fetchMktTasks() {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("marketing_tasks")
        .select("id, title, task_type, status, card_id, created_at")
        .eq("assignee_id", userId)
        .eq("status", "pending")
        .order("created_at", { ascending: true });

      const tasks = data ?? [];
      setMktTasks(tasks);

      // Fetch card titles
      const cardIds = [...new Set(tasks.map((t: any) => t.card_id))];
      if (cardIds.length > 0) {
        const { data: cards } = await supabase
          .from("marketing_cards")
          .select("id, title")
          .in("id", cardIds);
        const map: Record<string, string> = {};
        (cards ?? []).forEach((c: any) => { map[c.id] = c.title; });
        setCardNames(map);
      }
    } finally {
      setLoading(false);
    }
  }

  async function completeTask(taskId: string) {
    setCompleting(taskId);
    try {
      const { error } = await supabase
        .from("marketing_tasks")
        .update({ status: "done", completed_at: new Date().toISOString() })
        .eq("id", taskId);
      if (error) throw error;
      setMktTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast.success("Tarefa de marketing concluída! 🎉");
    } catch (err: any) {
      toast.error("Erro ao concluir tarefa: " + err.message);
    } finally {
      setCompleting(null);
    }
  }

  if (loading && mktTasks.length === 0) return null;
  if (mktTasks.length === 0) return null;

  return (
    <div className="animate-slide-up" style={{ animationDelay: "380ms", animationFillMode: "both" }}>
      <button
        className="w-full flex items-center justify-between mb-3"
        onClick={() => setCollapsed(!collapsed)}
      >
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-primary" /> Tarefas do Marketing
        </h2>
        <div className="flex items-center gap-2">
          <Badge variant="secondary" className="bg-primary/10 text-primary border-primary/20">
            {mktTasks.length} pendente{mktTasks.length !== 1 ? "s" : ""}
          </Badge>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", collapsed && "-rotate-90")} />
        </div>
      </button>

      {!collapsed && (
        <div className="space-y-2">
          {mktTasks.map((task) => (
            <div
              key={task.id}
              className="flex items-center gap-3 p-3 rounded-xl border bg-card hover:shadow-md transition-all"
            >
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Megaphone className="h-4 w-4 text-primary" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate">{task.title}</p>
                <p className="text-xs text-muted-foreground truncate">
                  {cardNames[task.card_id] ?? "Card de marketing"}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="shrink-0 h-8 text-xs gap-1 border-success/30 text-success hover:bg-success/10 hover:text-success"
                disabled={completing === task.id}
                onClick={() => completeTask(task.id)}
              >
                {completing === task.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle className="h-3.5 w-3.5" />
                )}
                Concluir
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
