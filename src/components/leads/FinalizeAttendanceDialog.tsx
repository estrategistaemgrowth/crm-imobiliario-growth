import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Trophy, XCircle, Flag, ArrowLeft, Loader2, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { syncLeadToImoview } from "@/lib/imoview-sync";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { useNavigate } from "react-router-dom";
import type { DbLead } from "@/hooks/useLeads";

interface Props {
  open: boolean;
  lead: DbLead | null;
  onClose: () => void;
  onDone: () => void;
  /** Called when user picks "Perdido" — parent should open LeadStageModal with targetStatus="perdido" */
  onPickLost: () => void;
}

type Step = "choose" | "sold" | "finalized";

export function FinalizeAttendanceDialog({ open, lead, onClose, onDone, onPickLost }: Props) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("choose");
  const [saving, setSaving] = useState(false);

  // Sold form state
  const [soldProperty, setSoldProperty] = useState("");
  const [soldValue, setSoldValue] = useState("");

  // Finalized form state
  const [finalizeReason, setFinalizeReason] = useState("");

  function reset() {
    setStep("choose");
    setSoldProperty("");
    setSoldValue("");
    setFinalizeReason("");
    setSaving(false);
  }

  function handleClose() {
    reset();
    onClose();
  }

  async function handleSoldConfirm() {
    if (!lead || !user) return;
    if (!soldProperty.trim()) {
      toast.error("Informe o imóvel vendido.");
      return;
    }
    const valueNum = parseFloat(soldValue.replace(/\./g, "").replace(",", "."));
    if (!soldValue || isNaN(valueNum) || valueNum <= 0) {
      toast.error("Informe um valor de venda válido.");
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const { data: updatedLead } = await supabase
        .from("leads")
        .update({
          status: "qualificado",
          qualified_at: nowIso,
          property_code: soldProperty.trim(),
          updated_at: nowIso,
        })
        .eq("id", lead.id)
        .select()
        .single();

      if (updatedLead) {
        await supabase.from("sales").insert({
          lead_id: lead.id,
          property_code: soldProperty.trim(),
          sale_value: valueNum,
          sale_date: nowIso.split("T")[0],
          primary_agent_id: updatedLead.assigned_to || user.id,
          created_by: user.id,
        });
      }

      await supabase.from("audit_events").insert({
        user_id: user.id,
        lead_id: lead.id,
        action: "LEAD_WON",
        metadata: {
          lead_name: lead.name,
          property_code: soldProperty.trim(),
          sale_value: valueNum,
          previous_status: lead.status,
          finalization_type: "vendido",
        },
      });

      // Imoview sync (non-blocking)
      syncLeadToImoview(lead.id, "update_status");

      // CAPI Purchase event (non-blocking)
      supabase.functions.invoke("meta-send-conversion", {
        body: {
          event_name: "Purchase",
          lead_id: lead.id,
          email: lead.email,
          phone: lead.phone,
          name: lead.name,
          value: valueNum,
          currency: "BRL",
        },
      }).catch(() => {});

      toast.success(`🏆 Atendimento finalizado: venda registrada!`);
      reset();
      onDone();
    } catch (err: any) {
      toast.error("Erro ao registrar venda: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleFinalizedConfirm() {
    if (!lead || !user) return;
    const reason = finalizeReason.trim();
    if (!reason || reason.length < 3) {
      toast.error("Descreva o motivo da finalização (mín. 3 caracteres).");
      return;
    }
    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const { error } = await supabase
        .from("leads")
        .update({
          status: "perdido",
          objection: reason,
          updated_at: nowIso,
        })
        .eq("id", lead.id);
      if (error) throw error;

      await supabase.from("audit_events").insert({
        user_id: user.id,
        lead_id: lead.id,
        action: "LEAD_LOST",
        metadata: {
          reason,
          lead_name: lead.name,
          previous_status: lead.status,
          finalization_type: "finalizado_sem_venda",
        },
      });

      syncLeadToImoview(lead.id, "update_status");

      toast.success("Atendimento finalizado com sucesso.");
      reset();
      onDone();
    } catch (err: any) {
      toast.error("Erro ao finalizar atendimento: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  if (!lead) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) handleClose(); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {step !== "choose" && (
              <Button size="sm" variant="ghost" className="h-7 w-7 p-0 -ml-2" onClick={() => setStep("choose")}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}
            <Flag className="h-5 w-5 text-primary" />
            Finalizar atendimento — {lead.name}
          </DialogTitle>
          <DialogDescription>
            {step === "choose" && "Escolha como deseja encerrar o atendimento deste lead."}
            {step === "sold" && "Registre a venda. O lead será marcado como ganho e a venda contabilizada."}
            {step === "finalized" && "Descreva o motivo da finalização. O lead será marcado como encerrado."}
          </DialogDescription>
        </DialogHeader>

        {step === "choose" && (
          <div className="space-y-3 py-2">
            <button
              type="button"
              onClick={() => setStep("sold")}
              className="w-full text-left rounded-lg border-2 border-success/30 bg-success/5 hover:bg-success/10 p-4 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-success/15 flex items-center justify-center shrink-0">
                  <Trophy className="h-5 w-5 text-success" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-success">Vendido</p>
                  <p className="text-xs text-muted-foreground">Marcar como ganho e registrar a venda agora.</p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => { onPickLost(); handleClose(); }}
              className="w-full text-left rounded-lg border-2 border-destructive/30 bg-destructive/5 hover:bg-destructive/10 p-4 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-destructive/15 flex items-center justify-center shrink-0">
                  <XCircle className="h-5 w-5 text-destructive" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-destructive">Perdido</p>
                  <p className="text-xs text-muted-foreground">Registrar objeção e seguir o fluxo padrão de perda.</p>
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setStep("finalized")}
              className="w-full text-left rounded-lg border-2 border-muted bg-muted/30 hover:bg-muted/50 p-4 transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                  <Flag className="h-5 w-5 text-muted-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">Finalizado (sem venda)</p>
                  <p className="text-xs text-muted-foreground">Encerrar com um motivo livre (ex: cliente sumiu, fora de perfil).</p>
                </div>
              </div>
            </button>
          </div>
        )}

        {step === "sold" && (
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Código do imóvel vendido *</Label>
              <Input
                placeholder="Ex: 1234"
                value={soldProperty}
                onChange={(e) => setSoldProperty(e.target.value.toUpperCase())}
                className="mt-1"
                autoFocus
              />
            </div>
            <div>
              <Label className="text-xs">Valor de venda (R$) *</Label>
              <Input
                placeholder="Ex: 450000"
                value={soldValue}
                onChange={(e) => setSoldValue(e.target.value)}
                inputMode="decimal"
                className="mt-1"
              />
            </div>
            <p className="text-xs text-muted-foreground">
              Para cadastrar comissões e splits detalhados, você pode também{" "}
              <button
                type="button"
                className="text-primary inline-flex items-center gap-1 underline underline-offset-2"
                onClick={() => { handleClose(); navigate("/sales"); }}
              >
                abrir o módulo de Vendas <ExternalLink className="h-3 w-3" />
              </button>.
            </p>
            <DialogFooter className="pt-2 gap-2 flex-wrap">
              <Button variant="outline" onClick={() => setStep("choose")} disabled={saving}>Voltar</Button>
              <Button onClick={handleSoldConfirm} disabled={saving} className="gap-1.5 bg-success hover:bg-success/90 text-success-foreground">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trophy className="h-4 w-4" />}
                Confirmar venda
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === "finalized" && (
          <div className="space-y-3 py-2">
            <div>
              <Label className="text-xs">Motivo da finalização *</Label>
              <Textarea
                placeholder="Ex: Cliente parou de responder após 5 follow-ups; fora do perfil de compra; mudou de plano…"
                value={finalizeReason}
                onChange={(e) => setFinalizeReason(e.target.value)}
                className="mt-1 min-h-[100px]"
                autoFocus
              />
              <p className="text-xs text-muted-foreground mt-1">
                Esse motivo será registrado na linha do tempo do lead.
              </p>
            </div>
            <DialogFooter className="pt-2 gap-2 flex-wrap">
              <Button variant="outline" onClick={() => setStep("choose")} disabled={saving}>Voltar</Button>
              <Button onClick={handleFinalizedConfirm} disabled={saving || finalizeReason.trim().length < 3} className="gap-1.5">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Flag className="h-4 w-4" />}
                Finalizar atendimento
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
