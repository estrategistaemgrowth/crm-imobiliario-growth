import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, Send } from "lucide-react";

type TaskType =
  | "FIRST_MESSAGE_SENT"
  | "FOLLOWUP_SCHEDULED"
  | "OBJECTION_LOGGED"
  | "FOLLOWUP_DONE"
  | "VISIT_SCHEDULED"
  | "PROPOSAL_SENT"
  | "NEW_FORM_SUBMISSION"
  | "PROPERTY_INTEREST";

interface TaskFormProps {
  taskType: TaskType;
  onSubmit: (payload: Record<string, any>) => Promise<void>;
  onCancel?: () => void;
  initialPayload?: Record<string, any>;
  submitLabel?: string;
}

const CHANNELS = ["WhatsApp", "Email", "Telefone", "Instagram"];
const OBJECTION_CATEGORIES = ["Financiamento", "Localização", "Preço", "Prazo", "Concorrente", "Outro"];
const FOLLOWUP_RESULTS = ["Agendou visita", "Reagendou", "Não atendeu", "Em análise", "Tirando dúvidas", "Desistiu", "Qualificado"];

export function TaskForm({ taskType, onSubmit, onCancel, initialPayload, submitLabel }: TaskFormProps) {
  const [loading, setLoading] = useState(false);
  const nowDate = new Date().toISOString().slice(0, 10);
  const nowTime = new Date().toTimeString().slice(0, 5);
  const defaults: Record<string, any> = {
    channel: "",
    message: "",
    date: nowDate,
    time: nowTime,
    attachment: "",
    followup_date: "",
    followup_time: "",
    followup_channel: "",
    followup_note: "",
    objection_category: "",
    objection_description: "",
    objection_response: "",
    followup_result: "",
    next_step: "",
    next_contact_date: "",
    property_code: "",
    proposal_property: "",
    proposal_value: "",
    proposal_payment: "",
    proposal_notes: "",
  };
  const [payload, setPayload] = useState<Record<string, any>>({
    ...defaults,
    ...initialPayload,
  });

  function set(key: string, value: string) {
    setPayload((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      // Combine date+time fields back into datetime for submission
      const combined: Record<string, any> = { ...payload };
      if (combined.date) {
        combined.datetime = `${combined.date}T${combined.time || "12:00"}`;
        delete combined.date;
        delete combined.time;
      }
      if (combined.followup_date) {
        combined.followup_datetime = `${combined.followup_date}T${combined.followup_time || "12:00"}`;
        delete combined.followup_date;
        delete combined.followup_time;
      }
      const cleaned: Record<string, any> = {};
      for (const [k, v] of Object.entries(combined)) {
        if (v !== "" && v !== null && v !== undefined) {
          cleaned[k] = v;
        }
      }
      await onSubmit(cleaned);
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {taskType === "FIRST_MESSAGE_SENT" && (
        <>
          <div className="space-y-2">
            <Label>Canal de Contato *</Label>
            <Select value={payload.channel} onValueChange={(v) => set("channel", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione o canal" /></SelectTrigger>
              <SelectContent>
                {CHANNELS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Texto da mensagem enviada *</Label>
            <Textarea
              placeholder="Cole ou descreva a mensagem enviada..."
              value={payload.message}
              onChange={(e) => set("message", e.target.value)}
              rows={3}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Data do envio *</Label>
            <Input
              type="date"
              value={payload.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Hora do envio *</Label>
            <Input
              type="time"
              value={payload.time}
              onChange={(e) => set("time", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Anexo (URL ou descrição) — opcional</Label>
            <Input
              placeholder="https://... ou descrição do arquivo"
              value={payload.attachment}
              onChange={(e) => set("attachment", e.target.value)}
            />
          </div>
        </>
      )}

      {taskType === "FOLLOWUP_SCHEDULED" && (
        <>
          <div className="space-y-2">
            <Label>Data do follow-up *</Label>
            <Input
              type="date"
              value={payload.followup_date}
              onChange={(e) => set("followup_date", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Hora do follow-up *</Label>
            <Input
              type="time"
              value={payload.followup_time}
              onChange={(e) => set("followup_time", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Canal do follow-up *</Label>
            <Select value={payload.followup_channel} onValueChange={(v) => set("followup_channel", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione o canal" /></SelectTrigger>
              <SelectContent>
                {CHANNELS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Observação — opcional</Label>
            <Textarea
              placeholder="Alguma observação sobre o follow-up..."
              value={payload.followup_note}
              onChange={(e) => set("followup_note", e.target.value)}
              rows={2}
            />
          </div>
        </>
      )}

      {taskType === "OBJECTION_LOGGED" && (
        <>
          <div className="space-y-2">
            <Label>Categoria da objeção *</Label>
            <Select value={payload.objection_category} onValueChange={(v) => set("objection_category", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione a categoria" /></SelectTrigger>
              <SelectContent>
                {OBJECTION_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Qual foi a objeção do cliente? *</Label>
            <Textarea
              placeholder="Descreva a objeção do cliente em detalhe..."
              value={payload.objection_description}
              onChange={(e) => set("objection_description", e.target.value)}
              rows={3}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Como você passou por essa objeção? *</Label>
            <Textarea
              placeholder="Descreva como respondeu e contornou a objeção..."
              value={payload.objection_response}
              onChange={(e) => set("objection_response", e.target.value)}
              rows={3}
              required
            />
          </div>
        </>
      )}

      {taskType === "FOLLOWUP_DONE" && (
        <>
          <div className="space-y-2">
            <Label>Resultado do follow-up *</Label>
            <Select value={payload.followup_result} onValueChange={(v) => set("followup_result", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione o resultado" /></SelectTrigger>
              <SelectContent>
                {FOLLOWUP_RESULTS.map((r) => <SelectItem key={r} value={r}>{r}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Próximo passo *</Label>
            <Textarea
              placeholder="Descreva o próximo passo acordado..."
              value={payload.next_step}
              onChange={(e) => set("next_step", e.target.value)}
              rows={2}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Data do próximo contato</Label>
            <Input
              type="date"
              value={payload.next_contact_date}
              onChange={(e) => set("next_contact_date", e.target.value)}
            />
          </div>
        </>
      )}

      {taskType === "PROPOSAL_SENT" && (
        <>
          <div className="space-y-2">
            <Label>Imóvel de interesse *</Label>
            <Input
              placeholder="Ex: APT-001, CASA-123"
              value={payload.proposal_property}
              onChange={(e) => set("proposal_property", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Valor da proposta (R$) *</Label>
            <Input
              type="text"
              placeholder="Ex: 450.000,00"
              value={payload.proposal_value}
              onChange={(e) => set("proposal_value", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Formas de pagamento *</Label>
            <Textarea
              placeholder="Ex: Entrada de R$ 50.000 + financiamento bancário 30 anos..."
              value={payload.proposal_payment}
              onChange={(e) => set("proposal_payment", e.target.value)}
              rows={3}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Observações — opcional</Label>
            <Textarea
              placeholder="Detalhes adicionais da proposta..."
              value={payload.proposal_notes}
              onChange={(e) => set("proposal_notes", e.target.value)}
              rows={2}
            />
          </div>
        </>
      )}

      {taskType === "VISIT_SCHEDULED" && (
        <>
          <div className="space-y-2">
            <Label>Código do Imóvel *</Label>
            <Input
              placeholder="Ex: APT-001, CASA-123"
              value={payload.property_code}
              onChange={(e) => set("property_code", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Data da visita *</Label>
            <Input
              type="date"
              value={payload.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Hora da visita *</Label>
            <Input
              type="time"
              value={payload.time}
              onChange={(e) => set("time", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Observações</Label>
            <Textarea
              placeholder="Detalhes da visita agendada..."
              value={payload.followup_note}
              onChange={(e) => set("followup_note", e.target.value)}
              rows={2}
            />
          </div>
        </>
      )}

      {taskType === "PROPERTY_INTEREST" && (
        <>
          <div className="space-y-2">
            <Label>Código do Imóvel *</Label>
            <Input
              placeholder="Ex: APT-001, CASA-123"
              value={payload.property_code}
              onChange={(e) => set("property_code", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Observação — opcional</Label>
            <Textarea
              placeholder="Detalhes sobre o interesse do cliente neste imóvel..."
              value={payload.followup_note}
              onChange={(e) => set("followup_note", e.target.value)}
              rows={2}
            />
          </div>
        </>
      )}

      {taskType === "NEW_FORM_SUBMISSION" && (
        <>
          <div className="space-y-2">
            <Label>Canal de Contato *</Label>
            <Select value={payload.channel} onValueChange={(v) => set("channel", v)}>
              <SelectTrigger><SelectValue placeholder="Selecione o canal" /></SelectTrigger>
              <SelectContent>
                {CHANNELS.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label>Mensagem enviada *</Label>
            <Textarea
              placeholder="Descreva o contato feito com o lead após o novo formulário..."
              value={payload.message}
              onChange={(e) => set("message", e.target.value)}
              rows={3}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Data do contato *</Label>
            <Input
              type="date"
              value={payload.date}
              onChange={(e) => set("date", e.target.value)}
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Hora do contato *</Label>
            <Input
              type="time"
              value={payload.time}
              onChange={(e) => set("time", e.target.value)}
              required
            />
          </div>
        </>
      )}

      <div className="flex gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} className="flex-1">
            Cancelar
          </Button>
        )}
        <Button type="submit" className="flex-1 gap-2" disabled={loading}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {submitLabel ?? "Registrar Tarefa"}
        </Button>
      </div>
    </form>
  );
}

export type { TaskType };
