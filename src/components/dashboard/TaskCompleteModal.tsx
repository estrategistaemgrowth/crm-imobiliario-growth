import { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  CheckCircle,
  MessageSquare,
  Calendar,
  AlertCircle,
  Phone,
  User,
  Mail,
  MapPin,
  Building2,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { syncLeadToImoview } from "@/lib/imoview-sync";
import { cn } from "@/lib/utils";

export type TaskType =
  | "FIRST_MESSAGE_SENT"
  | "FOLLOWUP_SCHEDULED"
  | "VISIT_SCHEDULED"
  | "OBJECTION_LOGGED"
  | "FOLLOWUP_DONE"
  | "PROPOSAL_SENT";

export interface PendingTask {
  id: string;
  task_type: string;
  required_day_offset: number;
  lead_id: string;
}

interface LeadInfo {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  campaign: string | null;
  property_code: string | null;
  region: string | null;
  status: string;
}

interface Props {
  task: PendingTask | null;
  open: boolean;
  onClose: () => void;
  onComplete: (taskId: string, payload: Record<string, any>) => Promise<void>;
}

const TASK_LABELS: Record<string, string> = {
  FIRST_MESSAGE_SENT: "1ª Mensagem Enviada",
  FOLLOWUP_SCHEDULED: "Follow-up Agendado",
  VISIT_SCHEDULED: "Visita Agendada",
  OBJECTION_LOGGED: "Objeção Registrada",
  FOLLOWUP_DONE: "Follow-up Realizado",
  PROPOSAL_SENT: "Proposta Enviada",
};

const TASK_ICONS: Record<string, React.ReactNode> = {
  FIRST_MESSAGE_SENT: <MessageSquare className="h-5 w-5" />,
  FOLLOWUP_SCHEDULED: <Calendar className="h-5 w-5" />,
  VISIT_SCHEDULED: <Calendar className="h-5 w-5" />,
  OBJECTION_LOGGED: <AlertCircle className="h-5 w-5" />,
  FOLLOWUP_DONE: <Phone className="h-5 w-5" />,
  PROPOSAL_SENT: <Building2 className="h-5 w-5" />,
};

const TASK_DESCRIPTIONS: Record<string, string> = {
  FIRST_MESSAGE_SENT: "Registre o canal e a mensagem enviada ao lead.",
  FOLLOWUP_SCHEDULED: "Informe quando e como será feito o próximo contato.",
  VISIT_SCHEDULED: "Registre a data e as informações da visita agendada.",
  OBJECTION_LOGGED: "Registre a objeção apresentada pelo lead.",
  FOLLOWUP_DONE: "Registre o resultado do follow-up realizado.",
  PROPOSAL_SENT: "Registre os detalhes da proposta enviada ao cliente.",
};

const CHANNEL_OPTIONS = ["WhatsApp", "Ligação", "E-mail", "Instagram", "Outro"];

const OBJECTION_OPTIONS = [
  "Preço alto",
  "Não tem urgência",
  "Já comprou em outro lugar",
  "Sem condições financeiras",
  "Não quer financiamento",
  "Não gostou do imóvel",
  "Problema de localização",
  "Sem interesse no momento",
  "Outro",
];

const FOLLOWUP_RESULT_OPTIONS = [
  "Interessado — quer prosseguir",
  "Pediu mais prazo",
  "Sem resposta",
  "Desistiu",
  "Visita confirmada",
  "Proposta aceita",
  "Outro",
];

const SOURCE_LABELS: Record<string, string> = {
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  landing_page: "Landing Page",
  manual: "Manual",
  website_form: "Site",
};

const STATUS_LABELS: Record<string, string> = {
  novo: "Novo",
  em_atendimento: "Em Atendimento",
  qualificado: "Qualificado",
  perdido: "Perdido",
  duplicado: "Duplicado",
};

const STATUS_COLORS: Record<string, string> = {
  novo: "bg-primary/10 text-primary",
  em_atendimento: "bg-warning/10 text-warning",
  qualificado: "bg-success/10 text-success",
  perdido: "bg-destructive/10 text-destructive",
  duplicado: "bg-muted text-muted-foreground",
};

export function TaskCompleteModal({ task, open, onClose, onComplete }: Props) {
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState<"lead" | "form">("lead");
  const [lead, setLead] = useState<LeadInfo | null>(null);
  const [loadingLead, setLoadingLead] = useState(false);

  // FIRST_MESSAGE_SENT
  const [channel, setChannel] = useState("");
  const [messageText, setMessageText] = useState("");

  // FOLLOWUP_SCHEDULED
  const [followupDate, setFollowupDate] = useState("");
  const [followupChannel, setFollowupChannel] = useState("");

  // VISIT_SCHEDULED
  const [visitDate, setVisitDate] = useState("");
  const [visitNotes, setVisitNotes] = useState("");
  const [visitPropertyCode, setVisitPropertyCode] = useState("");

  // OBJECTION_LOGGED
  const [noObjection, setNoObjection] = useState(false);
  const [objectionCategory, setObjectionCategory] = useState("");
  const [objectionDesc, setObjectionDesc] = useState("");
  const [objectionResponse, setObjectionResponse] = useState("");

  // FOLLOWUP_DONE
  const [followupResult, setFollowupResult] = useState("");
  const [nextStep, setNextStep] = useState("");

  // PROPOSAL_SENT
  const [proposalProperty, setProposalProperty] = useState("");
  const [proposalValue, setProposalValue] = useState("");
  const [proposalPayment, setProposalPayment] = useState("");
  const [proposalNotes, setProposalNotes] = useState("");

  // Load lead info when task changes
  useEffect(() => {
    if (!task || !open) return;
    setStep("lead");
    setLead(null);
    setLoadingLead(true);

    supabase
      .from("leads")
      .select("id, name, phone, email, source, campaign, property_code, region, status")
      .eq("id", task.lead_id)
      .single()
      .then(({ data }) => {
        setLead(data as LeadInfo ?? null);
        setLoadingLead(false);
      });
  }, [task?.id, open]);

  function reset() {
    setChannel(""); setMessageText("");
    setFollowupDate(""); setFollowupChannel("");
    setVisitDate(""); setVisitNotes(""); setVisitPropertyCode("");
    setObjectionCategory(""); setObjectionDesc(""); setObjectionResponse("");
    setFollowupResult(""); setNextStep("");
    setProposalProperty(""); setProposalValue(""); setProposalPayment(""); setProposalNotes("");
    setStep("lead");
    setLead(null);
  }

  function buildPayload(): Record<string, any> | null {
    const type = task?.task_type as TaskType;

    if (type === "FIRST_MESSAGE_SENT") {
      if (!channel) { toast.error("Selecione o canal de contato."); return null; }
      if (!messageText.trim()) { toast.error("Informe a mensagem enviada."); return null; }
      return { channel, message: messageText.trim() };
    }
    if (type === "FOLLOWUP_SCHEDULED") {
      if (!followupDate) { toast.error("Informe a data do follow-up."); return null; }
      if (!followupChannel) { toast.error("Selecione o canal."); return null; }
      return { date: followupDate, channel: followupChannel };
    }
    if (type === "VISIT_SCHEDULED") {
      if (!visitPropertyCode.trim()) { toast.error("Informe o código do imóvel."); return null; }
      if (!visitDate) { toast.error("Informe a data da visita."); return null; }
      return { date: visitDate, notes: visitNotes, property_code: visitPropertyCode.trim() };
    }
    if (type === "OBJECTION_LOGGED") {
      if (noObjection) {
        return { category: "Sem objeção", description: "", response: "Cliente não apresentou objeções.", no_objection: true };
      }
      if (!objectionCategory) { toast.error("Selecione a categoria da objeção."); return null; }
      if (!objectionResponse.trim()) { toast.error("Descreva como passou pela objeção."); return null; }
      return { category: objectionCategory, description: objectionDesc, response: objectionResponse.trim() };
    }
    if (type === "FOLLOWUP_DONE") {
      if (!followupResult) { toast.error("Selecione o resultado do follow-up."); return null; }
      return { result: followupResult, next_step: nextStep };
    }
    if (type === "PROPOSAL_SENT") {
      if (!proposalProperty.trim()) { toast.error("Informe o imóvel de interesse."); return null; }
      if (!proposalValue.trim()) { toast.error("Informe o valor da proposta."); return null; }
      if (!proposalPayment.trim()) { toast.error("Informe as formas de pagamento."); return null; }
      return { property_code: proposalProperty.trim(), proposal_value: proposalValue.trim(), payment_terms: proposalPayment.trim(), notes: proposalNotes.trim() };
    }
    return {};
  }

  async function handleConfirm() {
    if (!task) return;
    const payload = buildPayload();
    if (!payload) return;

    setSaving(true);
    try {
      await onComplete(task.id, payload);

      // Auto-create calendar event for FOLLOWUP_SCHEDULED and VISIT_SCHEDULED
      const { data: sessionData } = await supabase.auth.getSession();
      const currentUserId = sessionData?.session?.user?.id;
      if (currentUserId && lead) {
        const taskType = task.task_type as TaskType;
        if (taskType === "FOLLOWUP_SCHEDULED") {
          const dateStr = payload.date || payload.followup_datetime;
          if (dateStr) {
            const dt = new Date(dateStr);
            const eventDate = dt.toISOString().slice(0, 10);
            const eventTime = dt.toTimeString().slice(0, 5);
            await supabase.from("calendar_events").insert({
              title: `Follow-up — ${lead.name}`,
              event_type: "FOLLOWUP",
              description: `Canal: ${payload.channel || payload.followup_channel || "—"}\nLead: ${lead.name}${lead.phone ? ` · ${lead.phone}` : ""}`,
              event_date: eventDate,
              event_time: eventTime,
              color: "purple",
              created_by: currentUserId,
            });
          }
        }
        if (taskType === "VISIT_SCHEDULED" && payload.date) {
          const dt = new Date(payload.date);
          const eventDate = dt.toISOString().slice(0, 10);
          const eventTime = dt.toTimeString().slice(0, 5);
          const desc = payload.property_code
            ? `Imóvel: ${payload.property_code}\n${payload.notes ?? `Visita com ${lead.name}`}`
            : (payload.notes ?? `Visita com ${lead.name}`);
          await supabase.from("calendar_events").insert({
            title: `Visita — ${lead.name}`,
            event_type: "VISIT_CLIENT",
            description: desc,
            event_date: eventDate,
            event_time: eventTime,
            color: "blue",
            created_by: currentUserId,
            assignee_id: currentUserId,
          });
        }

        // Auto-move lead to "qualificado" (Visita Agendada) when VISIT_SCHEDULED is completed
        if (taskType === "VISIT_SCHEDULED" && lead.status === "em_atendimento") {
          // Check if PROPERTY_INTEREST is done (required before qualifying)
          const { data: piTasks } = await supabase
            .from("lead_tasks")
            .select("id")
            .eq("lead_id", lead.id)
            .eq("task_type", "PROPERTY_INTEREST")
            .eq("status", "done")
            .limit(1);

          if (piTasks && piTasks.length > 0) {
            const { error: statusErr } = await supabase
              .from("leads")
              .update({ status: "qualificado", qualified_at: new Date().toISOString(), updated_at: new Date().toISOString() })
              .eq("id", lead.id);

            if (!statusErr) {
              // Audit event
              await supabase.from("audit_events").insert({
                lead_id: lead.id,
                user_id: currentUserId,
                action: "STATUS_CHANGED",
                metadata: { from: "em_atendimento", to: "qualificado", reason: "auto_visit_scheduled" },
              });

              // Sync Imoview (non-blocking)
              syncLeadToImoview(lead.id, "update_status");

              // Meta CAPI CompleteRegistration (non-blocking)
              supabase.functions.invoke("meta-send-conversion", {
                body: { event_name: "CompleteRegistration", lead_id: lead.id, email: lead.email, phone: lead.phone, name: lead.name },
              }).catch(() => {});

              toast.success("📋 Lead movido para Visita Agendada automaticamente!");
            }
          } else {
            toast("⚠️ Complete a tarefa 'Imóvel de Interesse' para avançar o lead para Visita Agendada.", { duration: 5000 });
          }
        }
      }

      toast.success(`✅ Tarefa "${TASK_LABELS[task.task_type]}" concluída!`);
      reset();
      onClose();
    } catch (err: any) {
      toast.error("Erro ao concluir tarefa: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  function handleClose() {
    reset();
    onClose();
  }

  const type = task?.task_type as TaskType;

  function openWhatsApp() {
    if (!lead?.phone) return;
    const num = lead.phone.replace(/\D/g, "");
    const msg = encodeURIComponent(
      `Olá ${lead.name.split(" ")[0]}, tudo bem? Vi que você se interessou por um imóvel. Posso te ajudar! 😊`
    );
    window.open(`https://wa.me/55${num}?text=${msg}`, "_blank");
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden" style={{ paddingTop: 0 }}>
        {/* ── Step indicator ── */}
        <div className="flex border-b" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <button
            onClick={() => setStep("lead")}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-medium transition-colors",
              step === "lead"
                ? "bg-primary/5 text-primary border-b-2 border-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <User className="h-3.5 w-3.5" />
            Dados do Lead
          </button>
          <button
            onClick={() => lead && setStep("form")}
            className={cn(
              "flex-1 flex items-center justify-center gap-1.5 py-3 text-xs font-medium transition-colors",
              step === "form"
                ? "bg-primary/5 text-primary border-b-2 border-primary"
                : "text-muted-foreground hover:text-foreground",
              !lead && "opacity-40 cursor-not-allowed"
            )}
          >
            {TASK_ICONS[type] ?? <CheckCircle className="h-3.5 w-3.5" />}
            Registrar Tarefa
          </button>
        </div>

        {/* ── STEP 1: Lead info ── */}
        {step === "lead" && (
          <div className="p-6">
            <DialogHeader className="mb-4">
              <DialogTitle className="text-base">
                Informações do Lead
              </DialogTitle>
            </DialogHeader>

            {loadingLead ? (
              <div className="flex items-center justify-center h-28">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
              </div>
            ) : lead ? (
              <div className="space-y-4">
                {/* Avatar + Name + Status */}
                <div className="flex items-center gap-4">
                  <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg shrink-0">
                    {lead.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-semibold text-base truncate">{lead.name}</p>
                    <span className={cn(
                      "text-xs px-2 py-0.5 rounded-full font-medium",
                      STATUS_COLORS[lead.status] ?? "bg-muted text-muted-foreground"
                    )}>
                      {STATUS_LABELS[lead.status] ?? lead.status}
                    </span>
                  </div>
                </div>

                {/* Details grid */}
                <div className="grid grid-cols-1 gap-2.5">
                  {lead.phone && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/40 border">
                      <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-xs text-muted-foreground">Telefone</p>
                        <p className="text-sm font-medium">{lead.phone}</p>
                      </div>
                      <Button
                        size="sm"
                        className="h-7 gap-1 bg-[#25D366] hover:bg-[#20b858] text-white border-0 text-xs shrink-0"
                        onClick={openWhatsApp}
                      >
                        WhatsApp
                      </Button>
                    </div>
                  )}

                  {lead.email && (
                    <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/40 border">
                      <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">E-mail</p>
                        <p className="text-sm font-medium truncate">{lead.email}</p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/40 border">
                      <Building2 className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Origem</p>
                        <p className="text-xs font-medium truncate">{SOURCE_LABELS[lead.source] ?? lead.source}</p>
                      </div>
                    </div>
                    {lead.region && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/40 border">
                        <MapPin className="h-4 w-4 text-muted-foreground shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">Região</p>
                          <p className="text-xs font-medium truncate">{lead.region}</p>
                        </div>
                      </div>
                    )}
                    {lead.property_code && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/40 border col-span-2">
                        <Building2 className="h-4 w-4 text-primary shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">Imóvel de interesse</p>
                          <p className="text-xs font-medium text-primary truncate">{lead.property_code}</p>
                        </div>
                      </div>
                    )}
                    {lead.campaign && (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/40 border col-span-2">
                        <div className="min-w-0">
                          <p className="text-xs text-muted-foreground">Campanha</p>
                          <p className="text-xs font-medium truncate">{lead.campaign}</p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Task badge */}
                <div className="flex items-center gap-2 p-3 rounded-lg border border-primary/20 bg-primary/5">
                  <div className="text-primary">{TASK_ICONS[type] ?? <CheckCircle className="h-4 w-4" />}</div>
                  <div className="flex-1">
                    <p className="text-xs text-muted-foreground">Tarefa pendente</p>
                    <p className="text-sm font-semibold text-primary">{TASK_LABELS[type] ?? "Concluir Tarefa"}</p>
                  </div>
                  <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium">
                    {task?.required_day_offset === 0 ? "D0" : "D+1"}
                  </span>
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground text-center py-6">Lead não encontrado.</p>
            )}

            <div className="flex gap-2 mt-6">
              <Button variant="outline" onClick={handleClose} className="flex-1">
                Cancelar
              </Button>
              <Button
                onClick={() => setStep("form")}
                disabled={!lead}
                className="flex-1 gap-2"
              >
                Registrar Tarefa
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        {/* ── STEP 2: Task form ── */}
        {step === "form" && (
          <div className="p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-primary">
                {TASK_ICONS[type] ?? <CheckCircle className="h-5 w-5" />}
                {TASK_LABELS[type] ?? "Concluir Tarefa"}
              </DialogTitle>
            </DialogHeader>

            {/* Lead mini-card */}
            {lead && (
              <div className="mt-3 mb-4 flex items-center gap-3 p-3 rounded-lg bg-muted/40 border">
                <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0">
                  {lead.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{lead.name}</p>
                  {lead.phone && <p className="text-xs text-muted-foreground">{lead.phone}</p>}
                </div>
              </div>
            )}

            <div className="space-y-4 py-1">
              <p className="text-sm text-muted-foreground">
                {TASK_DESCRIPTIONS[type] ?? "Registre as informações desta tarefa."}
              </p>

              {/* FIRST_MESSAGE_SENT */}
              {type === "FIRST_MESSAGE_SENT" && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Canal de contato *</Label>
                    <Select value={channel} onValueChange={setChannel}>
                      <SelectTrigger><SelectValue placeholder="Selecione o canal" /></SelectTrigger>
                      <SelectContent>
                        {CHANNEL_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Mensagem enviada *</Label>
                    <Textarea
                      rows={3}
                      placeholder="Ex: Olá João, vi que você se interessou..."
                      value={messageText}
                      onChange={(e) => setMessageText(e.target.value)}
                    />
                  </div>
                </>
              )}

              {/* FOLLOWUP_SCHEDULED */}
              {type === "FOLLOWUP_SCHEDULED" && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Data e hora do follow-up *</Label>
                    <Input
                      type="datetime-local"
                      value={followupDate}
                      onChange={(e) => setFollowupDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Canal *</Label>
                    <Select value={followupChannel} onValueChange={setFollowupChannel}>
                      <SelectTrigger><SelectValue placeholder="Selecione o canal" /></SelectTrigger>
                      <SelectContent>
                        {CHANNEL_OPTIONS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {/* VISIT_SCHEDULED */}
              {type === "VISIT_SCHEDULED" && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Código do Imóvel *</Label>
                    <Input
                      placeholder="Ex: APT-001, CASA-123"
                      value={visitPropertyCode}
                      onChange={(e) => setVisitPropertyCode(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Data e hora da visita *</Label>
                    <Input
                      type="datetime-local"
                      value={visitDate}
                      onChange={(e) => setVisitDate(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Observações</Label>
                    <Textarea
                      rows={2}
                      placeholder="Endereço, instruções..."
                      value={visitNotes}
                      onChange={(e) => setVisitNotes(e.target.value)}
                    />
                  </div>
                </>
              )}

              {/* OBJECTION_LOGGED */}
              {type === "OBJECTION_LOGGED" && (
                <>
                  <div className="flex items-center gap-2 p-3 rounded-lg bg-muted/50 border">
                    <Checkbox
                      id="no-objection"
                      checked={noObjection}
                      onCheckedChange={(checked) => {
                        setNoObjection(checked === true);
                        if (checked) {
                          setObjectionCategory("");
                          setObjectionDesc("");
                          setObjectionResponse("");
                        }
                      }}
                    />
                    <Label htmlFor="no-objection" className="cursor-pointer text-sm font-medium">
                      Cliente não apresentou objeções
                    </Label>
                  </div>

                  {!noObjection && (
                    <>
                      <div>
                        <Label className="mb-1.5 block">Categoria da objeção *</Label>
                        <Select value={objectionCategory} onValueChange={setObjectionCategory}>
                          <SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger>
                          <SelectContent>
                            {OBJECTION_OPTIONS.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <Label className="mb-1.5 block">Qual foi a objeção do cliente?</Label>
                        <Textarea
                          rows={2}
                          placeholder="Descreva a objeção do cliente..."
                          value={objectionDesc}
                          onChange={(e) => setObjectionDesc(e.target.value)}
                        />
                      </div>
                      <div>
                        <Label className="mb-1.5 block">Como você passou por essa objeção? *</Label>
                        <Textarea
                          rows={3}
                          placeholder="Descreva como respondeu e contornou a objeção..."
                          value={objectionResponse}
                          onChange={(e) => setObjectionResponse(e.target.value)}
                        />
                      </div>
                    </>
                  )}
                </>
              )}

              {/* FOLLOWUP_DONE */}
              {type === "FOLLOWUP_DONE" && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Resultado do follow-up *</Label>
                    <Select value={followupResult} onValueChange={setFollowupResult}>
                      <SelectTrigger><SelectValue placeholder="Selecione o resultado" /></SelectTrigger>
                      <SelectContent>
                        {FOLLOWUP_RESULT_OPTIONS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Próximo passo</Label>
                    <Textarea
                      rows={2}
                      placeholder="Ex: Agendar visita na próxima semana..."
                      value={nextStep}
                      onChange={(e) => setNextStep(e.target.value)}
                    />
                  </div>
                </>
              )}

              {/* PROPOSAL_SENT */}
              {type === "PROPOSAL_SENT" && (
                <>
                  <div>
                    <Label className="mb-1.5 block">Imóvel de interesse *</Label>
                    <Input
                      placeholder="Ex: APT-001, CASA-123"
                      value={proposalProperty}
                      onChange={(e) => setProposalProperty(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Valor da proposta (R$) *</Label>
                    <Input
                      type="text"
                      placeholder="Ex: 450.000,00"
                      value={proposalValue}
                      onChange={(e) => setProposalValue(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Formas de pagamento *</Label>
                    <Textarea
                      rows={3}
                      placeholder="Ex: Entrada de R$ 50.000 + financiamento bancário 30 anos..."
                      value={proposalPayment}
                      onChange={(e) => setProposalPayment(e.target.value)}
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block">Observações</Label>
                    <Textarea
                      rows={2}
                      placeholder="Detalhes adicionais..."
                      value={proposalNotes}
                      onChange={(e) => setProposalNotes(e.target.value)}
                    />
                  </div>
                </>
              )}
            </div>

            <DialogFooter className="mt-6 flex gap-2">
              <Button variant="outline" onClick={() => setStep("lead")} disabled={saving}>
                ← Voltar
              </Button>
              <Button onClick={handleConfirm} disabled={saving} className="gap-2 flex-1">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
                Concluir Tarefa
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
