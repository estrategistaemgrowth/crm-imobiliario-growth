import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, MessageCircle, CalendarCheck, Trophy, FileText } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { format } from "date-fns";

interface SalesFunnelProps {
  dateFrom?: string;
  dateTo?: string;
}

interface FunnelLead {
  id: string;
  name: string;
  phone: string | null;
  status: string;
  corretor_name: string | null;
  created_at: string;
  completed_at: string | null;
  property_code: string | null;
}

type StageKey = "contacts" | "visits" | "proposals" | "sales";

const STAGE_LABELS: Record<StageKey, string> = {
  contacts: "Atendimentos",
  visits: "Visitas",
  proposals: "Propostas",
  sales: "Vendas",
};

export function SalesFunnel({ dateFrom, dateTo }: SalesFunnelProps = {}) {
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState(0);
  const [visits, setVisits] = useState(0);
  const [proposals, setProposals] = useState(0);
  const [sales, setSales] = useState(0);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerStage, setDrawerStage] = useState<StageKey | null>(null);
  const [drawerLeads, setDrawerLeads] = useState<FunnelLead[]>([]);
  const [drawerLoading, setDrawerLoading] = useState(false);

  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      try {
        let contactsQ = supabase.from("lead_tasks").select("id", { count: "exact", head: true }).eq("task_type", "FIRST_MESSAGE_SENT").eq("status", "done");
        let visitsQ = supabase.from("lead_tasks").select("id", { count: "exact", head: true }).eq("task_type", "VISIT_SCHEDULED").eq("status", "done");
        let proposalsQ = supabase.from("lead_tasks").select("id", { count: "exact", head: true }).eq("task_type", "PROPOSAL_SENT").eq("status", "done");
        let salesQ = supabase.from("audit_events").select("id", { count: "exact", head: true }).eq("action", "LEAD_WON");

        if (dateFrom) {
          contactsQ = contactsQ.gte("created_at", dateFrom);
          visitsQ = visitsQ.gte("created_at", dateFrom);
          proposalsQ = proposalsQ.gte("created_at", dateFrom);
          salesQ = salesQ.gte("created_at", dateFrom);
        }
        if (dateTo) {
          contactsQ = contactsQ.lte("created_at", dateTo);
          visitsQ = visitsQ.lte("created_at", dateTo);
          proposalsQ = proposalsQ.lte("created_at", dateTo);
          salesQ = salesQ.lte("created_at", dateTo);
        }

        const [contactsRes, visitsRes, proposalsRes, salesRes] = await Promise.all([
          contactsQ, visitsQ, proposalsQ, salesQ,
        ]);
        setContacts(contactsRes.count ?? 0);
        setVisits(visitsRes.count ?? 0);
        setProposals(proposalsRes.count ?? 0);
        setSales(salesRes.count ?? 0);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [dateFrom, dateTo]);

  async function handleStageClick(stage: StageKey) {
    setDrawerStage(stage);
    setDrawerOpen(true);
    setDrawerLoading(true);
    setDrawerLeads([]);

    try {
      if (stage === "sales") {
        // Sales come from audit_events with LEAD_WON
        let q = supabase
          .from("audit_events")
          .select("lead_id, created_at, metadata")
          .eq("action", "LEAD_WON")
          .order("created_at", { ascending: false })
          .limit(200);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo) q = q.lte("created_at", dateTo);
        const { data: events } = await q;
        if (!events?.length) { setDrawerLoading(false); return; }

        const leadIds = [...new Set((events || []).map(e => e.lead_id).filter(Boolean))] as string[];
        const { data: leads } = await supabase
          .from("leads")
          .select("id, name, phone, status, assigned_to, created_at, property_code")
          .in("id", leadIds.slice(0, 100));

        const assignedIds = [...new Set((leads || []).map(l => l.assigned_to).filter(Boolean))] as string[];
        const { data: profiles } = assignedIds.length
          ? await supabase.from("profiles").select("id, name").in("id", assignedIds)
          : { data: [] };
        const pMap: Record<string, string> = {};
        (profiles || []).forEach(p => { pMap[p.id] = p.name; });

        const eventMap: Record<string, string> = {};
        (events || []).forEach(e => { if (e.lead_id) eventMap[e.lead_id] = e.created_at; });

        setDrawerLeads((leads || []).map(l => ({
          id: l.id,
          name: l.name,
          phone: l.phone,
          status: l.status,
          corretor_name: l.assigned_to ? pMap[l.assigned_to] ?? null : null,
          created_at: l.created_at,
          completed_at: eventMap[l.id] ?? null,
          property_code: l.property_code,
        })));
      } else {
        // Tasks-based stages
        const taskTypeMap: Record<string, string> = {
          contacts: "FIRST_MESSAGE_SENT",
          visits: "VISIT_SCHEDULED",
          proposals: "PROPOSAL_SENT",
        };
        let q = supabase
          .from("lead_tasks")
          .select("lead_id, completed_at, created_at")
          .eq("task_type", taskTypeMap[stage])
          .eq("status", "done")
          .order("completed_at", { ascending: false })
          .limit(200);
        if (dateFrom) q = q.gte("created_at", dateFrom);
        if (dateTo) q = q.lte("created_at", dateTo);
        const { data: tasks } = await q;
        if (!tasks?.length) { setDrawerLoading(false); return; }

        const leadIds = [...new Set((tasks || []).map(t => t.lead_id).filter(Boolean))] as string[];
        const { data: leads } = await supabase
          .from("leads")
          .select("id, name, phone, status, assigned_to, created_at, property_code")
          .in("id", leadIds.slice(0, 100));

        const assignedIds = [...new Set((leads || []).map(l => l.assigned_to).filter(Boolean))] as string[];
        const { data: profiles } = assignedIds.length
          ? await supabase.from("profiles").select("id, name").in("id", assignedIds)
          : { data: [] };
        const pMap: Record<string, string> = {};
        (profiles || []).forEach(p => { pMap[p.id] = p.name; });

        const taskMap: Record<string, string> = {};
        (tasks || []).forEach(t => { if (t.lead_id) taskMap[t.lead_id] = t.completed_at ?? t.created_at; });

        setDrawerLeads((leads || []).map(l => ({
          id: l.id,
          name: l.name,
          phone: l.phone,
          status: l.status,
          corretor_name: l.assigned_to ? pMap[l.assigned_to] ?? null : null,
          created_at: l.created_at,
          completed_at: taskMap[l.id] ?? null,
          property_code: l.property_code,
        })));
      }
    } finally {
      setDrawerLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const stages = [
    { label: "Atendimentos", value: contacts, icon: <MessageCircle className="h-4 w-4" />, color: "#3b82f6", key: "contacts" as StageKey },
    { label: "Visitas", value: visits, icon: <CalendarCheck className="h-4 w-4" />, color: "#38bdf8", key: "visits" as StageKey },
    { label: "Propostas", value: proposals, icon: <FileText className="h-4 w-4" />, color: "#a3e635", key: "proposals" as StageKey },
    { label: "Vendas", value: sales, icon: <Trophy className="h-4 w-4" />, color: "#fbbf24", key: "sales" as StageKey },
  ];

  const convRates = [
    contacts > 0 ? ((visits / contacts) * 100).toFixed(1) : "0",
    visits > 0 ? ((proposals / visits) * 100).toFixed(1) : "0",
    proposals > 0 ? ((sales / proposals) * 100).toFixed(1) : "0",
  ];

  const widths = [96, 74, 52, 34];
  const heights = 48;

  const STATUS_LABELS: Record<string, string> = {
    novo: "Novo",
    em_atendimento: "Em Atendimento",
    qualificado: "Qualificado",
    perdido: "Perdido",
  };
  const STATUS_COLORS: Record<string, string> = {
    novo: "bg-blue-100 text-blue-700",
    em_atendimento: "bg-emerald-100 text-emerald-700",
    qualificado: "bg-violet-100 text-violet-700",
    perdido: "bg-red-100 text-red-700",
  };

  return (
    <>
      <div className="flex flex-col items-center py-2">
        {stages.map((stage, idx) => {
          const topW = widths[idx];
          const bottomW = widths[idx + 1] ?? widths[idx] * 0.75;
          const insetLeft = ((topW - bottomW) / 2 / topW) * 100;
          const insetRight = insetLeft;

          return (
            <div key={stage.label} className="w-full flex flex-col items-center">
              <div
                className="relative flex items-center justify-between text-white overflow-visible cursor-pointer transition-opacity hover:opacity-80"
                style={{
                  width: `${topW}%`,
                  height: `${heights}px`,
                  backgroundColor: stage.color,
                  clipPath: `polygon(0% 0%, 100% 0%, ${100 - insetRight}% 100%, ${insetLeft}% 100%)`,
                  borderRadius: idx === 0 ? "10px 10px 0 0" : undefined,
                }}
                onClick={() => handleStageClick(stage.key)}
                title={`Clique para ver leads em ${stage.label}`}
              >
                <div
                  className="absolute inset-0 flex items-center justify-between"
                  style={{
                    paddingLeft: `calc(${insetLeft}% + 16px)`,
                    paddingRight: `calc(${insetRight}% + 16px)`,
                  }}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="opacity-80 shrink-0">{stage.icon}</span>
                    <span className="text-sm font-semibold truncate">{stage.label}</span>
                  </div>
                  <span className="text-lg font-bold tabular-nums shrink-0 ml-2">{stage.value}</span>
                </div>
              </div>

              {idx < stages.length - 1 && (
                <div className="flex items-center gap-1.5 py-1.5">
                  <svg width="10" height="12" viewBox="0 0 10 12" fill="none" className="text-muted-foreground/50">
                    <path d="M5 0v9M1 6l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                  <span className="text-xs font-semibold text-foreground">{convRates[idx]}%</span>
                  <span className="text-[10px] text-muted-foreground">conversão</span>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="right" className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-2">
              {drawerStage && STAGE_LABELS[drawerStage]}
              <Badge variant="outline" className="text-xs">{drawerLeads.length} leads</Badge>
            </SheetTitle>
          </SheetHeader>

          {drawerLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : drawerLeads.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-12">Nenhum lead encontrado nesta etapa.</p>
          ) : (
            <div className="space-y-2 mt-4">
              {drawerLeads.map(lead => (
                <div
                  key={lead.id}
                  className="border border-border/50 rounded-lg p-3 space-y-1 hover:bg-muted/30 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm truncate">{lead.name}</span>
                    <Badge className={`text-[10px] shrink-0 ${STATUS_COLORS[lead.status] || ""}`}>
                      {STATUS_LABELS[lead.status] || lead.status}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    {lead.phone && <span>{lead.phone}</span>}
                    {lead.corretor_name && <span>👤 {lead.corretor_name}</span>}
                    {lead.property_code && <span>🏠 {lead.property_code}</span>}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
                    <span>Criado: {format(new Date(lead.created_at), "dd/MM/yy")}</span>
                    {lead.completed_at && (
                      <span>Concluído: {format(new Date(lead.completed_at), "dd/MM/yy HH:mm")}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
