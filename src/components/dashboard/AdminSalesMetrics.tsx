import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, CalendarCheck, XCircle, MessageSquareWarning, Trophy, Building2, DollarSign, TrendingUp, Banknote, BarChart3, Filter, CheckCircle2, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { SalesFunnel } from "./SalesFunnel";
import { OriginBreakdown } from "./OriginBreakdown";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";

interface MetricItem {
  label: string;
  value: number | string;
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

interface AdminSalesMetricsProps {
  dateFrom?: string;
  dateTo?: string;
}

interface VisitDetail {
  leadName: string;
  agentName: string;
  createdAt: string;
  completed: boolean;
  completedAt: string | null;
  payload: any;
}

interface ObjectionDetail {
  leadName: string;
  agentName: string;
  createdAt: string;
  payload: any;
}

export function AdminSalesMetrics({ dateFrom, dateTo }: AdminSalesMetricsProps) {
  const [loading, setLoading] = useState(true);
  const [visitCount, setVisitCount] = useState(0);
  const [lostCount, setLostCount] = useState(0);
  const [objectionCount, setObjectionCount] = useState(0);
  const [wonCount, setWonCount] = useState(0);
  const [topProperties, setTopProperties] = useState<MetricItem[]>([]);
  const [lostLeads, setLostLeads] = useState<{ name: string; objection: string | null; updated_at: string }[]>([]);
  const [showLostModal, setShowLostModal] = useState(false);

  // Visit details
  const [visitDetails, setVisitDetails] = useState<VisitDetail[]>([]);
  const [showVisitModal, setShowVisitModal] = useState(false);

  // Objection details
  const [objectionDetails, setObjectionDetails] = useState<ObjectionDetail[]>([]);
  const [showObjectionModal, setShowObjectionModal] = useState(false);

  // Sales financial data
  const [salesTotal, setSalesTotal] = useState(0);
  const [salesCount, setSalesCount] = useState(0);
  const [salesAvg, setSalesAvg] = useState(0);
  const [salesComm, setSalesComm] = useState(0);

  useEffect(() => {
    fetchMetrics();
  }, [dateFrom, dateTo]);

  async function fetchMetrics() {
    setLoading(true);
    try {
      // Visits: fetch full details instead of just count
      let visitsQuery = supabase
        .from("lead_tasks")
        .select("id, created_at, completed_at, status, payload, lead_id, user_id, leads!inner(name), profiles:user_id(name)")
        .eq("task_type", "VISIT_SCHEDULED")
        .eq("status", "done");

      let lostQuery = supabase
        .from("leads")
        .select("id, name, objection, updated_at")
        .eq("status", "perdido");

      // Objections: fetch full details
      let objectionsQuery = supabase
        .from("lead_tasks")
        .select("id, created_at, payload, lead_id, user_id, leads!inner(name), profiles:user_id(name)")
        .eq("task_type", "OBJECTION_LOGGED")
        .eq("status", "done");

      let wonQuery = supabase
        .from("audit_events")
        .select("id", { count: "exact", head: true })
        .eq("action", "LEAD_WON");
      let leadsPropsQuery = supabase
        .from("leads")
        .select("property_code")
        .not("property_code", "is", null)
        .neq("property_code", "");
      let salesQuery = supabase
        .from("sales")
        .select("sale_value, commission_pct");

      if (dateFrom) {
        visitsQuery = visitsQuery.gte("created_at", dateFrom);
        lostQuery = lostQuery.gte("created_at", dateFrom);
        objectionsQuery = objectionsQuery.gte("created_at", dateFrom);
        wonQuery = wonQuery.gte("created_at", dateFrom);
        leadsPropsQuery = leadsPropsQuery.gte("created_at", dateFrom);
        salesQuery = salesQuery.gte("sale_date", dateFrom.split("T")[0]);
      }
      if (dateTo) {
        visitsQuery = visitsQuery.lte("created_at", dateTo);
        lostQuery = lostQuery.lte("created_at", dateTo);
        objectionsQuery = objectionsQuery.lte("created_at", dateTo);
        wonQuery = wonQuery.lte("created_at", dateTo);
        leadsPropsQuery = leadsPropsQuery.lte("created_at", dateTo);
        salesQuery = salesQuery.lte("sale_date", dateTo.split("T")[0]);
      }

      const [
        visitsRes,
        lostRes,
        objectionsRes,
        wonRes,
        leadsForProps,
        salesRes,
      ] = await Promise.all([
        visitsQuery,
        lostQuery,
        objectionsQuery,
        wonQuery,
        leadsPropsQuery,
        salesQuery,
      ]);

      // Process visits
      const visitsData = visitsRes.data ?? [];
      setVisitCount(visitsData.length);
      setVisitDetails(visitsData.map((v: any) => ({
        leadName: v.leads?.name ?? "Lead desconhecido",
        agentName: (v.profiles as any)?.name ?? "Corretor",
        createdAt: v.created_at,
        completed: v.status === "done",
        completedAt: v.completed_at,
        payload: v.payload,
      })));

      const lostData = lostRes.data ?? [];
      setLostCount(lostData.length);
      setLostLeads(lostData.map((l: any) => ({ name: l.name, objection: l.objection, updated_at: l.updated_at })));

      // Process objections
      const objectionsData = objectionsRes.data ?? [];
      setObjectionCount(objectionsData.length);
      setObjectionDetails(objectionsData.map((o: any) => ({
        leadName: o.leads?.name ?? "Lead desconhecido",
        agentName: (o.profiles as any)?.name ?? "Corretor",
        createdAt: o.created_at,
        payload: o.payload,
      })));

      setWonCount(wonRes.count ?? 0);

      // Process sales financial data
      const salesData = salesRes.data ?? [];
      const total = salesData.reduce((acc, s) => acc + Number(s.sale_value), 0);
      const count = salesData.length;
      const avg = count > 0 ? total / count : 0;
      const comm = salesData.reduce((acc, s) => acc + (Number(s.sale_value) * Number(s.commission_pct) / 100), 0);
      setSalesTotal(total);
      setSalesCount(count);
      setSalesAvg(avg);
      setSalesComm(comm);

      // Top imóveis mais procurados
      const propCounts: Record<string, number> = {};
      (leadsForProps.data ?? []).forEach((l: any) => {
        if (l.property_code) {
          propCounts[l.property_code] = (propCounts[l.property_code] ?? 0) + 1;
        }
      });
      const sortedProps = Object.entries(propCounts)
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([label, value]) => ({ label, value }));
      setTopProperties(sortedProps);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const salesKpis = [
    { title: "Volume de Vendas", value: formatCurrency(salesTotal), icon: DollarSign, color: "text-green-600", bg: "bg-green-500/10" },
    { title: "Nº Vendas", value: salesCount, icon: TrendingUp, color: "text-blue-600", bg: "bg-blue-500/10" },
    { title: "Ticket Médio", value: formatCurrency(salesAvg), icon: BarChart3, color: "text-violet-600", bg: "bg-violet-500/10" },
    { title: "Comissão Total", value: formatCurrency(salesComm), icon: Banknote, color: "text-amber-600", bg: "bg-amber-500/10" },
  ];

  const kpiCards = [
    { title: "Visitas Agendadas", value: visitCount, icon: CalendarCheck, color: "text-emerald-500", bg: "bg-emerald-500/10", onClick: () => setShowVisitModal(true) },
    { title: "Perdas Geradas", value: lostCount, icon: XCircle, color: "text-destructive", bg: "bg-destructive/10", onClick: () => setShowLostModal(true) },
    { title: "Objeções Registradas", value: objectionCount, icon: MessageSquareWarning, color: "text-warning", bg: "bg-warning/10", onClick: () => setShowObjectionModal(true) },
    { title: "Ganhos Realizados", value: wonCount, icon: Trophy, color: "text-yellow-500", bg: "bg-yellow-500/10", onClick: undefined },
  ];

  return (
    <div className="space-y-4">
      {/* Sales Financial KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {salesKpis.map((kpi, i) => (
          <Card key={kpi.title} className="animate-slide-up border-2" style={{ animationDelay: `${i * 60}ms`, animationFillMode: "both" }}>
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">{kpi.title}</p>
                <p className="text-xl font-bold mt-1">{kpi.value}</p>
              </div>
              <div className={cn("rounded-xl p-2.5", kpi.bg)}>
                <kpi.icon className={cn("h-5 w-5", kpi.color)} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Activity KPI row */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        {kpiCards.map((kpi, i) => (
          <Card
            key={kpi.title}
            className={cn("animate-slide-up", kpi.onClick && "cursor-pointer hover:border-primary/40 transition-colors")}
            style={{ animationDelay: `${(i + 4) * 60}ms`, animationFillMode: "both" }}
            onClick={kpi.onClick}
          >
            <CardContent className="p-4 flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium">{kpi.title}</p>
                <p className="text-2xl font-bold mt-1">{kpi.value}</p>
              </div>
              <div className={cn("rounded-xl p-2.5", kpi.bg)}>
                <kpi.icon className={cn("h-5 w-5", kpi.color)} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Funnel + Rankings row */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="border-2">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="rounded-md bg-primary/10 p-1.5">
                <Filter className="h-4 w-4 text-primary" />
              </div>
              Funil de Vendas
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            <SalesFunnel dateFrom={dateFrom} dateTo={dateTo} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="rounded-md bg-emerald-500/10 p-1.5">
                <Building2 className="h-4 w-4 text-emerald-500" />
              </div>
              Imóveis Mais Procurados
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-0">
            {topProperties.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-4">Nenhum imóvel vinculado a leads</p>
            ) : (
              <div className="space-y-2.5">
                {topProperties.map((p, idx) => (
                  <div key={p.label} className="flex items-center gap-2 text-sm">
                    <span className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0",
                      idx === 0 ? "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300" :
                      idx === 1 ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" :
                      idx === 2 ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300" :
                      "bg-muted text-muted-foreground"
                    )}>
                      {idx + 1}
                    </span>
                    <span className="truncate flex-1 font-medium">{p.label}</span>
                    <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      {p.value} lead{Number(p.value) !== 1 ? "s" : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <OriginBreakdown />

      {/* Modal de Visitas */}
      <Dialog open={showVisitModal} onOpenChange={setShowVisitModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarCheck className="h-5 w-5 text-emerald-500" />
              Visitas Agendadas ({visitDetails.length})
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {visitDetails.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Nenhuma visita registrada no período.</p>
            ) : (
              <div className="space-y-2">
                {visitDetails.map((visit, i) => (
                  <div key={i} className="flex items-start gap-3 rounded-lg border p-3">
                    <div className={cn("rounded-full p-1.5 mt-0.5", visit.completedAt ? "bg-emerald-500/10" : "bg-amber-500/10")}>
                      {visit.completedAt ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      ) : (
                        <Clock className="h-3.5 w-3.5 text-amber-500" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium text-sm truncate">{visit.leadName}</p>
                        <Badge variant={visit.completedAt ? "default" : "secondary"} className="text-[10px] px-1.5 py-0 shrink-0">
                          {visit.completedAt ? "Realizada" : "Agendada"}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Corretor: {visit.agentName}
                      </p>
                      {visit.payload?.notes && (
                        <p className="text-xs text-muted-foreground mt-0.5 italic">
                          "{visit.payload.notes}"
                        </p>
                      )}
                      {visit.payload?.visit_date && (
                        <p className="text-[10px] text-muted-foreground/60 mt-1">
                          Data da visita: {format(new Date(visit.payload.visit_date), "dd/MM/yyyy")}
                        </p>
                      )}
                      <p className="text-[10px] text-muted-foreground/60 mt-0.5">
                        Registrado em: {format(new Date(visit.createdAt), "dd/MM/yyyy")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Modal de Perdas */}
      <Dialog open={showLostModal} onOpenChange={setShowLostModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <XCircle className="h-5 w-5 text-destructive" />
              Leads Perdidos ({lostLeads.length})
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {lostLeads.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Nenhuma perda registrada no período.</p>
            ) : (
              <div className="space-y-2">
                {lostLeads.map((lead, i) => (
                  <div key={i} className="flex items-start gap-3 rounded-lg border p-3">
                    <div className="rounded-full bg-destructive/10 p-1.5 mt-0.5">
                      <XCircle className="h-3.5 w-3.5 text-destructive" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">{lead.name}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {lead.objection || "Motivo não informado"}
                      </p>
                      <p className="text-[10px] text-muted-foreground/60 mt-1">
                        {format(new Date(lead.updated_at), "dd/MM/yyyy")}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Modal de Objeções */}
      <Dialog open={showObjectionModal} onOpenChange={setShowObjectionModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquareWarning className="h-5 w-5 text-warning" />
              Objeções Registradas ({objectionDetails.length})
            </DialogTitle>
          </DialogHeader>
          <ScrollArea className="max-h-[60vh]">
            {objectionDetails.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-8">Nenhuma objeção registrada no período.</p>
            ) : (
              <div className="space-y-2">
                {objectionDetails.map((obj, i) => {
                  const p = obj.payload ?? {};
                  const category = p.objection_category || p.category || null;
                  const description = p.objection_description || p.description || null;
                  const response = p.objection_response || p.response || null;
                  return (
                    <div key={i} className="flex items-start gap-3 rounded-lg border p-3">
                      <div className="rounded-full bg-warning/10 p-1.5 mt-0.5">
                        <MessageSquareWarning className="h-3.5 w-3.5 text-warning" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-medium text-sm truncate">{obj.leadName}</p>
                          {category && (
                            <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0">
                              {category}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Corretor: {obj.agentName}
                        </p>
                        {description && (
                          <div className="mt-1.5 rounded bg-muted/50 p-2">
                            <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Objeção</p>
                            <p className="text-xs text-foreground mt-0.5">{description}</p>
                          </div>
                        )}
                        {response && (
                          <div className="mt-1 rounded bg-emerald-500/5 p-2">
                            <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide">Contorno</p>
                            <p className="text-xs text-foreground mt-0.5">{response}</p>
                          </div>
                        )}
                        <p className="text-[10px] text-muted-foreground/60 mt-1.5">
                          {format(new Date(obj.createdAt), "dd/MM/yyyy")}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
}
