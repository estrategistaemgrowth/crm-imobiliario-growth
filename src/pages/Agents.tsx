import { useState, useEffect } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  Trophy, Target, Users, Loader2, UserPlus,
  Mail, Phone, CreditCard, Calendar, TrendingUp, CheckCircle2,
  Clock,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const EDGE_BASE = `https://${PROJECT_ID}.supabase.co/functions/v1`;

interface AgentProfile {
  id: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  phone: string | null;
  creci: string | null;
  created_at: string;
  department: string;
  receives_leads: boolean;
}

interface AgentWithStats {
  profile: AgentProfile;
  quota: {
    base_limit: number;
    bonus_limit: number;
    released_count: number;
    penalty_applied: boolean;
  } | null;
  score: {
    total_points: number;
    level: number;
    streak: number;
  } | null;
  leadStats: {
    total: number;
    qualified: number;
  };
  taskStats: {
    done: number;
    total: number;
  };
}

function getInitials(name: string) {
  return name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
}

/* ─── Agent Detail Modal ─── */
function AgentDetailModal({ agent, open, onClose }: { agent: AgentWithStats | null; open: boolean; onClose: () => void }) {
  if (!agent) return null;
  const { profile, quota, score, leadStats, taskStats } = agent;
  const totalLimit = (quota?.base_limit ?? 10) + (quota?.bonus_limit ?? 0);
  const quotaProgress = quota ? Math.round((quota.released_count / totalLimit) * 100) : 0;
  const taskProgress = taskStats.total > 0 ? Math.round((taskStats.done / taskStats.total) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="sr-only">Detalhes do Corretor</DialogTitle>
        </DialogHeader>

        {/* Profile header */}
        <div className="flex flex-col items-center text-center gap-3 pb-4">
          <Avatar className="h-20 w-20 text-2xl">
            <AvatarImage src={profile.avatar_url ?? undefined} alt={profile.name} />
            <AvatarFallback className="bg-gradient-to-br from-primary/20 to-accent/20 text-xl font-bold">
              {getInitials(profile.name)}
            </AvatarFallback>
          </Avatar>
          <div>
            <h2 className="text-xl font-bold">{profile.name}</h2>
            {profile.email && (
              <p className="text-sm text-muted-foreground flex items-center justify-center gap-1">
                <Mail className="h-3.5 w-3.5" /> {profile.email}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2 justify-center">
            {profile.creci && (
              <Badge variant="outline" className="gap-1 text-xs">
                <CreditCard className="h-3 w-3" /> CRECI: {profile.creci}
              </Badge>
            )}
            {profile.phone && (
              <Badge variant="outline" className="gap-1 text-xs">
                <Phone className="h-3 w-3" /> {profile.phone}
              </Badge>
            )}
            {score && (
              <Badge className="gap-1 text-xs bg-primary/10 text-primary border-primary/20" variant="outline">
                <Trophy className="h-3 w-3" /> Nível {score.level} · {score.total_points} pts
              </Badge>
            )}
          </div>
        </div>

        <Separator />

        {/* Stats grid */}
        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="rounded-lg bg-muted/50 p-3 text-center">
            <p className="text-2xl font-bold">{leadStats.total}</p>
            <p className="text-xs text-muted-foreground">Leads Totais</p>
          </div>
          <div className="rounded-lg bg-success/5 p-3 text-center">
            <p className="text-2xl font-bold text-success">{leadStats.qualified}</p>
            <p className="text-xs text-muted-foreground">Qualificados</p>
          </div>
        </div>

        {/* Quota */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground flex items-center gap-1"><Clock className="h-3.5 w-3.5" /> Cota do dia</span>
            <span className="font-medium">{quota?.released_count ?? 0}/{totalLimit}</span>
          </div>
          <Progress
            value={quotaProgress}
            variant={quotaProgress >= 100 ? "default" : "success"}
            size="sm"
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Base: {quota?.base_limit ?? 10}</span>
            <span>Bônus: +{quota?.bonus_limit ?? 0}</span>
          </div>
        </div>

        {/* Tasks */}
        {taskStats.total > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" /> Tarefas concluídas</span>
              <span className="font-medium">{taskStats.done}/{taskStats.total}</span>
            </div>
            <Progress value={taskProgress} variant="success" size="sm" />
          </div>
        )}

        {/* Extra info */}
        <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2">
          <Calendar className="h-3.5 w-3.5" />
          <span>Cadastrado em {new Date(profile.created_at).toLocaleDateString("pt-BR")}</span>
          {score && score.streak > 0 && (
            <>
              <span>·</span>
              <TrendingUp className="h-3.5 w-3.5" />
              <span>Streak: {score.streak} dias</span>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function Agents() {
  const [agents, setAgents] = useState<AgentWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", department: "vendas" });
  const [selectedAgent, setSelectedAgent] = useState<AgentWithStats | null>(null);
  const [departmentFilter, setDepartmentFilter] = useState<"all" | "vendas" | "aluguel">("all");

  useEffect(() => {
    fetchAgents();
  }, []);

  async function fetchAgents() {
    setLoading(true);
    try {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "corretor");

      if (!roles || roles.length === 0) {
        setAgents([]);
        return;
      }

      const userIds = roles.map((r) => r.user_id);
      const today = new Date().toISOString().split("T")[0];

      const [profilesRes, quotasRes, leadsRes, tasksRes, scoresRes] = await Promise.all([
        supabase.from("profiles").select("id, name, email, avatar_url, phone, creci, created_at, department, receives_leads").in("id", userIds),
        supabase.from("daily_quota").select("*").in("user_id", userIds).eq("date", today),
        supabase.from("leads").select("assigned_to, status").in("assigned_to", userIds),
        supabase.from("lead_tasks").select("user_id, status").in("user_id", userIds).neq("status", "cancelled"),
        supabase.from("agent_scores").select("*").in("user_id", userIds),
      ]);

      const profiles = (profilesRes.data ?? []) as AgentProfile[];
      const quotas = quotasRes.data ?? [];
      const leads = leadsRes.data ?? [];
      const tasks = tasksRes.data ?? [];
      const scores = scoresRes.data ?? [];

      const result: AgentWithStats[] = profiles.map((profile) => {
        const quota = quotas.find((q) => q.user_id === profile.id) ?? null;
        const score = scores.find((s) => s.user_id === profile.id) ?? null;
        const agentLeads = leads.filter((l) => l.assigned_to === profile.id);
        const agentTasks = tasks.filter((t) => t.user_id === profile.id);

        return {
          profile,
          quota,
          score,
          leadStats: {
            total: agentLeads.length,
            qualified: agentLeads.filter((l) => l.status === "qualificado").length,
          },
          taskStats: {
            done: agentTasks.filter((t) => t.status === "done").length,
            total: agentTasks.length,
          },
        };
      });

      setAgents(result);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddAgent() {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error("Nome e email são obrigatórios.");
      return;
    }
    if (form.password && form.password.length < 6) {
      toast.error("A senha deve ter pelo menos 6 caracteres.");
      return;
    }
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE}/admin-invite-agent`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password || undefined,
          department: form.department,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao criar corretor");

      toast.success(`Corretor ${form.name} adicionado com sucesso!`);
      setAddOpen(false);
      setForm({ name: "", email: "", password: "", department: "vendas" });
      fetchAgents();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleDepartment(agentId: string, currentDept: string) {
    const newDept = currentDept === "vendas" ? "aluguel" : "vendas";
    try {
      const { error } = await supabase
        .from("profiles")
        .update({ department: newDept })
        .eq("id", agentId);
      if (error) throw error;
      toast.success(`Departamento alterado para ${newDept === "vendas" ? "Vendas" : "Aluguel"}`);
      fetchAgents();
    } catch (err: any) {
      toast.error("Erro ao alterar departamento: " + err.message);
    }
  }

  async function handleToggleReceivesLeads(agentId: string, currentValue: boolean) {
    const newValue = !currentValue;
    // Optimistic update
    setAgents((prev) =>
      prev.map((a) =>
        a.profile.id === agentId
          ? { ...a, profile: { ...a.profile, receives_leads: newValue } }
          : a
      )
    );
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE}/admin-update-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ user_id: agentId, receives_leads: newValue }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao atualizar");

      // When pausing, redistribute unattended leads
      if (!newValue) {
        try {
          const { data: redistResult } = await supabase.rpc("redistribute_paused_agent_leads", { p_agent_id: agentId });
          const result = redistResult as Record<string, any> | null;
          const total = (result?.distributed ?? 0) + (result?.returned_to_pool ?? 0);
          if (total > 0) {
            toast.info(`${total} lead${total > 1 ? "s" : ""} sem atendimento redistribuído${total > 1 ? "s" : ""}: ${result?.distributed ?? 0} reatribuído${(result?.distributed ?? 0) > 1 ? "s" : ""}, ${result?.returned_to_pool ?? 0} ao pool.`, { duration: 6000 });
          }
        } catch (redistErr: any) {
          console.error("Erro ao redistribuir leads:", redistErr);
        }
      }

      toast.success(newValue ? "Corretor ativado na distribuição" : "Corretor pausado na distribuição");
    } catch (err: any) {
      // Revert
      setAgents((prev) =>
        prev.map((a) =>
          a.profile.id === agentId
            ? { ...a, profile: { ...a.profile, receives_leads: currentValue } }
            : a
        )
      );
      toast.error("Erro: " + err.message);
    }
  }

  const filteredAgents = departmentFilter === "all"
    ? agents
    : agents.filter((a) => a.profile.department === departmentFilter);

  return (
    <AppLayout>
      <PageHeader
        title="Gestão de Corretores"
        description="Acompanhe a performance e cota do time"
        action={
          <Button className="gap-2" onClick={() => setAddOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Adicionar Corretor
          </Button>
        }
      />

      {/* Department filter */}
      <div className="flex gap-2 mb-6">
        {(["all", "vendas", "aluguel"] as const).map((dept) => (
          <Button
            key={dept}
            variant={departmentFilter === dept ? "default" : "outline"}
            size="sm"
            onClick={() => setDepartmentFilter(dept)}
          >
            {dept === "all" ? "Todos" : dept === "vendas" ? "Vendas" : "Aluguel"}
            {dept !== "all" && (
              <Badge variant="secondary" className="ml-1.5 text-xs px-1.5">
                {agents.filter((a) => a.profile.department === dept).length}
              </Badge>
            )}
          </Button>
        ))}
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3 mb-8">
        <div className="card-premium rounded-xl border-l-4 border-l-primary p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shadow-[0_0_12px_hsl(var(--primary)/0.15)]">
              <Users className="h-5 w-5 text-primary" />
            </div>
            <div>
              <p className="text-2xl font-bold">{filteredAgents.length}</p>
              <p className="text-sm text-muted-foreground">Corretores Ativos</p>
            </div>
          </div>
        </div>
        <div className="card-premium rounded-xl border-l-4 border-l-success p-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-success/10 flex items-center justify-center shadow-[0_0_12px_hsl(var(--success)/0.15)]">
              <Target className="h-5 w-5 text-success" />
            </div>
            <div>
              <p className="text-2xl font-bold">
                {filteredAgents.reduce((acc, a) => acc + a.leadStats.qualified, 0)}
              </p>
              <p className="text-sm text-muted-foreground">Leads Qualificados</p>
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : agents.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <Users className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="font-semibold mb-2">Nenhum corretor cadastrado</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Adicione corretores para que apareçam aqui.
          </p>
          <Button onClick={() => setAddOpen(true)} className="gap-2">
            <UserPlus className="h-4 w-4" />
            Adicionar primeiro corretor
          </Button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredAgents.map((agent) => {
            const { profile, quota, score, leadStats, taskStats } = agent;
            const totalLimit = (quota?.base_limit ?? 10) + (quota?.bonus_limit ?? 0);
            const quotaProgress = quota ? Math.round((quota.released_count / totalLimit) * 100) : 0;
            const taskProgress = taskStats.total > 0 ? Math.round((taskStats.done / taskStats.total) * 100) : 0;

            return (
              <div key={profile.id}
                className={cn("card-premium rounded-xl overflow-hidden cursor-pointer", !profile.receives_leads && "opacity-60")}
                onClick={() => setSelectedAgent(agent)}>
                {/* Header */}
                <div className="p-6 border-b">
                  <div className="flex items-start gap-4">
                    <Avatar className="h-12 w-12 shrink-0">
                      <AvatarImage src={profile.avatar_url ?? undefined} alt={profile.name} />
                      <AvatarFallback className="bg-gradient-to-br from-primary/20 to-accent/20 text-lg font-bold">
                        {getInitials(profile.name)}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold truncate">{profile.name}</h3>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] px-1.5 py-0 shrink-0",
                            profile.department === "vendas"
                              ? "border-success/40 text-success bg-success/5"
                              : "border-primary/40 text-primary bg-primary/5"
                          )}
                        >
                          {profile.department === "vendas" ? "Vendas" : "Aluguel"}
                        </Badge>
                        {score && (
                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 shrink-0 gap-1 border-primary/30 text-primary bg-primary/5">
                            <Trophy className="h-3 w-3" />
                            Nv {score.level} · {score.total_points} pts
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm text-muted-foreground truncate">{profile.email}</p>
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleDepartment(profile.id, profile.department);
                          }}
                        >
                          Trocar → {profile.department === "vendas" ? "Aluguel" : "Vendas"}
                        </Button>
                      </div>
                    </div>
                    {/* Receives leads toggle */}
                    <div className="flex items-center justify-end pt-1" onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center gap-2">
                        <span className={cn("text-xs", profile.receives_leads ? "text-success" : "text-muted-foreground")}>
                          {profile.receives_leads ? "Recebendo leads" : "Pausado"}
                        </span>
                        <Switch
                          checked={profile.receives_leads}
                          onCheckedChange={() => handleToggleReceivesLeads(profile.id, profile.receives_leads)}
                          className="scale-90"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Stats */}
                <div className="p-6 space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-center">
                    <div className="rounded-lg bg-muted/50 p-3">
                      <p className="text-xl font-bold">{leadStats.total}</p>
                      <p className="text-xs text-muted-foreground">Leads Totais</p>
                    </div>
                    <div className="rounded-lg bg-success/5 p-3">
                      <p className="text-xl font-bold text-success">{leadStats.qualified}</p>
                      <p className="text-xs text-muted-foreground">Qualificados</p>
                    </div>
                  </div>

                  {/* Quota progress */}
                  <div>
                    <div className="flex items-center justify-between text-sm mb-2">
                      <span className="text-muted-foreground">Cota do dia</span>
                      <span className="font-medium">
                        {quota?.released_count ?? 0}/{totalLimit}
                      </span>
                    </div>
                    <Progress
                      value={quotaProgress}
                      variant={quotaProgress >= 100 ? "default" : "success"}
                      size="sm"
                    />
                    <div className="flex justify-between text-xs text-muted-foreground mt-1">
                      <span>Base: {quota?.base_limit ?? 10}</span>
                      <span>Bônus: +{quota?.bonus_limit ?? 0}</span>
                    </div>
                  </div>

                  {/* Task progress */}
                  {taskStats.total > 0 && (
                    <div>
                      <div className="flex items-center justify-between text-sm mb-2">
                        <span className="text-muted-foreground">Tarefas concluídas</span>
                        <span className="font-medium">{taskStats.done}/{taskStats.total}</span>
                      </div>
                      <Progress value={taskProgress} variant="success" size="sm" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Agent Detail Modal */}
      <AgentDetailModal agent={selectedAgent} open={!!selectedAgent} onClose={() => setSelectedAgent(null)} />

      {/* Add Agent Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Adicionar Corretor
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Nome completo <span className="text-destructive">*</span></Label>
              <Input
                placeholder="Ex: João Silva"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Email <span className="text-destructive">*</span></Label>
              <Input
                type="email"
                placeholder="joao@empresa.com"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label>Senha inicial</Label>
              <Input
                type="password"
                placeholder="Deixe em branco para gerar automaticamente"
                value={form.password}
                onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground">
                Se não informar, uma senha aleatória será gerada.
              </p>
            </div>
            <div className="space-y-2">
              <Label>Departamento <span className="text-destructive">*</span></Label>
              <div className="flex gap-2">
                {(["vendas", "aluguel"] as const).map((dept) => (
                  <Button
                    key={dept}
                    type="button"
                    variant={form.department === dept ? "default" : "outline"}
                    size="sm"
                    className="flex-1"
                    onClick={() => setForm((f) => ({ ...f, department: dept }))}
                  >
                    {dept === "vendas" ? "Vendas" : "Aluguel"}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleAddAgent} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Criar corretor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
