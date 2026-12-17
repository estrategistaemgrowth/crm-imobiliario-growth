import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { Loader2, Megaphone, UserCheck, Repeat } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, addMonths, format, parseISO } from "date-fns";

interface MarketingRequestModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId?: string;
  propertyCode?: string;
  onSuccess?: () => void;
}

interface TeamMember {
  id: string;
  name: string;
  role: string;
  task_count: number;
}

const DEFAULT_TASKS: Record<string, { title: string; task_type: string }[]> = {
  CREATIVE: [
    { title: "Criar arte", task_type: "DESIGN" },
    { title: "Revisar copy", task_type: "COPY" },
    { title: "Aprovação", task_type: "APPROVAL" },
  ],
  VIDEO: [
    { title: "Captação de imagens", task_type: "CAPTURE" },
    { title: "Edição do vídeo", task_type: "EDIT" },
    { title: "Aprovação", task_type: "APPROVAL" },
    { title: "Publicação", task_type: "PUBLISH" },
  ],
  PHOTO: [
    { title: "Ensaio fotográfico", task_type: "CAPTURE" },
    { title: "Edição das fotos", task_type: "EDIT" },
    { title: "Aprovação", task_type: "APPROVAL" },
  ],
  COPY: [
    { title: "Redação", task_type: "COPY" },
    { title: "Aprovação", task_type: "APPROVAL" },
  ],
  EDIT: [
    { title: "Edição", task_type: "EDIT" },
    { title: "Aprovação", task_type: "APPROVAL" },
  ],
  POST: [
    { title: "Criação do conteúdo", task_type: "DESIGN" },
    { title: "Agendamento", task_type: "SCHEDULE" },
    { title: "Publicação", task_type: "PUBLISH" },
  ],
  OTHER: [
    { title: "Briefing detalhado", task_type: "OTHER" },
    { title: "Aprovação", task_type: "APPROVAL" },
  ],
};

export function MarketingRequestModal({
  open,
  onOpenChange,
  leadId,
  propertyCode,
  onSuccess,
}: MarketingRequestModalProps) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);
  const [step, setStep] = useState(1);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [form, setForm] = useState({
    title: "",
    description: "",
    type: "CREATIVE",
    channel: "INSTAGRAM",
    due_date: "",
    tags: "",
    property_code: propertyCode ?? "",
    assignee_id: "",
    recurrence_type: "none",
    recurrence_days: [] as number[],
    recurrence_interval: 2,
    recurrence_end_date: "",
  });

  useEffect(() => {
    if (open) {
      fetchTeamMembers();
      setStep(1);
    }
  }, [open]);

  async function fetchTeamMembers() {
    setLoadingTeam(true);
    try {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id, role")
        .in("role", ["marketing", "marketing_lead", "corretor"]);

      if (!roles || roles.length === 0) { setTeamMembers([]); return; }

      const userIds = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name")
        .in("id", userIds);

      const { data: tasks } = await supabase
        .from("marketing_tasks")
        .select("assignee_id, status")
        .in("assignee_id", userIds)
        .eq("status", "pending");

      const taskCount: Record<string, number> = {};
      (tasks ?? []).forEach((t: any) => {
        if (t.assignee_id) taskCount[t.assignee_id] = (taskCount[t.assignee_id] ?? 0) + 1;
      });

      const roleMap: Record<string, string> = {};
      roles.forEach((r) => { roleMap[r.user_id] = r.role; });

      setTeamMembers(
        (profiles ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          role: roleMap[p.id] ?? "marketing",
          task_count: taskCount[p.id] ?? 0,
        })).sort((a, b) => a.task_count - b.task_count)
      );
    } finally {
      setLoadingTeam(false);
    }
  }

  function generateRecurrenceDates(startDate: string): string[] {
    const dates: string[] = [startDate];
    if (form.recurrence_type === "none" || !form.recurrence_end_date || !startDate) return dates;

    const start = parseISO(startDate);
    const end = parseISO(form.recurrence_end_date);
    let current = start;

    if (form.recurrence_type === "daily") {
      while (true) { current = addDays(current, 1); if (current > end) break; dates.push(format(current, "yyyy-MM-dd")); }
    } else if (form.recurrence_type === "weekly") {
      const selectedDays = form.recurrence_days;
      if (selectedDays.length > 0) {
        current = addDays(start, 1);
        while (current <= end) { if (selectedDays.includes(current.getDay())) dates.push(format(current, "yyyy-MM-dd")); current = addDays(current, 1); }
      } else {
        while (true) { current = addDays(current, 7); if (current > end) break; dates.push(format(current, "yyyy-MM-dd")); }
      }
    } else if (form.recurrence_type === "monthly") {
      while (true) { current = addMonths(current, 1); if (current > end) break; dates.push(format(current, "yyyy-MM-dd")); }
    } else if (form.recurrence_type === "custom") {
      const interval = form.recurrence_interval || 2;
      while (true) { current = addDays(current, interval); if (current > end) break; dates.push(format(current, "yyyy-MM-dd")); }
    }

    return dates.slice(0, 52); // max 52 cards (1 year weekly)
  }

  async function handleSubmit() {
    if (!form.title.trim()) {
      toast.error("Preencha o título da solicitação.");
      return;
    }
    if (!user) return;

    if (form.recurrence_type !== "none" && !form.recurrence_end_date) {
      toast.error("Defina a data final da repetição.");
      return;
    }

    setSaving(true);
    try {
      const tags = form.tags
        ? form.tags.split(",").map((t) => t.trim()).filter(Boolean)
        : [];

      const defaultTasks = DEFAULT_TASKS[form.type] ?? DEFAULT_TASKS.OTHER;
      const dates = generateRecurrenceDates(form.due_date || format(new Date(), "yyyy-MM-dd"));

      for (const date of dates) {
        const titleSuffix = dates.length > 1 ? ` (${format(parseISO(date), "dd/MM")})` : "";
        const { error: rpcError } = await supabase.rpc("create_marketing_request_with_tasks", {
          p_title: form.title.trim() + titleSuffix,
          p_description: form.description.trim() || null,
          p_type: form.type,
          p_channel: form.channel,
          p_priority: "MEDIUM",
          p_due_date: `${date}T12:00:00`,
          p_tags: tags,
          p_property_code: form.property_code.trim() || null,
          p_lead_id: leadId ?? null,
          p_tasks: defaultTasks,
          p_assignee_id: form.assignee_id || null,
        });

        if (rpcError) throw rpcError;
      }

      const countMsg = dates.length > 1 ? ` (${dates.length} cards criados)` : "";
      toast.success("Solicitação criada com sucesso! 🎉" + countMsg);
      setForm({
        title: "",
        description: "",
        type: "CREATIVE",
        channel: "INSTAGRAM",
        due_date: "",
        tags: "",
        property_code: propertyCode ?? "",
        assignee_id: "",
        recurrence_type: "none",
        recurrence_days: [],
        recurrence_interval: 2,
        recurrence_end_date: "",
      });
      onOpenChange(false);
      onSuccess?.();
    } catch (err: any) {
      toast.error("Erro ao criar solicitação: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  const selectedMember = teamMembers.find((m) => m.id === form.assignee_id);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            Solicitar Marketing
          </DialogTitle>
          <div className="flex items-center gap-2 pt-2">
            <div className={cn("flex items-center gap-1.5 text-xs font-medium", step === 1 ? "text-primary" : "text-muted-foreground")}>
              <span className={cn("w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold", step === 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>1</span>
              Informações
            </div>
            <div className="h-px flex-1 bg-border" />
            <div className={cn("flex items-center gap-1.5 text-xs font-medium", step === 2 ? "text-primary" : "text-muted-foreground")}>
              <span className={cn("w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold", step === 2 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>2</span>
              Detalhes
            </div>
          </div>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="title">Título *</Label>
              <Input
                id="title"
                placeholder="Ex: Post Instagram - Lançamento Edifício X"
                value={form.title}
                onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label>Tipo</Label>
                <Select value={form.type} onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CREATIVE">Criativo</SelectItem>
                    <SelectItem value="VIDEO">Vídeo</SelectItem>
                    <SelectItem value="PHOTO">Foto</SelectItem>
                    <SelectItem value="COPY">Copy</SelectItem>
                    <SelectItem value="EDIT">Edição</SelectItem>
                    <SelectItem value="POST">Post</SelectItem>
                    <SelectItem value="OTHER">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Canal</Label>
                <Select value={form.channel} onValueChange={(v) => setForm((f) => ({ ...f, channel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INSTAGRAM">📸 Instagram</SelectItem>
                    <SelectItem value="TIKTOK">🎵 TikTok</SelectItem>
                    <SelectItem value="YOUTUBE">▶️ YouTube</SelectItem>
                    <SelectItem value="SITE">🌐 Site</SelectItem>
                    <SelectItem value="PORTAIS">🏠 Portais</SelectItem>
                    <SelectItem value="OTHER">📢 Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Assignee selector */}
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5">
                <UserCheck className="h-3.5 w-3.5 text-primary" />
                Responsável
              </Label>
              {loadingTeam ? (
                <div className="flex items-center gap-2 text-sm text-muted-foreground py-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando equipe...
                </div>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto rounded-lg border p-1.5">
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, assignee_id: "" }))}
                    className={cn(
                      "w-full flex items-center gap-2 px-2.5 py-2 rounded-md text-left text-sm transition-colors",
                      !form.assignee_id
                        ? "bg-primary/10 border border-primary/30"
                        : "hover:bg-muted/50"
                    )}
                  >
                    <span className="text-muted-foreground">Sem responsável (Briefing)</span>
                  </button>
                  {teamMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, assignee_id: m.id }))}
                      className={cn(
                        "w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors",
                        form.assignee_id === m.id
                          ? "bg-primary/10 border border-primary/30"
                          : "hover:bg-muted/50"
                      )}
                    >
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarFallback className="bg-accent/20 text-accent-foreground text-[10px] font-semibold">
                          {m.name.slice(0, 2).toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-sm font-medium truncate flex-1">{m.name}</span>
                      <Badge variant="outline" className={cn(
                        "text-[10px] capitalize shrink-0",
                        m.role === "marketing_lead" ? "border-primary/40 text-primary" :
                        m.role === "corretor" ? "border-warning/40 text-warning" : ""
                      )}>
                        {m.role === "marketing_lead" ? "Lead" : m.role === "corretor" ? "Corretor" : "Mkt"}
                      </Badge>
                      <span className="text-[10px] text-muted-foreground shrink-0">
                        {m.task_count} pend.
                      </span>
                    </button>
                  ))}
                </div>
              )}
              {selectedMember && (
                <p className="text-xs text-muted-foreground">
                  ✅ O card será criado direto em <strong>Produção</strong> e atribuído a <strong>{selectedMember.name}</strong> (+5 pts gamificação).
                </p>
              )}
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
              <Button onClick={() => { if (!form.title.trim()) { toast.error("Preencha o título."); return; } setStep(2); }}>
                Próximo →
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="description">Briefing</Label>
              <Textarea
                id="description"
                placeholder="Descreva o que precisa ser criado, referências, detalhes do imóvel..."
                value={form.description}
                onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                className="min-h-[100px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="due_date">Prazo</Label>
                <Input
                  id="due_date"
                  type="date"
                  min={format(new Date(), "yyyy-MM-dd")}
                  value={form.due_date}
                  onChange={(e) => setForm((f) => ({ ...f, due_date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="property_code">Código do Imóvel</Label>
                <Input
                  id="property_code"
                  placeholder="Ex: APT-123"
                  value={form.property_code}
                  onChange={(e) => setForm((f) => ({ ...f, property_code: e.target.value }))}
                />
              </div>
            </div>

            {/* Recurrence */}
            <div className="rounded-lg border p-3 bg-muted/30 space-y-3">
              <div className="flex items-center gap-2">
                <Repeat className="h-4 w-4 text-primary" />
                <p className="text-sm font-medium">Repetição</p>
              </div>
              <Select value={form.recurrence_type} onValueChange={(v) => setForm((f) => ({ ...f, recurrence_type: v }))}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Não repetir</SelectItem>
                  <SelectItem value="daily">Diariamente</SelectItem>
                  <SelectItem value="weekly">Semanalmente</SelectItem>
                  <SelectItem value="monthly">Mensalmente</SelectItem>
                  <SelectItem value="custom">Personalizado (a cada X dias)</SelectItem>
                </SelectContent>
              </Select>

              {form.recurrence_type === "weekly" && (
                <div>
                  <Label className="text-xs text-muted-foreground">Dias da semana</Label>
                  <div className="flex gap-1 mt-1">
                    {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((label, idx) => {
                      const isSelected = form.recurrence_days.includes(idx);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setForm((f) => ({
                            ...f,
                            recurrence_days: isSelected
                              ? f.recurrence_days.filter((d) => d !== idx)
                              : [...f.recurrence_days, idx],
                          }))}
                          className={cn(
                            "w-8 h-8 rounded-full text-[10px] font-medium transition-colors border",
                            isSelected ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted border-border"
                          )}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {form.recurrence_type === "custom" && (
                <div>
                  <Label className="text-xs text-muted-foreground">A cada quantos dias?</Label>
                  <Input
                    type="number"
                    min={2}
                    max={365}
                    className="mt-1 h-8 text-xs w-24"
                    value={form.recurrence_interval}
                    onChange={(e) => setForm((f) => ({ ...f, recurrence_interval: parseInt(e.target.value) || 2 }))}
                  />
                </div>
              )}

              {form.recurrence_type !== "none" && (
                <div>
                  <Label className="text-xs text-muted-foreground">Data final da repetição *</Label>
                  <Input
                    type="date"
                    className="mt-1 h-8 text-xs"
                    value={form.recurrence_end_date}
                    min={form.due_date}
                    onChange={(e) => setForm((f) => ({ ...f, recurrence_end_date: e.target.value }))}
                  />
                  {form.due_date && form.recurrence_end_date && (
                    <p className="text-[10px] text-muted-foreground mt-1">
                      📋 {generateRecurrenceDates(form.due_date).length} cards serão criados
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="tags">Tags (separadas por vírgula)</Label>
              <Input
                id="tags"
                placeholder="Ex: lançamento, venda, zona sul"
                value={form.tags}
                onChange={(e) => setForm((f) => ({ ...f, tags: e.target.value }))}
              />
            </div>

            <DialogFooter>
              <Button variant="outline" onClick={() => setStep(1)}>← Voltar</Button>
              <Button onClick={handleSubmit} disabled={saving || (form.recurrence_type !== "none" && !form.recurrence_end_date)}>
                {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                {form.recurrence_type !== "none" ? "Criar Cards Recorrentes" : "Enviar Solicitação"}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
