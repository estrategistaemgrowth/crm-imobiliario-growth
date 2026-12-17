import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { syncLeadToImoview } from "@/lib/imoview-sync";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaskForm } from "./TaskForm";
import {
  Phone,
  MessageCircle,
  Trophy,
  XCircle,
  CalendarCheck,
  Loader2,
  Clock,
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  Send,
  Repeat,
  ClipboardList,
  History,
  FileText,
  Sparkles,
  Building2,
  Home,
  Pencil,
  Flag,
} from "lucide-react";
import { toast } from "sonner";
import { formatDistanceToNow, format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useImoviewSyncStatus } from "@/hooks/useImoviewSyncStatus";
import { openAIChatWithLead } from "@/lib/ai-chat-events";
import { PropertyPopover } from "./PropertyPopover";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const TASK_LABELS: Record<string, string> = {
  FIRST_MESSAGE_SENT: "Enviar primeira mensagem",
  FOLLOWUP_SCHEDULED: "Agendar follow-up",
  OBJECTION_LOGGED: "Registrar objeção",
  FOLLOWUP_DONE: "Follow-up concluído",
  VISIT_SCHEDULED: "Agendar visita",
  PROPOSAL_SENT: "Enviar proposta",
};

const TASK_ORDER = [
  "FIRST_MESSAGE_SENT",
  "FOLLOWUP_SCHEDULED",
  "OBJECTION_LOGGED",
  "FOLLOWUP_DONE",
  "VISIT_SCHEDULED",
  "PROPOSAL_SENT",
];

const TASK_ICONS: Record<string, React.ReactNode> = {
  FIRST_MESSAGE_SENT: <Send className="h-4 w-4" />,
  FOLLOWUP_SCHEDULED: <CalendarCheck className="h-4 w-4" />,
  OBJECTION_LOGGED: <AlertTriangle className="h-4 w-4" />,
  FOLLOWUP_DONE: <CheckCircle className="h-4 w-4" />,
  VISIT_SCHEDULED: <CalendarCheck className="h-4 w-4" />,
  PROPOSAL_SENT: <Send className="h-4 w-4" />,
};

const OBJECTION_OPTIONS = [
  "Preço alto", "Não tem urgência", "Já comprou em outro lugar",
  "Sem condições financeiras", "Não quer financiamento",
  "Não gostou do imóvel", "Problema de localização",
  "Sem interesse no momento", "Outro",
];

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

const ALERT_MINUTES = 30;

interface LeadTask {
  id: string;
  task_type: string;
  status: string;
  payload: Record<string, any> | null;
  completed_at: string | null;
  required_day_offset: number;
}

interface Lead {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  status: string;
  campaign: string | null;
  created_at: string;
  assigned_at?: string | null;
  lead_tags?: string[] | null;
  first_message?: string | null;
  whatsapp_remote_jid?: string | null;
  first_contact_at?: string | null;
}

function getAIQualification(tags: string[] | null | undefined): { label: string; emoji: string; color: string } | null {
  if (!tags) return null;
  const lower = tags.map(t => t.toLowerCase());
  if (lower.includes("quente")) return { label: "Quente", emoji: "🔥", color: "bg-red-500/10 text-red-600 border-red-500/20" };
  if (lower.includes("morno")) return { label: "Morno", emoji: "🟡", color: "bg-amber-500/10 text-amber-600 border-amber-500/20" };
  if (lower.includes("frio")) return { label: "Frio", emoji: "🔵", color: "bg-blue-500/10 text-blue-600 border-blue-500/20" };
  return null;
}

interface Props {
  lead: Lead | null;
  open: boolean;
  userId: string;
  onClose: () => void;
  onRefresh: () => void;
}

export function LeadDetailSheet({ lead, open, userId, onClose, onRefresh }: Props) {
  const [tasks, setTasks] = useState<LeadTask[]>([]);
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [activeTaskForm, setActiveTaskForm] = useState<string | null>(null);
  const [expandedDone, setExpandedDone] = useState(false);
  const [activeTab, setActiveTab] = useState<"tasks" | "timeline" | "formdata">("tasks");
  const [fullLead, setFullLead] = useState<{ lead_tags?: string[] | null; first_message?: string | null; notes?: string | null; region?: string | null; price_range?: string | null; property_code?: string | null; ai_suggested_properties?: any[] | null } | null>(null);
  const [formData, setFormData] = useState<Record<string, unknown> | null>(null);
  const [loadingFormData, setLoadingFormData] = useState(false);
  const [whatsappMessages, setWhatsappMessages] = useState<{ id: string; message_text: string | null; from_me: boolean; created_at: string; message_type: string | null }[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [assignmentHistory, setAssignmentHistory] = useState<{
    user_id: string;
    user_name: string;
    assigned_at: string;
    active: boolean;
  }[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const syncedIds = useImoviewSyncStatus(lead ? [lead.id] : []);

  // Alert state
  const [isOverdue, setIsOverdue] = useState(false);
  const [minutesWaiting, setMinutesWaiting] = useState(0);

  // Loss modal
  const [lossModal, setLossModal] = useState(false);
  const [lossReason, setLossReason] = useState("");
  const [lossCustom, setLossCustom] = useState("");
  const [savingLoss, setSavingLoss] = useState(false);

  // Visit modal
  const [visitModal, setVisitModal] = useState(false);
  const [visitDate, setVisitDate] = useState("");
  const [visitNotes, setVisitNotes] = useState("");
  const [visitPropertyCode, setVisitPropertyCode] = useState("");
  const [savingVisit, setSavingVisit] = useState(false);

  // Win modal
  const [winModal, setWinModal] = useState(false);
  const [winPropertyCode, setWinPropertyCode] = useState("");
  const [winSaleValue, setWinSaleValue] = useState("");
  const [savingWin, setSavingWin] = useState(false);

  // Proposal modal
  const [proposalModal, setProposalModal] = useState(false);
  const [proposalProperty, setProposalProperty] = useState("");
  const [proposalValue, setProposalValue] = useState("");
  const [proposalPayment, setProposalPayment] = useState("");
  const [proposalNotes, setProposalNotes] = useState("");
  const [savingProposal, setSavingProposal] = useState(false);

  // Locação modal
  const [locacaoModal, setLocacaoModal] = useState(false);
  const [savingLocacao, setSavingLocacao] = useState(false);

  // Captação modal
  const [captacaoModal, setCaptacaoModal] = useState(false);
  const [savingCaptacao, setSavingCaptacao] = useState(false);

  // Finalize attendance dialog (master)
  const [finalizeChooser, setFinalizeChooser] = useState(false);
  // Finalized (no-sale) modal
  const [finalizedModal, setFinalizedModal] = useState(false);
  const [finalizedReason, setFinalizedReason] = useState("");
  const [savingFinalized, setSavingFinalized] = useState(false);

  // Editing completed task
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (lead && open) {
      fetchTasks();
      fetchAssignmentHistory();
      fetchFormData();
      fetchFullLead();
      fetchWhatsappMessages();
      checkOverdue();
      setActiveTab("tasks");
    }
    if (!open) {
      setActiveTaskForm(null);
      setExpandedDone(false);
      setFullLead(null);
    }
  }, [lead, open]);

  // Realtime subscription for new WhatsApp messages
  useEffect(() => {
    if (!lead || !open) return;
    const channels: ReturnType<typeof supabase.channel>[] = [];

    const handleNewMsg = () => { fetchWhatsappMessages(); };

    const ch1 = supabase
      .channel(`wamsg-dash-lead-${lead.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "whatsapp_messages", filter: `lead_id=eq.${lead.id}` }, handleNewMsg)
      .subscribe();
    channels.push(ch1);

    if (lead.whatsapp_remote_jid) {
      const ch2 = supabase
        .channel(`wamsg-dash-jid-${lead.whatsapp_remote_jid}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "whatsapp_messages", filter: `remote_jid=eq.${lead.whatsapp_remote_jid}` }, handleNewMsg)
        .subscribe();
      channels.push(ch2);
    }

    return () => { channels.forEach(ch => supabase.removeChannel(ch)); };
  }, [lead?.id, lead?.whatsapp_remote_jid, open]);
  async function fetchFullLead() {
    if (!lead) return;
    const { data } = await supabase
      .from("leads")
      .select("lead_tags, first_message, notes, region, price_range, property_code, ai_suggested_properties")
      .eq("id", lead.id)
      .single();
    if (data) {
      setFullLead({
        ...data,
        ai_suggested_properties: Array.isArray(data.ai_suggested_properties) ? data.ai_suggested_properties as any[] : null,
      });
    }
  }

  async function fetchFormData() {
    if (!lead) return;
    setLoadingFormData(true);
    try {
      const { data } = await supabase
        .from("audit_events")
        .select("metadata")
        .eq("lead_id", lead.id)
        .eq("action", "INTAKE_CREATED")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      
      if (data?.metadata) {
        const meta = data.metadata as Record<string, unknown>;
        // Prefer form_fields if available, otherwise show all metadata
        setFormData(meta.form_fields ? (meta.form_fields as Record<string, unknown>) : meta);
      } else {
        setFormData(null);
      }
    } catch {
      setFormData(null);
    } finally {
      setLoadingFormData(false);
    }
  }

  async function fetchWhatsappMessages() {
    if (!lead) return;
    setLoadingMessages(true);
    try {
      // Always fetch by lead_id
      const { data: leadMsgs } = await supabase
        .from("whatsapp_messages")
        .select("id, message_text, from_me, created_at, message_type")
        .eq("lead_id", lead.id)
        .order("created_at", { ascending: true })
        .limit(100);

      const allMsgs = [...(leadMsgs ?? [])];
      const seenIds = new Set(allMsgs.map((m: any) => m.id));

      // Always also search by remote_jid
      if (lead.whatsapp_remote_jid) {
        const { data: jidMsgs } = await supabase
          .from("whatsapp_messages")
          .select("id, message_text, from_me, created_at, message_type")
          .eq("remote_jid", lead.whatsapp_remote_jid)
          .order("created_at", { ascending: true })
          .limit(100);
        for (const m of (jidMsgs ?? [])) {
          if (!seenIds.has(m.id)) { allMsgs.push(m); seenIds.add(m.id); }
        }
      }

      // Fallback: search by phone if still no messages
      if (allMsgs.length === 0 && lead.phone && !lead.phone.includes("@lid")) {
        const cleanPhone = lead.phone.replace(/\D/g, "");
        if (cleanPhone.length >= 10) {
          const { data: phoneMsgs } = await supabase
            .from("whatsapp_messages")
            .select("id, message_text, from_me, created_at, message_type")
            .like("remote_jid", `%${cleanPhone.slice(-8)}%`)
            .order("created_at", { ascending: true })
            .limit(100);
          for (const m of (phoneMsgs ?? [])) {
            if (!seenIds.has(m.id)) { allMsgs.push(m); seenIds.add(m.id); }
          }
        }
      }

      allMsgs.sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      setWhatsappMessages(allMsgs);
    } catch {
      setWhatsappMessages([]);
    } finally {
      setLoadingMessages(false);
    }
  }

  // Recalculate overdue every minute
  useEffect(() => {
    if (!lead || !open) return;
    const interval = setInterval(checkOverdue, 60_000);
    return () => clearInterval(interval);
  }, [lead, open]);

  async function fetchAssignmentHistory() {
    if (!lead) return;
    setLoadingTimeline(true);
    try {
      const { data: assignments } = await supabase
        .from("lead_assignments")
        .select("user_id, assigned_at, active")
        .eq("lead_id", lead.id)
        .order("assigned_at", { ascending: true });

      const rows = assignments ?? [];
      const userIds = [...new Set(rows.map(r => r.user_id))];
      const profileMap: Record<string, string> = {};
      if (userIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, name")
          .in("id", userIds);
        (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });
      }

      setAssignmentHistory(rows.map(r => ({
        user_id: r.user_id,
        user_name: profileMap[r.user_id] ?? "Corretor",
        assigned_at: r.assigned_at,
        active: r.active,
      })));
    } finally {
      setLoadingTimeline(false);
    }
  }

  function checkOverdue() {
    if (!lead) return;
    // Only alert for leads without first contact
    if (lead.first_contact_at) {
      setIsOverdue(false);
      setMinutesWaiting(0);
      return;
    }
    const ref = lead.assigned_at ?? lead.created_at;
    const mins = (Date.now() - new Date(ref).getTime()) / 60_000;
    setMinutesWaiting(Math.floor(mins));
    setIsOverdue(mins >= ALERT_MINUTES && (lead.status === "novo" || lead.status === "em_atendimento"));
  }

  async function fetchTasks() {
    if (!lead) return;
    setLoadingTasks(true);
    const { data } = await supabase
      .from("lead_tasks")
      .select("id, task_type, status, payload, completed_at, required_day_offset")
      .eq("lead_id", lead.id)
      .order("created_at", { ascending: true });
    setTasks((data as LeadTask[]) ?? []);
    setLoadingTasks(false);
  }

  async function handleTaskSubmit(taskId: string, payload: Record<string, any>) {
    await supabase.from("lead_tasks").update({
      status: "done",
      payload,
      completed_at: new Date().toISOString(),
    }).eq("id", taskId);

    // Mark first contact if FIRST_MESSAGE_SENT
    const task = tasks.find(t => t.id === taskId);
    if (task?.task_type === "FIRST_MESSAGE_SENT") {
      await supabase.from("leads").update({
        first_contact_at: new Date().toISOString(),
        status: "em_atendimento",
      }).eq("id", lead!.id);
    }

    // Auto-create calendar event for follow-up and visit tasks
    const { data: sessionData } = await supabase.auth.getSession();
    const currentUserId = sessionData?.session?.user?.id;
    if (currentUserId && lead) {
      if (task?.task_type === "FOLLOWUP_SCHEDULED") {
        const dateStr = payload.followup_datetime || payload.date;
        if (dateStr) {
          const dt = new Date(dateStr);
          await supabase.from("calendar_events").insert({
            title: `Follow-up — ${lead.name}`,
            event_type: "FOLLOWUP",
            description: `Canal: ${payload.followup_channel || payload.channel || "—"}\nLead: ${lead.name}${lead.phone ? ` · ${lead.phone}` : ""}`,
            event_date: dt.toISOString().slice(0, 10),
            event_time: dt.toTimeString().slice(0, 5),
            color: "purple",
            created_by: currentUserId,
          });
        }
      }
      if (task?.task_type === "VISIT_SCHEDULED") {
        const dateStr = payload.datetime || payload.date;
        if (dateStr) {
          const dt = new Date(dateStr);
          const desc = payload.property_code
            ? `Imóvel: ${payload.property_code}\n${payload.followup_note || payload.notes || `Visita com ${lead.name}`}`
            : (payload.followup_note || payload.notes || `Visita com ${lead.name}`);
          await supabase.from("calendar_events").insert({
            title: `Visita — ${lead.name}`,
            event_type: "VISIT_CLIENT",
            description: desc,
            event_date: dt.toISOString().slice(0, 10),
            event_time: dt.toTimeString().slice(0, 5),
            color: "blue",
            created_by: currentUserId,
          });
        }
      }
    }

    toast.success("✅ Tarefa registrada!");
    setActiveTaskForm(null);
    fetchTasks();
    onRefresh();
  }

  async function handleTaskEdit(taskId: string, payload: Record<string, any>) {
    await supabase.from("lead_tasks").update({
      payload,
      updated_at: new Date().toISOString(),
    }).eq("id", taskId);

    toast.success("✅ Tarefa atualizada!");
    setEditingTaskId(null);
    fetchTasks();
  }

  function openWhatsApp() {
    if (!lead?.phone) { toast.error("Lead sem número de telefone."); return; }
    const num = lead.phone.replace(/\D/g, "");
    const msg = encodeURIComponent(
      `Olá ${lead.name.split(" ")[0]}, tudo bem? Vi que você se interessou por um imóvel. Posso te ajudar a encontrar a melhor opção! 😊`
    );
    window.open(`https://wa.me/55${num}?text=${msg}`, "_blank");
  }

  async function handleLossConfirm() {
    if (!lead) return;
    const reason = lossReason === "Outro" ? lossCustom : lossReason;
    if (!reason) { toast.error("Informe o motivo da perda."); return; }
    setSavingLoss(true);
    try {
      await supabase.from("leads").update({ status: "perdido", objection: reason }).eq("id", lead.id);
      // Cancel all pending tasks for this lead
      await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() })
        .eq("lead_id", lead.id).eq("status", "pending");
      await supabase.from("audit_events").insert({
        user_id: userId, lead_id: lead.id, action: "LEAD_LOST",
        metadata: { reason, lead_name: lead.name },
      });
      toast.success(`Lead ${lead.name.split(" ")[0]} marcado como Perdido.`);
      setLossModal(false);
      setLossReason(""); setLossCustom("");
      onRefresh(); onClose();
    } catch (err: any) { toast.error("Erro: " + err.message); }
    finally { setSavingLoss(false); }
  }

  async function handleVisitConfirm() {
    if (!lead || savingVisit) return;
    if (!visitPropertyCode.trim()) { toast.error("Informe o código do imóvel."); return; }
    if (!visitDate) { toast.error("Informe a data da visita."); return; }
    setSavingVisit(true);
    try {
      await supabase.from("lead_tasks").insert({
        lead_id: lead.id, user_id: userId, task_type: "VISIT_SCHEDULED",
        required_day_offset: 0, status: "done",
        payload: { date: visitDate, notes: visitNotes, property_code: visitPropertyCode.trim() },
        completed_at: new Date().toISOString(),
      });
      if (lead.status === "novo") {
        await supabase.from("leads").update({ status: "em_atendimento" }).eq("id", lead.id);
      }
      await supabase.from("audit_events").insert({
        user_id: userId, lead_id: lead.id, action: "VISIT_SCHEDULED",
        metadata: { date: visitDate, notes: visitNotes, property_code: visitPropertyCode.trim() },
      });
      // Create calendar event
      const dt = new Date(visitDate);
      const desc = `Imóvel: ${visitPropertyCode.trim()}\n${visitNotes || `Visita com ${lead.name}`}`;
      await supabase.from("calendar_events").insert({
        title: `Visita — ${lead.name}`,
        event_type: "VISIT_CLIENT",
        description: desc,
        event_date: dt.toISOString().slice(0, 10),
        event_time: dt.toTimeString().slice(0, 5),
        color: "blue",
        created_by: userId,
        assignee_id: userId,
      });
      // Envia agendamento de visita ao Imoview (App_IncluirImovelAgendamentoVisita)
      const visitDt = new Date(visitDate);
      syncLeadToImoview(lead.id, "agendar_visita_imovel", {
        property_code: visitPropertyCode.trim(),
        visit_date: visitDt.toISOString().slice(0, 10),
        visit_time: visitDt.toTimeString().slice(0, 5),
      });

      toast.success(`📅 Visita agendada para ${visitDate}!`);
      setVisitModal(false); setVisitDate(""); setVisitNotes(""); setVisitPropertyCode("");
      fetchTasks(); onRefresh();
    } catch (err: any) { toast.error("Erro: " + err.message); }
    finally { setSavingVisit(false); }
  }

  async function handleFinalizedConfirm() {
    if (!lead) return;
    const reason = finalizedReason.trim();
    if (!reason || reason.length < 3) { toast.error("Descreva o motivo da finalização (mín. 3 caracteres)."); return; }
    setSavingFinalized(true);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase.from("leads").update({
        status: "perdido", objection: reason, updated_at: nowIso,
      }).eq("id", lead.id);
      if (error) throw error;
      await supabase.from("audit_events").insert({
        user_id: userId, lead_id: lead.id, action: "LEAD_LOST",
        metadata: { reason, lead_name: lead.name, previous_status: lead.status, finalization_type: "finalizado_sem_venda" },
      });
      toast.success("Atendimento finalizado.");
      setFinalizedModal(false); setFinalizedReason("");
      onRefresh(); onClose();
    } catch (err: any) { toast.error("Erro: " + err.message); }
    finally { setSavingFinalized(false); }
  }

  async function handleWinConfirm() {
    if (!lead) return;
    if (!winPropertyCode.trim()) { toast.error("Informe o imóvel vendido."); return; }
    const valueNum = parseFloat(winSaleValue.replace(/\./g, "").replace(",", "."));
    if (!winSaleValue || isNaN(valueNum) || valueNum <= 0) { toast.error("Informe o valor de venda."); return; }
    setSavingWin(true);
    try {
      const { data: updatedLead } = await supabase.from("leads").update({
        status: "qualificado", qualified_at: new Date().toISOString(),
        property_code: winPropertyCode.trim(), price_range: winSaleValue.trim(),
      }).eq("id", lead.id).select().single();
      
      if (updatedLead) {
        // Insert into sales
        await supabase.from("sales").insert({
          lead_id: lead.id,
          property_code: winPropertyCode.trim(),
          sale_value: valueNum,
          sale_date: new Date().toISOString().split('T')[0],
          primary_agent_id: updatedLead.assigned_to || userId,
          created_by: userId
        });
      }
      await supabase.from("audit_events").insert({
        user_id: userId, lead_id: lead.id, action: "LEAD_WON",
        metadata: { lead_name: lead.name, property_code: winPropertyCode.trim(), sale_value: winSaleValue.trim() },
      });
      toast.success(`🏆 ${lead.name.split(" ")[0]} marcado como Ganho!`);
      setWinModal(false); setWinPropertyCode(""); setWinSaleValue("");
      onRefresh(); onClose();
    } catch (err: any) { toast.error("Erro: " + err.message); }
    finally { setSavingWin(false); }
  }

  async function handleProposalConfirm() {
    if (!lead) return;
    if (!proposalProperty.trim()) { toast.error("Informe o imóvel de interesse."); return; }
    if (!proposalValue.trim()) { toast.error("Informe o valor da proposta."); return; }
    if (!proposalPayment.trim()) { toast.error("Informe as formas de pagamento."); return; }
    setSavingProposal(true);
    try {
      await supabase.from("lead_tasks").insert({
        lead_id: lead.id, user_id: userId, task_type: "PROPOSAL_SENT",
        required_day_offset: 0, status: "done",
        payload: {
          proposal_property: proposalProperty.trim(),
          proposal_value: proposalValue.trim(),
          proposal_payment: proposalPayment.trim(),
          proposal_notes: proposalNotes.trim() || null,
        },
        completed_at: new Date().toISOString(),
      });
      await supabase.from("audit_events").insert({
        user_id: userId, lead_id: lead.id, action: "PROPOSAL_SENT",
        metadata: {
          lead_name: lead.name,
          property: proposalProperty.trim(),
          value: proposalValue.trim(),
          payment: proposalPayment.trim(),
        },
      });
      toast.success("📄 Proposta registrada com sucesso!");
      setProposalModal(false);
      setProposalProperty(""); setProposalValue(""); setProposalPayment(""); setProposalNotes("");
      fetchTasks(); onRefresh();
    } catch (err: any) { toast.error("Erro: " + err.message); }
    finally { setSavingProposal(false); }
  }

  async function handleLocacaoConfirm() {
    if (!lead) return;
    setSavingLocacao(true);
    try {
      const res = await supabase.functions.invoke("send-rental-notification", {
        body: {
          lead_id: lead.id,
          lead_name: lead.name,
          lead_phone: lead.phone,
          lead_email: lead.email,
        },
      });
      if (res.error) throw new Error(res.error.message);
      toast.success("🏠 Lead enviado para o setor de locação!");
      setLocacaoModal(false);
      onRefresh(); onClose();
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingLocacao(false);
    }
  }

  async function handleCaptacaoConfirm() {
    if (!lead) return;
    setSavingCaptacao(true);
    try {
      const res = await supabase.functions.invoke("send-captacao-notification", {
        body: {
          lead_id: lead.id,
          lead_name: lead.name,
          lead_phone: lead.phone,
          lead_email: lead.email,
        },
      });
      if (res.error) throw new Error(res.error.message);
      toast.success("📋 Lead enviado para o setor de captação!");
      setCaptacaoModal(false);
      onRefresh(); onClose();
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingCaptacao(false);
    }
  }

  if (!lead) return null;

  const isDone = lead.status === "qualificado" || lead.status === "perdido";
  const pendingTasks = tasks.filter(t => t.status === "pending");
  const doneTasks = tasks.filter(t => t.status === "done");

  const payloadLabels: Record<string, string> = {
    channel: "Canal", message: "Mensagem",
    followup_datetime: "Data follow-up", followup_channel: "Canal follow-up",
    followup_note: "Observação", followup_result: "Resultado",
    objection_category: "Categoria", objection_description: "Descrição",
    next_step: "Próximo passo", next_contact_date: "Próximo contato",
    date: "Data", notes: "Obs.", result: "Resultado",
    proposal_property: "Imóvel", proposal_value: "Valor da proposta",
    proposal_payment: "Formas de pagamento", proposal_notes: "Obs. proposta",
  };

  function formatPayloadValue(key: string, value: any): string {
    const str = String(value);
    // Format ISO datetime strings to dd/MM/yyyy HH:mm
    if ((key.includes("date") || key.includes("datetime")) && /^\d{4}-\d{2}-\d{2}/.test(str)) {
      try {
        const d = new Date(str);
        return d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
      } catch { return str; }
    }
    return str;
  }

  return (
    <>
      <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
        <SheetContent side="right" className="w-full sm:max-w-md overflow-y-auto p-0">
          {/* ── Header ── */}
          <div className="sticky top-0 z-10 bg-card border-b px-5 py-4" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1rem)' }}>
            <SheetHeader className="space-y-0">
              <div className="flex items-center gap-2 mb-2 sm:hidden">
                <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 text-muted-foreground" onClick={onClose}>
                  <ChevronDown className="h-4 w-4 rotate-90" /> Voltar
                </Button>
              </div>
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm shrink-0">
                  {lead.name.split(" ").map(n => n[0]).join("").slice(0, 2).toUpperCase()}
                </div>
                <div className="flex-1 min-w-0">
                  <SheetTitle className="text-base leading-tight">{lead.name}</SheetTitle>
                  <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                    <Clock className="h-3 w-3 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}
                    </span>
                    <span className={cn(
                      "text-xs px-2 py-0 rounded-full border font-medium",
                      STATUS_COLORS[lead.status] ?? "bg-muted text-muted-foreground"
                    )}>
                      {STATUS_LABELS[lead.status] ?? lead.status}
                    </span>
                  {(() => {
                    const qual = getAIQualification(fullLead?.lead_tags ?? (lead as any)?.lead_tags);
                    if (qual) return (
                      <span className={cn("text-xs px-2 py-0.5 rounded-full border font-medium", qual.color)}>
                        {qual.emoji} {qual.label}
                      </span>
                    );
                    return null;
                  })()}
                  {syncedIds.has(lead.id) && (
                    <span className="inline-flex items-center gap-1 text-xs bg-success/10 text-success px-2 py-0 rounded-full font-medium">
                      <CheckCircle className="h-3 w-3" />
                      Imoview
                    </span>
                  )}
                </div>
                {lead.phone && (
                  <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                    <Phone className="h-3 w-3" />{lead.phone}
                  </p>
                )}
                </div>
              </div>
            </SheetHeader>
          </div>

          <div className="px-5 py-4 space-y-5">
            {/* ── Alerta 30 minutos ── */}
            {isOverdue && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 flex gap-3 items-start">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5 animate-pulse" />
                <div>
                  <p className="text-sm font-semibold text-destructive">⚠️ Lead aguardando há {minutesWaiting} min</p>
                  <p className="text-xs text-destructive/80 mt-0.5">
                    Este lead está sem contato há mais de {ALERT_MINUTES} minutos. Entre em contato agora!
                  </p>
                </div>
              </div>
            )}

            {/* ── Botões de ação ── */}
            {!isDone && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Ações</p>
                <Button
                  className="gap-2 w-full bg-destructive hover:bg-destructive/90 text-destructive-foreground border-0 shadow-sm"
                  onClick={() => setFinalizeChooser(true)}
                >
                  <Flag className="h-4 w-4" />
                  Finalizar Atendimento
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    className="gap-2 bg-[#25D366] hover:bg-[#20b858] text-white border-0"
                    onClick={openWhatsApp}
                  >
                    <MessageCircle className="h-4 w-4" />
                    WhatsApp
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-primary/40 text-primary hover:bg-primary/5"
                    onClick={() => { setVisitModal(true); setVisitDate(""); setVisitNotes(""); }}
                  >
                    <CalendarCheck className="h-4 w-4" />
                    Agendar Visita
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-success/40 text-success hover:bg-success/5"
                    onClick={() => { setWinModal(true); setWinPropertyCode(""); setWinSaleValue(""); }}
                  >
                    <Trophy className="h-4 w-4" />
                    Ganho
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-amber-500/40 text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                    onClick={() => { setProposalModal(true); setProposalProperty(""); setProposalValue(""); setProposalPayment(""); setProposalNotes(""); }}
                  >
                    <Send className="h-4 w-4" />
                    Enviar Proposta
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-blue-500/40 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/20"
                    disabled={savingLocacao}
                    onClick={() => setLocacaoModal(true)}
                  >
                    {savingLocacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
                    Locação
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-purple-500/40 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/20"
                    disabled={savingCaptacao}
                    onClick={() => setCaptacaoModal(true)}
                  >
                    {savingCaptacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
                    Captação/Aval.
                  </Button>
                   <Button
                    variant="outline"
                    className="gap-2 border-destructive/40 text-destructive hover:bg-destructive/5"
                    onClick={() => { setLossModal(true); setLossReason(""); setLossCustom(""); }}
                  >
                    <XCircle className="h-4 w-4" />
                    Perda
                  </Button>
                  <Button
                    variant="outline"
                    className="gap-2 border-violet-500/40 text-violet-600 hover:bg-violet-50 dark:hover:bg-violet-950/20"
                    onClick={() => {
                      openAIChatWithLead({
                        id: lead.id,
                        name: lead.name,
                        price_range: fullLead?.price_range,
                        region: fullLead?.region,
                        notes: fullLead?.notes,
                        property_code: fullLead?.property_code,
                        source: lead.source,
                      });
                    }}
                  >
                    <Sparkles className="h-4 w-4" />
                    Consultar IA
                  </Button>
                </div>
              </div>
            )}

            {isDone && (
              <div className={cn(
                "rounded-lg p-3 flex items-center gap-2 text-sm font-medium border",
                lead.status === "qualificado"
                  ? "bg-success/10 border-success/30 text-success"
                  : "bg-destructive/10 border-destructive/30 text-destructive"
              )}>
                {lead.status === "qualificado"
                  ? <><Trophy className="h-4 w-4" /> Lead Ganho</>
                  : <><XCircle className="h-4 w-4" /> Lead Perdido</>}
              </div>
            )}

            {/* ── Abas Tarefas / Timeline ── */}
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "tasks" | "timeline" | "formdata")} className="w-full">
              <TabsList className="w-full grid grid-cols-3">
                <TabsTrigger value="tasks" className="gap-1.5 text-xs">
                  <ClipboardList className="h-3.5 w-3.5" />
                  Tarefas
                </TabsTrigger>
                <TabsTrigger value="formdata" className="gap-1.5 text-xs">
                  <FileText className="h-3.5 w-3.5" />
                  Notas
                </TabsTrigger>
                <TabsTrigger value="timeline" className="gap-1.5 text-xs">
                  <History className="h-3.5 w-3.5" />
                  Timeline
                </TabsTrigger>
              </TabsList>

              <TabsContent value="tasks" className="mt-3 space-y-4">
                {/* Tarefas pendentes */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5 text-warning" />
                    Pendentes
                    {pendingTasks.length > 0 && (
                      <Badge variant="outline" className="ml-auto text-[10px] text-warning border-warning/30">
                        {pendingTasks.length}
                      </Badge>
                    )}
                  </p>

                  {loadingTasks ? (
                    <div className="flex justify-center py-4">
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    </div>
                  ) : pendingTasks.length === 0 ? (
                    <div className="rounded-lg border bg-muted/30 p-3 text-center text-sm text-muted-foreground">
                      Nenhuma tarefa pendente 🎉
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {TASK_ORDER.filter(tt => pendingTasks.find(t => t.task_type === tt)).map((taskType) => {
                        const task = pendingTasks.find(t => t.task_type === taskType)!;
                        const isActive = activeTaskForm === taskType;
                        return (
                          <div key={task.id} className={cn(
                            "rounded-lg border overflow-hidden transition-all",
                            isActive ? "border-primary/40 bg-primary/5" : "border-border bg-card"
                          )}>
                            <button
                              className="w-full flex items-center gap-3 px-3 py-3 text-left hover:bg-muted/30 transition-colors"
                              onClick={() => setActiveTaskForm(isActive ? null : taskType)}
                            >
                              <div className={cn(
                                "w-7 h-7 rounded-full flex items-center justify-center shrink-0",
                                isActive ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                              )}>
                                {TASK_ICONS[taskType]}
                              </div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium">{TASK_LABELS[taskType]}</p>
                                <p className="text-[11px] text-muted-foreground">
                                  {task.required_day_offset === 0 ? "D0 — hoje" : `D+${task.required_day_offset}`}
                                </p>
                              </div>
                              {isActive
                                ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                                : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
                            </button>
                            {isActive && (
                              <div className="border-t px-3 pb-3 pt-2">
                                <TaskForm
                                  taskType={taskType as any}
                                  onSubmit={async (payload) => { await handleTaskSubmit(task.id, payload); }}
                                  onCancel={() => setActiveTaskForm(null)}
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Histórico de tarefas concluídas */}
                {doneTasks.length > 0 && (
                  <div className="space-y-2">
                    <button
                      className="w-full flex items-center gap-1.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                      onClick={() => setExpandedDone(v => !v)}
                    >
                      <CheckCircle className="h-3.5 w-3.5 text-success" />
                      Concluídas ({doneTasks.length})
                      <span className="ml-auto">
                        {expandedDone ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                    {expandedDone && (
                      <div className="space-y-2">
                        {doneTasks.map((task) => {
                          const payload = task.payload as Record<string, any> | null;
                          const isEditing = editingTaskId === task.id;
                          return (
                            <div key={task.id} className="rounded-lg border border-success/20 bg-success/5 p-3">
                              <div className="flex items-center gap-2 mb-1">
                                <CheckCircle className="h-3.5 w-3.5 text-success shrink-0" />
                                <span className="text-sm font-medium text-success flex-1">
                                  {TASK_LABELS[task.task_type] ?? task.task_type}
                                </span>
                                <button
                                  onClick={() => setEditingTaskId(isEditing ? null : task.id)}
                                  className="text-muted-foreground hover:text-primary transition-colors p-1 rounded"
                                  title="Editar tarefa"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {task.completed_at && (
                                  <span className="text-[10px] text-muted-foreground">
                                    {new Date(task.completed_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                                  </span>
                                )}
                              </div>
                              {isEditing ? (
                                <div className="mt-2 border-t pt-2">
                                  <TaskForm
                                    taskType={task.task_type as any}
                                    initialPayload={payload ?? undefined}
                                    submitLabel="Salvar Alterações"
                                    onSubmit={async (newPayload) => { await handleTaskEdit(task.id, newPayload); }}
                                    onCancel={() => setEditingTaskId(null)}
                                  />
                                </div>
                              ) : (
                                payload && Object.keys(payload).filter(k => payload[k]).length > 0 && (
                                  <div className="ml-5 space-y-0.5">
                                    {Object.entries(payload).filter(([, v]) => v).map(([k, v]) => (
                                      <div key={k} className="flex gap-1.5 text-xs">
                                        <span className="text-muted-foreground shrink-0">{payloadLabels[k] ?? k}:</span>
                                        <span className="text-foreground font-medium break-words">{formatPayloadValue(k, v)}</span>
                                      </div>
                                    ))}
                                  </div>
                                )
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="formdata" className="mt-3 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-primary" />
                  Dados Captados
                </p>

                {/* WhatsApp Messages History */}
                {loadingMessages ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  </div>
                ) : whatsappMessages.length > 0 ? (
                  <div className="rounded-lg border bg-card p-3 space-y-2">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <MessageCircle className="h-3 w-3" /> Mensagens WhatsApp ({whatsappMessages.length})
                    </p>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {whatsappMessages.map((msg) => (
                        <div
                          key={msg.id}
                          className={cn(
                            "rounded-lg px-3 py-2 text-sm max-w-[85%] break-words",
                            msg.from_me
                              ? "ml-auto bg-primary/10 text-foreground"
                              : "mr-auto bg-muted"
                          )}
                        >
                          {msg.message_text ? (
                            <p className="whitespace-pre-wrap">{msg.message_text}</p>
                          ) : (
                            <p className="text-muted-foreground italic text-xs">
                              [{msg.message_type === "image" ? "📷 Imagem" : msg.message_type === "audio" ? "🎤 Áudio" : msg.message_type === "video" ? "🎥 Vídeo" : msg.message_type === "document" ? "📄 Documento" : msg.message_type ?? "Mídia"}]
                            </p>
                          )}
                          <p className="text-[10px] text-muted-foreground mt-0.5 text-right">
                            {new Date(msg.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : fullLead?.first_message ? (
                  <div className="rounded-lg border bg-card p-3 space-y-1">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide flex items-center gap-1">
                      <MessageCircle className="h-3 w-3" /> Mensagem recebida via WhatsApp
                    </p>
                    <p className="text-sm font-medium whitespace-pre-wrap break-words">{fullLead.first_message}</p>
                  </div>
                ) : null}

                {/* AI Analysis notes - show only the LAST analysis block */}
                {fullLead?.notes && (() => {
                  const notes = fullLead.notes!;
                  // Extract only the last AI analysis block
                  const aiBlocks = notes.match(/🤖 Análise IA:[\s\S]*?(?=🤖 Análise IA:|$)/g);
                  const lastAiBlock = aiBlocks ? aiBlocks[aiBlocks.length - 1].trim() : null;
                  // Get non-AI content (before the first AI block)
                  const nonAiContent = notes.replace(/🤖 Análise IA:[\s\S]*/g, "").trim();
                  const displayNotes = [nonAiContent, lastAiBlock].filter(Boolean).join("\n\n");
                  if (!displayNotes) return null;
                  return (
                    <div className="rounded-lg border border-warning/20 bg-warning/5 p-3 space-y-1">
                      <p className="text-[10px] text-warning uppercase tracking-wide font-semibold flex items-center gap-1">
                        ✨ Análise da IA
                      </p>
                      <p className="text-sm whitespace-pre-wrap break-words">{displayNotes}</p>
                    </div>
                  );
                })()}

              {/* AI Property Suggestions */}
              {fullLead?.ai_suggested_properties && Array.isArray(fullLead.ai_suggested_properties) && fullLead.ai_suggested_properties.length > 0 && (
                <div className="rounded-lg border border-emerald-200/50 dark:border-emerald-800/30 bg-emerald-50/50 dark:bg-emerald-950/20 p-3 space-y-2">
                  <p className="text-[10px] uppercase tracking-wide font-semibold flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                    <Home className="h-3.5 w-3.5" />
                    Sugestões de Imóveis ({fullLead.ai_suggested_properties.length})
                  </p>
                  <div className="space-y-1.5">
                    {(fullLead.ai_suggested_properties as any[]).map((prop: any, idx: number) => (
                      <PropertyPopover key={idx} propertyCode={prop.imoview_code}>
                        <div className="flex items-center gap-2.5 p-2 rounded-md bg-card border hover:border-primary/30 hover:shadow-sm transition-all cursor-pointer">
                          <div className="w-7 h-7 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
                            <Home className="h-3.5 w-3.5 text-emerald-600" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-semibold text-primary">{prop.imoview_code}</p>
                            <p className="text-[10px] text-muted-foreground truncate">
                              {[prop.property_type, prop.bedrooms ? `${prop.bedrooms}q` : null, prop.area ? `${prop.area}m²` : null].filter(Boolean).join(" · ")}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            {prop.price ? (
                              <p className="text-xs font-semibold">
                                {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(prop.price)}
                              </p>
                            ) : <p className="text-[10px] text-muted-foreground">Consulte</p>}
                            <p className="text-[10px] text-muted-foreground truncate max-w-[100px]">
                              {[prop.neighborhood, prop.city].filter(Boolean).join(", ")}
                            </p>
                          </div>
                        </div>
                      </PropertyPopover>
                    ))}
                  </div>
                </div>
              )}

              {loadingFormData ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  </div>
                ) : !formData || Object.keys(formData).length === 0 ? (
                  <div className="rounded-lg border bg-muted/30 p-3 text-center text-sm text-muted-foreground">
                    Nenhum dado de formulário disponível
                  </div>
                ) : (
                  <div className="rounded-lg border bg-card p-3 space-y-2">
                    {(() => {
                      const FORM_LABELS: Record<string, string> = {
                        Nome_Completo: "Nome Completo",
                        nome_completo: "Nome Completo",
                        WhatsApp: "WhatsApp",
                        whatsapp: "WhatsApp",
                        Seu_melhor_e_mail: "E-mail",
                        "Seu_melhor_e-mail": "E-mail",
                        seu_melhor_email: "E-mail",
                        Email: "E-mail",
                        email: "E-mail",
                        Qual_cidade_te_interessa_mais: "Cidade de Interesse",
                        Cidade_do_usuario: "Cidade do Usuário",
                        Regiao_do_usuario: "Região",
                        Quanto_voce_pretende_Investir_Opcional: "Faixa de Investimento",
                        Quanto_voce_pretende_Investir: "Faixa de Investimento",
                        O_que_voce_procura: "O que Procura",
                        Referral_Source: "Origem do Acesso",
                        URL: "Página de Conversão",
                        Dispositivo: "Dispositivo",
                        Pais_do_usuario: "País",
                        Data_da_conversao: "Data da Conversão",
                        IP_do_usuario: "IP",
                      };
                      const HIDDEN_KEYS = new Set([
                        "Id_da_pagina", "Id_do_formulario",
                      ]);
                      return Object.entries(formData)
                        .filter(([k, v]) => v !== null && v !== undefined && v !== "" && !HIDDEN_KEYS.has(k))
                        .map(([key, value]) => {
                          const label = FORM_LABELS[key] ?? key
                            .replace(/_/g, " ")
                            .replace(/\b\w/g, (c) => c.toUpperCase());
                          // Strip AI analysis from form field values
                          let displayValue = String(value);
                          if (displayValue.includes("🤖 Análise IA:")) {
                            displayValue = displayValue.replace(/🤖 Análise IA:[\s\S]*/g, "").trim();
                            if (!displayValue) return null;
                          }
                          return (
                            <div key={key} className="border-b border-border/50 last:border-0 pb-2 last:pb-0">
                              <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{label}</p>
                              <p className="text-sm font-medium break-all">{displayValue}</p>
                            </div>
                          );
                        });
                    })()}
                  </div>
                )}
              </TabsContent>

              <TabsContent value="timeline" className="mt-3 space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Repeat className="h-3.5 w-3.5 text-warning" />
                  Histórico de Atribuições
                  {assignmentHistory.length > 1 && (
                    <Badge variant="outline" className="ml-auto text-[10px] text-warning border-warning/30">
                      {assignmentHistory.length - 1} redistribuição{assignmentHistory.length - 1 > 1 ? "ões" : ""}
                    </Badge>
                  )}
                </p>

                {loadingTimeline ? (
                  <div className="flex justify-center py-4">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  </div>
                ) : assignmentHistory.length === 0 ? (
                  <div className="rounded-lg border bg-muted/30 p-3 text-center text-sm text-muted-foreground">
                    Nenhum histórico de atribuição
                  </div>
                ) : (
                  <div className="relative pl-4">
                    {/* Vertical line */}
                    <div className="absolute left-[7px] top-2 bottom-2 w-px bg-border" />

                    <div className="space-y-3">
                      {assignmentHistory.map((entry, idx) => {
                        const isFirst = idx === 0;
                        const wasSLA = !isFirst; // redistributions after the first are SLA-based

                        return (
                          <div key={`${entry.user_id}-${entry.assigned_at}`} className="relative flex items-start gap-3">
                            {/* Dot */}
                            <div className={cn(
                              "w-3.5 h-3.5 rounded-full border-2 shrink-0 -ml-4 mt-0.5 z-10",
                              entry.active
                                ? "bg-primary border-primary"
                                : wasSLA
                                ? "bg-warning/20 border-warning"
                                : "bg-muted border-muted-foreground/40"
                            )} />

                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-primary text-[10px] font-bold shrink-0">
                                  {entry.user_name.slice(0, 2).toUpperCase()}
                                </div>
                                <span className="text-sm font-medium truncate">{entry.user_name}</span>
                                {entry.active && (
                                  <Badge className="text-[10px] bg-primary/10 text-primary border-primary/20 px-1.5 py-0">
                                    Atual
                                  </Badge>
                                )}
                                {wasSLA && !entry.active && (
                                  <Badge variant="outline" className="text-[10px] text-warning border-warning/30 px-1.5 py-0">
                                    SLA expirado
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5 ml-8">
                                {format(new Date(entry.assigned_at), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </SheetContent>
      </Sheet>

      {/* ── Modal Perda ── */}
      <Dialog open={lossModal} onOpenChange={(o) => !o && setLossModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <XCircle className="h-5 w-5" /> Registrar Perda
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-muted/40 text-sm">
              <p className="font-medium">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? lead.email ?? "—"}</p>
            </div>
            <div>
              <Label className="mb-2 block">Motivo da perda *</Label>
              <Select value={lossReason} onValueChange={setLossReason}>
                <SelectTrigger><SelectValue placeholder="Selecione o motivo" /></SelectTrigger>
                <SelectContent>
                  {OBJECTION_OPTIONS.map(opt => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {lossReason === "Outro" && (
              <div>
                <Label className="mb-1 block">Descreva o motivo</Label>
                <Textarea rows={2} placeholder="Explique o motivo..." value={lossCustom} onChange={e => setLossCustom(e.target.value)} />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLossModal(false)}>Cancelar</Button>
            <Button variant="destructive" onClick={handleLossConfirm} disabled={savingLoss} className="gap-2">
              {savingLoss ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
              Confirmar Perda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Visita ── */}
      <Dialog open={visitModal} onOpenChange={o => !o && setVisitModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-primary">
              <CalendarCheck className="h-5 w-5" /> Agendar Visita
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-muted/40 text-sm">
              <p className="font-medium">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? lead.email ?? "—"}</p>
            </div>
            <div>
              <Label className="mb-1 block">Código do Imóvel *</Label>
              <Input placeholder="Ex: APT-001, CASA-123" value={visitPropertyCode} onChange={e => setVisitPropertyCode(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Data e hora da visita *</Label>
              <Input type="datetime-local" value={visitDate} onChange={e => setVisitDate(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1 block">Observações</Label>
              <Textarea rows={2} placeholder="Endereço, instruções..." value={visitNotes} onChange={e => setVisitNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVisitModal(false)}>Cancelar</Button>
            <Button onClick={handleVisitConfirm} disabled={savingVisit} className="gap-2">
              {savingVisit ? <Loader2 className="h-4 w-4 animate-spin" /> : <CalendarCheck className="h-4 w-4" />}
              Confirmar Visita
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Diálogo Finalizar Atendimento (escolha) ── */}
      <Dialog open={finalizeChooser} onOpenChange={o => !o && setFinalizeChooser(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flag className="h-5 w-5 text-primary" /> Finalizar atendimento — {lead.name}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <button type="button" onClick={() => { setFinalizeChooser(false); setWinModal(true); setWinPropertyCode(""); setWinSaleValue(""); }}
              className="w-full text-left rounded-lg border-2 border-success/30 bg-success/5 hover:bg-success/10 p-4 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-success/15 flex items-center justify-center shrink-0"><Trophy className="h-5 w-5 text-success" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-success">Vendido</p>
                  <p className="text-xs text-muted-foreground">Marcar como ganho e registrar a venda agora.</p>
                </div>
              </div>
            </button>
            <button type="button" onClick={() => { setFinalizeChooser(false); setLossModal(true); setLossReason(""); setLossCustom(""); }}
              className="w-full text-left rounded-lg border-2 border-destructive/30 bg-destructive/5 hover:bg-destructive/10 p-4 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0"><XCircle className="h-5 w-5 text-destructive" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-destructive">Perdido</p>
                  <p className="text-xs text-muted-foreground">Registrar objeção e seguir o fluxo padrão de perda.</p>
                </div>
              </div>
            </button>
            <button type="button" onClick={() => { setFinalizeChooser(false); setFinalizedModal(true); setFinalizedReason(""); }}
              className="w-full text-left rounded-lg border-2 border-muted bg-muted/30 hover:bg-muted/50 p-4 transition-colors">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0"><Flag className="h-5 w-5 text-muted-foreground" /></div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">Finalizado (sem venda)</p>
                  <p className="text-xs text-muted-foreground">Encerrar com motivo livre (ex: cliente sumiu, fora de perfil).</p>
                </div>
              </div>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Modal Finalizado (sem venda) ── */}
      <Dialog open={finalizedModal} onOpenChange={o => !o && setFinalizedModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Flag className="h-5 w-5 text-primary" /> Finalizar sem venda
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="p-3 rounded-lg bg-muted/40 text-sm">
              <p className="font-semibold">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? lead.email ?? "—"}</p>
            </div>
            <div>
              <Label className="mb-1.5 block">Motivo da finalização <span className="text-destructive">*</span></Label>
              <Textarea placeholder="Ex: Cliente parou de responder; fora do perfil; mudou de plano…"
                value={finalizedReason} onChange={e => setFinalizedReason(e.target.value)} className="min-h-[100px]" autoFocus />
              <p className="text-xs text-muted-foreground mt-1">Será registrado na linha do tempo do lead.</p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFinalizedModal(false)}>Cancelar</Button>
            <Button onClick={handleFinalizedConfirm} disabled={savingFinalized || finalizedReason.trim().length < 3} className="gap-2">
              {savingFinalized ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
              Finalizar atendimento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Ganho ── */}
      <Dialog open={winModal} onOpenChange={o => !o && setWinModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-success">
              <Trophy className="h-5 w-5" /> Registrar Venda
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-success/5 border border-success/20 text-sm">
              <p className="font-semibold">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? lead.email ?? "—"}</p>
            </div>
            <div>
              <Label className="mb-1.5 block">Imóvel vendido <span className="text-destructive">*</span></Label>
              <Input placeholder="Ex: APT-201, Casa Ref. 0543..." value={winPropertyCode} onChange={e => setWinPropertyCode(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1.5 block">Valor de venda (R$) <span className="text-destructive">*</span></Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-medium">R$</span>
                <Input className="pl-9" placeholder="450.000,00" value={winSaleValue} onChange={e => setWinSaleValue(e.target.value)} inputMode="decimal" />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWinModal(false)}>Cancelar</Button>
            <Button onClick={handleWinConfirm} disabled={savingWin} className="gap-2 bg-success hover:bg-success/90 text-success-foreground border-0">
              {savingWin ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
              Confirmar Venda
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Proposta ── */}
      <Dialog open={proposalModal} onOpenChange={o => !o && setProposalModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-600">
              <Send className="h-5 w-5" /> Enviar Proposta
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-muted/40 text-sm">
              <p className="font-medium">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? lead.email ?? "—"}</p>
            </div>
            <div>
              <Label className="mb-1.5 block">Imóvel de interesse <span className="text-destructive">*</span></Label>
              <Input placeholder="Ex: APT-201, Casa Ref. 0543..." value={proposalProperty} onChange={e => setProposalProperty(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1.5 block">Valor da proposta (R$) <span className="text-destructive">*</span></Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground font-medium">R$</span>
                <Input className="pl-9" placeholder="350.000,00" value={proposalValue} onChange={e => setProposalValue(e.target.value)} inputMode="decimal" />
              </div>
            </div>
            <div>
              <Label className="mb-1.5 block">Formas de pagamento <span className="text-destructive">*</span></Label>
              <Textarea rows={2} placeholder="Ex: Financiamento bancário, entrada de 30%..." value={proposalPayment} onChange={e => setProposalPayment(e.target.value)} />
            </div>
            <div>
              <Label className="mb-1.5 block">Observações</Label>
              <Textarea rows={2} placeholder="Detalhes adicionais da negociação..." value={proposalNotes} onChange={e => setProposalNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setProposalModal(false)}>Cancelar</Button>
            <Button onClick={handleProposalConfirm} disabled={savingProposal} className="gap-2 bg-amber-600 hover:bg-amber-700 text-white border-0">
              {savingProposal ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              Confirmar Proposta
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Locação ── */}
      <Dialog open={locacaoModal} onOpenChange={o => !o && setLocacaoModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-blue-600">
              <Building2 className="h-5 w-5" /> Enviar para Setor de Locação
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-blue-500/5 border border-blue-500/20 text-sm">
              <p className="font-semibold">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? "—"} · {lead.email ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm space-y-1">
              <p className="font-medium text-amber-700 dark:text-amber-400">⚠️ Atenção</p>
              <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-0.5">
                <li>Os dados do lead serão enviados via WhatsApp para o setor de locação</li>
                <li>O lead será marcado como <strong>Perdido</strong> com objeção "Interesse em locação"</li>
                <li>O lead sairá da sua carteira e <strong>não</strong> entrará na redistribuição</li>
                <li>Sua cota diária será restaurada</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLocacaoModal(false)}>Cancelar</Button>
            <Button onClick={handleLocacaoConfirm} disabled={savingLocacao} className="gap-2 bg-blue-600 hover:bg-blue-700 text-white border-0">
              {savingLocacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />}
              Confirmar Envio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Modal Captação ── */}
      <Dialog open={captacaoModal} onOpenChange={o => !o && setCaptacaoModal(false)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-purple-600">
              <ClipboardList className="h-5 w-5" /> Enviar para Setor de Captação
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1">
            <div className="p-3 rounded-lg bg-purple-500/5 border border-purple-500/20 text-sm">
              <p className="font-semibold">{lead.name}</p>
              <p className="text-muted-foreground text-xs mt-0.5">{lead.phone ?? "—"} · {lead.email ?? "—"}</p>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-sm space-y-1">
              <p className="font-medium text-amber-700 dark:text-amber-400">⚠️ Atenção</p>
              <ul className="text-xs text-muted-foreground list-disc pl-4 space-y-0.5">
                <li>Os dados do lead serão enviados via WhatsApp para o setor de captação</li>
                <li>O lead será marcado como <strong>Perdido</strong> com objeção "Interesse em captação"</li>
                <li>O lead sairá da sua carteira e <strong>não</strong> entrará na redistribuição</li>
                <li>Sua cota diária será restaurada</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCaptacaoModal(false)}>Cancelar</Button>
            <Button onClick={handleCaptacaoConfirm} disabled={savingCaptacao} className="gap-2 bg-purple-600 hover:bg-purple-700 text-white border-0">
              {savingCaptacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />}
              Confirmar Envio
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
