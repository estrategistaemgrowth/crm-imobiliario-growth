import { useState, useEffect } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sparkles, FileText, Home, Pencil, RotateCcw, Link2, ExternalLink, X, Copy, Trash2 as Trash2Icon, Building2 } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TaskForm } from "@/components/dashboard/TaskForm";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLeadTasks, useLeadAudit } from "@/hooks/useLeads";
import {
  Phone, Mail, CheckCircle, Plus, Save, Loader2, ClipboardList, Clock,
  History, UserPlus, Megaphone, CheckSquare, ArrowLeft, MessageCircle, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  statusLabels, taskLabels, ALL_TASK_TYPES,
  maskPhone, maskEmail, formatEventAction, formatEventDescription, isLidPhone,
} from "./LeadConstants";
import { openAIChatWithLead } from "@/lib/ai-chat-events";
import { PropertyPopover } from "@/components/dashboard/PropertyPopover";
import { syncLeadToImoview } from "@/lib/imoview-sync";
import { FinalizeAttendanceDialog } from "./FinalizeAttendanceDialog";
import { Flag } from "lucide-react";
import type { DbLead } from "@/hooks/useLeads";

interface Props {
  lead: DbLead | null;
  onClose: () => void;
  agents: { id: string; name: string; email: string | null }[];
  onTransferOpen: () => void;
  onMarketingOpen: () => void;
  onDeleteOpen?: () => void;
  onRefresh: () => void;
  /** Optional: parent should open LeadStageModal with targetStatus="perdido" for this lead */
  onMoveToStage?: (lead: DbLead, targetStatus: string) => void;
}

export function LeadDetailSheet({ lead, onClose, onTransferOpen, onMarketingOpen, onDeleteOpen, onRefresh, onMoveToStage }: Props) {
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [locacaoModal, setLocacaoModal] = useState(false);
  const [savingLocacao, setSavingLocacao] = useState(false);
  const [captacaoModal, setCaptacaoModal] = useState(false);
  const [savingCaptacao, setSavingCaptacao] = useState(false);
  const { user, isAdmin } = useAuth();
  const [sheetTab, setSheetTab] = useState<"tasks" | "timeline" | "notes" | "properties">("tasks");
  const [activeTaskForm, setActiveTaskForm] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  
  const [savingQualification, setSavingQualification] = useState(false);
  const [qualification, setQualification] = useState({ status: "", price_range: "", region: "", objection: "", notes: "" });
  const [eventProfileMap, setEventProfileMap] = useState<Record<string, string>>({});
  const [whatsappMessages, setWhatsappMessages] = useState<{ id: string; message_text: string | null; from_me: boolean; created_at: string; message_type: string | null }[]>([]);
  const [propertyLists, setPropertyLists] = useState<{ id: string; slug: string; title: string; property_codes: string[]; created_at: string }[]>([]);
  const [newPropCode, setNewPropCode] = useState("");
  const [listPropertyCodes, setListPropertyCodes] = useState<string[]>([]);
  const [listTitle, setListTitle] = useState("");
  const [savingList, setSavingList] = useState(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListCodes, setEditingListCodes] = useState<string[]>([]);
  const [editingListTitle, setEditingListTitle] = useState("");
  const [editNewCode, setEditNewCode] = useState("");
  const [deletingListId, setDeletingListId] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [editingContact, setEditingContact] = useState(false);
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPropertyCode, setEditPropertyCode] = useState("");
  const [savingContact, setSavingContact] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [editName, setEditName] = useState("");
  const [savingName, setSavingName] = useState(false);

  const { data: leadTasks = [], refetch: refetchTasks } = useLeadTasks(lead?.id ?? null);
  const { data: auditEvents = [] } = useLeadAudit(lead?.id ?? null);

  // Reset state when lead changes
  useEffect(() => {
    if (lead) {
      setQualification({
        status: lead.status,
        price_range: lead.price_range ?? "",
        region: lead.region ?? "",
        objection: lead.objection ?? "",
        notes: lead.notes ?? "",
      });
      setActiveTaskForm(null);
      setSheetTab("tasks");
      setEditingContact(false);
      setEditingName(false);
      setEditName(lead.name ?? "");
      setEditPhone(lead.phone && !isLidPhone(lead.phone) ? lead.phone : "");
      setEditEmail(lead.email ?? "");
      setEditPropertyCode(lead.property_code ?? "");
      fetchWhatsappMessages(lead.id, lead.whatsapp_remote_jid, lead.phone);
      fetchPropertyLists(lead.id);
    }
  }, [lead?.id]);

  async function fetchPropertyLists(leadId: string) {
    const { data } = await supabase
      .from("property_lists")
      .select("id, slug, title, property_codes, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false });
    setPropertyLists(data ?? []);
  }

  // Realtime subscription for new WhatsApp messages
  useEffect(() => {
    if (!lead) return;
    const channels: ReturnType<typeof supabase.channel>[] = [];

    const handleNewMsg = () => {
      fetchWhatsappMessages(lead.id, lead.whatsapp_remote_jid, lead.phone);
    };

    // Channel for lead_id
    const ch1 = supabase
      .channel(`wamsg-lead-${lead.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "whatsapp_messages", filter: `lead_id=eq.${lead.id}` }, handleNewMsg)
      .subscribe();
    channels.push(ch1);

    // Channel for remote_jid if available
    if (lead.whatsapp_remote_jid) {
      const ch2 = supabase
        .channel(`wamsg-jid-${lead.whatsapp_remote_jid}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "whatsapp_messages", filter: `remote_jid=eq.${lead.whatsapp_remote_jid}` }, handleNewMsg)
        .subscribe();
      channels.push(ch2);
    }

    return () => { channels.forEach(ch => supabase.removeChannel(ch)); };
  }, [lead?.id, lead?.whatsapp_remote_jid]);

  async function fetchWhatsappMessages(leadId: string, jid?: string | null, phone?: string | null) {
    setLoadingMessages(true);
    try {
      // Always fetch by lead_id
      const { data: leadMsgs } = await supabase
        .from("whatsapp_messages")
        .select("id, message_text, from_me, created_at, message_type")
        .eq("lead_id", leadId)
        .order("created_at", { ascending: true })
        .limit(100);

      const allMsgs = [...(leadMsgs ?? [])];
      const seenIds = new Set(allMsgs.map((m: any) => m.id));

      // Always also search by remote_jid
      if (jid) {
        const { data: jidMsgs } = await supabase
          .from("whatsapp_messages")
          .select("id, message_text, from_me, created_at, message_type")
          .eq("remote_jid", jid)
          .order("created_at", { ascending: true })
          .limit(100);
        for (const m of (jidMsgs ?? [])) {
          if (!seenIds.has(m.id)) { allMsgs.push(m); seenIds.add(m.id); }
        }
      }

      // Fallback: search by phone if still no messages
      if (allMsgs.length === 0 && phone && !phone.includes("@lid")) {
        const cleanPhone = phone.replace(/\D/g, "");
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

  // Resolve profile names from audit events
  useEffect(() => {
    if (auditEvents.length === 0) return;
    const uuids = new Set<string>();
    auditEvents.forEach((evt: any) => {
      if (evt.user_id) uuids.add(evt.user_id);
      const meta = evt.metadata as Record<string, any> | null;
      if (!meta) return;
      ["previous_user", "assigned_to", "to_user"].forEach(k => { if (meta[k]) uuids.add(meta[k]); });
    });
    if (uuids.size > 0) {
      supabase.from("profiles").select("id, name").in("id", [...uuids]).then(({ data }) => {
        const map: Record<string, string> = {};
        (data ?? []).forEach((p: any) => { map[p.id] = p.name; });
        setEventProfileMap(map);
      });
    }
  }, [auditEvents]);

  async function handleSaveQualification() {
    if (!lead) return;
    setSavingQualification(true);
    try {
      const { error } = await supabase.from("leads").update({
        status: qualification.status || lead.status,
        price_range: qualification.price_range || null,
        region: qualification.region || null,
        objection: qualification.objection || null,
        notes: qualification.notes || null,
      }).eq("id", lead.id);
      if (error) throw error;
      // Sync notes + status to Imoview (non-blocking)
      syncLeadToImoview(lead.id, "full_sync", { notes: qualification.notes });
      toast.success("Qualificação salva! +15 pontos 🎉");
      onRefresh();
    } catch (err: any) {
      toast.error("Erro ao salvar: " + err.message);
    } finally {
      setSavingQualification(false);
    }
  }

  async function handleLeadTaskSubmit(taskId: string, payload: Record<string, any>) {
    await supabase.from("lead_tasks").update({
      status: "done", payload, completed_at: new Date().toISOString(),
    }).eq("id", taskId);

    // Auto-create calendar event for follow-up and visit tasks
    const task = leadTasks.find((t: any) => t.id === taskId);
    if (task && lead) {
      // If first message was sent, update lead's first_contact_at and status
      if (task.task_type === "FIRST_MESSAGE_SENT") {
        await supabase.from("leads").update({
          first_contact_at: new Date().toISOString(),
          status: "em_atendimento",
          updated_at: new Date().toISOString(),
        }).eq("id", lead.id);
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const currentUserId = sessionData?.session?.user?.id;
      if (currentUserId) {
        if (task.task_type === "FOLLOWUP_SCHEDULED") {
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
        if (task.task_type === "VISIT_SCHEDULED") {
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
              assignee_id: currentUserId,
            });
            // Sync visit to Imoview agenda (non-blocking)
            syncLeadToImoview(lead.id, "sync_visit", {
              visit_date: dt.toISOString().slice(0, 10),
              visit_time: dt.toTimeString().slice(0, 5),
              property_code: payload.property_code || lead.property_code,
              visit_notes: payload.followup_note || payload.notes || `Visita com ${lead.name}`,
            });
          }
        }
      }
    }

    setActiveTaskForm(null);
    toast.success("Tarefa registrada com sucesso!");
    refetchTasks();
  }

  async function handleTaskEdit(taskId: string, newPayload: Record<string, any>) {
    const { error } = await supabase.from("lead_tasks").update({
      payload: newPayload,
      updated_at: new Date().toISOString(),
    }).eq("id", taskId);
    if (error) {
      toast.error("Erro ao editar tarefa: " + error.message);
      return;
    }
    toast.success("Tarefa atualizada!");
    setEditingTaskId(null);
    refetchTasks();
  }

  async function handleAddAndComplete(taskType: string, payload: Record<string, any>) {
    if (!lead?.assigned_to) return;
    const { data: newTask } = await supabase.from("lead_tasks")
      .insert({ lead_id: lead.id, user_id: lead.assigned_to, task_type: taskType, required_day_offset: 0, status: "pending" })
      .select("id").single();
    if (newTask) await handleLeadTaskSubmit(newTask.id, payload);
  }

  async function handleSaveName() {
    if (!lead || !editName.trim()) return;
    setSavingName(true);
    try {
      const { error } = await supabase.from("leads").update({ name: editName.trim(), updated_at: new Date().toISOString() }).eq("id", lead.id);
      if (error) throw error;
      toast.success("Nome atualizado!");
      setEditingName(false);
      onRefresh();
    } catch (err: any) {
      toast.error("Erro ao salvar nome: " + err.message);
    } finally {
      setSavingName(false);
    }
  }

  async function handleSaveContact() {
    if (!lead) return;
    setSavingContact(true);
    try {
      const cleanPhone = editPhone.replace(/\D/g, "");
      const updates: any = { updated_at: new Date().toISOString() };
      if (cleanPhone) updates.phone = cleanPhone;
      if (editEmail.trim()) updates.email = editEmail.trim().toLowerCase();
      updates.property_code = editPropertyCode.trim() || null;
      const { error } = await supabase.from("leads").update(updates).eq("id", lead.id);
      if (error) throw error;

      // If lead had no real phone and now has one, and has no assigned_to, distribute
      const hadNoPhone = !lead.phone || isLidPhone(lead.phone);
      if (hadNoPhone && cleanPhone && !lead.assigned_to) {
        const { data: distResult } = await supabase.rpc("auto_distribute_lead", { p_lead_id: lead.id });
        const dist = distResult as any;
        if (dist?.success) toast.success(`Lead distribuído para um corretor!`);
        else toast.info(dist?.message || "Telefone salvo. Distribuição pendente.");
      } else {
        toast.success("Contato atualizado!");
      }

      // Update conversation phone if needed
      if (cleanPhone && lead.whatsapp_remote_jid) {
        await supabase.from("whatsapp_conversations").update({ phone: cleanPhone }).eq("remote_jid", lead.whatsapp_remote_jid);
      }

      setEditingContact(false);
      onRefresh();
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingContact(false);
    }
  }

  const [resending, setResending] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  async function handleResendToDistribution() {
    if (!lead) return;
    setResending(true);
    try {
      // Reset lead to novo and unassign
      const { error } = await supabase.from("leads").update({
        status: "novo",
        assigned_to: null,
        first_contact_at: null,
        updated_at: new Date().toISOString(),
      }).eq("id", lead.id);
      if (error) throw error;

      // Deactivate assignments
      await supabase.from("lead_assignments").update({ active: false }).eq("lead_id", lead.id).eq("active", true);

      // Cancel pending tasks
      await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", lead.id).eq("status", "pending");

      // Audit
      await supabase.from("audit_events").insert({
        user_id: user!.id,
        lead_id: lead.id,
        action: "LEAD_RESET_TO_POOL",
        metadata: { reason: "admin_manual_reset" },
      });

      // Try auto-distribute
      const { data: distResult } = await supabase.rpc("auto_distribute_lead", { p_lead_id: lead.id });
      const dist = distResult as any;
      if (dist?.success) {
        toast.success(`Lead reenviado e distribuído com sucesso!`);
      } else {
        toast.success("Lead devolvido ao pool. Será distribuído quando houver corretor disponível.");
      }

      onRefresh();
      onClose();
    } catch (err: any) {
      toast.error("Erro ao reenviar: " + err.message);
    } finally {
      setResending(false);
    }
  }

  async function handleStatusChange(newStatus: string) {
    if (!lead || newStatus === lead.status) return;
    setChangingStatus(true);
    try {
      // "novo" → redistribute
      if (newStatus === "novo") {
        // Reset and redistribute
        await supabase.from("leads").update({
          status: "novo", assigned_to: null, first_contact_at: null, updated_at: new Date().toISOString(),
        }).eq("id", lead.id);
        await supabase.from("lead_assignments").update({ active: false }).eq("lead_id", lead.id).eq("active", true);
        await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", lead.id).eq("status", "pending");
        await supabase.from("audit_events").insert({
          user_id: user!.id, lead_id: lead.id,
          action: "LEAD_RESET_TO_POOL", metadata: { reason: "admin_status_change", previous_status: lead.status },
        });
        const { data: distResult } = await supabase.rpc("auto_distribute_lead", { p_lead_id: lead.id });
        const dist = distResult as any;
        if (dist?.success) toast.success("Lead redistribuído com sucesso!");
        else toast.success("Lead devolvido ao pool para distribuição.");
        onRefresh();
        onClose();
        return;
      }

      // "em_atendimento" → open transfer to pick corretor
      if (newStatus === "em_atendimento" && !lead.assigned_to) {
        await supabase.from("leads").update({ status: "em_atendimento", updated_at: new Date().toISOString() }).eq("id", lead.id);
        syncLeadToImoview(lead.id, "incluir_atendimento");
        toast.info("Status alterado. Selecione o corretor para transferir.");
        onRefresh();
        onTransferOpen();
        return;
      }

      // Default: just update status
      const { error } = await supabase.from("leads").update({
        status: newStatus, updated_at: new Date().toISOString(),
      }).eq("id", lead.id);
      if (error) throw error;

      // Use LEAD_LOST action when marking as perdido (includes objection for timeline)
      if (newStatus === "perdido") {
        await supabase.from("audit_events").insert({
          user_id: user!.id, lead_id: lead.id,
          action: "LEAD_LOST", metadata: {
            reason: lead.objection ?? "Alterado pelo admin",
            lead_name: lead.name,
            previous_status: lead.status,
          },
        });
      } else {
        await supabase.from("audit_events").insert({
          user_id: user!.id, lead_id: lead.id,
          action: "STATUS_CHANGED", metadata: { from: lead.status, to: newStatus },
        });
      }

      setQualification(q => ({ ...q, status: newStatus }));
      toast.success(`Status alterado para ${statusLabels[newStatus] ?? newStatus}`);
      onRefresh();
    } catch (err: any) {
      toast.error("Erro ao alterar status: " + err.message);
    } finally {
      setChangingStatus(false);
    }
  }

  async function handleLocacaoConfirm() {
    if (!lead) return;
    setSavingLocacao(true);
    try {
      const res = await supabase.functions.invoke("send-rental-notification", {
        body: { lead_id: lead.id, lead_name: lead.name, lead_phone: lead.phone, lead_email: lead.email },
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
        body: { lead_id: lead.id, lead_name: lead.name, lead_phone: lead.phone, lead_email: lead.email },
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
  const canSeeContact = isAdmin || lead.assigned_to === user?.id;
  const payloadLabels: Record<string, string> = {
    channel: "Canal", text: "Mensagem", message: "Mensagem", date: "Data",
    followup_date: "Data follow-up", followup_datetime: "Data follow-up", followup_channel: "Canal follow-up",
    category: "Categoria", description: "Descrição", result: "Resultado", next_step: "Próximo passo",
    followup_note: "Observação", followup_result: "Resultado", notes: "Obs.",
    objection_category: "Categoria", objection_description: "Descrição",
    property_code: "Imóvel", proposal_value: "Valor da proposta", payment_terms: "Formas de pagamento",
    proposal_property: "Imóvel", proposal_payment: "Pagamento", proposal_notes: "Obs. proposta",
  };

  function formatPayloadValue(key: string, value: any): string {
    const str = String(value);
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
    <Sheet open={!!lead} onOpenChange={() => onClose()}>
      <SheetContent className="w-full sm:max-w-lg flex flex-col overflow-hidden p-0">
        {/* Sticky header */}
        <div className="shrink-0 px-6 pb-4 border-b bg-background z-10" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 1.5rem)' }}>
        <SheetHeader className="mb-0">
          <div className="flex items-center gap-2 mb-2 sm:hidden">
            <Button variant="ghost" size="sm" className="gap-1.5 -ml-2 text-muted-foreground" onClick={onClose}>
              <ArrowLeft className="h-4 w-4" /> Voltar
            </Button>
          </div>
          <div className="flex items-center gap-3 mb-3">
            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-lg sm:text-xl shrink-0">
              {lead.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
            </div>
            <div className="flex-1 min-w-0">
              {editingName ? (
                <div className="flex items-center gap-2">
                  <Input
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    className="h-8 text-lg font-semibold"
                    autoFocus
                    onKeyDown={e => { if (e.key === "Enter") handleSaveName(); if (e.key === "Escape") setEditingName(false); }}
                  />
                  <Button size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0" disabled={savingName} onClick={handleSaveName}>
                    {savingName ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 group">
                  <SheetTitle className="text-lg sm:text-xl">{lead.name}</SheetTitle>
                  <Button size="sm" variant="ghost" className="h-6 w-6 p-0 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => { setEditName(lead.name); setEditingName(true); }}>
                    <Pencil className="h-3 w-3" />
                  </Button>
                </div>
              )}
              <div className="flex items-center gap-2 mt-1 flex-wrap">
              {isAdmin ? (
                <Select value={qualification.status || lead.status} onValueChange={handleStatusChange} disabled={changingStatus}>
                  <SelectTrigger className="h-7 w-auto min-w-[140px] text-xs font-medium border-primary/30 bg-primary/5">
                    {changingStatus ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : null}
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(statusLabels).map(([key, label]) => (
                      <SelectItem key={key} value={key}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant={lead.status === "qualificado" ? "default" : "secondary"}>
                  {statusLabels[lead.status] ?? lead.status}
                </Badge>
              )}
              {lead.assigned_to ? <span className="text-xs text-muted-foreground">👤 Atribuído</span> : <span className="text-xs text-muted-foreground italic">Sem corretor</span>}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0" onClick={() => openAIChatWithLead({
              id: lead.id,
              name: lead.name,
              price_range: lead.price_range,
              region: lead.region,
              notes: lead.notes,
              objection: lead.objection,
              property_code: lead.property_code,
              source: lead.source,
              whatsapp_remote_jid: lead.whatsapp_remote_jid,
            })}>
              <Sparkles className="h-4 w-4 text-amber-500" /> IA Imóveis
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0" onClick={onMarketingOpen}>
              <Megaphone className="h-4 w-4" /> Marketing
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0 border-blue-500/40 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/20" disabled={savingLocacao} onClick={() => setLocacaoModal(true)}>
              {savingLocacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <Building2 className="h-4 w-4" />} Locação
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0 border-purple-500/40 text-purple-600 hover:bg-purple-50 dark:hover:bg-purple-950/20" disabled={savingCaptacao} onClick={() => setCaptacaoModal(true)}>
              {savingCaptacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <ClipboardList className="h-4 w-4" />} Captação/Aval.
            </Button>
            {(lead.assigned_to === user?.id || isAdmin) && ["novo", "em_atendimento", "qualificado"].includes(lead.status) && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0 text-destructive hover:bg-destructive/10 border-destructive/40"
                onClick={() => setFinalizeOpen(true)}
              >
                <Flag className="h-4 w-4" /> Finalizar atendimento
              </Button>
            )}
            {isAdmin && (
              <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0" onClick={onTransferOpen}>
                <UserPlus className="h-4 w-4" /> Transferir
              </Button>
            )}
            {isAdmin && onDeleteOpen && (
              <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0 text-destructive hover:bg-destructive/10 border-destructive/30" onClick={onDeleteOpen}>
                <Trash2 className="h-4 w-4" /> Excluir
              </Button>
            )}
            {isAdmin && lead.status !== "novo" && (
              <Button size="sm" variant="outline" className="gap-1.5 flex-1 sm:flex-none min-h-[44px] sm:min-h-0 text-primary hover:bg-primary/10 border-primary/30" onClick={handleResendToDistribution} disabled={resending}>
                {resending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
                Redistribuir
              </Button>
            )}
          </div>
        </SheetHeader>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
        {/* Contact info */}
        <div className="space-y-3 mb-6">
          {editingContact ? (
            <div className="space-y-3 p-3 rounded-lg border border-primary/30 bg-primary/5">
              <div>
                <Label className="text-xs">Telefone</Label>
                <Input type="tel" inputMode="numeric" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="Ex: 47999998888" value={editPhone} onChange={e => setEditPhone(e.target.value)} className="mt-1" autoFocus />
              </div>
              <div>
                <Label className="text-xs">Email</Label>
                <Input placeholder="email@exemplo.com" value={editEmail} onChange={e => setEditEmail(e.target.value)} className="mt-1" />
              </div>
              <div>
                <Label className="text-xs">Imóvel de interesse</Label>
                <Input placeholder="Ex: 1234" value={editPropertyCode} onChange={e => setEditPropertyCode(e.target.value)} className="mt-1" />
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={handleSaveContact} disabled={savingContact} className="gap-1.5">
                  {savingContact ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  {(!lead.phone || isLidPhone(lead.phone)) && editPhone.trim() ? "Salvar e Distribuir" : "Salvar"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditingContact(false)}>Cancelar</Button>
              </div>
            </div>
          ) : (
            <>
              <div className={cn("flex items-center gap-3 p-3 rounded-lg", (!lead.phone || isLidPhone(lead.phone)) ? "bg-destructive/10 border border-destructive/30" : "bg-muted/50")}>
                <Phone className={cn("h-5 w-5", (!lead.phone || isLidPhone(lead.phone)) ? "text-destructive" : "text-muted-foreground")} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-muted-foreground">Telefone</p>
                  <p className={cn("font-medium", (!lead.phone || isLidPhone(lead.phone)) && "text-destructive")}>
                    {lead.phone ? (isLidPhone(lead.phone) ? "Nº oculto (via anúncio)" : canSeeContact ? lead.phone : maskPhone(lead.phone)) : "—"}
                  </p>
                </div>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0" onClick={() => { setEditPhone(lead.phone && !isLidPhone(lead.phone) ? lead.phone : ""); setEditEmail(lead.email ?? ""); setEditPropertyCode(lead.property_code ?? ""); setEditingContact(true); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                <Mail className="h-5 w-5 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-muted-foreground">Email</p>
                  <p className="font-medium">{lead.email ? (canSeeContact ? lead.email : maskEmail(lead.email)) : "—"}</p>
                </div>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0" onClick={() => { setEditPhone(lead.phone && !isLidPhone(lead.phone) ? lead.phone : ""); setEditEmail(lead.email ?? ""); setEditPropertyCode(lead.property_code ?? ""); setEditingContact(true); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="flex items-center gap-3 p-3 rounded-lg bg-muted/50">
                <Home className="h-5 w-5 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-muted-foreground">Imóvel de interesse</p>
                  <p className="font-medium">
                    {lead.property_code ? (
                      <PropertyPopover propertyCode={lead.property_code}>
                        <span className="text-primary underline underline-offset-2 cursor-pointer">{lead.property_code}</span>
                      </PropertyPopover>
                    ) : "—"}
                  </p>
                </div>
                <Button size="sm" variant="ghost" className="h-8 w-8 p-0 shrink-0" onClick={() => { setEditPhone(lead.phone && !isLidPhone(lead.phone) ? lead.phone : ""); setEditEmail(lead.email ?? ""); setEditPropertyCode(lead.property_code ?? ""); setEditingContact(true); }}>
                  <Pencil className="h-3.5 w-3.5" />
                </Button>
              </div>
            </>
          )}
        </div>

        {/* Tabs */}
        <div className="border-b -mx-6 px-6 mb-4">
          <div className="flex">
            {[
              { key: "tasks" as const, label: "Tarefas", icon: ClipboardList },
              { key: "properties" as const, label: "Imóveis", icon: Home },
              { key: "notes" as const, label: "Notas", icon: FileText },
              { key: "timeline" as const, label: "Timeline", icon: History },
            ].map(tab => (
              <button key={tab.key} onClick={() => setSheetTab(tab.key)}
                className={cn("flex items-center gap-1.5 px-4 py-2.5 text-sm border-b-2 -mb-px transition-colors",
                  sheetTab === tab.key ? "border-primary text-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
                <tab.icon className="h-3.5 w-3.5" /> {tab.label}
              </button>
            ))}
          </div>
        </div>

        {sheetTab === "properties" && (
          <div className="space-y-4">
            {/* Add property code */}
            <div className="space-y-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                <Home className="h-3.5 w-3.5 text-primary" />
                Montar lista de imóveis para o lead
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="Código do imóvel (ex: 1234)"
                  value={newPropCode}
                  onChange={(e) => setNewPropCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && newPropCode.trim()) {
                      if (!listPropertyCodes.includes(newPropCode.trim())) {
                        setListPropertyCodes((prev) => [...prev, newPropCode.trim()]);
                      }
                      setNewPropCode("");
                    }
                  }}
                  className="flex-1"
                />
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!newPropCode.trim()}
                  onClick={() => {
                    if (newPropCode.trim() && !listPropertyCodes.includes(newPropCode.trim())) {
                      setListPropertyCodes((prev) => [...prev, newPropCode.trim()]);
                    }
                    setNewPropCode("");
                  }}
                >
                  <Plus className="h-4 w-4" />
                </Button>
              </div>

              {listPropertyCodes.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {listPropertyCodes.map((code) => (
                      <Badge key={code} variant="secondary" className="text-xs gap-1 pr-1">
                        <PropertyPopover propertyCode={code} portalZIndex>
                          <span className="cursor-pointer hover:underline">{code}</span>
                        </PropertyPopover>
                        <button
                          className="ml-1 rounded-full hover:bg-destructive/20 p-0.5"
                          onClick={() => setListPropertyCodes((prev) => prev.filter((c) => c !== code))}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Título da lista (opcional)"
                      value={listTitle}
                      onChange={(e) => setListTitle(e.target.value)}
                      className="flex-1"
                    />
                    <Button
                      size="sm"
                      disabled={savingList || listPropertyCodes.length === 0}
                      className="gap-1.5"
                      onClick={async () => {
                        if (!user || !lead) return;
                        setSavingList(true);
                        const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
                        let slug = "";
                        for (let i = 0; i < 8; i++) slug += chars[Math.floor(Math.random() * chars.length)];
                        const title = listTitle.trim() || `Imóveis para ${lead.name}`;
                        const { error } = await supabase.from("property_lists").insert({
                          slug,
                          title,
                          agent_id: user.id,
                          property_codes: listPropertyCodes,
                          lead_id: lead.id,
                        });
                        setSavingList(false);
                        if (error) {
                          toast.error("Erro ao criar lista: " + error.message);
                          return;
                        }
                        toast.success("Lista criada com sucesso!");
                        setListPropertyCodes([]);
                        setListTitle("");
                        fetchPropertyLists(lead.id);
                      }}
                    >
                      {savingList ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                      Criar Lista
                    </Button>
                  </div>
                </div>
              )}
            </div>

            {/* Existing lists */}
            {propertyLists.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Listas criadas ({propertyLists.length})
                </p>
                <div className="space-y-2">
                  {propertyLists.map((list) => (
                    <div key={list.id} className="rounded-lg border bg-card hover:border-primary/30 transition-all">
                      {/* Header */}
                      <div className="flex items-center gap-3 p-3">
                        <div className="flex-1 min-w-0">
                          {editingListId === list.id ? (
                            <Input
                              value={editingListTitle}
                              onChange={(e) => setEditingListTitle(e.target.value)}
                              className="h-7 text-sm font-semibold"
                            />
                          ) : (
                            <p className="text-sm font-semibold">{list.title}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {list.property_codes.length} imóvel(is) · {formatDistanceToNow(new Date(list.created_at), { addSuffix: true, locale: ptBR })}
                          </p>
                        </div>
                        <div className="flex gap-0.5 shrink-0">
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => window.open(`/lista/${list.slug}`, "_blank")}>
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => {
                            navigator.clipboard.writeText(`${window.location.origin}/lista/${list.slug}`);
                            toast.success("Link copiado!");
                          }}>
                            <Copy className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => {
                            if (editingListId === list.id) {
                              setEditingListId(null);
                            } else {
                              setEditingListId(list.id);
                              setEditingListCodes([...list.property_codes]);
                              setEditingListTitle(list.title);
                              setEditNewCode("");
                            }
                          }}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon" variant="ghost"
                            className="h-7 w-7 text-destructive hover:text-destructive hover:bg-destructive/10"
                            disabled={deletingListId === list.id}
                            onClick={async () => {
                              if (!confirm("Excluir esta lista?")) return;
                              setDeletingListId(list.id);
                              await supabase.from("property_lists").delete().eq("id", list.id);
                              toast.success("Lista excluída!");
                              setDeletingListId(null);
                              if (lead) fetchPropertyLists(lead.id);
                            }}
                          >
                            <Trash2Icon className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {/* Property codes with preview */}
                      <div className="px-3 pb-3">
                        <div className="flex flex-wrap gap-1.5">
                          {(editingListId === list.id ? editingListCodes : list.property_codes).slice(0, editingListId === list.id ? undefined : 6).map((code) => (
                            <PropertyPopover key={code} propertyCode={code} portalZIndex>
                              <Badge variant="secondary" className="text-[10px] py-0 cursor-pointer hover:bg-primary/10 gap-1">
                                {code}
                                {editingListId === list.id && (
                                  <button
                                    className="ml-0.5 rounded-full hover:bg-destructive/20 p-0.5"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingListCodes(prev => prev.filter(c => c !== code));
                                    }}
                                  >
                                    <X className="h-2.5 w-2.5" />
                                  </button>
                                )}
                              </Badge>
                            </PropertyPopover>
                          ))}
                          {editingListId !== list.id && list.property_codes.length > 6 && (
                            <Badge variant="outline" className="text-[10px] py-0">+{list.property_codes.length - 6}</Badge>
                          )}
                        </div>

                        {/* Edit mode: add codes + save */}
                        {editingListId === list.id && (
                          <div className="mt-2 space-y-2">
                            <div className="flex gap-2">
                              <Input
                                placeholder="Adicionar código..."
                                value={editNewCode}
                                onChange={(e) => setEditNewCode(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && editNewCode.trim()) {
                                    if (!editingListCodes.includes(editNewCode.trim())) {
                                      setEditingListCodes(prev => [...prev, editNewCode.trim()]);
                                    }
                                    setEditNewCode("");
                                  }
                                }}
                                className="h-8 text-xs"
                              />
                              <Button size="sm" variant="outline" className="h-8 shrink-0" onClick={() => {
                                if (editNewCode.trim() && !editingListCodes.includes(editNewCode.trim())) {
                                  setEditingListCodes(prev => [...prev, editNewCode.trim()]);
                                }
                                setEditNewCode("");
                              }}>
                                <Plus className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                            <div className="flex gap-2">
                              <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setEditingListId(null)}>
                                Cancelar
                              </Button>
                              <Button size="sm" className="h-7 text-xs gap-1" disabled={editingListCodes.length === 0} onClick={async () => {
                                await supabase.from("property_lists").update({
                                  title: editingListTitle.trim() || list.title,
                                  property_codes: editingListCodes,
                                }).eq("id", list.id);
                                toast.success("Lista atualizada!");
                                setEditingListId(null);
                                if (lead) fetchPropertyLists(lead.id);
                              }}>
                                <Save className="h-3 w-3" /> Salvar
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {propertyLists.length === 0 && listPropertyCodes.length === 0 && (
              <div className="text-center py-8 text-muted-foreground text-sm">
                <Home className="h-8 w-8 mx-auto mb-2 opacity-30" />
                <p>Nenhuma lista de imóveis vinculada a este lead.</p>
                <p className="text-xs mt-1">Digite códigos de imóveis acima para criar uma lista.</p>
              </div>
            )}
          </div>
        )}

        {sheetTab === "timeline" && (
          <div className="space-y-3">
            {(() => {
              // Merge audit events with completed tasks (for extra detail)
              type TimelineItem = { id: string; action: string; metadata: Record<string, any> | null; created_at: string; user_id: string | null; source: "audit" | "task" };
              
              const auditItems: TimelineItem[] = auditEvents.map((evt: any) => ({
                id: evt.id,
                action: evt.action,
                metadata: evt.metadata,
                created_at: evt.created_at,
                user_id: evt.user_id,
                source: "audit" as const,
              }));

              // Add completed/cancelled tasks that aren't already covered by TASK_COMPLETED audit events
              const auditTaskIds = new Set(
                auditEvents
                  .filter((e: any) => e.action === "TASK_COMPLETED" && e.metadata?.task_type)
                  .map((e: any) => e.metadata.task_type)
              );

              const taskItems: TimelineItem[] = leadTasks
                .filter((t: any) => t.status === "done" && !auditTaskIds.has(t.task_type))
                .map((t: any) => ({
                  id: `task-tl-${t.id}`,
                  action: "TASK_COMPLETED",
                  metadata: {
                    task_type: t.task_type,
                    points_earned: 0,
                    payload: t.payload,
                  },
                  created_at: t.completed_at ?? t.updated_at ?? t.created_at,
                  user_id: t.user_id,
                  source: "task" as const,
                }));

              const allItems = [...auditItems, ...taskItems].sort(
                (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
              );

              if (allItems.length === 0) {
                return <div className="py-6 text-center text-sm text-muted-foreground">Nenhum evento registrado ainda.</div>;
              }

              return allItems.map((evt) => {
                const performerName = evt.user_id ? eventProfileMap[evt.user_id] : null;
                const iconColor = evt.action.includes("LOST") || evt.action.includes("SLA")
                  ? "text-destructive"
                  : evt.action.includes("WON") || evt.action.includes("QUALIFIED")
                  ? "text-success"
                  : evt.action.includes("TASK")
                  ? "text-amber-500"
                  : evt.action.includes("TRANSFER") || evt.action.includes("DISTRIBUTED")
                  ? "text-blue-500"
                  : "text-primary";

                return (
                  <div key={evt.id} className="flex items-start gap-3 p-3 rounded-lg bg-muted/40 text-sm">
                    <History className={cn("h-4 w-4 shrink-0 mt-0.5", iconColor)} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium">{formatEventAction(evt.action)}</p>
                      {performerName && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          👤 Registrado por <span className="font-medium text-foreground">{performerName}</span>
                        </p>
                      )}
                      {evt.metadata && Object.keys(evt.metadata).length > 0 && (
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {formatEventDescription(evt.action, evt.metadata, eventProfileMap)}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatDistanceToNow(new Date(evt.created_at), { addSuffix: true, locale: ptBR })}
                      </p>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        )}

        {sheetTab === "notes" && (
          <div className="space-y-6">
            {/* Form data captured at intake */}
            {(() => {
              const intakeEvent = auditEvents.find((e: any) => e.action === "INTAKE_CREATED" && (e.metadata as any)?.form_fields);
              const formFields = (intakeEvent?.metadata as any)?.form_fields as Record<string, unknown> | undefined;
              if (!formFields || Object.keys(formFields).length === 0) return null;

              const FIELD_LABELS: Record<string, string> = {
                Nome_Completo: "Nome", nome_completo: "Nome", full_name: "Nome", name: "Nome", nome: "Nome",
                WhatsApp: "Telefone", whatsapp: "Telefone", phone: "Telefone", telefone: "Telefone", celular: "Telefone",
                Seu_melhor_e_mail: "E-mail", seu_melhor_email: "E-mail", email: "E-mail", Email: "E-mail",
                source: "Origem", Referral_Source: "Origem",
                campaign: "Campanha", UTM_Campaign: "Campanha", utm_campaign: "Campanha",
                URL: "Page URL", url: "Page URL", page_url: "Page URL",
                referrer: "Referrer", Referrer: "Referrer",
                property_code: "Cód. Imóvel", codigo_imovel: "Cód. Imóvel",
                property_name: "Imóvel", nome_imovel: "Imóvel",
                Qual_cidade_te_interessa_mais: "Cidade", Cidade_do_usuario: "Cidade", cidade: "Cidade", region: "Região",
                Quanto_voce_pretende_Investir: "Investimento", price_range: "Faixa de Preço",
                O_que_voce_procura: "O que procura", notes: "Observações",
                UTM_Source: "UTM Source", utm_source: "UTM Source",
                UTM_Medium: "UTM Medium", utm_medium: "UTM Medium",
                Dispositivo: "Dispositivo",
                IP_do_usuario: "IP",
                Pais_do_usuario: "País",
                Id_da_pagina: "ID Página",
              };

              // Skip internal/redundant keys
              const SKIP_KEYS = new Set(["Id_do_formulario", "UTM_Id", "utm_id"]);

              const entries = Object.entries(formFields)
                .filter(([k, v]) => v != null && v !== "" && !SKIP_KEYS.has(k))
                .map(([k, v]) => ({ key: k, label: FIELD_LABELS[k] ?? k.replace(/_/g, " "), value: String(v) }));

              if (entries.length === 0) return null;

              return (
                <div className="space-y-3 p-4 rounded-xl border bg-blue-50/50 dark:bg-blue-950/20 border-blue-200/50 dark:border-blue-800/30">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-blue-500" />
                    Dados captados pelo formulário
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-2">
                    {entries.map(({ key, label, value }) => (
                      <div key={key} className={cn("min-w-0", value.length > 60 && "col-span-2")}>
                        <p className="text-[11px] text-muted-foreground">{label}</p>
                        <p className="text-sm break-all">{value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* WhatsApp conversation */}
            {loadingMessages ? (
              <div className="flex justify-center py-3">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
              </div>
            ) : whatsappMessages.length > 0 ? (
              <div className="space-y-2 p-4 rounded-xl border bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <MessageCircle className="h-3.5 w-3.5 text-primary" />
                  Conversa WhatsApp ({whatsappMessages.length})
                </p>
                <div className="space-y-2 max-h-72 overflow-y-auto rounded-lg border bg-card p-3">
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
            ) : lead.first_message ? (
              <div className="space-y-2 p-4 rounded-xl border bg-muted/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <MessageCircle className="h-3.5 w-3.5 text-primary" />
                  Mensagem recebida do lead
                </p>
                <p className="text-sm whitespace-pre-wrap break-words bg-card rounded-lg p-3 border">{lead.first_message}</p>
              </div>
            ) : null}

            {/* AI Analysis - show only the LAST analysis block */}
            {(lead.notes || (lead.lead_tags && lead.lead_tags.length > 0)) && (
              <div className="space-y-3 p-4 rounded-xl border bg-amber-50/50 dark:bg-amber-950/20 border-amber-200/50 dark:border-amber-800/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Análise da IA
                </p>
                {lead.lead_tags && lead.lead_tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {lead.lead_tags.map((tag, i) => (
                      <Badge key={i} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
                {lead.notes && (() => {
                  const notes = lead.notes!;
                  const aiBlocks = notes.match(/🤖 Análise IA:[\s\S]*?(?=🤖 Análise IA:|$)/g);
                  const lastAiBlock = aiBlocks ? aiBlocks[aiBlocks.length - 1].trim() : null;
                  const nonAiContent = notes.replace(/🤖 Análise IA:[\s\S]*/g, "").trim();
                  const displayNotes = [nonAiContent, lastAiBlock].filter(Boolean).join("\n\n");
                  return displayNotes ? <p className="text-sm whitespace-pre-wrap break-words">{displayNotes}</p> : null;
                })()}
              </div>
            )}

            {/* AI Property Suggestions */}
            {lead.ai_suggested_properties && (lead.ai_suggested_properties as any[]).length > 0 && (
              <div className="space-y-3 p-4 rounded-xl border bg-emerald-50/50 dark:bg-emerald-950/20 border-emerald-200/50 dark:border-emerald-800/30">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Home className="h-3.5 w-3.5 text-emerald-500" />
                  Sugestões de Imóveis ({(lead.ai_suggested_properties as any[]).length})
                </p>
                <div className="space-y-2">
                  {(lead.ai_suggested_properties as any[]).map((prop: any, idx: number) => (
                    <PropertyPopover key={idx} propertyCode={prop.imoview_code}>
                      <div className="flex items-center gap-3 p-2.5 rounded-lg bg-card border hover:border-primary/30 hover:shadow-sm transition-all cursor-pointer">
                        <div className="w-8 h-8 rounded-full bg-emerald-500/10 flex items-center justify-center shrink-0">
                          <Home className="h-4 w-4 text-emerald-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-primary">{prop.imoview_code}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {[
                              prop.property_type,
                              prop.bedrooms ? `${prop.bedrooms} quartos` : null,
                              prop.area ? `${prop.area}m²` : null,
                            ].filter(Boolean).join(" · ")}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          {prop.price ? (
                            <p className="text-sm font-semibold text-foreground">
                              {new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(prop.price)}
                            </p>
                          ) : (
                            <p className="text-xs text-muted-foreground">Consulte</p>
                          )}
                          <p className="text-[10px] text-muted-foreground truncate max-w-[120px]">
                            {[prop.neighborhood, prop.city].filter(Boolean).join(", ")}
                          </p>
                        </div>
                      </div>
                    </PropertyPopover>
                  ))}
                </div>
              </div>
            )}

            {/* Linked Property Lists */}
            {propertyLists.length > 0 && (
              <div className="space-y-3 p-4 rounded-xl border bg-primary/5 border-primary/20">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide flex items-center gap-1.5">
                  <Link2 className="h-3.5 w-3.5 text-primary" />
                  Listas de Imóveis Indicados ({propertyLists.length})
                </p>
                <div className="space-y-2">
                  {propertyLists.map((list) => (
                    <div key={list.id} className="flex items-center gap-3 p-2.5 rounded-lg bg-card border hover:border-primary/30 hover:shadow-sm transition-all">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold">{list.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {list.property_codes.length} imóvel(is) · {formatDistanceToNow(new Date(list.created_at), { addSuffix: true, locale: ptBR })}
                        </p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {list.property_codes.slice(0, 5).map((code) => (
                            <Badge key={code} variant="secondary" className="text-[10px] py-0">{code}</Badge>
                          ))}
                          {list.property_codes.length > 5 && (
                            <Badge variant="outline" className="text-[10px] py-0">+{list.property_codes.length - 5}</Badge>
                          )}
                        </div>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="shrink-0"
                        onClick={() => window.open(`/lista/${list.slug}`, "_blank")}
                      >
                        <ExternalLink className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Qualification form */}
            <div className="space-y-4">
              <div className="flex items-center gap-2 mb-3">
                <CheckSquare className="h-5 w-5 text-primary" />
                <h4 className="font-semibold">Qualificação</h4>
              </div>
              {!isAdmin && (
                <div>
                  <Label>Status</Label>
                  <Select value={qualification.status} onValueChange={v => setQualification(q => ({ ...q, status: v }))}>
                    <SelectTrigger className="mt-1 w-full"><SelectValue placeholder="Selecione o status" /></SelectTrigger>
                    <SelectContent>
                      {Object.entries(statusLabels).map(([key, label]) => (<SelectItem key={key} value={key}>{label}</SelectItem>))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><Label>Faixa de preço</Label><Input className="mt-1" placeholder="ex: 300k–500k" value={qualification.price_range} onChange={e => setQualification(q => ({ ...q, price_range: e.target.value }))} /></div>
                <div><Label>Região</Label><Input className="mt-1" placeholder="ex: Zona Sul" value={qualification.region} onChange={e => setQualification(q => ({ ...q, region: e.target.value }))} /></div>
              </div>
              <div><Label>Objeção</Label><Input className="mt-1" placeholder="ex: Preço alto" value={qualification.objection} onChange={e => setQualification(q => ({ ...q, objection: e.target.value }))} /></div>
              <div><Label>Notas</Label><Textarea className="mt-1" rows={3} placeholder="Observações..." value={qualification.notes} onChange={e => setQualification(q => ({ ...q, notes: e.target.value }))} /></div>
              <Button className="w-full gap-2" onClick={handleSaveQualification} disabled={savingQualification}>
                {savingQualification ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar qualificação
              </Button>
            </div>
          </div>
        )}

        {sheetTab === "tasks" && (
          <div className="space-y-6">
            {/* Completed tasks */}
            {leadTasks.filter((t: any) => t.status === "done").length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <CheckCircle className="h-3.5 w-3.5 text-success" /> Histórico concluído
                </p>
                <div className="space-y-2">
                  {leadTasks.filter((t: any) => t.status === "done")
                    .sort((a: any, b: any) => new Date(a.completed_at ?? "").getTime() - new Date(b.completed_at ?? "").getTime())
                    .map((task: any) => {
                      const payload = task.payload as Record<string, any> | null;
                      const isEditing = editingTaskId === task.id;
                      return (
                      <div key={task.id} className="rounded-lg border border-success/20 bg-success/5 p-3">
                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-3.5 w-3.5 text-success shrink-0 mt-0.5" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-medium text-success">{taskLabels[task.task_type] ?? task.task_type}</span>
                              <Badge variant="outline" className="text-[10px] shrink-0">{task.required_day_offset === 0 ? "D0" : `D+${task.required_day_offset}`}</Badge>
                              <button
                                onClick={() => setEditingTaskId(isEditing ? null : task.id)}
                                className="text-muted-foreground hover:text-primary transition-colors p-1 rounded"
                                title="Editar tarefa"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              {task.completed_at && (
                                <span className="ml-auto text-[10px] text-muted-foreground shrink-0">
                                  {new Date(task.completed_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}
                                </span>
                              )}
                            </div>
                            {isEditing ? (
                              <div className="mt-2 border-t border-primary/20 pt-2">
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
                              <div className="mt-1.5 space-y-0.5">
                                {Object.entries(payload).filter(([, v]) => v).map(([k, v]) => (
                                  <div key={k} className="flex gap-1.5 text-xs">
                                    <span className="text-muted-foreground shrink-0">{payloadLabels[k] ?? k}:</span>
                                    <span className="text-foreground font-medium break-words">{formatPayloadValue(k, v)}</span>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    );})}
                </div>
              </div>
            )}

            {/* Pending tasks */}
            {leadTasks.filter((t: any) => t.status === "pending").length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-warning" /> Pendentes
                </p>
                <div className="space-y-2">
                  {leadTasks.filter((t: any) => t.status === "pending").map((task: any) => {
                    const isActive = activeTaskForm === task.task_type;
                    return (
                      <div key={task.id} className={cn("rounded-lg border text-sm transition-all overflow-hidden",
                        isActive ? "bg-primary/5 border-primary/30" : "bg-card border-border hover:border-primary/30")}>
                        <div className="p-3 space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className="w-4 h-4 rounded-full border-2 border-muted-foreground shrink-0" />
                            <span className="font-medium flex-1">{taskLabels[task.task_type] ?? task.task_type.replace(/_/g, " ")}</span>
                            <Badge variant="outline" className="text-[10px] shrink-0">{task.required_day_offset === 0 ? "D0" : `D+${task.required_day_offset}`}</Badge>
                          </div>
                          <Button size="sm" variant={isActive ? "ghost" : "outline"}
                            className={cn("h-8 text-xs w-full", isActive && "text-destructive")}
                            onClick={() => setActiveTaskForm(isActive ? null : task.task_type)}>
                            {isActive ? "Cancelar" : "Registrar tarefa"}
                          </Button>
                        </div>
                        {isActive && (
                          <div className="border-t px-3 pb-3">
                            <TaskForm taskType={task.task_type as any} onSubmit={async (p) => { await handleLeadTaskSubmit(task.id, p); }} onCancel={() => setActiveTaskForm(null)} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {leadTasks.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <ClipboardList className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm">Nenhuma tarefa registrada.</p>
              </div>
            )}

            {/* Add task */}
            <div className="border-t pt-4">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3 flex items-center gap-1.5">
                <Plus className="h-3.5 w-3.5" /> Adicionar tarefa
              </p>
              {activeTaskForm && !leadTasks.find((t: any) => t.task_type === activeTaskForm && t.status === "pending") ? (
                <div className="rounded-lg border bg-card p-3">
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-sm font-medium">{taskLabels[activeTaskForm] ?? activeTaskForm}</span>
                    <Button size="sm" variant="ghost" className="h-7 text-xs text-destructive" onClick={() => setActiveTaskForm(null)}>Cancelar</Button>
                  </div>
                  <TaskForm taskType={activeTaskForm as any} onSubmit={async (p) => { await handleAddAndComplete(activeTaskForm, p); }} onCancel={() => setActiveTaskForm(null)} />
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {ALL_TASK_TYPES.map(tt => (
                    <Button key={tt} size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => setActiveTaskForm(tt)}>
                      <Plus className="h-3 w-3" /> {taskLabels[tt] ?? tt}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        </div>{/* end scrollable body */}
      </SheetContent>
    </Sheet>
    <FinalizeAttendanceDialog
      open={finalizeOpen}
      lead={lead}
      onClose={() => setFinalizeOpen(false)}
      onDone={() => { setFinalizeOpen(false); onRefresh(); onClose(); }}
      onPickLost={() => { setFinalizeOpen(false); if (lead && onMoveToStage) onMoveToStage(lead, "perdido"); }}
    />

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
