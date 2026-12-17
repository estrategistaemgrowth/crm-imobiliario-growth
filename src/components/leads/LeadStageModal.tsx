import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { TaskForm } from "@/components/dashboard/TaskForm";
import { supabase } from "@/integrations/supabase/client";
import { syncLeadToImoview } from "@/lib/imoview-sync";
import { useAuth } from "@/hooks/useAuth";
import { CheckCircle, Loader2, MoveRight } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { statusLabels, STAGE_TASKS } from "./LeadConstants";
import type { DbLead } from "@/hooks/useLeads";

interface Props {
  open: boolean;
  lead: DbLead | null;
  targetStatus: string;
  onClose: () => void;
  onConfirm: () => void;
}

interface DbTask {
  id: string;
  lead_id: string;
  user_id: string;
  task_type: string;
  required_day_offset: number;
  status: string;
  payload: any;
  created_at: string;
  completed_at: string | null;
}

export function LeadStageModal({ open, lead, targetStatus, onClose, onConfirm }: Props) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [stageTasks, setStageTasks] = useState<DbTask[]>([]);
  const [activeForm, setActiveForm] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  // Load tasks when modal opens
  if (open && lead && !loaded) {
    setLoaded(true);
    supabase.from("lead_tasks").select("*").eq("lead_id", lead.id).then(({ data }) => {
      setStageTasks((data as DbTask[]) ?? []);
    });
  }

  if (!open && loaded) {
    setLoaded(false);
    setStageTasks([]);
    setActiveForm(null);
  }

  async function handleTaskSubmit(taskType: string, payload: Record<string, any>) {
    if (!lead || !user) return;
    try {
      const existing = stageTasks.find(t => t.task_type === taskType && t.status === "pending");
      if (existing) {
        await supabase.from("lead_tasks").update({
          status: "done", payload, completed_at: new Date().toISOString(), updated_at: new Date().toISOString(),
        }).eq("id", existing.id);
      } else {
        await supabase.from("lead_tasks").insert({
          lead_id: lead.id, user_id: user.id, task_type: taskType,
          required_day_offset: ["OBJECTION_LOGGED", "FOLLOWUP_DONE"].includes(taskType) ? 1 : 0,
          status: "done", payload, completed_at: new Date().toISOString(),
        });
      }

      // Mark first contact and move lead out of "novo" to avoid SLA reassignment loops
      if (taskType === "FIRST_MESSAGE_SENT") {
        const nowIso = new Date().toISOString();

        // Keep status aligned with first contact
        await supabase
          .from("leads")
          .update({ status: "em_atendimento", updated_at: nowIso })
          .eq("id", lead.id)
          .eq("status", "novo");

        // Persist first contact timestamp once
        await supabase
          .from("leads")
          .update({ first_contact_at: nowIso, updated_at: nowIso })
          .eq("id", lead.id)
          .is("first_contact_at", null);

        // Disparar evento CAPI "Lead" para Meta Ads (não-bloqueante)
        supabase.functions.invoke("meta-send-conversion", {
          body: {
            event_name: "Lead",
            lead_id: lead.id,
            email: lead.email,
            phone: lead.phone,
            name: lead.name,
          },
        }).then(({ error: fnErr }) => {
          if (fnErr) console.warn("[CAPI] Erro ao enviar conversão:", fnErr.message);
          else console.log("[CAPI] Evento Lead enviado via tarefa:", lead.id);
        });
      }

      // Update property_code on lead when PROPERTY_INTEREST task is completed
      if (taskType === "PROPERTY_INTEREST" && payload.property_code) {
        await supabase
          .from("leads")
          .update({ property_code: payload.property_code, updated_at: new Date().toISOString() })
          .eq("id", lead.id);

        // Sync property to Imoview (non-blocking)
        syncLeadToImoview(lead.id, "update_property", { property_code: payload.property_code });
      }

      // Auto-create calendar event for follow-up and visit tasks
      if (taskType === "FOLLOWUP_SCHEDULED") {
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
            created_by: user.id,
          });
        }
      }
      if (taskType === "VISIT_SCHEDULED") {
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
            created_by: user.id,
            assignee_id: user.id,
          });

          // Sync visit to Imoview (non-blocking)
          syncLeadToImoview(lead.id, "sync_visit", {
            visit_date: dt.toISOString().slice(0, 10),
            visit_time: dt.toTimeString().slice(0, 5),
            property_code: payload.property_code || lead.property_code || "",
            visit_notes: payload.followup_note || payload.notes || `Visita com ${lead.name}`,
          });
        }
      }

      // Sync proposal to Imoview when PROPOSAL_SENT is completed
      if (taskType === "PROPOSAL_SENT") {
        syncLeadToImoview(lead.id, "update_status", {});
        syncLeadToImoview(lead.id, "update_notes", {
          notes: `Proposta enviada${payload.proposal_value ? ` — Valor: ${payload.proposal_value}` : ""}${payload.notes ? ` | ${payload.notes}` : ""} | ${new Date().toLocaleDateString("pt-BR")}`,
        });
      }

      const pointsMap: Record<string, number> = {
        FIRST_MESSAGE_SENT: 10, FOLLOWUP_SCHEDULED: 8, OBJECTION_LOGGED: 15, VISIT_SCHEDULED: 20, FOLLOWUP_DONE: 12,
      };
      toast.success(`+${pointsMap[taskType] ?? 5} pts! 🎉`);
      setActiveForm(null);
      const { data: tasks } = await supabase.from("lead_tasks").select("*").eq("lead_id", lead.id);
      setStageTasks((tasks as DbTask[]) ?? []);
    } catch (err: any) {
      toast.error("Erro ao registrar tarefa: " + err.message);
    }
  }

  const suggestions = STAGE_TASKS[targetStatus] ?? [];
  const completedTypes = stageTasks.filter(t => t.status === "done").map(t => t.task_type);

  const firstMsgDone = completedTypes.includes("FIRST_MESSAGE_SENT") ||
    stageTasks.some(t => t.task_type === "FIRST_MESSAGE_SENT" && t.status === "done");

  const needsFirstMsg = targetStatus === "em_atendimento" && !firstMsgDone;

  const hasProperty = !!(lead?.property_code) || completedTypes.includes("PROPERTY_INTEREST");
  const needsProperty = targetStatus === "qualificado" && !hasProperty;

  async function handleConfirm() {
    if (!lead) return;

    // Block transition to em_atendimento without first message
    if (needsFirstMsg) {
      toast.error("Registre a 1ª Mensagem Enviada antes de mover para Em Atendimento.");
      return;
    }
    // Block transition to qualificado without property
    if (needsProperty) {
      toast.error("Registre o Imóvel de Interesse antes de mover para Visita Agendada.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from("leads")
        .update({ status: targetStatus, updated_at: new Date().toISOString() })
        .eq("id", lead.id);
      if (error) throw error;

      // Disparar evento CAPI "CompleteRegistration" ao qualificar lead
      if (targetStatus === "qualificado") {
        supabase.functions.invoke("meta-send-conversion", {
          body: {
            event_name: "CompleteRegistration",
            lead_id: lead.id,
            email: lead.email,
            phone: lead.phone,
            name: lead.name,
          },
        }).then(({ error: fnErr }) => {
          if (fnErr) console.warn("[CAPI] Erro ao enviar conversão:", fnErr.message);
          else console.log("[CAPI] Evento CompleteRegistration enviado:", lead.id);
        });
      }
      if (user) {
        if (targetStatus === "perdido") {
          const objTask = stageTasks.find(t => t.task_type === "OBJECTION_LOGGED" && t.status === "done");
          await supabase.from("audit_events").insert({
            lead_id: lead.id, user_id: user.id, action: "LEAD_LOST",
            metadata: {
              reason: objTask?.payload?.objection ?? objTask?.payload?.text ?? "Não informado",
              lead_name: lead.name,
              previous_status: lead.status,
            },
          });
        } else {
          await supabase.from("audit_events").insert({
            lead_id: lead.id, user_id: user.id, action: "STATUS_CHANGED",
            metadata: { from: lead.status, to: targetStatus },
          });
        }
      }
      toast.success(`Lead movido para ${statusLabels[targetStatus] ?? targetStatus}!`);
      onConfirm();
    } catch (err: any) {
      toast.error("Erro ao mover lead: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MoveRight className="h-5 w-5 text-primary" />
            Mover para "{statusLabels[targetStatus] ?? targetStatus}"
          </DialogTitle>
          <p className="text-sm text-muted-foreground mt-1">
            Registre as tarefas deste estágio antes de confirmar.
          </p>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-3 py-2">
          {suggestions.length === 0 ? (
            <div className="p-4 rounded-lg bg-muted/40 text-sm text-muted-foreground text-center">
              Nenhuma tarefa específica para este estágio.
            </div>
          ) : suggestions.map(({ type, label }) => {
            const done = completedTypes.includes(type);
            const isActive = activeForm === type;
            return (
              <div key={type} className={cn(
                "rounded-lg border text-sm transition-all",
                done ? "bg-success/5 border-success/20" : isActive ? "bg-primary/5 border-primary/30" : "bg-card border-border"
              )}>
                <div className="flex items-center justify-between p-3">
                  <div className="flex items-center gap-2">
                    {done ? <CheckCircle className="h-4 w-4 text-success" /> : <div className="w-4 h-4 rounded-full border-2 border-muted-foreground" />}
                    <span className={done ? "text-success font-medium" : "text-foreground"}>{label}</span>
                  </div>
                  {!done && (
                    <Button size="sm" variant={isActive ? "ghost" : "outline"} className="h-7 text-xs"
                      onClick={() => setActiveForm(isActive ? null : type)}>
                      {isActive ? "Cancelar" : "Registrar"}
                    </Button>
                  )}
                </div>
                {isActive && (
                  <div className="px-3 pb-3 pt-1 border-t border-primary/20">
                    <TaskForm taskType={type as any} onSubmit={(p) => handleTaskSubmit(type, p)} onCancel={() => setActiveForm(null)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <DialogFooter className="pt-2 gap-2 flex-wrap">
          {needsFirstMsg && (
            <p className="w-full text-xs text-destructive font-medium text-center mb-1">
              ⚠️ Registre a 1ª Mensagem Enviada para mover para Em Atendimento.
            </p>
          )}
          {needsProperty && (
            <p className="w-full text-xs text-destructive font-medium text-center mb-1">
              ⚠️ Registre o Imóvel de Interesse antes de mover para Visita Agendada.
            </p>
          )}
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          {!needsFirstMsg && !needsProperty && (
            <Button variant="secondary" onClick={handleConfirm} disabled={saving}>Mover sem registrar</Button>
          )}
          <Button onClick={handleConfirm} disabled={saving || needsFirstMsg || needsProperty} className="gap-1.5">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
            Confirmar mudança
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
