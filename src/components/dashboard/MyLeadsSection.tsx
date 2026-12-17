import { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  Phone,
  MessageCircle,
  UserPlus,
  Trophy,
  XCircle,
  Loader2,
  Send,
  Clock,
  RefreshCw,
  ChevronRight,
  AlertTriangle,
  Building2,
  Tag,
  MapPin,
  Home,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useImoviewSyncStatus } from "@/hooks/useImoviewSyncStatus";
import { CheckCircle } from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { LeadCountdownTimer } from "./LeadCountdownTimer";
import { LeadDetailSheet } from "./LeadDetailSheet";
import { PropertyPopover } from "./PropertyPopover";
import { LeadStageModal } from "@/components/leads/LeadStageModal";

import { BRAND } from "@/config/brand";
const SLA_MS = 10 * 60 * 1000; // 10 minutos

interface Lead {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  status: string;
  campaign: string | null;
  property_code: string | null;
  region: string | null;
  created_at: string;
  first_contact_at?: string | null;
  assigned_at?: string | null;
  lead_tags?: string[] | null;
  first_message?: string | null;
  ai_suggested_properties?: any[] | null;
}

function getAIQualification(tags: string[] | null | undefined): { label: string; emoji: string; color: string } | null {
  if (!tags) return null;
  const lower = tags.map(t => t.toLowerCase());
  if (lower.includes("quente")) return { label: "Quente", emoji: "🔥", color: "bg-red-500/10 text-red-600 border-red-500/20" };
  if (lower.includes("morno")) return { label: "Morno", emoji: "🟡", color: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
  if (lower.includes("frio")) return { label: "Frio", emoji: "🔵", color: "bg-blue-500/10 text-blue-600 border-blue-500/20" };
  return null;
}

const STATUS_COLORS: Record<string, string> = {
  novo: "bg-primary/10 text-primary border-primary/20",
  em_atendimento: "bg-warning/10 text-warning border-warning/20",
  qualificado: "bg-success/10 text-success border-success/20",
  perdido: "bg-destructive/10 text-destructive border-destructive/20",
  duplicado: "bg-muted text-muted-foreground border-border",
};

const STATUS_LABELS: Record<string, string> = {
  novo: "Novo",
  em_atendimento: "Em Atendimento",
  qualificado: "Visita agendada",
  perdido: "Perdido",
  duplicado: "Duplicado",
};

interface Props {
  userId: string;
  onRefresh?: () => void;
  initialLeadId?: string | null;
  suppressSlaToasts?: boolean;
}

export function MyLeadsSection({ userId, onRefresh, initialLeadId }: Props) {
  const { profile } = useAuth();
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [expiredIds, setExpiredIds] = useState<Set<string>>(new Set());
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [stageModalLead, setStageModalLead] = useState<Lead | null>(null);
  const fetchInFlightRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const syncedIds = useImoviewSyncStatus(leads.map((l) => l.id));
  

  useEffect(() => {
    fetchLeads();

    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        fetchLeads({ silent: true });
        onRefresh?.();
      }, 350);
    };

    // Realtime: listen for changes to leads assigned to this user
    const channel = supabase
      .channel(`my-leads-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "leads",
          filter: `assigned_to=eq.${userId}`,
        },
        () => {
          scheduleRefresh();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "leads",
        },
        (payload) => {
          // Catch leads being unassigned from this user (assigned_to changed away)
          const oldRecord = payload.old as any;
          if (oldRecord?.assigned_to === userId && (payload.new as any)?.assigned_to !== userId) {
            scheduleRefresh();
          }
        }
      )
      .subscribe();

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  // Auto-open lead from notification deep link
  useEffect(() => {
    if (initialLeadId && leads.length > 0 && !sheetOpen) {
      const lead = leads.find((l) => l.id === initialLeadId);
      if (lead) {
        setSelectedLead(lead);
        setSheetOpen(true);
      }
    }
  }, [initialLeadId, leads.length]);

  async function fetchLeads(options?: { silent?: boolean }) {
    const silent = options?.silent ?? false;

    if (fetchInFlightRef.current) {
      pendingRefreshRef.current = true;
      return;
    }

    fetchInFlightRef.current = true;
    const showLoading = !silent && leads.length === 0;
    if (showLoading) setLoading(true);

    try {
      const { data: leadsData } = await supabase
        .from("leads")
        .select("id, name, phone, email, source, status, campaign, property_code, region, created_at, first_contact_at, lead_tags, first_message, ai_suggested_properties")
        .eq("assigned_to", userId)
        .neq("status", "perdido")
        .neq("status", "duplicado")
        .order("created_at", { ascending: false })
        .limit(20);

      if (!leadsData) return;

      const ids = leadsData.map((l) => l.id);
      const { data: assignments } = await supabase
        .from("lead_assignments")
        .select("lead_id, assigned_at")
        .in("lead_id", ids)
        .eq("active", true);

      const assignMap: Record<string, string> = {};
      (assignments ?? []).forEach((a) => { assignMap[a.lead_id] = a.assigned_at; });

      const enriched: Lead[] = leadsData.map((l) => ({
        ...l,
        property_code: l.property_code ?? null,
        region: l.region ?? null,
        assigned_at: assignMap[l.id] ?? l.created_at,
        lead_tags: l.lead_tags ?? null,
        first_message: l.first_message ?? null,
        ai_suggested_properties: Array.isArray(l.ai_suggested_properties) ? l.ai_suggested_properties as any[] : null,
      }));

      setLeads(enriched);

      // SLA redistribution is handled server-side by the sla-check edge function (cron).
      // Client-side auto-redistribute removed to prevent infinite loops.
    } finally {
      fetchInFlightRef.current = false;
      if (showLoading) setLoading(false);

      if (pendingRefreshRef.current) {
        pendingRefreshRef.current = false;
        void fetchLeads({ silent: true });
      }
    }
  }

  const handleSlaExpired = useCallback(async (lead: Lead) => {
    // SLA redistribution is handled server-side by the sla-check cron.
    // Only mark as expired visually on the client.
    setExpiredIds((prev) => new Set(prev).add(lead.id));
  }, []);

  function isWithinSla(lead: Lead): boolean {
    if (lead.status !== "novo") return false;
    if (lead.first_contact_at) return false;
    if (!lead.phone) return false;
    const ref = lead.assigned_at ?? lead.created_at;
    return Date.now() - new Date(ref).getTime() < SLA_MS;
  }

  function isSlaExpired(lead: Lead): boolean {
    if (lead.status !== "novo") return false;
    if (lead.first_contact_at) return false;
    if (!lead.phone) return false;
    const ref = lead.assigned_at ?? lead.created_at;
    return Date.now() - new Date(ref).getTime() >= SLA_MS;
  }

  function openLead(lead: Lead) {
    setSelectedLead(lead);
    setSheetOpen(true);
  }

  function saveContact(e: React.MouseEvent, lead: Lead) {
    e.stopPropagation();
    if (!lead.phone) return;
    const phone = lead.phone.replace(/\D/g, "");
    const nameParts = lead.name.trim().split(" ");
    const firstName = nameParts[0] ?? "";
    const lastName = nameParts.slice(1).join(" ");
    const vcard = [
      "BEGIN:VCARD",
      "VERSION:3.0",
      `N:${lastName};${firstName};;;`,
      `FN:${lead.name}`,
      `TEL;TYPE=CELL:+55${phone}`,
      lead.email ? `EMAIL:${lead.email}` : "",
      `ORG:Lead - ${BRAND.name}`,
      "END:VCARD",
    ].filter(Boolean).join("\n");
    const blob = new Blob([vcard], { type: "text/vcard;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${lead.name.replace(/\s+/g, "_")}.vcf`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Contato salvo!");
  }

  function openWhatsApp(e: React.MouseEvent, lead: Lead) {
    e.stopPropagation();
    if (!lead.phone) return;
    const agentName = profile?.name ?? "Corretor";
    const phone = lead.phone.replace(/\D/g, "");
    const msg = encodeURIComponent(
      `Olá! Me chamo ${agentName}, sou da ${BRAND.name}. Recebi o seu contato de interesse e estou à disposição para ajudá-lo(a). 😊`
    );
    window.open(`https://wa.me/55${phone}?text=${msg}`, "_blank");
  }

  return (
    <div className="space-y-4 min-w-0 max-w-full overflow-hidden">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Meus Leads</h2>
        <div className="flex items-center gap-2">
          <span className="text-sm text-muted-foreground">{leads.length} lead{leads.length !== 1 ? "s" : ""}</span>
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => fetchLeads()}>
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-24">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      ) : leads.length === 0 ? (
        <div className="rounded-xl border bg-card p-8 text-center">
          <div className="w-14 h-14 mx-auto mb-3 rounded-full bg-muted flex items-center justify-center">
            <Phone className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="font-medium mb-1">Nenhum lead recebido ainda</p>
          <p className="text-sm text-muted-foreground">Solicite seu próximo lead acima.</p>
        </div>
      ) : (
        <div className="space-y-3 min-w-0 max-w-full">
          {leads.filter((lead) => {
            // Hide leads where SLA expired — they will be redistributed by the server
            if (expiredIds.has(lead.id)) return false;
            if (isSlaExpired(lead)) return false;
            return true;
          }).map((lead) => {
            const isDone = lead.status === "qualificado" || lead.status === "perdido";
            const showTimer = isWithinSla(lead);

            return (
                <button
                key={lead.id}
                className={cn(
                  "w-full max-w-full text-left rounded-xl border bg-card p-3 sm:p-4 transition-all hover:shadow-md hover:border-primary/30 active:scale-[0.99] overflow-hidden box-border",
                  isDone && "opacity-60",
                  showTimer && "border-warning/40 shadow-sm",
                  false
                )}
                onClick={() => openLead(lead)}
              >
                {/* Property of interest highlight */}
                {lead.property_code && (
                  <PropertyPopover propertyCode={lead.property_code}>
                    <div className="flex items-center gap-1.5 sm:gap-2 mb-2 px-2 sm:px-3 py-1.5 rounded-lg bg-primary/10 border border-primary/20 hover:bg-primary/15 transition-colors w-full min-w-0 overflow-hidden">
                      <Building2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 text-primary shrink-0" />
                      <span className="text-[11px] sm:text-xs font-semibold text-primary truncate">
                        Interesse: {lead.property_code}
                      </span>
                      {lead.campaign && (
                        <span className="text-[10px] text-primary/70 truncate min-w-0 max-w-[50%]">· {lead.campaign}</span>
                      )}
                    </div>
                  </PropertyPopover>
                )}

                {/* Header */}
                <div className="flex items-start justify-between gap-2 mb-2 pr-0.5">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 bg-primary/10 text-primary">
                      {lead.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-sm truncate">{lead.name}</p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3 shrink-0" />
                        {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0 mt-1 mr-0.5" />
                </div>
                {/* Status + qualification badges */}
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  {(() => {
                    const qual = getAIQualification(lead.lead_tags);
                    if (qual) return (
                      <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", qual.color)}>
                        {qual.emoji} {qual.label}
                      </span>
                    );
                    return null;
                  })()}
                  <span className={cn(
                    "text-xs px-2 py-0.5 rounded-full border font-medium",
                    STATUS_COLORS[lead.status] ?? "bg-muted text-muted-foreground border-border"
                  )}>
                    {STATUS_LABELS[lead.status] ?? lead.status}
                  </span>
                </div>

                {/* SLA expired leads are now filtered out entirely */}
                {showTimer && (
                  <div className="mt-2 space-y-2">
                    <LeadCountdownTimer
                      assignedAt={lead.assigned_at ?? lead.created_at}
                      onExpire={() => handleSlaExpired(lead)}
                    />
                    <div className="rounded-lg border border-warning/40 bg-warning/10 p-2 sm:p-2.5 space-y-1.5">
                      <p className="text-[11px] sm:text-xs font-semibold text-warning flex items-center gap-1.5 leading-tight">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Chame no WhatsApp e registre a 1ª mensagem
                      </p>
                      <p className="text-[10px] sm:text-[11px] text-warning/80 leading-tight">
                        Você tem 10 min para contactar e registrar. Caso contrário, o lead será reatribuído a outro corretor.
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <button
                          onClick={(e) => openWhatsApp(e, lead)}
                          className="flex-1 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs font-semibold text-white bg-[#25D366] hover:bg-[#20b858] px-2.5 sm:px-3 py-2 rounded-lg transition-colors"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Chamar no WhatsApp
                        </button>
                        <button
                          onClick={(e) => { e.stopPropagation(); setStageModalLead(lead); }}
                          className="flex-1 sm:flex-none flex items-center justify-center gap-1 text-[11px] sm:text-xs font-medium text-warning bg-warning/20 hover:bg-warning/30 px-2.5 sm:px-3 py-2 rounded-lg transition-colors"
                        >
                          <Send className="h-3 w-3" />
                          Registrar
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* First message preview */}
                {lead.first_message && (
                  <div className="mt-2 rounded-lg bg-muted/50 px-3 py-2">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide flex items-center gap-1 mb-0.5">
                      <MessageCircle className="h-3 w-3" /> Mensagem do lead
                    </p>
                    <p className="text-xs text-foreground line-clamp-2 break-words">{lead.first_message}</p>
                  </div>
                )}

                {/* Phone + WhatsApp */}
                {lead.phone && (
                  <div className="flex items-center justify-between mt-1 gap-2 min-w-0">
                    <p className="text-xs sm:text-sm text-muted-foreground flex items-center gap-1 sm:gap-1.5 min-w-0 truncate">
                      <Phone className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
                      <span className="truncate">{lead.phone}</span>
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={(e) => saveContact(e, lead)}
                        className="flex items-center justify-center h-7 w-7 text-primary bg-primary/10 hover:bg-primary/20 rounded-lg transition-colors"
                        title="Salvar contato no celular"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                      </button>
                      <button
                        onClick={(e) => openWhatsApp(e, lead)}
                        className="flex items-center gap-1 sm:gap-1.5 text-[11px] sm:text-xs font-medium text-[#25D366] bg-[#25D366]/10 hover:bg-[#25D366]/20 px-2 sm:px-2.5 py-1 rounded-lg transition-colors"
                      >
                        <MessageCircle className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                        WhatsApp
                      </button>
                    </div>
                  </div>
                )}

                {/* Tags: source, property_code, campaign, region */}
                <div className="flex flex-wrap gap-1 sm:gap-1.5 mt-2 overflow-x-hidden min-w-0">
                  {/* Source tag */}
                  {lead.source === "website_form" && !lead.campaign && (
                    <span className="inline-flex max-w-full items-center gap-1 text-[11px] bg-accent/20 text-accent-foreground px-2 py-0.5 rounded-md font-medium leading-none h-5">
                      <Tag className="h-3 w-3 shrink-0" />
                      <span className="truncate">Site</span>
                    </span>
                  )}
                  {lead.property_code && (
                    <PropertyPopover propertyCode={lead.property_code}>
                      <span className="inline-flex max-w-full items-center gap-1 text-[11px] bg-primary/10 text-primary px-2 py-0.5 rounded-md font-medium hover:bg-primary/20 transition-colors cursor-pointer leading-none h-5">
                        <Building2 className="h-3 w-3 shrink-0" />
                        <span className="truncate max-w-[160px]">{lead.property_code}</span>
                      </span>
                    </PropertyPopover>
                  )}
                  {lead.campaign && (
                    <span className="inline-flex items-center gap-1 text-[11px] bg-warning/10 text-warning px-2 py-0.5 rounded-md font-medium leading-none h-5 max-w-[200px] min-w-0">
                      <Tag className="h-3 w-3 shrink-0" />
                      <span className="truncate">{lead.campaign}</span>
                    </span>
                  )}
                  {lead.region && (
                    <span className="inline-flex max-w-full items-center gap-1 text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-md font-medium min-w-0 leading-none h-5">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate max-w-[120px]">{lead.region}</span>
                      {lead.property_code && (
                        <>
                          <span className="text-muted-foreground/40 shrink-0">•</span>
                          <PropertyPopover propertyCode={lead.property_code}>
                            <span className="text-primary hover:underline cursor-pointer font-semibold truncate max-w-[90px]">
                              {lead.property_code}
                            </span>
                          </PropertyPopover>
                        </>
                      )}
                      {!lead.property_code && lead.source === "landing_page" && lead.campaign && (
                        <>
                          <span className="text-muted-foreground/40 shrink-0">•</span>
                          <span className="text-primary font-semibold truncate max-w-[110px]">{lead.campaign}</span>
                        </>
                      )}
                    </span>
                  )}
                  {!lead.region && (lead.property_code || (lead.source === "landing_page" && lead.campaign)) && (
                    <span className="inline-flex max-w-full items-center gap-1 text-[11px] bg-muted text-muted-foreground px-2 py-0.5 rounded-md font-medium min-w-0 leading-none h-5">
                      <MapPin className="h-3 w-3 shrink-0" />
                      {lead.property_code ? (
                        <PropertyPopover propertyCode={lead.property_code}>
                          <span className="text-primary hover:underline cursor-pointer font-semibold truncate max-w-[120px]">
                            {lead.property_code}
                          </span>
                        </PropertyPopover>
                      ) : (
                        <span className="text-primary font-semibold truncate max-w-[140px]">{lead.campaign}</span>
                      )}
                    </span>
                  )}
                  {syncedIds.has(lead.id) && (
                    <span className="inline-flex items-center gap-1 text-[11px] bg-success/10 text-success px-2 py-0.5 rounded-md font-medium leading-none h-5">
                      <CheckCircle className="h-3 w-3" />
                      Imoview
                    </span>
                  )}
                </div>

                {/* AI Property Suggestions badge */}
                {lead.ai_suggested_properties && lead.ai_suggested_properties.length > 0 && (
                  <div className="flex items-center gap-1.5 mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20">
                    <Home className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      {lead.ai_suggested_properties.length} sugestão(ões) de imóvel
                    </span>
                  </div>
                )}

                {/* Done state */}
                {isDone && (
                  <div className={cn(
                    "flex items-center gap-2 text-xs font-medium mt-2",
                    lead.status === "qualificado" ? "text-success" : "text-destructive"
                  )}>
                    {lead.status === "qualificado"
                      ? <><Trophy className="h-3.5 w-3.5" /> Lead Ganho</>
                      : <><XCircle className="h-3.5 w-3.5" /> Lead Perdido</>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Sheet lateral de detalhes do lead */}
      <LeadDetailSheet
        lead={selectedLead}
        open={sheetOpen}
        userId={userId}
        onClose={() => { setSheetOpen(false); fetchLeads({ silent: true }); }}
        onRefresh={() => { fetchLeads({ silent: true }); onRefresh?.(); }}
      />

      {/* Modal de registro de tarefas (em_atendimento) */}
      <LeadStageModal
        open={!!stageModalLead}
        lead={stageModalLead as any}
        targetStatus="em_atendimento"
        onClose={() => setStageModalLead(null)}
        onConfirm={() => { setStageModalLead(null); fetchLeads({ silent: true }); onRefresh?.(); }}
      />
    </div>
  );
}
