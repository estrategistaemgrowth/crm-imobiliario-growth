import { useState, useEffect, useRef, useMemo } from "react";
import { WhatsAppMetrics as WhatsAppMetricsContent } from "@/components/metrics/WhatsAppMetrics";
import { DateRangeFilter, type DateRangePreset } from "@/components/metrics/DateRangeFilter";
import { SalesMetrics } from "@/components/metrics/SalesMetrics";
import { useSearchParams } from "react-router-dom";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { KPICard } from "@/components/dashboard/KPICard";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  Cell,
} from "recharts";
import {
  DollarSign, TrendingDown, Users, AlertTriangle, Loader2,
  Activity, Globe, MousePointer, PenLine, RefreshCw, User,
  Clock, CheckCircle, AlertCircle, Wifi, WifiOff, BarChart3,
  MessageCircle, MessageSquare, Target, Phone, Zap,
} from "lucide-react";
import { subDays, subHours, format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";

const tooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "8px",
  color: "hsl(var(--foreground))",
};

const SOURCE_CONFIG: Record<string, { label: string; icon: React.ElementType; color: string; bg: string; dot: string }> = {
  whatsapp:   { label: "WhatsApp",   icon: MessageCircle, color: "text-emerald-500",  bg: "bg-emerald-500/10",  dot: "bg-emerald-500" },
  website:    { label: "Lead Site",  icon: Globe,         color: "text-primary",       bg: "bg-primary/10",      dot: "bg-primary" },
  greatpages: { label: "GreatPages", icon: MousePointer,  color: "text-violet-500",    bg: "bg-violet-500/10",   dot: "bg-violet-500" },
  manual:     { label: "Manual",     icon: PenLine,       color: "text-muted-foreground", bg: "bg-muted",        dot: "bg-muted-foreground" },
};

function normalizeSource(raw: string, campaign?: string | null, propertyCode?: string | null): string {
  const lower = raw.toLowerCase();
  if (lower.includes("whatsapp") || lower === "zapi") return "whatsapp";
  if (lower === "landing_page" || lower.includes("greatpages") || lower.includes("landing")) return "greatpages";
  // Leads with campaign/property from GreatPages mappings
  if ((campaign || propertyCode) && lower !== "website_form" && lower !== "website" && lower !== "manual") return "greatpages";
  if (lower === "website_form" || lower === "website" || lower.includes("site")) return "website";
  if (lower === "manual") return "manual";
  return "manual";
}

const STATUS_CONFIG: Record<string, { label: string; variant: string }> = {
  novo:           { label: "Novo",           variant: "secondary" },
  em_atendimento: { label: "Em Atendimento", variant: "warning" },
  qualificado:    { label: "Qualificado",    variant: "success" },
  perdido:        { label: "Perdido",        variant: "destructive" },
  duplicado:      { label: "Duplicado",      variant: "outline" },
};

export default function Metrics() {
  const [searchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") ?? "metrics";

  return (
    <AppLayout>
      <PageHeader
        title="Métricas"
        description="Análise de performance, campanhas e monitoramento de leads em tempo real"
      />
      <Tabs defaultValue={defaultTab} className="space-y-6">
        <TabsList className="flex flex-wrap gap-1 h-auto">
          <TabsTrigger value="metrics" className="gap-2">
            <BarChart3 className="h-4 w-4" />
            Métricas
          </TabsTrigger>
          <TabsTrigger value="meta-ads" className="gap-2">
            <Target className="h-4 w-4" />
            Tráfego Pago
          </TabsTrigger>
          <TabsTrigger value="monitor" className="gap-2">
            <Activity className="h-4 w-4" />
            Monitoramento
          </TabsTrigger>
          <TabsTrigger value="whatsapp" className="gap-2">
            <MessageCircle className="h-4 w-4" />
            WhatsApp
          </TabsTrigger>
          <TabsTrigger value="vendas" className="gap-2">
            <DollarSign className="h-4 w-4" />
            Vendas
          </TabsTrigger>
        </TabsList>
        <TabsContent value="metrics">
          <MetricsContent />
        </TabsContent>
        <TabsContent value="meta-ads">
          <MetaAdsMetrics />
        </TabsContent>
        <TabsContent value="monitor">
          <MonitorContent />
        </TabsContent>
        <TabsContent value="whatsapp">
          <WhatsAppMetricsContent />
        </TabsContent>
        <TabsContent value="vendas">
          <SalesMetrics />
        </TabsContent>
      </Tabs>
    </AppLayout>
  );
}

// ─── Métricas ─────────────────────────────────────────────────────────────────

function MetricsContent() {
  const [days, setDays] = useState<DateRangePreset>("1");
  // No dept filter UI — always exclude pure rental leads
  const [propertyTxMap, setPropertyTxMap] = useState<Record<string, string>>({});
  const [costPerMsg, setCostPerMsg] = useState<{ name: string; cost: number; conversations: number }[]>([]);
  const [leadsByDay, setLeadsByDay] = useState<{ day: string; leads: number; qualificados: number }[]>([]);
  const [topObjections, setTopObjections] = useState<{ objection: string; count: number; pct: number }[]>([]);
  const [topProperties, setTopProperties] = useState<{ code: string; name: string; requests: number; qualified: number }[]>([]);
  const [kpis, setKpis] = useState({ avgCostPerMsg: 0, totalLeads: 0, qualRate: 0, visitRate: 0, ctr: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from("imoview_properties").select("imoview_code, transaction_type").eq("status", "active")
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((p: any) => { map[p.imoview_code] = p.transaction_type; });
        setPropertyTxMap(map);
      });
  }, []);

  useEffect(() => { fetchAll(); }, [days, propertyTxMap]);

  async function fetchAll() {
    setLoading(true);
    try {
      const since = subDays(new Date(), Number(days)).toISOString();
      const [leadsRes, tasksRes, metaRes] = await Promise.all([
        supabase.from("leads").select("id, source, cpl, status, property_code, objection, created_at, lead_tags").gte("created_at", since),
        supabase.from("lead_tasks").select("lead_id, task_type, payload, status, created_at").gte("created_at", since),
        supabase.from("meta_campaigns").select("campaign_name, spend, impressions, clicks, messaging_conversations, date_start").gte("date_start", since.split("T")[0]),
      ]);
      const metaCampaigns = metaRes.data ?? [];
      let leads = leadsRes.data ?? [];
      const tasks = tasksRes.data ?? [];

      // Exclude pure rental leads — keep leads that have objection (came for sales, showed interest in rental)
      if (Object.keys(propertyTxMap).length > 0) {
        leads = leads.filter((l: any) => {
          const txType = l.property_code ? propertyTxMap[l.property_code] : null;
          if (txType === "Aluguel" && !l.objection) return false; // pure rental without objection → exclude
          return true;
        });
      }

      const qualified = leads.filter((l) => l.status === "qualificado").length;
      const qualRate = leads.length > 0 ? Math.round((qualified / leads.length) * 100) : 0;
      const leadIds = new Set(leads.map((l) => l.id));
      const visitScheduled = tasks.filter((t: any) => t.task_type === "VISIT_SCHEDULED" && t.status === "done" && leadIds.has(t.lead_id)).length;
      const visitRate = leads.length > 0 ? Math.round((visitScheduled / leads.length) * 100) : 0;

      const qualifiedIds = new Set(leads.filter((l) => l.status === "qualificado").map((l) => l.id));
      const dailyMap: Record<string, { leads: number; qualificados: number }> = {};
      for (let i = Number(days) - 1; i >= 0; i--) {
        const d = format(subDays(new Date(), i), "dd/MM");
        dailyMap[d] = { leads: 0, qualificados: 0 };
      }
      leads.forEach((l) => {
        const d = format(new Date(l.created_at), "dd/MM");
        if (dailyMap[d]) { dailyMap[d].leads++; if (qualifiedIds.has(l.id)) dailyMap[d].qualificados++; }
      });

      const objectionMap: Record<string, number> = {};
      leads.forEach((l) => { if (l.objection) { const key = l.objection.trim(); objectionMap[key] = (objectionMap[key] ?? 0) + 1; } });
      tasks.filter((t) => t.task_type === "OBJECTION_LOGGED" && t.payload).forEach((t) => {
        const p = t.payload as any;
        const obj = p?.objection ?? p?.text ?? p?.note;
        if (obj) { const key = String(obj).trim(); objectionMap[key] = (objectionMap[key] ?? 0) + 1; }
      });
      const totalObj = Object.values(objectionMap).reduce((s, n) => s + n, 0);
      const sortedObj = Object.entries(objectionMap).sort(([, a], [, b]) => b - a).slice(0, 5)
        .map(([objection, count]) => ({ objection, count, pct: totalObj > 0 ? Math.round((count / totalObj) * 100) : 0 }));

      const propMap: Record<string, { requests: number; qualified: number }> = {};
      leads.forEach((l) => {
        if (l.property_code) {
          if (!propMap[l.property_code]) propMap[l.property_code] = { requests: 0, qualified: 0 };
          propMap[l.property_code].requests++;
          if (l.status === "qualificado") propMap[l.property_code].qualified++;
        }
      });
      const sortedProps = Object.entries(propMap).sort(([, a], [, b]) => b.requests - a.requests).slice(0, 5)
        .map(([code, v]) => ({ code, name: code, ...v }));

      // Meta Ads: cost per message by campaign
      const metaCampMap: Record<string, { spend: number; conversations: number; clicks: number; impressions: number }> = {};
      metaCampaigns.forEach((m: any) => {
        const key = m.campaign_name ?? "Sem nome";
        if (!metaCampMap[key]) metaCampMap[key] = { spend: 0, conversations: 0, clicks: 0, impressions: 0 };
        metaCampMap[key].spend += Number(m.spend || 0);
        metaCampMap[key].conversations += Number(m.messaging_conversations || 0);
        metaCampMap[key].clicks += Number(m.clicks || 0);
        metaCampMap[key].impressions += Number(m.impressions || 0);
      });
      const costPerMsgData = Object.entries(metaCampMap)
        .filter(([, v]) => v.conversations > 0)
        .sort(([, a], [, b]) => b.conversations - a.conversations)
        .slice(0, 8)
        .map(([name, v]) => ({
          name: name.length > 30 ? name.slice(0, 27) + "..." : name,
          cost: parseFloat((v.spend / v.conversations).toFixed(2)),
          conversations: v.conversations,
        }));
      setCostPerMsg(costPerMsgData);

      const metaTotalSpend = metaCampaigns.reduce((s: number, m: any) => s + Number(m.spend || 0), 0);
      const metaTotalConv = metaCampaigns.reduce((s: number, m: any) => s + Number(m.messaging_conversations || 0), 0);
      const metaTotalClicks = metaCampaigns.reduce((s: number, m: any) => s + Number(m.clicks || 0), 0);
      const metaTotalImpressions = metaCampaigns.reduce((s: number, m: any) => s + Number(m.impressions || 0), 0);
      const avgCostPerMsg = metaTotalConv > 0 ? metaTotalSpend / metaTotalConv : 0;
      const ctr = metaTotalImpressions > 0 ? (metaTotalClicks / metaTotalImpressions) * 100 : 0;

      setLeadsByDay(Object.entries(dailyMap).map(([day, v]) => ({ day, ...v })));
      setTopObjections(sortedObj);
      setTopProperties(sortedProps);
      setKpis({ avgCostPerMsg, totalLeads: leads.length, qualRate, visitRate, ctr });
    } finally { setLoading(false); }
  }

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-6">
        <DateRangeFilter value={days} onChange={setDays} />
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-5 mb-8">
            <KPICard title="Custo por Mensagem" value={kpis.avgCostPerMsg > 0 ? `R$ ${kpis.avgCostPerMsg.toFixed(2)}` : "—"} icon={DollarSign} variant="success" />
            <KPICard title="Total de Leads" value={kpis.totalLeads} icon={Users} variant="primary" />
            <KPICard title="Taxa de Qualificação" value={`${kpis.qualRate}%`} icon={TrendingDown} variant="success" />
            <KPICard title="Taxa de Visita Agendada" value={`${kpis.visitRate}%`} icon={Clock} variant="primary" />
            <KPICard title="CTR Médio" value={`${kpis.ctr.toFixed(2)}%`} icon={MousePointer} variant="warning" />
          </div>

          <div className="grid gap-6 lg:grid-cols-2 mb-8">
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-4">Custo por Mensagem por Campanha</h3>
              {costPerMsg.length === 0 ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhuma conversa registrada no Meta Ads.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={costPerMsg} margin={{ top: 4, right: 8, left: 0, bottom: 60 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} angle={-35} textAnchor="end" interval={0} />
                      <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickFormatter={(v) => `R$${v}`} />
                      <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string) => [
                        name === "cost" ? `R$ ${v.toFixed(2)}` : v,
                        name === "cost" ? "Custo/Msg" : "Conversas",
                      ]} />
                      <Bar dataKey="cost" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} name="cost" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-4">Volume de Leads por Dia</h3>
              {leadsByDay.every((d) => d.leads === 0) ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhum lead no período selecionado.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={leadsByDay} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend />
                      <Line type="monotone" dataKey="leads" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 3 }} name="Leads" />
                      <Line type="monotone" dataKey="qualificados" stroke="hsl(var(--accent))" strokeWidth={2} dot={{ r: 3 }} name="Qualificados" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <div className="rounded-xl border bg-card overflow-hidden">
              <div className="p-4 border-b bg-muted/30">
                <h3 className="font-semibold">Objeções Mais Frequentes</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Do campo de qualificação e tarefas registradas</p>
              </div>
              {topObjections.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">Nenhuma objeção registrada no período.</div>
              ) : (
                <div className="divide-y">
                  {topObjections.map((item, i) => (
                    <div key={i} className="flex items-center gap-4 p-4">
                      <span className="w-6 text-sm font-bold text-muted-foreground">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm truncate">{item.objection}</p>
                        <div className="mt-1 h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className="h-full rounded-full bg-warning transition-all" style={{ width: `${item.pct}%` }} />
                        </div>
                      </div>
                      <span className="text-sm font-medium shrink-0">{item.count}x</span>
                      <Badge variant="outline" className="shrink-0 text-xs">{item.pct}%</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="rounded-xl border bg-card overflow-hidden">
              <div className="p-4 border-b bg-muted/30">
                <h3 className="font-semibold">Imóveis Mais Solicitados</h3>
                <p className="text-xs text-muted-foreground mt-0.5">Por código do imóvel nos leads</p>
              </div>
              {topProperties.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">Nenhum imóvel com código registrado no período.</div>
              ) : (
                <div className="divide-y">
                  {topProperties.map((item, i) => (
                    <div key={item.code} className="flex items-center gap-4 p-4">
                      <span className="w-6 text-sm font-bold text-muted-foreground">{i + 1}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{item.name}</p>
                        <p className="text-xs text-muted-foreground">{item.code}</p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-semibold">{item.requests} leads</p>
                        <p className="text-xs text-success">{item.qualified} qualif.</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ─── Meta Ads Metrics ─────────────────────────────────────────────────────────

interface MetaCampaignLive {
  id: string;
  name: string;
  status: string;
  effective_status: string;
  objective?: string | null;
  daily_budget?: string | null;
  lifetime_budget?: string | null;
  start_time?: string | null;
  ads: { id: string; name: string; status: string; effective_status: string; adset_name?: string | null }[];
}

interface MetaCampaignRow {
  campaign_name: string | null;
  adset_name: string | null;
  ad_name: string | null;
  spend: number;
  impressions: number;
  clicks: number;
  leads_count: number;
  cost_per_lead: number | null;
  messaging_conversations: number;
  date_start: string | null;
  date_stop: string | null;
  synced_at: string;
}

function MetaAdsMetrics() {
  const [data, setData] = useState<MetaCampaignRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [whatsappLeadsCount, setWhatsappLeadsCount] = useState(0);
  const [metaWhatsappLeadsCount, setMetaWhatsappLeadsCount] = useState(0);
  const [googleLeadsCount, setGoogleLeadsCount] = useState(0);
  const [campaignLeads, setCampaignLeads] = useState<{ name: string; count: number; platform: string }[]>([]);
  const [allLeadCampCounts, setAllLeadCampCounts] = useState<Record<string, number>>({});
  const [metaToLeadCampaignsMap, setMetaToLeadCampaignsMap] = useState<Record<string, Set<string>>>({});
  const [trackedLeads, setTrackedLeads] = useState<{ id: string; name: string; phone: string | null; campaign: string | null; created_at: string }[]>([]);
  const [showTrackedLeads, setShowTrackedLeads] = useState(false);
  const [pulseLeadsModal, setPulseLeadsModal] = useState<{ campaign: string; leads: { id: string; name: string; phone: string | null; campaign: string | null; created_at: string }[] } | null>(null);
  const [loadingPulseLeads, setLoadingPulseLeads] = useState(false);
  const [days, setDays] = useState<DateRangePreset>("30");
  const [campaignLive, setCampaignLive] = useState<MetaCampaignLive[]>([]);
  const [loadingLive, setLoadingLive] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
  const [imoviewPropsMap, setImoviewPropsMap] = useState<Record<string, { address: string; neighborhood: string | null; property_type: string | null }>>({});
  const [campaignDetail, setCampaignDetail] = useState<MetaCampaignLive | null>(null);
  const [showPaused, setShowPaused] = useState(false);

  useEffect(() => { fetchData(); }, [days]);

  useEffect(() => {
    fetchLiveStatus();
    supabase
      .from("imoview_properties")
      .select("imoview_code, address, neighborhood, property_type")
      .eq("status", "active")
      .then(({ data: props }) => {
        const map: Record<string, any> = {};
        (props ?? []).forEach((p: any) => { map[p.imoview_code] = p; });
        setImoviewPropsMap(map);
      });
  }, []);

  async function fetchLiveStatus() {
    setLoadingLive(true);
    setLiveError(null);
    try {
      const { data: result, error } = await supabase.functions.invoke("meta-campaigns-status");
      if (error) throw error;
      if (result?.success) {
        const campaigns: MetaCampaignLive[] = result.campaigns ?? [];

        // Enrich campaigns that have 0 ads with synced data from meta_campaigns table
        const emptyCamps = campaigns.filter((c) => c.ads.length === 0);
        if (emptyCamps.length > 0) {
          const campNames = emptyCamps.map((c) => c.name);
          const { data: rows } = await supabase
            .from("meta_campaigns")
            .select("campaign_name, ad_id, ad_name, adset_name, date_start")
            .in("campaign_name", campNames)
            .order("date_start", { ascending: false })
            .limit(500);

          if (rows && rows.length > 0) {
            // Dedupe ads by ad_id per campaign
            const adsByCamp: Record<string, MetaCampaignLive["ads"]> = {};
            const seen = new Set<string>();
            rows.forEach((r: any) => {
              if (!r.ad_id || !r.campaign_name) return;
              const key = `${r.campaign_name}::${r.ad_id}`;
              if (seen.has(key)) return;
              seen.add(key);
              if (!adsByCamp[r.campaign_name]) adsByCamp[r.campaign_name] = [];
              adsByCamp[r.campaign_name].push({
                id: r.ad_id,
                name: r.ad_name ?? r.ad_id,
                status: "SYNCED",
                effective_status: "SYNCED",
                adset_name: r.adset_name ?? null,
              });
            });

            const enriched = campaigns.map((camp) =>
              camp.ads.length === 0 && adsByCamp[camp.name]
                ? { ...camp, ads: adsByCamp[camp.name], _fromDB: true }
                : camp
            );
            setCampaignLive(enriched as any);
            return;
          }
        }

        setCampaignLive(campaigns);
      } else if (result?.error) {
        setLiveError(result.error);
      }
    } catch (e: any) {
      setLiveError(e?.message ?? "Erro ao buscar status das campanhas");
    } finally {
      setLoadingLive(false);
    }
  }

  // Cross-reference: find which imoview property codes appear in ad names per campaign
  const campaignProperties = useMemo(() => {
    const result: Record<string, { code: string; address: string; neighborhood: string | null }[]> = {};
    const propCodes = Object.keys(imoviewPropsMap);
    if (propCodes.length === 0 || campaignLive.length === 0) return result;

    campaignLive.forEach((camp) => {
      const adNames = camp.ads.map((ad) => ad.name ?? "");
      const found = new Set<string>();
      adNames.forEach((adName) => {
        propCodes.forEach((code) => {
          if (adName.includes(code)) found.add(code);
        });
      });
      // Also check data rows (historical ad names from same campaign)
      data
        .filter((d) => d.campaign_name === camp.name)
        .forEach((d) => {
          if (d.ad_name) {
            propCodes.forEach((code) => {
              if (d.ad_name!.includes(code)) found.add(code);
            });
          }
        });
      result[camp.name] = Array.from(found).map((code) => ({
        code,
        address: imoviewPropsMap[code]?.address ?? code,
        neighborhood: imoviewPropsMap[code]?.neighborhood ?? null,
      }));
    });
    return result;
  }, [campaignLive, data, imoviewPropsMap]);

   function getDateRange() {
     const now = new Date();
     const dateStop = format(now, "yyyy-MM-dd");
     let dateStart: string;
     if (days === "1") {
       dateStart = dateStop;
     } else if (days === "7") {
       dateStart = format(subDays(now, 7), "yyyy-MM-dd");
     } else if (days === "90") {
       dateStart = format(subDays(now, 90), "yyyy-MM-dd");
     } else {
       dateStart = format(subDays(now, 30), "yyyy-MM-dd");
     }
     return { dateStart, dateStop };
   }

   async function fetchData() {
     setLoading(true);
     try {
       const { dateStart, dateStop } = getDateRange();

        // Fetch daily rows within the date range (with time_increment=1, each row is one day)
        const query = supabase
          .from("meta_campaigns")
          .select("campaign_name, adset_name, ad_name, spend, impressions, clicks, leads_count, cost_per_lead, messaging_conversations, date_start, date_stop, synced_at")
          .gte("date_start", dateStart)
          .lte("date_start", dateStop)
          .order("spend", { ascending: false })
          .limit(1000);

        // All whatsapp leads (any source)
        const whatsappLeadsQuery = supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("source_channel", "whatsapp")
          .gte("created_at", `${dateStart}T00:00:00`)
          .lte("created_at", `${dateStop}T23:59:59`);

         // Leads that came from Meta (have a campaign, exclude google_ads source_channel) — COUNT
         const metaWhatsappLeadsCountQuery = supabase
           .from("leads")
           .select("id", { count: "exact", head: true })
           .not("campaign", "is", null)
           .neq("source_channel", "google_ads")
           .gte("created_at", `${dateStart}T00:00:00`)
           .lte("created_at", `${dateStop}T23:59:59`);

         // Leads that came from Meta — DETAIL list for modal
         const metaWhatsappLeadsQuery = supabase
           .from("leads")
           .select("id, name, phone, campaign, created_at")
           .not("campaign", "is", null)
           .neq("source_channel", "google_ads")
           .gte("created_at", `${dateStart}T00:00:00`)
           .lte("created_at", `${dateStop}T23:59:59`)
           .order("created_at", { ascending: false })
           .limit(500);

        // Google Ads leads: source_channel = 'google_ads' OR campaign starts with 'Google ADS'
        const googleLeadsQuery = supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .or("source_channel.eq.google_ads,campaign.ilike.Google ADS%")
          .gte("created_at", `${dateStart}T00:00:00`)
          .lte("created_at", `${dateStop}T23:59:59`);

        const campaignLeadsQuery = supabase
          .from("leads")
          .select("campaign, source_channel, source")
          .not("campaign", "is", null)
          .gte("created_at", `${dateStart}T00:00:00`)
          .lte("created_at", `${dateStop}T23:59:59`);

        const campaignTagsQuery = supabase
          .from("whatsapp_campaign_tags")
          .select("label, campaign_name")
          .eq("is_active", true);

         const [{ data: rows }, , { count: waLeads }, { count: metaWaCount }, { data: metaWaLeadsData }, { count: gLeads }, { data: campLeads }, { data: tagRules }] = await Promise.all([
           query,
           supabase
             .from("whatsapp_messages")
             .select("id", { count: "exact", head: true })
             .eq("from_me", true),
           whatsappLeadsQuery,
           metaWhatsappLeadsCountQuery,
           metaWhatsappLeadsQuery,
           googleLeadsQuery,
           campaignLeadsQuery,
           campaignTagsQuery,
         ]);

        // Build reverse map: meta campaign name → set of lead campaign values
        const metaToLeadCampaigns: Record<string, Set<string>> = {};
        (tagRules ?? []).forEach((rule: any) => {
          const metaName = rule.campaign_name || rule.label;
          if (!metaToLeadCampaigns[metaName]) metaToLeadCampaigns[metaName] = new Set();
          // The lead's campaign could be stored as campaign_name OR label (from older backfills)
          if (rule.campaign_name) metaToLeadCampaigns[metaName].add(rule.campaign_name);
          if (rule.label) metaToLeadCampaigns[metaName].add(rule.label);
        });
        setMetaToLeadCampaignsMap(metaToLeadCampaigns);

        // Aggregate campaign leads by platform
        const campMap: Record<string, { count: number; platform: string }> = {};
         (campLeads ?? []).forEach((l: any) => {
           const key = l.campaign ?? "Sem nome";
           const isGoogle = l.source_channel === "google_ads" || (l.campaign && l.campaign.toLowerCase().startsWith("google ads"));
           const platform = isGoogle ? "google" : "meta";
           if (!campMap[key]) campMap[key] = { count: 0, platform };
           campMap[key].count += 1;
        });
        // Store full counts for pulse matching (no slice)
        const fullCounts: Record<string, number> = {};
        Object.entries(campMap).forEach(([name, v]) => { fullCounts[name] = v.count; });
        setAllLeadCampCounts(fullCounts);
        setCampaignLeads(
          Object.entries(campMap)
            .sort(([, a], [, b]) => b.count - a.count)
            .slice(0, 10)
            .map(([name, v]) => ({ name, count: v.count, platform: v.platform }))
        );
        setGoogleLeadsCount(gLeads ?? 0);
         const metaLeadsList = (metaWaLeadsData ?? []) as { id: string; name: string; phone: string | null; campaign: string | null; created_at: string }[];
         setTrackedLeads(metaLeadsList);
         setMetaWhatsappLeadsCount(metaWaCount ?? metaLeadsList.length);

       if (!rows || rows.length === 0) {
          // No data for this range — try syncing automatically
          const { data: result, error } = await supabase.functions.invoke("meta-sync-campaigns", {
            body: { date_start: dateStart, date_stop: dateStop },
          });
          if (!error && result?.success) {
            // Re-fetch after sync
            const { data: freshRows } = await supabase
              .from("meta_campaigns")
              .select("campaign_name, adset_name, ad_name, spend, impressions, clicks, leads_count, cost_per_lead, messaging_conversations, date_start, date_stop, synced_at")
              .gte("date_start", dateStart)
              .lte("date_start", dateStop)
              .order("spend", { ascending: false })
              .limit(1000);
            setData((freshRows as MetaCampaignRow[]) ?? []);
          } else {
            setData([]);
          }
        } else {
          setData((rows as MetaCampaignRow[]) ?? []);
        }
        setWhatsappLeadsCount(waLeads ?? 0);
     } finally {
       setLoading(false);
     }
   }

   async function handleSync() {
     setSyncing(true);
     try {
       const { dateStart, dateStop } = getDateRange();
       const { data: result, error } = await supabase.functions.invoke("meta-sync-campaigns", {
         body: { date_start: dateStart, date_stop: dateStop },
       });
       if (error) throw error;
       if (result?.success) {
         await fetchData();
       }
     } finally {
       setSyncing(false);
     }
   }

  // KPIs
  const totalSpend = data.reduce((s, r) => s + Number(r.spend || 0), 0);
  const totalClicks = data.reduce((s, r) => s + Number(r.clicks || 0), 0);
  const totalImpressions = data.reduce((s, r) => s + Number(r.impressions || 0), 0);
  const totalLeads = data.reduce((s, r) => s + Number(r.leads_count || 0), 0);
  const totalConversations = data.reduce((s, r) => s + Number(r.messaging_conversations || 0), 0);
  const avgCpl = totalLeads > 0 ? totalSpend / totalLeads : 0;
   const costPerConversation = totalConversations > 0 ? totalSpend / totalConversations : 0;
   const conversionRate = totalConversations > 0 ? (metaWhatsappLeadsCount / totalConversations) * 100 : 0;
   const realCplWhatsapp = metaWhatsappLeadsCount > 0 ? totalSpend / metaWhatsappLeadsCount : 0;
  const ctr = totalImpressions > 0 ? ((totalClicks / totalImpressions) * 100) : 0;

  // Top campaigns aggregated
  const campaignMap: Record<string, { spend: number; clicks: number; impressions: number; leads: number; conversations: number }> = {};
  data.forEach((r) => {
    const key = r.campaign_name ?? "Sem nome";
    if (!campaignMap[key]) campaignMap[key] = { spend: 0, clicks: 0, impressions: 0, leads: 0, conversations: 0 };
    campaignMap[key].spend += Number(r.spend || 0);
    campaignMap[key].clicks += Number(r.clicks || 0);
    campaignMap[key].impressions += Number(r.impressions || 0);
    campaignMap[key].leads += Number(r.leads_count || 0);
    campaignMap[key].conversations += Number(r.messaging_conversations || 0);
  });

  // Map pulse leads to meta campaign names using the reverse map from whatsapp_campaign_tags
  const pulseLeadsForMeta = (metaCampaignName: string): number => {
    let total = allLeadCampCounts[metaCampaignName] ?? 0;
    const linkedValues = metaToLeadCampaignsMap[metaCampaignName];
    if (linkedValues) {
      linkedValues.forEach((val) => {
        if (val !== metaCampaignName) {
          total += allLeadCampCounts[val] ?? 0;
        }
      });
    }
    return total;
  };

  // Fetch leads for a specific campaign (Pulse column click)
  async function handlePulseLeadsClick(metaCampaignName: string) {
    setLoadingPulseLeads(true);
    try {
      const { dateStart, dateStop } = getDateRange();
      // Collect all possible campaign values for this meta campaign
      const campaignValues = new Set<string>();
      campaignValues.add(metaCampaignName);
      const linked = metaToLeadCampaignsMap[metaCampaignName];
      if (linked) linked.forEach((v) => campaignValues.add(v));

      const { data: leads } = await supabase
        .from("leads")
        .select("id, name, phone, campaign, created_at")
        .in("campaign", Array.from(campaignValues))
        .gte("created_at", `${dateStart}T00:00:00`)
        .lte("created_at", `${dateStop}T23:59:59`)
        .order("created_at", { ascending: false })
        .limit(200);

      setPulseLeadsModal({
        campaign: metaCampaignName,
        leads: (leads ?? []) as { id: string; name: string; phone: string | null; campaign: string | null; created_at: string }[],
      });
    } finally {
      setLoadingPulseLeads(false);
    }
  }

  const topCampaigns = Object.entries(campaignMap)
    .sort(([, a], [, b]) => b.spend - a.spend)
    .slice(0, 8)
    .map(([name, v]) => ({
      name: name.length > 40 ? name.slice(0, 37) + "..." : name,
      fullName: name,
      spend: v.spend,
      clicks: v.clicks,
      impressions: v.impressions,
      leads: v.leads,
      conversations: v.conversations,
      cpl: v.leads > 0 ? v.spend / v.leads : 0,
      pulseLeads: pulseLeadsForMeta(name),
    }));

  // Spend by campaign for chart
  const spendChartData = topCampaigns.map((c) => ({
    name: c.name.length > 25 ? c.name.slice(0, 22) + "..." : c.name,
    spend: parseFloat(c.spend.toFixed(2)),
    clicks: c.clicks,
  }));

  const lastSync = data.length > 0 ? data[0].synced_at : null;

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  const isEmpty = data.length === 0;

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          {lastSync && (
            <p className="text-xs text-muted-foreground">
              Última sincronização: {formatDistanceToNow(new Date(lastSync), { addSuffix: true, locale: ptBR })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <DateRangeFilter value={days} onChange={setDays} />
          <Button variant="outline" size="sm" onClick={handleSync} disabled={syncing} className="gap-2">
            {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Sincronizar
          </Button>
        </div>
      </div>

      {/* ── Status ao Vivo das Campanhas ── */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-3">
          <Activity className="h-4 w-4 text-primary" />
          <h3 className="font-semibold">Campanhas no Ar</h3>
          {loadingLive && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto h-7 text-xs gap-1.5"
            onClick={fetchLiveStatus}
            disabled={loadingLive}
          >
            <RefreshCw className="h-3 w-3" />
            Atualizar
          </Button>
        </div>

        {liveError ? (
          <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 flex items-center gap-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {liveError}
          </div>
        ) : loadingLive && campaignLive.length === 0 ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-xl border bg-card p-4 animate-pulse h-28" />
            ))}
          </div>
        ) : campaignLive.length === 0 ? (
          <div className="rounded-xl border bg-card p-5 flex items-center gap-3 text-sm text-muted-foreground">
            <Target className="h-5 w-5 shrink-0" />
            Nenhuma campanha ativa ou pausada encontrada na conta.
          </div>
        ) : (() => {
          const activeCampaigns = campaignLive.filter((c) => c.effective_status === "ACTIVE");
          const pausedCampaigns = campaignLive.filter((c) => c.effective_status !== "ACTIVE");
          if (activeCampaigns.length === 0 && pausedCampaigns.length === 0) {
            return (
              <div className="rounded-xl border bg-card p-5 flex items-center gap-3 text-sm text-muted-foreground">
                <Target className="h-5 w-5 shrink-0" />
                Nenhuma campanha encontrada na conta.
              </div>
            );
          }

          const CampaignCard = ({ camp }: { camp: MetaCampaignLive }) => {
            const isActive = camp.effective_status === "ACTIVE";
            const dailyBudgetBrl = camp.daily_budget
              ? `R$ ${(Number(camp.daily_budget) / 100).toFixed(2)}/dia`
              : null;
            const lifetimeBudgetBrl = camp.lifetime_budget
              ? `R$ ${(Number(camp.lifetime_budget) / 100).toFixed(2)} vitalício`
              : null;
            const budgetLabel = dailyBudgetBrl ?? lifetimeBudgetBrl;
            const activeAds = camp.ads.filter((a) => a.effective_status === "ACTIVE");
            const totalAds = camp.ads.length;
            return (
              <button
                type="button"
                key={camp.id}
                onClick={() => setCampaignDetail(camp)}
                className={cn(
                  "text-left rounded-xl border bg-card p-4 shadow-sm transition-all cursor-pointer",
                  isActive
                    ? "border-success/40 shadow-success/10 hover:border-success hover:shadow-md hover:shadow-success/20"
                    : "border-border opacity-75 hover:opacity-100 hover:border-primary/40"
                )}
              >
                <div className="flex items-start justify-between gap-2 mb-2">
                  <p className="text-sm font-medium leading-tight line-clamp-2 flex-1">{camp.name}</p>
                  <Badge variant={isActive ? "success" : "outline"} className="shrink-0 text-[10px] px-1.5">
                    {isActive ? "ATIVO" : camp.effective_status.replace(/_/g, " ")}
                  </Badge>
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground mb-1">
                  {budgetLabel && <span className="flex items-center gap-1"><DollarSign className="h-3 w-3" />{budgetLabel}</span>}
                  {totalAds > 0 && (
                    <span className="flex items-center gap-1">
                      <Zap className="h-3 w-3" />
                      {activeAds.length} ativo{activeAds.length !== 1 ? "s" : ""}
                      {totalAds > activeAds.length && ` · ${totalAds - activeAds.length} pausado${totalAds - activeAds.length !== 1 ? "s" : ""}`}
                    </span>
                  )}
                  {camp.objective && (
                    <span className="truncate">{camp.objective.replace(/_/g, " ").toLowerCase()}</span>
                  )}
                </div>
                <p className="text-[10px] text-primary mt-1">Ver todos os criativos →</p>
              </button>
            );
          };

          return (
          <div className="space-y-4">
            {activeCampaigns.length > 0 && (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeCampaigns.map((camp) => <CampaignCard key={camp.id} camp={camp} />)}
              </div>
            )}
            {pausedCampaigns.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowPaused((v) => !v)}
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1.5 transition-colors"
                >
                  <span>{showPaused ? "▾" : "▸"}</span>
                  {showPaused ? "Ocultar" : "Ver"} campanhas pausadas ({pausedCampaigns.length})
                </button>
                {showPaused && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {pausedCampaigns.map((camp) => <CampaignCard key={camp.id} camp={camp} />)}
                  </div>
                )}
              </>
            )}
          </div>
          );
        })()}

        <Dialog open={!!campaignDetail} onOpenChange={(open) => !open && setCampaignDetail(null)}>
          <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="pr-6">{campaignDetail?.name}</DialogTitle>
            </DialogHeader>
            {campaignDetail && (() => {
              const isFromDB = (campaignDetail as any)._fromDB === true;
              const activeAds = campaignDetail.ads.filter((a) => a.effective_status === "ACTIVE");
              const pausedAds = campaignDetail.ads.filter((a) =>
                ["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"].includes(a.effective_status)
              );
              const syncedAds = campaignDetail.ads.filter((a) => a.effective_status === "SYNCED");
              const otherAds = campaignDetail.ads.filter((a) =>
                a.effective_status !== "ACTIVE" &&
                a.effective_status !== "SYNCED" &&
                !["PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED"].includes(a.effective_status)
              );

              const AdCard = ({ ad, isActive }: { ad: MetaCampaignLive["ads"][number]; isActive: boolean }) => {
                const matchedCode = Object.keys(imoviewPropsMap).find((code) => ad.name?.includes(code));
                const matchedProp = matchedCode ? imoviewPropsMap[matchedCode] : null;
                return (
                  <div className={cn(
                    "flex gap-3 p-3 rounded-lg border",
                    isActive ? "border-success/30 bg-success/5" : "border-border bg-muted/20"
                  )}>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <p className={cn("text-sm font-medium", !isActive && "text-muted-foreground")}>{ad.name || ad.id}</p>
                        {!isActive && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                            {ad.effective_status.replace(/_/g, " ").toLowerCase()}
                          </Badge>
                        )}
                      </div>
                      {ad.adset_name && (
                        <p className="text-[10px] text-muted-foreground">Conjunto: {ad.adset_name}</p>
                      )}
                      {matchedProp ? (
                        <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                          <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0 border-primary/40 text-primary">
                            {matchedCode}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground truncate">
                            {[matchedProp.property_type, matchedProp.address, matchedProp.neighborhood]
                              .filter(Boolean).join(" · ")}
                          </span>
                        </div>
                      ) : (
                        <p className="text-[10px] text-muted-foreground font-mono mt-0.5">ID: {ad.id}</p>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <div className="space-y-4">
                  <div className="flex flex-wrap gap-2 text-xs">
                    {isFromDB ? (
                      <Badge variant="secondary">{syncedAds.length} criativos (histórico sync)</Badge>
                    ) : (
                      <Badge variant="success">{activeAds.length} ativos</Badge>
                    )}
                    {pausedAds.length > 0 && <Badge variant="outline">{pausedAds.length} pausados</Badge>}
                    {otherAds.length > 0 && <Badge variant="secondary">{otherAds.length} outros</Badge>}
                    {campaignDetail.objective && (
                      <Badge variant="outline">{campaignDetail.objective.replace(/_/g, " ").toLowerCase()}</Badge>
                    )}
                  </div>

                  {isFromDB && (
                    <p className="text-xs text-muted-foreground bg-muted/40 rounded px-2 py-1.5">
                      Criativos carregados do histórico sincronizado (últimos 30 dias). Status ao vivo indisponível para esta campanha.
                    </p>
                  )}

                  {campaignDetail.ads.length === 0 ? (
                    <p className="text-sm text-muted-foreground italic py-4 text-center">
                      Nenhum criativo encontrado nesta campanha.
                    </p>
                  ) : (
                    <>
                      {activeAds.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                            <Zap className="h-4 w-4 text-success" /> Ativos ({activeAds.length})
                          </h4>
                          <div className="space-y-2">
                            {activeAds.map((ad) => <AdCard key={ad.id} ad={ad} isActive={true} />)}
                          </div>
                        </div>
                      )}

                      {syncedAds.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                            <Zap className="h-4 w-4 text-primary" /> Criativos do histórico ({syncedAds.length})
                          </h4>
                          <div className="space-y-2">
                            {syncedAds.map((ad) => <AdCard key={ad.id} ad={ad} isActive={false} />)}
                          </div>
                        </div>
                      )}

                      {pausedAds.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 text-muted-foreground">Pausados ({pausedAds.length})</h4>
                          <div className="space-y-2">
                            {pausedAds.map((ad) => <AdCard key={ad.id} ad={ad} isActive={false} />)}
                          </div>
                        </div>
                      )}

                      {otherAds.length > 0 && (
                        <div>
                          <h4 className="text-sm font-semibold mb-2 text-muted-foreground">Outros ({otherAds.length})</h4>
                          <div className="space-y-2">
                            {otherAds.map((ad) => <AdCard key={ad.id} ad={ad} isActive={false} />)}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()}
          </DialogContent>
        </Dialog>


      </div>

      {isEmpty ? (
        <div className="flex flex-col items-center justify-center h-48 gap-3 mb-8">
          <Target className="h-10 w-10 text-muted-foreground" />
          <p className="text-muted-foreground text-sm">Nenhum dado do Meta Ads encontrado neste período.</p>
        </div>
      ) : (
      <>
      {/* KPIs */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-5 mb-8">
        <KPICard title="Investimento Total" value={`R$ ${totalSpend.toFixed(2)}`} icon={DollarSign} variant="primary" />
        <KPICard title="Contatos por Mensagem" value={totalConversations.toLocaleString("pt-BR")} icon={MessageSquare} variant="success" />
        <KPICard title="Custo por Conversa" value={`R$ ${costPerConversation.toFixed(2)}`} icon={MessageSquare} variant="warning" />
        <KPICard title="Cliques Totais" value={totalClicks.toLocaleString("pt-BR")} icon={MousePointer} variant="warning" />
        <KPICard title="CTR Médio" value={`${ctr.toFixed(2)}%`} icon={TrendingDown} variant="success" />
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2 mb-8">
        <div className="rounded-xl border bg-card p-6">
          <h3 className="font-semibold mb-4">Investimento por Campanha</h3>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendChartData} margin={{ top: 4, right: 8, left: 0, bottom: 60 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} angle={-35} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} tickFormatter={(v) => `R$${v}`} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number, name: string) => [
                  name === "spend" ? `R$ ${v.toFixed(2)}` : v.toLocaleString("pt-BR"),
                  name === "spend" ? "Investimento" : "Cliques",
                ]} />
                <Bar dataKey="spend" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} name="spend" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-6">
          <h3 className="font-semibold mb-4">Cliques por Campanha</h3>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendChartData} margin={{ top: 4, right: 8, left: 0, bottom: 60 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} angle={-35} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [v.toLocaleString("pt-BR"), "Cliques"]} />
                <Bar dataKey="clicks" fill="hsl(var(--accent))" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Top Campaigns Table */}
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-4 border-b bg-muted/30">
          <h3 className="font-semibold">Top Campanhas</h3>
          <p className="text-xs text-muted-foreground mt-0.5">Agrupado por campanha — período da última sincronização</p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b bg-muted/20">
                <th className="text-left p-3 font-medium">Campanha</th>
                <th className="text-right p-3 font-medium">Investimento</th>
                <th className="text-right p-3 font-medium">Impressões</th>
                <th className="text-right p-3 font-medium">Cliques</th>
                <th className="text-right p-3 font-medium">CTR</th>
                <th className="text-right p-3 font-medium">Leads <span className="text-[10px] text-muted-foreground">(Meta)</span></th>
                <th className="text-right p-3 font-medium">Leads <span className="text-[10px] text-primary">(Pulse)</span></th>
                <th className="text-right p-3 font-medium">Mensagens</th>
                <th className="text-right p-3 font-medium">CPL</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {topCampaigns.map((c, i) => {
                const rowCtr = c.impressions > 0 ? ((c.clicks / c.impressions) * 100) : 0;
                return (
                  <tr key={i} className="hover:bg-muted/30 transition-colors">
                    <td className="p-3 max-w-[260px]">
                      <p className="truncate font-medium" title={c.fullName}>{c.fullName}</p>
                    </td>
                    <td className="p-3 text-right font-semibold">R$ {c.spend.toFixed(2)}</td>
                    <td className="p-3 text-right text-muted-foreground">{c.impressions.toLocaleString("pt-BR")}</td>
                    <td className="p-3 text-right">{c.clicks.toLocaleString("pt-BR")}</td>
                    <td className="p-3 text-right">{rowCtr.toFixed(2)}%</td>
                    <td className="p-3 text-right">
                      <Badge variant={c.leads > 0 ? "success" : "outline"}>{c.leads}</Badge>
                    </td>
                    <td className="p-3 text-right">
                      <Badge
                        variant={c.pulseLeads > 0 ? "default" : "outline"}
                        className={cn(
                          c.pulseLeads > 0 ? "bg-primary/10 text-primary border-primary/30 cursor-pointer hover:bg-primary/20 transition-colors" : ""
                        )}
                        onClick={() => c.pulseLeads > 0 && handlePulseLeadsClick(c.fullName)}
                      >
                        {loadingPulseLeads ? <Loader2 className="h-3 w-3 animate-spin" /> : c.pulseLeads}
                      </Badge>
                    </td>
                    <td className="p-3 text-right">
                      <Badge variant={c.conversations > 0 ? "default" : "outline"}>{c.conversations}</Badge>
                    </td>
                    <td className="p-3 text-right font-medium">
                      {c.cpl > 0 ? `R$ ${c.cpl.toFixed(2)}` : "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t bg-muted/30 font-semibold">
                <td className="p-3">Total</td>
                <td className="p-3 text-right">R$ {totalSpend.toFixed(2)}</td>
                <td className="p-3 text-right">{totalImpressions.toLocaleString("pt-BR")}</td>
                <td className="p-3 text-right">{totalClicks.toLocaleString("pt-BR")}</td>
                <td className="p-3 text-right">{ctr.toFixed(2)}%</td>
                <td className="p-3 text-right">{totalLeads}</td>
                <td className="p-3 text-right text-primary">{topCampaigns.reduce((s, c) => s + c.pulseLeads, 0)}</td>
                <td className="p-3 text-right">{totalConversations}</td>
                <td className="p-3 text-right">{avgCpl > 0 ? `R$ ${avgCpl.toFixed(2)}` : "—"}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      </>
      )}

      {/* Funnel Meta → WhatsApp */}
      <div className="mt-8">
        <div className="flex items-center gap-2 mb-4">
          <Target className="h-5 w-5 text-primary" />
          <h3 className="font-semibold text-lg">Funil Meta → WhatsApp</h3>
        </div>
        <div className="grid gap-4 grid-cols-2 md:grid-cols-4 mb-6">
          <KPICard title="Conversas Iniciadas (Meta)" value={totalConversations} icon={MessageSquare} variant="primary" />
          <div className="cursor-pointer" onClick={() => setShowTrackedLeads(true)}>
            <KPICard title="Leads Rastreados (Meta)" value={metaWhatsappLeadsCount} icon={Phone} variant="success" />
          </div>
          <KPICard title="Taxa de Conversão" value={`${conversionRate.toFixed(1)}%`} icon={TrendingDown} variant={conversionRate >= 50 ? "success" : "warning"} />
          <KPICard title="CPL Real (Meta → WA)" value={`R$ ${realCplWhatsapp.toFixed(2)}`} icon={DollarSign} variant="warning" />
        </div>

        <div className="rounded-xl border bg-card p-6">
          <h3 className="font-semibold mb-1">Conversas Meta vs Leads WhatsApp</h3>
          <p className="text-xs text-muted-foreground mb-4">Comparação entre conversas iniciadas pelo Meta Ads e leads que efetivamente chegaram via WhatsApp</p>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[
                  { name: "Conversas Meta", value: totalConversations, fill: "hsl(var(--primary))" },
                  { name: "Leads Rastreados (Meta)", value: metaWhatsappLeadsCount, fill: "hsl(var(--success))" },
                ]}
                margin={{ top: 4, right: 8, left: 0, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
                <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number) => [v.toLocaleString("pt-BR"), "Quantidade"]} />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {[
                    { fill: "hsl(var(--primary))" },
                    { fill: "hsl(var(--success))" },
                  ].map((entry, index) => (
                    <Cell key={index} fill={entry.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {totalConversations > 0 && metaWhatsappLeadsCount < totalConversations * 0.7 && (
            <div className="mt-4 flex items-center gap-2 p-3 rounded-lg bg-warning/10 text-warning text-sm">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>Gap significativo: apenas {conversionRate.toFixed(0)}% das conversas viraram leads. Verifique o fluxo de atendimento no WhatsApp.</span>
            </div>
          )}
        </div>
      </div>

      {/* Funnel Google Ads → WhatsApp */}
      <div className="mt-8">
        <div className="flex items-center gap-2 mb-4">
          <Globe className="h-5 w-5 text-blue-500" />
          <h3 className="font-semibold text-lg">Funil Google Ads → WhatsApp</h3>
        </div>
        <div className="grid gap-4 grid-cols-2 md:grid-cols-3 mb-6">
          <KPICard title="Leads Google Ads (WhatsApp)" value={googleLeadsCount} icon={Phone} variant="success" />
          <KPICard title="% do Total de Leads" value={`${((whatsappLeadsCount + googleLeadsCount) > 0 ? (googleLeadsCount / (whatsappLeadsCount + googleLeadsCount) * 100) : 0).toFixed(1)}%`} icon={TrendingDown} variant="primary" />
          <KPICard title="Total Leads (todas fontes)" value={whatsappLeadsCount + googleLeadsCount} icon={Users} variant="warning" />
        </div>
        {googleLeadsCount === 0 && (
          <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
            Nenhum lead atribuído ao Google Ads neste período. Configure regras de rastreamento em <strong>Configurações → Tráfego Pago</strong> com plataforma "Google Ads".
          </div>
        )}
      </div>

      {/* Campaign Attribution */}
      {campaignLeads.length > 0 && (
        <div className="rounded-xl border bg-card p-6 mt-6">
          <h3 className="font-semibold mb-1">Leads por Campanha Identificada</h3>
          <p className="text-xs text-muted-foreground mb-4">Leads WhatsApp com campanha atribuída via mensagem pré-preenchida (Meta + Google)</p>
          <div className="h-[280px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={campaignLeads} margin={{ top: 4, right: 8, left: 0, bottom: 60 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} angle={-35} textAnchor="end" interval={0} />
                <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                <Tooltip contentStyle={tooltipStyle} formatter={(v: number, _: string, props: any) => [v, `Leads (${props.payload.platform === "google" ? "Google" : "Meta"})`]} />
                <Bar dataKey="count" radius={[6, 6, 0, 0]} name="Leads">
                  {campaignLeads.map((entry, index) => (
                    <Cell key={index} fill={entry.platform === "google" ? "#4285f4" : "hsl(var(--success))"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Tracked Leads Modal */}
      <Dialog open={showTrackedLeads} onOpenChange={setShowTrackedLeads}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Phone className="h-5 w-5 text-success" />
              Leads Rastreados (Meta) — {trackedLeads.length} leads
            </DialogTitle>
          </DialogHeader>
          <div className="overflow-auto flex-1 -mx-6 px-6">
            {trackedLeads.length === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-8">Nenhum lead rastreado neste período.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/20">
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Nome</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Telefone</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Campanha</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {trackedLeads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-muted/30 transition-colors">
                      <td className="p-2.5 font-medium">{lead.name}</td>
                      <td className="p-2.5 text-muted-foreground">{lead.phone ?? "—"}</td>
                      <td className="p-2.5">
                        <Badge variant="outline" className="text-xs">{lead.campaign ?? "—"}</Badge>
                      </td>
                      <td className="p-2.5 text-muted-foreground text-xs">
                        {format(new Date(lead.created_at), "dd/MM/yyyy HH:mm")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>
      {/* Pulse Leads by Campaign Modal */}
      <Dialog open={!!pulseLeadsModal} onOpenChange={(open) => !open && setPulseLeadsModal(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              Leads Pulse — {pulseLeadsModal?.campaign}
            </DialogTitle>
            <p className="text-xs text-muted-foreground">{pulseLeadsModal?.leads.length ?? 0} leads encontrados</p>
          </DialogHeader>
          <div className="overflow-auto flex-1 -mx-6 px-6">
            {(pulseLeadsModal?.leads.length ?? 0) === 0 ? (
              <p className="text-muted-foreground text-sm text-center py-8">Nenhum lead encontrado para esta campanha.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b bg-muted/20">
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Nome</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Telefone</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Campanha</th>
                    <th className="text-left p-2.5 font-medium text-muted-foreground">Data</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {pulseLeadsModal?.leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-muted/30 transition-colors">
                      <td className="p-2.5 font-medium">{lead.name}</td>
                      <td className="p-2.5 text-muted-foreground">{lead.phone ?? "—"}</td>
                      <td className="p-2.5">
                        <Badge variant="outline" className="text-xs">{lead.campaign ?? "—"}</Badge>
                      </td>
                      <td className="p-2.5 text-muted-foreground text-xs">
                        {format(new Date(lead.created_at), "dd/MM/yyyy HH:mm")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}

// ─── Monitoramento ────────────────────────────────────────────────────────────

interface MonitorLead {
  id: string; name: string; source: string; status: string;
  created_at: string; email: string | null; phone: string | null;
  campaign: string | null; cpl: number | null; property_code: string | null;
}
interface SourceStat { source: string; total: number; novo: number; qualificado: number; perdido: number; conversionRate: number; }

function MonitorContent() {
  const [leads, setLeads] = useState<MonitorLead[]>([]);
  const [sourceStats, setSourceStats] = useState<SourceStat[]>([]);
  const [hourlyData, setHourlyData] = useState<{ hour: string; whatsapp: number; website: number; greatpages: number; manual: number }[]>([]);
  const [peakHourData, setPeakHourData] = useState<{ hour: string; total: number }[]>([]);
  const [loading, setLoading] = useState(true);
  const [liveCount, setLiveCount] = useState(0);
  const [isLive, setIsLive] = useState(true);
  const [filterSource, setFilterSource] = useState("all");
  // No dept filter — always exclude pure rental
  const [propertyTxMap, setPropertyTxMap] = useState<Record<string, string>>({});
  const [hours, setHours] = useState<DateRangePreset>("7");
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    supabase.from("imoview_properties").select("imoview_code, transaction_type").eq("status", "active")
      .then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((p: any) => { map[p.imoview_code] = p.transaction_type; });
        setPropertyTxMap(map);
      });
  }, []);

  useEffect(() => { fetchData(); }, [hours, propertyTxMap]);

  useEffect(() => {
    if (!isLive) { channelRef.current?.unsubscribe(); channelRef.current = null; return; }
    const channel = supabase.channel("lead-monitor-metrics-tab")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leads" }, (payload) => {
        const newLead = payload.new as MonitorLead;
        setLeads((prev) => [newLead, ...prev].slice(0, 200));
        setLiveCount((n) => n + 1);
        setSourceStats((prev) => {
          const existing = prev.find((s) => s.source === newLead.source);
          if (existing) return prev.map((s) => s.source === newLead.source ? { ...s, total: s.total + 1, novo: s.novo + 1 } : s);
          return [...prev, { source: newLead.source, total: 1, novo: 1, qualificado: 0, perdido: 0, conversionRate: 0 }];
        });
      }).subscribe();
    channelRef.current = channel;
    return () => { channel.unsubscribe(); };
  }, [isLive]);

  async function fetchData() {
    setLoading(true);
    try {
      const since = subDays(new Date(), Number(hours)).toISOString();
      const { data } = await supabase.from("leads").select("id, name, source, status, created_at, email, phone, campaign, cpl, property_code, objection").gte("created_at", since).order("created_at", { ascending: false }).limit(500);
      // Show ALL leads in monitor — no rental filter here (monitor is a global view)
      const allLeads = (data ?? []) as MonitorLead[];
      setLeads(allLeads);

      const statsMap: Record<string, SourceStat> = {};
      allLeads.forEach((l) => {
        const ns = normalizeSource(l.source, l.campaign, l.property_code);
        if (!statsMap[ns]) statsMap[ns] = { source: ns, total: 0, novo: 0, qualificado: 0, perdido: 0, conversionRate: 0 };
        statsMap[ns].total++;
        if (l.status === "novo") statsMap[ns].novo++;
        if (l.status === "qualificado") statsMap[ns].qualificado++;
        if (l.status === "perdido") statsMap[ns].perdido++;
      });
      setSourceStats(Object.values(statsMap).map((s) => ({ ...s, conversionRate: s.total > 0 ? Math.round((s.qualificado / s.total) * 100) : 0 })).sort((a, b) => b.total - a.total));

      // Build hourly/daily chart based on selected period
      const numDays = Number(hours);
      if (numDays <= 1) {
        // Last 24h: group by hour
        const hourlyMap: Record<string, { whatsapp: number; website: number; greatpages: number; manual: number }> = {};
        for (let i = 23; i >= 0; i--) {
          const h = format(subHours(new Date(), i), "HH':00'");
          hourlyMap[h] = { whatsapp: 0, website: 0, greatpages: 0, manual: 0 };
        }
        allLeads.forEach((l) => {
          const h = format(new Date(l.created_at), "HH':00'");
          const ns = normalizeSource(l.source, l.campaign, l.property_code);
          if (hourlyMap[h]) { (hourlyMap[h] as any)[ns] = ((hourlyMap[h] as any)[ns] || 0) + 1; }
        });
        setHourlyData(Object.entries(hourlyMap).map(([hour, v]) => ({ hour, ...v })));
      } else {
        // 7d, 30d, 90d: group by day
        const dailyMap: Record<string, { whatsapp: number; website: number; greatpages: number; manual: number }> = {};
        for (let i = numDays - 1; i >= 0; i--) {
          const d = format(subDays(new Date(), i), "dd/MM");
          dailyMap[d] = { whatsapp: 0, website: 0, greatpages: 0, manual: 0 };
        }
        allLeads.forEach((l) => {
          const d = format(new Date(l.created_at), "dd/MM");
          const ns = normalizeSource(l.source, l.campaign, l.property_code);
          if (dailyMap[d]) { (dailyMap[d] as any)[ns] = ((dailyMap[d] as any)[ns] || 0) + 1; }
        });
        setHourlyData(Object.entries(dailyMap).map(([hour, v]) => ({ hour, ...v })));
      }

      // Peak hour analysis — group all leads by hour of day (0-23)
      const peakMap: Record<string, number> = {};
      for (let i = 0; i < 24; i++) {
        peakMap[`${String(i).padStart(2, "0")}:00`] = 0;
      }
      allLeads.forEach((l) => {
        const h = format(new Date(l.created_at), "HH':00'");
        if (peakMap[h] !== undefined) peakMap[h]++;
      });
      setPeakHourData(Object.entries(peakMap).map(([hour, total]) => ({ hour, total })));
    } finally { setLoading(false); }
  }

  const filteredLeads = leads.filter((l) => {
    return filterSource === "all" || normalizeSource(l.source, l.campaign, l.property_code) === filterSource;
  });

  const tooltipStyleMonitor = {
    backgroundColor: "hsl(var(--card))",
    border: "1px solid hsl(var(--border))",
    borderRadius: "8px",
    color: "hsl(var(--foreground))",
    fontSize: "12px",
  };

  return (
    <div>
      {/* Actions */}
      <div className="flex items-center justify-end gap-2 mb-6">
        <button onClick={() => setIsLive((v) => !v)}
          className={cn("flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-all",
            isLive ? "bg-success/10 border-success/30 text-success" : "bg-muted border-border text-muted-foreground"
          )}>
          {isLive ? <Wifi className="h-3.5 w-3.5 animate-pulse" /> : <WifiOff className="h-3.5 w-3.5" />}
          {isLive ? "Ao vivo" : "Pausado"}
        </button>
        <DateRangeFilter value={hours} onChange={setHours} />
        <Button variant="outline" size="sm" onClick={fetchData} className="h-8 gap-1.5 text-xs">
          <RefreshCw className="h-3.5 w-3.5" />Atualizar
        </Button>
      </div>

      {isLive && liveCount > 0 && (
        <div className="mb-4 rounded-lg bg-success/10 border border-success/20 px-4 py-2 flex items-center gap-2 text-sm text-success">
          <Activity className="h-4 w-4 animate-pulse" />
          <span><strong>{liveCount} novo{liveCount > 1 ? "s" : ""}</strong> lead{liveCount > 1 ? "s" : ""} chegou{liveCount > 1 ? "am" : ""} desde que você abriu esta aba</span>
        </div>
      )}

      {/* Cards por origem */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
        {Object.entries(SOURCE_CONFIG).map(([key, cfg]) => {
          const stat = sourceStats.find((s) => s.source === key);
          const Icon = cfg.icon;
          return (
            <div key={key} onClick={() => setFilterSource(filterSource === key ? "all" : key)}
              className={cn("rounded-xl border bg-card p-5 cursor-pointer transition-all hover:shadow-md", filterSource === key && "ring-2 ring-primary/40 border-primary/30")}>
              <div className="flex items-start justify-between mb-4">
                <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", cfg.bg)}>
                  <Icon className={cn("h-5 w-5", cfg.color)} />
                </div>
                {stat && stat.total > 0 ? <CheckCircle className="h-4 w-4 text-success" /> : <div className="w-2 h-2 rounded-full bg-muted-foreground/30 mt-1" />}
              </div>
              <p className="text-xs text-muted-foreground mb-0.5">{cfg.label}</p>
              <p className="text-3xl font-bold">{stat?.total ?? 0}</p>
              <div className="mt-3 flex items-center gap-3 text-xs">
                <span className="text-success flex items-center gap-0.5"><CheckCircle className="h-3 w-3" />{stat?.qualificado ?? 0} qual.</span>
                <span className="text-muted-foreground">{stat?.conversionRate ?? 0}% conv.</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Gráfico por hora */}
      <div className="rounded-xl border bg-card p-6 mb-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-semibold">Volume {hours === "1" ? "por Hora (últimas 24h)" : `por Dia (últimos ${hours}d)`}</h3>
            <p className="text-xs text-muted-foreground mt-0.5">Distribuição de entrada por canal de captação</p>
          </div>
        </div>
        <div className="h-[200px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={hourlyData} margin={{ top: 4, right: 0, left: -20, bottom: 0 }} barSize={8}>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
              <XAxis dataKey="hour" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} interval={1} />
              <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyleMonitor} />
              <Bar dataKey="whatsapp" stackId="a" fill="hsl(142, 71%, 45%)" name="WhatsApp" />
              <Bar dataKey="website" stackId="a" fill="hsl(var(--primary))" name="Lead Site" />
              <Bar dataKey="greatpages" stackId="a" fill="hsl(263, 70%, 50%)" name="GreatPages" />
              <Bar dataKey="manual" stackId="a" fill="hsl(var(--muted-foreground))" radius={[4,4,0,0]} name="Manual" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Horário de Pico */}
      {(() => {
        const peakEntry = peakHourData.reduce((best, cur) => cur.total > best.total ? cur : best, { hour: "--", total: 0 });
        return (
          <div className="rounded-xl border bg-card p-6 mb-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-semibold flex items-center gap-2">
                  <Clock className="h-4 w-4 text-primary" />
                  Horário de Pico de Leads
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Distribuição de leads por hora do dia no período selecionado
                </p>
              </div>
              {peakEntry.total > 0 && (
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">Pico</p>
                  <p className="text-lg font-bold text-primary">{peakEntry.hour}</p>
                  <p className="text-xs text-muted-foreground">{peakEntry.total} lead{peakEntry.total > 1 ? "s" : ""}</p>
                </div>
              )}
            </div>
            <div className="h-[200px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={peakHourData} margin={{ top: 4, right: 0, left: -20, bottom: 0 }} barSize={14}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="hour" tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} interval={1} />
                  <YAxis tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyleMonitor} formatter={(v: number) => [v, "Leads"]} />
                  <Bar dataKey="total" name="Leads" radius={[4, 4, 0, 0]}>
                    {peakHourData.map((entry, i) => (
                      <Cell key={i} fill={entry.total === peakEntry.total && entry.total > 0 ? "hsl(var(--primary))" : "hsl(var(--primary) / 0.3)"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        );
      })()}


      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-4 border-b bg-muted/30 flex items-center justify-between">
          <div>
            <h3 className="font-semibold flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" />
              Feed de Leads
              {isLive && <span className="inline-flex items-center gap-1 text-xs text-success font-normal"><span className="w-1.5 h-1.5 rounded-full bg-success animate-pulse" />ao vivo</span>}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {filteredLeads.length} lead{filteredLeads.length !== 1 ? "s" : ""} nos últimos {hours === "1" ? "dia" : `${hours} dias`}
              {filterSource !== "all" && ` · Filtrando por ${SOURCE_CONFIG[filterSource]?.label ?? filterSource}`}
            </p>
          </div>
          {filterSource !== "all" && <Button variant="ghost" size="sm" className="text-xs h-7" onClick={() => setFilterSource("all")}>Limpar filtro</Button>}
        </div>
        {loading ? (
          <div className="p-12 flex items-center justify-center"><RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : filteredLeads.length === 0 ? (
          <div className="p-12 text-center"><AlertCircle className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" /><p className="text-sm text-muted-foreground">Nenhum lead no período selecionado.</p></div>
        ) : (
          <div className="divide-y max-h-[520px] overflow-y-auto">
            {filteredLeads.map((lead) => {
              const srcCfg = SOURCE_CONFIG[normalizeSource(lead.source, lead.campaign, lead.property_code)] ?? SOURCE_CONFIG.manual;
              const Icon = srcCfg.icon;
              const statusCfg = STATUS_CONFIG[lead.status] ?? STATUS_CONFIG.novo;
              return (
                <div key={lead.id} className="flex items-center gap-4 px-4 py-3 hover:bg-muted/30 transition-colors">
                  <div className={cn("w-8 h-8 rounded-lg shrink-0 flex items-center justify-center", srcCfg.bg)}><Icon className={cn("h-4 w-4", srcCfg.color)} /></div>
                  <div className="hidden sm:flex items-center gap-1.5 w-28 shrink-0">
                    <div className={cn("w-1.5 h-1.5 rounded-full shrink-0", srcCfg.dot)} />
                    <span className="text-xs text-muted-foreground truncate">{srcCfg.label}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2"><User className="h-3.5 w-3.5 text-muted-foreground shrink-0" /><p className="text-sm font-medium truncate">{lead.name}</p></div>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">{lead.phone ?? lead.email ?? "—"}{lead.campaign && <span className="ml-2 text-muted-foreground/60">· {lead.campaign}</span>}</p>
                  </div>
                  <div className="hidden md:block shrink-0"><Badge variant={statusCfg.variant as any} className="text-xs">{statusCfg.label}</Badge></div>
                  {lead.cpl && <div className="hidden lg:block text-right shrink-0"><p className="text-xs text-muted-foreground">CPL</p><p className="text-sm font-medium">R${Number(lead.cpl).toFixed(0)}</p></div>}
                  <div className="shrink-0 flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="h-3 w-3" />
                    <span className="hidden sm:inline">{formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}</span>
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
