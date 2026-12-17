import React, { useState, useEffect, useMemo } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLeads, useLeadTasksBulk, useTransferLead } from "@/hooks/useLeads";
import { useAgents } from "@/hooks/useAgents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Search, Filter, Phone, Mail, Building, Clock, CheckCircle, Plus,
  Loader2, ClipboardList, List, LayoutGrid, AlertTriangle,
  UserPlus, GripVertical, Trash2, SlidersHorizontal, CalendarDays, X,
  MessageCircle,
} from "lucide-react";
import { TaskCompleteModal } from "@/components/dashboard/TaskCompleteModal";
import type { PendingTask } from "@/components/dashboard/TaskCompleteModal";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDistanceToNow, format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import { MarketingRequestModal } from "@/components/marketing/MarketingRequestModal";
import { PropertyPopover } from "@/components/dashboard/PropertyPopover";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { LeadStageModal } from "@/components/leads/LeadStageModal";
import { LeadDetailSheet } from "@/components/leads/LeadDetailSheet";
import {
  KANBAN_COLUMNS, statusLabels, sourceLabels, maskPhone, maskEmail, taskLabels, resolveLeadOrigin, isLidPhone,
} from "@/components/leads/LeadConstants";
import { Checkbox } from "@/components/ui/checkbox";

const ITEMS_PER_PAGE = 25;

function buildPhoneSearchVariants(value: string | null | undefined) {
  const digits = (value ?? "").replace(/\D/g, "");
  if (!digits) return [];

  const variants = new Set<string>([digits]);
  const withoutCountry = digits.startsWith("55") ? digits.slice(2) : digits;
  variants.add(withoutCountry);
  variants.add(`55${withoutCountry}`);

  // BR mobile numbers may appear with or without the 9th digit after DDD.
  if (withoutCountry.length === 11) {
    const withoutNinthDigit = `${withoutCountry.slice(0, 2)}${withoutCountry.slice(3)}`;
    variants.add(withoutNinthDigit);
    variants.add(`55${withoutNinthDigit}`);
  }
  if (withoutCountry.length === 10) {
    const withNinthDigit = `${withoutCountry.slice(0, 2)}9${withoutCountry.slice(2)}`;
    variants.add(withNinthDigit);
    variants.add(`55${withNinthDigit}`);
  }

  if (withoutCountry.length >= 8) variants.add(withoutCountry.slice(-8));
  if (withoutCountry.length >= 9) variants.add(withoutCountry.slice(-9));

  return [...variants].filter((variant) => variant.length >= 4);
}

export default function LeadVault() {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();
  const { data: leads = [], isLoading: loading, refetch: refetchLeads } = useLeads();
  const { data: agents = [] } = useAgents();
  const transferLead = useTransferLead();

  const leadIds = leads.map(l => l.id);
  const { data: tasksByLead = {} } = useLeadTasksBulk(leadIds);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [deptFilter, setDeptFilter] = useState("all");
  const [agentFilter, setAgentFilter] = useState<string>("all"); // "all" | "unassigned" | agent_id
  const [viewMode, setViewMode] = useState<"list" | "kanban">("list");
  const [currentPage, setCurrentPage] = useState(1);
  // Advanced filters
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [taskFilter, setTaskFilter] = useState<string[]>([]);
  const [taskFilterMode, setTaskFilterMode] = useState<"done" | "pending">("done");
  const [monthFilter, setMonthFilter] = useState("");
  const [dayFilter, setDayFilter] = useState("");

  // Modals
  const [selectedLead, setSelectedLead] = useState<typeof leads[0] | null>(null);
  const [newLeadOpen, setNewLeadOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [marketingModalOpen, setMarketingModalOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [leadToDelete, setLeadToDelete] = useState<typeof leads[0] | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [phoneFillLead, setPhoneFillLead] = useState<typeof leads[0] | null>(null);
  const [phoneFillInput, setPhoneFillInput] = useState("");
  const [phoneFillSaving, setPhoneFillSaving] = useState(false);

  // Task complete modal (kanban quick action)
  const [kanbanActiveTask, setKanbanActiveTask] = useState<PendingTask | null>(null);

  // Stage modal (drag-and-drop)
  const [stageModal, setStageModal] = useState<{ open: boolean; lead: typeof leads[0] | null; targetStatus: string }>({ open: false, lead: null, targetStatus: "" });

  // Property tx map for dept filter
  const [propertyTxMap, setPropertyTxMap] = useState<Record<string, string>>({});

  // New lead form
  const [newLead, setNewLead] = useState({ name: "", phone: "", email: "", property_code: "", source: "", campaign: "" });
  const [newLeadAssignMode, setNewLeadAssignMode] = useState<"auto" | "manual">("auto");
  const [newLeadAssignTo, setNewLeadAssignTo] = useState("");

  useEffect(() => {
    if (user) fetchPropertyTxMap();
  }, [user]);

  async function fetchPropertyTxMap() {
    const { data } = await supabase.from("imoview_properties").select("imoview_code, transaction_type").eq("status", "active");
    const map: Record<string, string> = {};
    (data ?? []).forEach((p: any) => { map[p.imoview_code] = p.transaction_type; });
    setPropertyTxMap(map);
  }

  async function handleTransfer() {
    if (!selectedLead || !selectedAgentId) return;
    setTransferring(true);
    try {
      const agent = agents.find(a => a.id === selectedAgentId);
      await transferLead.mutateAsync({
        leadId: selectedLead.id,
        agentId: selectedAgentId,
        agentName: agent?.name ?? "",
      });
      setTransferOpen(false);
      setSelectedAgentId("");
      setSelectedLead(null);
    } catch {
      // error toast already handled by useTransferLead hook
    } finally {
      setTransferring(false);
    }
  }

  async function handleDeleteLead() {
    const target = leadToDelete;
    if (!target) return;
    setDeleting(true);
    try {
      await supabase.from("lead_tasks").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("lead_id", target.id).eq("status", "pending");
      await supabase.from("lead_assignments").update({ active: false }).eq("lead_id", target.id).eq("active", true);
      const { error } = await supabase.from("leads").delete().eq("id", target.id);
      if (error) throw error;
      await supabase.from("audit_events").insert({
        user_id: user!.id, lead_id: target.id, action: "LEAD_DELETED",
        metadata: { lead_name: target.name, lead_phone: target.phone },
      });
      toast.success("Lead excluído com sucesso.");
      setDeleteOpen(false);
      setLeadToDelete(null);
      setSelectedLead(null);
      queryClient.invalidateQueries({ queryKey: ["leads"] });
    } catch (err: any) {
      toast.error("Erro ao excluir: " + err.message);
    } finally {
      setDeleting(false);
    }
  }

  const isLidLead = (lead: typeof leads[0]) => !lead.phone || isLidPhone(lead.phone);

  async function handlePhoneFill() {
    if (!phoneFillLead || !phoneFillInput.trim()) return;
    setPhoneFillSaving(true);
    try {
      const cleanPhone = phoneFillInput.replace(/\D/g, "");
      if (cleanPhone.length < 10) { toast.error("Número inválido. Insira pelo menos 10 dígitos."); setPhoneFillSaving(false); return; }
      const { error: updateError } = await supabase.from("leads").update({ phone: cleanPhone, updated_at: new Date().toISOString() }).eq("id", phoneFillLead.id);
      if (updateError) throw updateError;
      const { data: distResult, error: distError } = await supabase.rpc("auto_distribute_lead", { p_lead_id: phoneFillLead.id });
      if (distError) { toast.warning("Telefone salvo, mas distribuição falhou."); }
      else {
        const dist = distResult as any;
        if (dist?.success) toast.success(`Lead "${phoneFillLead.name}" distribuído com sucesso!`);
        else toast.warning(`Telefone salvo. ${dist?.message || "Sem corretor disponível."}`);
      }
      if (phoneFillLead.whatsapp_remote_jid) {
        await supabase.from("whatsapp_conversations").update({ phone: cleanPhone }).eq("remote_jid", phoneFillLead.whatsapp_remote_jid);
      }
      setPhoneFillLead(null);
      setPhoneFillInput("");
      queryClient.invalidateQueries({ queryKey: ["leads"] });
    } catch (err: any) { toast.error("Erro: " + (err.message || "desconhecido")); }
    finally { setPhoneFillSaving(false); }
  }
  function openWhatsApp(phone: string | null, e: React.MouseEvent) {
    e.stopPropagation();
    if (!phone) { toast.error("Lead sem telefone cadastrado"); return; }
    const clean = phone.replace(/\D/g, "");
    const num = clean.startsWith("55") ? clean : `55${clean}`;
    window.open(`https://wa.me/${num}`, "_blank");
  }

  function handleRegisterFirstMessage(lead: typeof leads[0], e: React.MouseEvent) {
    e.stopPropagation();
    const tasks = tasksByLead[lead.id] ?? [];
    const firstMsgTask = tasks.find((t: any) => t.task_type === "FIRST_MESSAGE_SENT" && t.status === "pending");
    if (!firstMsgTask) {
      const alreadyDone = tasks.some((t: any) => t.task_type === "FIRST_MESSAGE_SENT" && t.status === "done");
      if (alreadyDone) { toast.info("1ª mensagem já registrada para este lead"); return; }
      toast.error("Nenhuma tarefa de 1ª mensagem encontrada"); return;
    }
    setKanbanActiveTask({ id: firstMsgTask.id, task_type: firstMsgTask.task_type, required_day_offset: firstMsgTask.required_day_offset, lead_id: lead.id });
  }

  async function handleKanbanTaskComplete(taskId: string, payload: Record<string, any>) {
    try {
      const { error } = await supabase.from("lead_tasks").update({
        status: "done", completed_at: new Date().toISOString(), payload, updated_at: new Date().toISOString(),
      }).eq("id", taskId);
      if (error) throw error;

      // Update first_contact_at on lead
      const task = kanbanActiveTask;
      if (task && task.task_type === "FIRST_MESSAGE_SENT") {
        await supabase.from("leads").update({
          first_contact_at: new Date().toISOString(), status: "em_atendimento", updated_at: new Date().toISOString(),
        }).eq("id", task.lead_id);
      }

      toast.success("Tarefa concluída! +10 pts 🎉");
      setKanbanActiveTask(null);
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      queryClient.invalidateQueries({ queryKey: ["lead-tasks-bulk"] });
    } catch (err: any) {
      toast.error("Erro ao concluir tarefa: " + err.message);
    }
  }


  async function handleCreateLead() {
    if (!newLead.name || !newLead.phone || !newLead.source) {
      toast.error("Preencha os campos obrigatórios: nome, telefone e origem.");
      return;
    }
    if (isAdmin && newLeadAssignMode === "manual" && !newLeadAssignTo) {
      toast.error("Selecione o corretor para atribuição manual.");
      return;
    }
    try {
      // Corretor: assign to self with status em_atendimento
      if (!isAdmin) {
        const { data: created, error } = await supabase.from("leads").insert({
          name: newLead.name, phone: newLead.phone, email: newLead.email,
          source: newLead.source, campaign: newLead.campaign || null,
          property_code: newLead.property_code || null,
          assigned_to: user!.id, status: "em_atendimento",
          first_contact_at: new Date().toISOString(),
        }).select("id").single();
        if (error) throw error;
        if (created) {
          await supabase.from("audit_events").insert({
            lead_id: created.id, user_id: user!.id, action: "LEAD_CREATED_BY_AGENT",
            metadata: { lead_name: newLead.name },
          });
        }
        toast.success(`Lead ${newLead.name} criado e atribuído a você! 🎉`);
      } else {
        // Admin flow (existing)
        const assignTo = newLeadAssignMode === "manual" ? newLeadAssignTo : null;
        const { data: created, error } = await supabase.from("leads").insert({
          name: newLead.name, phone: newLead.phone, email: newLead.email,
          source: newLead.source, campaign: newLead.campaign || null,
          property_code: newLead.property_code || null, assigned_to: assignTo,
        }).select("id").single();
        if (error) throw error;

        if (newLeadAssignMode === "auto" && created) {
          const { data: distResult } = await supabase.rpc("auto_distribute_lead", { p_lead_id: created.id });
          if (distResult && !(distResult as any).success) {
            toast.warning(`Lead criado, mas não distribuído: ${(distResult as any).message || "sem corretores disponíveis"}`);
          } else {
            toast.success(`Lead ${newLead.name} criado e distribuído automaticamente!`);
          }
        } else {
          if (created && assignTo) {
            const agent = agents.find(a => a.id === assignTo);
            await supabase.from("audit_events").insert({
              lead_id: created.id, user_id: user!.id, action: "LEAD_MANUAL_ASSIGNED",
              metadata: { to_user: assignTo, to_name: agent?.name ?? "" },
            });
          }
          toast.success(`Lead ${newLead.name} criado e atribuído!`);
        }
      }

      setNewLeadOpen(false);
      setNewLead({ name: "", phone: "", email: "", property_code: "", source: "", campaign: "" });
      setNewLeadAssignMode("auto");
      setNewLeadAssignTo("");
      refetchLeads();
    } catch (err: any) {
      toast.error("Erro ao criar lead: " + err.message);
    }
  }

  function handleKanbanMove(leadId: string, _from: string, targetStatus: string) {
    const lead = leads.find(l => l.id === leadId);
    if (!lead || lead.status === targetStatus) return;
    setStageModal({ open: true, lead, targetStatus });
  }

  function handleStageConfirm() {
    setStageModal({ open: false, lead: null, targetStatus: "" });
    refetchLeads();
  }

  const agentById = useMemo(() => {
    const m = new Map<string, { id: string; name: string }>();
    (agents ?? []).forEach((a: any) => m.set(a.id, a));
    return m;
  }, [agents]);

  // Filters
  const filteredLeads = useMemo(() => leads.filter(lead => {
    if (statusFilter !== "all" && lead.status !== statusFilter) return false;
    if (sourceFilter !== "all" && resolveLeadOrigin(lead) !== sourceFilter) return false;
    if (agentFilter !== "all") {
      if (agentFilter === "unassigned") {
        if (lead.assigned_to) return false;
      } else if (lead.assigned_to !== agentFilter) {
        return false;
      }
    }
    if (searchQuery) {
      const q = searchQuery.trim().toLowerCase();
      const qDigits = q.replace(/\D/g, "");
      const queryPhoneVariants = buildPhoneSearchVariants(qDigits);
      const leadPhoneVariants = [
        ...buildPhoneSearchVariants(lead.phone),
        ...buildPhoneSearchVariants(lead.whatsapp_remote_jid),
      ];
      const phoneMatch = qDigits.length >= 4 && queryPhoneVariants.some((queryVariant) =>
        leadPhoneVariants.some((leadVariant) =>
          leadVariant.includes(queryVariant) || queryVariant.includes(leadVariant)
        )
      );
      const agentName = lead.assigned_to
        ? (agentById.get(lead.assigned_to)?.name ?? "").toLowerCase()
        : "";
      const textMatch =
        lead.name.toLowerCase().includes(q) ||
        (lead.email ?? "").toLowerCase().includes(q) ||
        (agentName && agentName.includes(q));
      if (!textMatch && !phoneMatch) return false;
    }
    if (deptFilter !== "all") {
      const txType = lead.property_code ? propertyTxMap[lead.property_code] : null;
      if (deptFilter === "aluguel" && txType !== "Aluguel") return false;
      if (deptFilter === "vendas" && txType === "Aluguel") return false;
    }
    // Month filter (YYYY-MM)
    if (monthFilter) {
      const leadMonth = format(new Date(lead.created_at), "yyyy-MM");
      if (leadMonth !== monthFilter) return false;
    }
    // Day filter (YYYY-MM-DD)
    if (dayFilter) {
      const leadDay = format(new Date(lead.created_at), "yyyy-MM-dd");
      if (leadDay !== dayFilter) return false;
    }
    // Task filter: filter leads that have specific tasks done/pending
    if (taskFilter.length > 0) {
      const tasks = tasksByLead[lead.id] ?? [];
      const hasMatchingTask = taskFilter.every(tf =>
        tasks.some((t: any) => t.task_type === tf && t.status === taskFilterMode)
      );
      if (!hasMatchingTask) return false;
    }
    return true;
  }), [leads, statusFilter, sourceFilter, agentFilter, searchQuery, deptFilter, propertyTxMap, monthFilter, dayFilter, taskFilter, taskFilterMode, tasksByLead, agentById]);

  const totalPages = Math.ceil(filteredLeads.length / ITEMS_PER_PAGE);
  const paginatedLeads = filteredLeads.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);
  const resetPage = () => setCurrentPage(1);

  function getLeadTaskProgress(leadId: string) {
    const tasks = tasksByLead[leadId] ?? [];
    const done = tasks.filter((t: any) => t.status === "done").length;
    const total = tasks.length;
    return { done, total, pct: total > 0 ? Math.round((done / total) * 100) : 0 };
  }

  const d0Tasks = ["FIRST_MESSAGE_SENT", "FOLLOWUP_SCHEDULED"];
  const d1Tasks = ["OBJECTION_LOGGED", "FOLLOWUP_DONE"];

  return (
    <AppLayout>
      <PageHeader
        title="Oportunidades"
        description="Gerencie todos os leads capturados"
        action={<Button className="gap-2" onClick={() => setNewLeadOpen(true)}><Plus className="h-4 w-4" />Novo Lead</Button>}
      />

      {/* Filters — mobile-optimized */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-2 sm:gap-4 mb-4 sm:mb-6">
        <div className="relative w-full sm:flex-1 sm:min-w-[250px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder={isAdmin ? "Buscar nome, email, telefone ou corretor..." : "Buscar nome, email ou telefone..."} value={searchQuery} onChange={e => { setSearchQuery(e.target.value); resetPage(); }} className="pl-10 h-11 sm:h-10" />
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:gap-4">
          <Select value={statusFilter} onValueChange={v => { setStatusFilter(v); resetPage(); }}>
            <SelectTrigger className="w-full sm:w-[180px] h-11 sm:h-10"><Filter className="h-4 w-4 mr-2" /><SelectValue placeholder="Status" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os status</SelectItem>
              {Object.entries(statusLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={sourceFilter} onValueChange={v => { setSourceFilter(v); resetPage(); }}>
            <SelectTrigger className="w-full sm:w-[180px] h-11 sm:h-10"><SelectValue placeholder="Origem" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as origens</SelectItem>
              {Object.entries(sourceLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
            </SelectContent>
          </Select>
          {isAdmin && (
            <Select value={agentFilter} onValueChange={v => { setAgentFilter(v); resetPage(); }}>
              <SelectTrigger className="w-full sm:w-[200px] h-11 sm:h-10 col-span-2 sm:col-span-1">
                <UserPlus className="h-4 w-4 mr-2 shrink-0" />
                <SelectValue placeholder="Corretor" />
              </SelectTrigger>
              <SelectContent className="max-h-[320px]">
                <SelectItem value="all">Todos os corretores</SelectItem>
                <SelectItem value="unassigned">Sem corretor (pool)</SelectItem>
                {[...agents].sort((a: any, b: any) => a.name.localeCompare(b.name)).map((a: any) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
          <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1 shrink-0">
            {[{ value: "all", label: "Todos" }, { value: "vendas", label: "Vendas" }, { value: "aluguel", label: "Aluguel" }].map(opt => (
              <Button key={opt.value} variant={deptFilter === opt.value ? "default" : "ghost"} size="sm" className="h-8 px-3 text-xs" onClick={() => { setDeptFilter(opt.value); resetPage(); }}>{opt.label}</Button>
            ))}
          </div>
          <div className="flex items-center gap-1 rounded-lg border bg-muted/30 p-1 shrink-0">
            <Button variant={viewMode === "list" ? "default" : "ghost"} size="sm" className="h-8 px-2 sm:px-3 gap-1 text-xs" onClick={() => setViewMode("list")}><List className="h-3.5 w-3.5" />Lista</Button>
            <Button variant={viewMode === "kanban" ? "default" : "ghost"} size="sm" className="h-8 px-2 sm:px-3 gap-1 text-xs" onClick={() => setViewMode("kanban")}><LayoutGrid className="h-3.5 w-3.5" />Kanban</Button>
          </div>
          <Button
            variant={showAdvanced ? "default" : "outline"}
            size="sm"
            className="h-9 gap-1.5 shrink-0"
            onClick={() => setShowAdvanced(!showAdvanced)}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span className="hidden sm:inline">Avançado</span>
            {(taskFilter.length > 0 || monthFilter || dayFilter) && (
              <Badge variant="secondary" className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-[10px]">
                {(taskFilter.length > 0 ? 1 : 0) + (monthFilter ? 1 : 0) + (dayFilter ? 1 : 0)}
              </Badge>
            )}
          </Button>
        </div>
      </div>

      {/* Advanced Filters Panel */}
      {showAdvanced && (
        <div className="mb-6 rounded-xl border bg-card p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold flex items-center gap-2">
              <SlidersHorizontal className="h-4 w-4 text-primary" />
              Filtros Avançados
            </h4>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => {
                setTaskFilter([]);
                setTaskFilterMode("done");
                setMonthFilter("");
                setDayFilter("");
                resetPage();
              }}
            >
              Limpar filtros
              <X className="h-3 w-3 ml-1" />
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Task Filter */}
            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground">Tarefas</Label>
              <div className="flex items-center gap-2 mb-2">
                <Button
                  variant={taskFilterMode === "done" ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs px-2"
                  onClick={() => { setTaskFilterMode("done"); resetPage(); }}
                >
                  <CheckCircle className="h-3 w-3 mr-1" />Concluídas
                </Button>
                <Button
                  variant={taskFilterMode === "pending" ? "default" : "outline"}
                  size="sm"
                  className="h-7 text-xs px-2"
                  onClick={() => { setTaskFilterMode("pending"); resetPage(); }}
                >
                  <Clock className="h-3 w-3 mr-1" />Pendentes
                </Button>
              </div>
              <div className="space-y-1.5 max-h-[160px] overflow-y-auto">
                {Object.entries(taskLabels).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-xs cursor-pointer hover:bg-muted/50 rounded px-1.5 py-1">
                    <Checkbox
                      checked={taskFilter.includes(key)}
                      onCheckedChange={(checked) => {
                        if (checked) {
                          setTaskFilter(prev => [...prev, key]);
                        } else {
                          setTaskFilter(prev => prev.filter(t => t !== key));
                        }
                        resetPage();
                      }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            {/* Month Filter */}
            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground">Mês</Label>
              <Input
                type="month"
                value={monthFilter}
                onChange={e => { setMonthFilter(e.target.value); setDayFilter(""); resetPage(); }}
                className="h-9"
              />
              {monthFilter && (
                <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2 text-muted-foreground" onClick={() => { setMonthFilter(""); resetPage(); }}>
                  <X className="h-3 w-3 mr-1" /> Limpar mês
                </Button>
              )}
            </div>

            {/* Day Filter */}
            <div className="space-y-2">
              <Label className="text-xs font-medium text-muted-foreground">Dia Específico</Label>
              <Input
                type="date"
                value={dayFilter}
                onChange={e => { setDayFilter(e.target.value); setMonthFilter(""); resetPage(); }}
                className="h-9"
              />
              {dayFilter && (
                <Button variant="ghost" size="sm" className="h-6 text-[10px] px-2 text-muted-foreground" onClick={() => { setDayFilter(""); resetPage(); }}>
                  <X className="h-3 w-3 mr-1" /> Limpar dia
                </Button>
              )}
            </div>
          </div>

          {/* Active filter badges */}
          {(taskFilter.length > 0 || monthFilter || dayFilter) && (
            <div className="flex flex-wrap gap-1.5 pt-2 border-t">
              {taskFilter.map(tf => (
                <Badge key={tf} variant="secondary" className="text-[10px] gap-1 pr-1">
                  {taskFilterMode === "done" ? "✓" : "⏳"} {taskLabels[tf] ?? tf}
                  <button className="ml-0.5 hover:bg-muted rounded-full p-0.5" onClick={() => { setTaskFilter(prev => prev.filter(t => t !== tf)); resetPage(); }}>
                    <X className="h-2.5 w-2.5" />
                  </button>
                </Badge>
              ))}
              {monthFilter && (
                <Badge variant="secondary" className="text-[10px] gap-1 pr-1">
                  <CalendarDays className="h-3 w-3" /> {format(new Date(monthFilter + "-01"), "MMMM yyyy", { locale: ptBR })}
                  <button className="ml-0.5 hover:bg-muted rounded-full p-0.5" onClick={() => { setMonthFilter(""); resetPage(); }}>
                    <X className="h-2.5 w-2.5" />
                  </button>
                </Badge>
              )}
              {dayFilter && (
                <Badge variant="secondary" className="text-[10px] gap-1 pr-1">
                  <CalendarDays className="h-3 w-3" /> {format(new Date(dayFilter + "T12:00"), "dd/MM/yyyy")}
                  <button className="ml-0.5 hover:bg-muted rounded-full p-0.5" onClick={() => { setDayFilter(""); resetPage(); }}>
                    <X className="h-2.5 w-2.5" />
                  </button>
                </Badge>
              )}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="p-12 text-center"><Loader2 className="h-8 w-8 animate-spin mx-auto text-primary mb-3" /><p className="text-muted-foreground">Carregando leads...</p></div>
      ) : viewMode === "list" ? (
        <>
          {/* Mobile card list */}
          <div className="sm:hidden space-y-2">
            {paginatedLeads.length === 0 ? (
              <div className="p-12 text-center">
                <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center"><Search className="h-8 w-8 text-muted-foreground" /></div>
                <h3 className="font-semibold mb-2">Nenhum lead encontrado</h3>
                <p className="text-sm text-muted-foreground">Tente ajustar os filtros.</p>
              </div>
            ) : (
              <>
                {(() => {
                  let lastDateKey = "";
                  return paginatedLeads.map(lead => {
                    const dateObj = new Date(lead.created_at);
                    const dateKey = format(dateObj, "yyyy-MM-dd");
                    const showDateHeader = dateKey !== lastDateKey;
                    if (showDateHeader) lastDateKey = dateKey;
                    const dateLabel = isToday(dateObj) ? "Hoje" : isYesterday(dateObj) ? "Ontem" : format(dateObj, "dd/MM/yyyy");
                    const prog = getLeadTaskProgress(lead.id);
                    const canSee = isAdmin || lead.assigned_to === user?.id;
                    const agent = agents.find((a: any) => a.id === lead.assigned_to);
                    return (
                      <React.Fragment key={lead.id}>
                        {showDateHeader && (
                          <div className="flex items-center gap-2 pt-3 pb-1">
                            <span className="text-xs font-semibold text-foreground">{dateLabel}</span>
                            <div className="flex-1 h-px bg-border" />
                          </div>
                        )}
                        <div
                          className={cn("rounded-xl border p-3.5 active:bg-muted/50 transition-colors cursor-pointer", isLidLead(lead) ? "bg-destructive/5 border-destructive/30" : "bg-card")}
                          onClick={() => setSelectedLead(lead)}
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary text-xs font-semibold shrink-0">
                              {lead.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-sm truncate">{lead.name}</span>
                                <Badge variant={lead.status === "qualificado" ? "default" : lead.status === "perdido" ? "destructive" : "secondary"} className="text-[10px] py-0 shrink-0">
                                  {statusLabels[lead.status] ?? lead.status}
                                </Badge>
                              </div>
                              <p className={cn("text-xs mt-0.5 truncate", isLidLead(lead) ? "text-destructive font-medium" : "text-muted-foreground")}>
                                {lead.phone ? (isLidPhone(lead.phone) ? "Nº oculto (via anúncio)" : canSee ? lead.phone : maskPhone(lead.phone)) : lead.email ? (canSee ? lead.email : maskEmail(lead.email)) : "—"}
                              </p>
                              {isAdmin && isLidLead(lead) && (
                                <Button size="sm" variant="destructive" className="h-6 text-[10px] mt-1 gap-1" onClick={e => { e.stopPropagation(); setPhoneFillLead(lead); setPhoneFillInput(""); }}>
                                  <Phone className="h-3 w-3" />Inserir nº
                                </Button>
                              )}
                              <div className="flex items-center gap-2 mt-2 flex-wrap">
                                <Badge variant="outline" className="text-[10px] py-0">
                                  {sourceLabels[lead.source] ?? lead.source}
                                </Badge>
                                {lead.property_code && (
                                  <Badge className="text-[10px] py-0 bg-primary/10 text-primary border border-primary/20">
                                    <Building className="h-2.5 w-2.5 mr-0.5" />{lead.property_code}
                                  </Badge>
                                )}
                                {prog.total > 0 && (
                                  <span className={cn("text-[10px] font-semibold", prog.pct === 100 ? "text-success" : "text-muted-foreground")}>
                                    ✓ {prog.done}/{prog.total}
                                  </span>
                                )}
                                {agent && (
                                  <span className="text-[10px] text-muted-foreground ml-auto">
                                    👤 {agent.name.split(" ")[0]}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      </React.Fragment>
                    );
                  });
                })()}
              </>
            )}
            {/* Mobile pagination */}
            {filteredLeads.length > 0 && (
              <div className="flex items-center justify-between px-1 py-3">
                <span className="text-xs text-muted-foreground">{filteredLeads.length} leads</span>
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" className="h-9 px-3 text-xs" disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)}>Anterior</Button>
                  <span className="text-xs text-muted-foreground">{currentPage}/{totalPages}</span>
                  <Button variant="outline" size="sm" className="h-9 px-3 text-xs" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(p => p + 1)}>Próxima</Button>
                </div>
              </div>
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden sm:block rounded-xl border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-muted/30">
                  {["Lead", "Contato", "Origem", "Status", "Tarefas", "Responsável", "Criado"].map(h => (
                    <th key={h} className="text-left px-3 py-2.5 text-xs font-medium text-muted-foreground">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {(() => {
                  let lastDateKey = "";
                  return paginatedLeads.map(lead => {
                    const dateObj = new Date(lead.created_at);
                    const dateKey = format(dateObj, "yyyy-MM-dd");
                    const showDateHeader = dateKey !== lastDateKey;
                    if (showDateHeader) lastDateKey = dateKey;

                    const dateLabel = isToday(dateObj)
                      ? "Hoje"
                      : isYesterday(dateObj)
                      ? "Ontem"
                      : format(dateObj, "dd 'de' MMMM, yyyy", { locale: ptBR });

                    const leadsOnDate = filteredLeads.filter(l => format(new Date(l.created_at), "yyyy-MM-dd") === dateKey).length;

                    const prog = getLeadTaskProgress(lead.id);
                    const canSee = isAdmin || lead.assigned_to === user?.id;
                    const agent = agents.find((a: any) => a.id === lead.assigned_to);
                    return (
                      <React.Fragment key={lead.id}>
                        {showDateHeader && (
                          <tr className="bg-muted/50">
                            <td colSpan={7} className="px-3 py-1.5">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-foreground">{dateLabel}</span>
                                <Badge variant="secondary" className="text-[10px] py-0 px-1.5">{leadsOnDate} {leadsOnDate === 1 ? "lead" : "leads"}</Badge>
                              </div>
                            </td>
                          </tr>
                        )}
                        <tr className={cn("group transition-colors cursor-pointer", isLidLead(lead) ? "bg-destructive/5 hover:bg-destructive/10" : "hover:bg-muted/30")} onClick={() => setSelectedLead(lead)}>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2">
                              <div className={cn("w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold shrink-0", isLidLead(lead) ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary")}>
                                {lead.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                              </div>
                              <span className="font-medium text-sm truncate max-w-[140px]">{lead.name}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-3 text-xs">
                              <span className={cn("flex items-center gap-1", isLidLead(lead) ? "text-destructive font-medium" : "text-muted-foreground")}>
                                <Phone className="h-3 w-3" />
                                {lead.phone ? (isLidPhone(lead.phone) ? "Nº oculto (via anúncio)" : canSee ? lead.phone : maskPhone(lead.phone)) : "Nº oculto (via anúncio)"}
                                {isAdmin && isLidLead(lead) && (
                                  <Button size="sm" variant="destructive" className="h-5 text-[10px] ml-1 px-1.5 gap-0.5" onClick={e => { e.stopPropagation(); setPhoneFillLead(lead); setPhoneFillInput(""); }}>
                                    Inserir nº
                                  </Button>
                                )}
                              </span>
                              <span className="flex items-center gap-1 text-muted-foreground"><Mail className="h-3 w-3" />{lead.email ? (canSee ? lead.email : maskEmail(lead.email)) : "—"}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap items-center gap-1">
                              <Badge variant="outline" className="text-[10px] py-0">
                                {lead.source === "website_form" ? "Site" : lead.source?.startsWith("http") ? new URL(lead.source).hostname.replace("www.", "") : sourceLabels[lead.source] ?? lead.source}
                              </Badge>
                              {lead.property_code && (
                                <PropertyPopover propertyCode={lead.property_code}>
                                  <Badge className="text-[10px] py-0 bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 cursor-pointer"><Building className="h-2.5 w-2.5 mr-0.5" />{lead.property_code}</Badge>
                                </PropertyPopover>
                              )}
                              {lead.campaign && <Badge className="text-[10px] py-0 bg-warning/10 text-warning border border-warning/20">{lead.campaign}</Badge>}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <Badge variant={lead.status === "qualificado" ? "default" : lead.status === "perdido" ? "destructive" : "secondary"} className="text-[10px] py-0">{statusLabels[lead.status] ?? lead.status}</Badge>
                          </td>
                          <td className="px-3 py-2">
                            {prog.total > 0 ? (
                              <div className="flex items-center gap-2 text-xs min-w-[80px]">
                                <span className="text-muted-foreground">{prog.done}/{prog.total}</span>
                                <span className={cn("font-semibold", prog.pct === 100 ? "text-success" : "text-foreground")}>{prog.pct}%</span>
                              </div>
                            ) : <span className="text-[10px] text-muted-foreground">—</span>}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-1.5">
                              {agent ? (
                                <>
                                  <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-primary text-[10px] font-semibold shrink-0">
                                    {agent.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()}
                                  </div>
                                  <span className="text-xs truncate max-w-[100px]">{agent.name}</span>
                                </>
                              ) : <span className="text-muted-foreground text-xs">—</span>}
                              {isAdmin && (
                                <>
                                  <button title="Transferir" className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-muted"
                                    onClick={e => { e.stopPropagation(); setSelectedLead(lead); setSelectedAgentId(""); setTransferOpen(true); }}>
                                    <UserPlus className="h-3 w-3 text-muted-foreground" />
                                  </button>
                                  <button title="Excluir" className="opacity-0 group-hover:opacity-100 transition-opacity p-0.5 rounded hover:bg-destructive/10"
                                    onClick={e => { e.stopPropagation(); setLeadToDelete(lead); setDeleteOpen(true); }}>
                                    <Trash2 className="h-3 w-3 text-destructive" />
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            <span className="text-xs text-muted-foreground">{formatDistanceToNow(dateObj, { addSuffix: true, locale: ptBR })}</span>
                          </td>
                        </tr>
                      </React.Fragment>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
          {filteredLeads.length > 0 && (
            <div className="flex items-center justify-between px-4 py-3 border-t bg-muted/10">
              <span className="text-xs text-muted-foreground">{filteredLeads.length} leads · página {currentPage} de {totalPages}</span>
              <div className="flex items-center gap-1">
                <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={currentPage <= 1} onClick={() => setCurrentPage(p => p - 1)}>Anterior</Button>
                {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                  let page: number;
                  if (totalPages <= 5) page = i + 1;
                  else if (currentPage <= 3) page = i + 1;
                  else if (currentPage >= totalPages - 2) page = totalPages - 4 + i;
                  else page = currentPage - 2 + i;
                  return <Button key={page} variant={page === currentPage ? "default" : "outline"} size="sm" className="h-7 w-7 p-0 text-xs" onClick={() => setCurrentPage(page)}>{page}</Button>;
                })}
                <Button variant="outline" size="sm" className="h-7 px-2 text-xs" disabled={currentPage >= totalPages} onClick={() => setCurrentPage(p => p + 1)}>Próxima</Button>
              </div>
            </div>
          )}
          {filteredLeads.length === 0 && (
            <div className="p-12 text-center">
              <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-muted flex items-center justify-center"><Search className="h-8 w-8 text-muted-foreground" /></div>
              <h3 className="font-semibold mb-2">Nenhum lead encontrado</h3>
              <p className="text-sm text-muted-foreground">Tente ajustar os filtros ou crie um novo lead.</p>
            </div>
          )}
        </div>
        </>
      ) : (
        <KanbanBoard
          columns={KANBAN_COLUMNS}
          items={filteredLeads}
          getItemStatus={lead => lead.status}
          onCardClick={lead => setSelectedLead(lead)}
          onMove={handleKanbanMove}
          renderCard={(lead, isDragging) => {
            const prog = getLeadTaskProgress(lead.id);
            const tasks = tasksByLead[lead.id] ?? [];
            const hasD0 = tasks.some((t: any) => d0Tasks.includes(t.task_type) && t.status === "done");
            const hasD1 = tasks.some((t: any) => d1Tasks.includes(t.task_type) && t.status === "done");
            const hasPending = tasks.some((t: any) => t.status === "pending");
            const canSee = isAdmin || lead.assigned_to === user?.id;
            return (
              <div className={cn("rounded-lg border bg-card p-4 transition-all group", isDragging ? "shadow-2xl" : "hover:shadow-md hover:-translate-y-0.5")}>
                <div className="flex items-center gap-2 mb-3">
                  <GripVertical className="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground shrink-0 transition-colors" />
                  <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-xs shrink-0">
                    {lead.name.split(" ").map(n => n[0]).join("").slice(0, 2)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-sm truncate">{lead.name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {(() => { const val = lead.phone ?? lead.email; if (!val) return "—"; if (isLidPhone(lead.phone)) return "Nº oculto (via anúncio)"; if (canSee) return val; return lead.phone ? maskPhone(lead.phone) : maskEmail(lead.email!); })()}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 mb-3 flex-wrap">
                  <Badge variant="outline" className="text-xs py-0">{sourceLabels[lead.source] ?? lead.source}</Badge>
                  {lead.property_code && <span className="text-xs text-muted-foreground flex items-center gap-0.5 truncate max-w-[100px]"><Building className="h-3 w-3" />{lead.property_code}</span>}
                  {lead.cpl && <span className="text-xs text-muted-foreground ml-auto">R${Number(lead.cpl).toFixed(0)}</span>}
                </div>
                {prog.total > 0 ? (
                  <div className="mb-3">
                    <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                      <span className="flex items-center gap-1"><ClipboardList className="h-3 w-3" />Tarefas</span>
                      <span className={cn("font-medium", prog.pct === 100 && "text-success", prog.pct > 0 && prog.pct < 100 && "text-warning", prog.pct === 0 && "text-destructive")}>{prog.done}/{prog.total}</span>
                    </div>
                    <Progress value={prog.pct} size="sm" variant={prog.pct === 100 ? "success" : "default"} />
                  </div>
                ) : (
                  <div className="mb-3 text-xs text-muted-foreground flex items-center gap-1"><ClipboardList className="h-3 w-3" />Sem tarefas</div>
                )}
                <div className="flex items-center gap-2 flex-wrap">
                  {hasD0 && <span className="inline-flex items-center gap-1 text-xs text-success"><CheckCircle className="h-3 w-3" />D0</span>}
                  {hasD1 && <span className="inline-flex items-center gap-1 text-xs text-success"><CheckCircle className="h-3 w-3" />D+1</span>}
                  {hasPending && <span className="inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle className="h-3 w-3" />Pendências</span>}
                </div>
                <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{formatDistanceToNow(new Date(lead.created_at), { addSuffix: true, locale: ptBR })}</span>
                  <div className="flex items-center gap-1">
                    {lead.phone && !isLidPhone(lead.phone) && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-success hover:text-success hover:bg-success/10"
                        title="Chamar no WhatsApp"
                        onClick={(e) => openWhatsApp(lead.phone, e)}
                      >
                        <MessageCircle className="h-4 w-4" />
                      </Button>
                    )}
                    {(() => {
                      const firstMsgDone = tasks.some((t: any) => t.task_type === "FIRST_MESSAGE_SENT" && t.status === "done");
                      const firstMsgPending = tasks.some((t: any) => t.task_type === "FIRST_MESSAGE_SENT" && t.status === "pending");
                      if (!firstMsgDone && firstMsgPending) {
                        return (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs gap-1 border-primary/30 text-primary hover:bg-primary/10"
                            title="Registrar 1ª mensagem enviada"
                            onClick={(e) => handleRegisterFirstMessage(lead, e)}
                          >
                            <CheckCircle className="h-3.5 w-3.5" />Registrar
                          </Button>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>
              </div>
            );
          }}
        />
      )}

      {/* Stage Modal (drag) */}
      <LeadStageModal
        open={stageModal.open}
        lead={stageModal.lead}
        targetStatus={stageModal.targetStatus}
        onClose={() => setStageModal({ open: false, lead: null, targetStatus: "" })}
        onConfirm={handleStageConfirm}
      />

      {/* Task Complete Modal (kanban quick action) */}
      <TaskCompleteModal
        task={kanbanActiveTask}
        open={kanbanActiveTask !== null}
        onClose={() => setKanbanActiveTask(null)}
        onComplete={handleKanbanTaskComplete}
      />

      {/* Lead Detail Sheet */}
      <LeadDetailSheet
        lead={selectedLead}
        onClose={() => setSelectedLead(null)}
        agents={agents}
        onTransferOpen={() => setTransferOpen(true)}
        onMarketingOpen={() => setMarketingModalOpen(true)}
        onDeleteOpen={() => { setLeadToDelete(selectedLead); setDeleteOpen(true); }}
        onRefresh={refetchLeads}
        onMoveToStage={(lead, targetStatus) => setStageModal({ open: true, lead, targetStatus })}
      />

      {/* Transfer Dialog */}
      <Dialog open={transferOpen} onOpenChange={open => { setTransferOpen(open); if (!open) setSelectedAgentId(""); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><UserPlus className="h-5 w-5 text-primary" />Transferir Lead</DialogTitle>
          </DialogHeader>
          {selectedLead && (
            <div className="py-2 space-y-4">
              <div className="p-3 rounded-lg bg-muted/40 text-sm">
                <p className="font-medium">{selectedLead.name}</p>
                <p className="text-muted-foreground text-xs mt-0.5">{selectedLead.phone ?? selectedLead.email ?? "—"}</p>
              </div>
              <div>
                <Label className="mb-2 block">Selecionar corretor</Label>
                <div className="space-y-2 max-h-52 overflow-y-auto">
                  {agents.map((agent: any) => (
                    <div key={agent.id} onClick={() => setSelectedAgentId(agent.id)}
                      className={cn("flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition-all",
                        selectedAgentId === agent.id ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/50")}>
                      <div className="w-9 h-9 rounded-full bg-primary/10 flex items-center justify-center text-primary font-semibold text-sm shrink-0">
                        {agent.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2)}
                      </div>
                      <div className="min-w-0"><p className="font-medium text-sm">{agent.name}</p><p className="text-xs text-muted-foreground truncate">{agent.email ?? ""}</p></div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setTransferOpen(false)}>Cancelar</Button>
            <Button onClick={handleTransfer} disabled={!selectedAgentId || transferring} className="gap-1.5">
              {transferring ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}Transferir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-destructive" />
              Excluir Lead
            </AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir <strong>{leadToDelete?.name}</strong>? Esta ação é irreversível. Todas as tarefas pendentes serão canceladas e o lead será removido permanentemente do sistema.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteLead}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 gap-1.5"
            >
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* New Lead Dialog */}
      <Dialog open={newLeadOpen} onOpenChange={setNewLeadOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Novo Lead</DialogTitle></DialogHeader>
          <div className="space-y-3 py-2">
            <div><Label>Nome *</Label><Input className="mt-1" value={newLead.name} onChange={e => setNewLead(n => ({ ...n, name: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Telefone *</Label><Input className="mt-1" value={newLead.phone} onChange={e => setNewLead(n => ({ ...n, phone: e.target.value }))} /></div>
              <div><Label>Email</Label><Input className="mt-1" value={newLead.email} onChange={e => setNewLead(n => ({ ...n, email: e.target.value }))} /></div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Origem *</Label>
                <Select value={newLead.source} onValueChange={v => setNewLead(n => ({ ...n, source: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione" /></SelectTrigger>
                  <SelectContent>
                    {Object.entries(sourceLabels).map(([key, label]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div><Label>Campanha</Label><Input className="mt-1" value={newLead.campaign} onChange={e => setNewLead(n => ({ ...n, campaign: e.target.value }))} /></div>
            </div>
            <div><Label>Código imóvel</Label><Input className="mt-1" value={newLead.property_code} onChange={e => setNewLead(n => ({ ...n, property_code: e.target.value }))} /></div>
            
            {/* Assignment mode — admin only */}
            {isAdmin && (
            <div className="space-y-2 pt-2 border-t">
              <Label className="text-sm font-semibold">Distribuição</Label>
              <RadioGroup value={newLeadAssignMode} onValueChange={(v: "auto" | "manual") => setNewLeadAssignMode(v)} className="flex gap-4">
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="auto" id="assign-auto" />
                  <Label htmlFor="assign-auto" className="font-normal cursor-pointer">Automática</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="manual" id="assign-manual" />
                  <Label htmlFor="assign-manual" className="font-normal cursor-pointer">Atribuir a corretor</Label>
                </div>
              </RadioGroup>
              {newLeadAssignMode === "manual" && (
                <Select value={newLeadAssignTo} onValueChange={setNewLeadAssignTo}>
                  <SelectTrigger className="mt-1"><SelectValue placeholder="Selecione o corretor" /></SelectTrigger>
                  <SelectContent>
                    {agents.filter(a => (a as any).role === "corretor" || true).map(a => (
                      <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            )}
            {!isAdmin && (
              <p className="text-xs text-muted-foreground pt-2 border-t">
                O lead será criado já em <strong>Atendimento</strong> e atribuído a você.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNewLeadOpen(false)}>Cancelar</Button>
            <Button onClick={handleCreateLead} className="gap-1.5"><Plus className="h-4 w-4" />Criar Lead</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Marketing Request Modal */}
      <MarketingRequestModal
        open={marketingModalOpen}
        onOpenChange={setMarketingModalOpen}
      />

      {/* Phone Fill Dialog for LID leads */}
      <Dialog open={!!phoneFillLead} onOpenChange={open => { if (!open) setPhoneFillLead(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" />
              Preencher telefone do lead
            </DialogTitle>
          </DialogHeader>
          {phoneFillLead && (
            <div className="space-y-4">
              <div className="text-sm text-muted-foreground space-y-1">
                <p><strong>Nome:</strong> {phoneFillLead.name}</p>
                {phoneFillLead.first_message && (
                  <p><strong>Mensagem:</strong> {phoneFillLead.first_message.substring(0, 150)}</p>
                )}
                <p className="text-xs text-muted-foreground/70">
                  Verifique o número no WhatsApp e insira abaixo com DDD. Ao salvar, o lead será distribuído automaticamente.
                </p>
              </div>
              <Input
                placeholder="Ex: 47999998888"
                value={phoneFillInput}
                onChange={e => setPhoneFillInput(e.target.value)}
                onKeyDown={e => e.key === "Enter" && handlePhoneFill()}
                autoFocus
              />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setPhoneFillLead(null)}>Cancelar</Button>
            <Button onClick={handlePhoneFill} disabled={phoneFillSaving || !phoneFillInput.trim()}>
              {phoneFillSaving ? "Salvando..." : "Salvar e Distribuir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
