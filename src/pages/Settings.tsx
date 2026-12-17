import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Bot,
  Bell,
  Save,
  AlertTriangle,
  Clock,
  DollarSign,
  Users,
  MessageSquare,
  MessageCircle,
  Loader2,
  Plus,
  Trash2,
  Trophy,
  Zap,
  Target,
  Pencil,
  Check,
  CheckCircle,
  X,
  GripVertical,
  Activity,
  RefreshCw,
  Copy,
  Globe,
  Code2,
  Terminal,
  ChevronDown,
  ChevronUp,
  Info,
  Edit3,
  MapPin,
  ArrowDownCircle,
  ArrowUpCircle,
  UserPlus,
  Shield,
  Megaphone,
  UserCog,
  Building2,
  ArrowRight,
  Wifi,
  WifiOff,
  QrCode,
  Tag,
  Play,
  Power,
  FileText,
  Calendar,
  Ban,
  ShieldBan,
  ClipboardList,
  SlidersHorizontal,
  ArrowUpDown,
  Star,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AISettingsTab } from "@/components/settings/AISettingsTab";

// ─── Types ───────────────────────────────────────────────────────────────────

interface ObjectionCategory {
  id: string;
  label: string;
  description: string | null;
  active: boolean;
  sort_order: number;
}
interface AlertSettings {
  highCPL: boolean;
  lowSLA: boolean;
  noFirstContact: boolean;
  stuckLeads: boolean;
  cplThreshold: number;
  slaThreshold: number;
}

interface TaskPoints {
  FIRST_MESSAGE_SENT: number;
  FOLLOWUP_SCHEDULED: number;
  OBJECTION_LOGGED: number;
  VISIT_SCHEDULED: number;
  FOLLOWUP_DONE: number;
  PROPOSAL_SENT: number;
}

interface QuotaSettings {
  base_limit: number;
  min_completion_pct: number;
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Settings() {
  const { isAdmin } = useAuth();
  const [searchParams] = useSearchParams();
  const defaultTab = searchParams.get("tab") ?? "objections";

  return (
    <AppLayout>
      <PageHeader
        title="Configurações"
        description="Gerencie objeções, alertas, gamificação, integrações e dados da imobiliária"
      />
      <Tabs defaultValue={defaultTab} className="space-y-6">
        <TabsList className="flex flex-wrap gap-1 h-auto w-full justify-start overflow-x-auto">
          <TabsTrigger value="objections" className="gap-2">
            <MessageSquare className="h-4 w-4" />
            Objeções
          </TabsTrigger>
          {isAdmin && (
            <>
              <TabsTrigger value="users" className="gap-2">
                <UserCog className="h-4 w-4" />
                Usuários
              </TabsTrigger>
              <TabsTrigger value="distribution" className="gap-2">
                <SlidersHorizontal className="h-4 w-4" />
                Distribuição
              </TabsTrigger>
              <TabsTrigger value="notifications" className="gap-2">
                <Bell className="h-4 w-4" />
                Notificações
              </TabsTrigger>
              <TabsTrigger value="gamification" className="gap-2">
                <Trophy className="h-4 w-4" />
                Gamificação
              </TabsTrigger>
              <TabsTrigger value="integrations" className="gap-2">
                <Zap className="h-4 w-4" />
                Integrações
              </TabsTrigger>
              <TabsTrigger value="whatsapp" className="gap-2">
                <MessageCircle className="h-4 w-4" />
                WhatsApp
              </TabsTrigger>
              <TabsTrigger value="meta-ads" className="gap-2">
                <Target className="h-4 w-4" />
                Tráfego Pago
              </TabsTrigger>
              <TabsTrigger value="ai-settings" className="gap-2">
                <Bot className="h-4 w-4" />
                IA
              </TabsTrigger>
            </>
          )}
        </TabsList>

        <TabsContent value="objections">
          <ObjectionsTab isAdmin={isAdmin} />
        </TabsContent>
        {isAdmin && (
          <>
            <TabsContent value="users">
              <UsersTab />
            </TabsContent>
            <TabsContent value="distribution">
              <LeadDistributionTab />
            </TabsContent>
            <TabsContent value="notifications">
              <NotificationsTab />
            </TabsContent>
            <TabsContent value="gamification">
              <GamificationTab />
            </TabsContent>
            <TabsContent value="integrations">
              <IntegrationsTab />
            </TabsContent>
            <TabsContent value="whatsapp">
              <WhatsAppTab />
            </TabsContent>
            <TabsContent value="meta-ads">
              <MetaAdsTab />
            </TabsContent>
            <TabsContent value="ai-settings">
              <AISettingsTab />
            </TabsContent>
          </>
        )}
      </Tabs>
    </AppLayout>
  );
}

// ─── Distribuição de Leads ────────────────────────────────────────────────────

interface CorretorDistrib {
  id: string;
  name: string;
  receives_leads: boolean;
  distribution_priority: number | null;
}

interface KeywordPref {
  id: string;
  user_id: string;
  keyword: string;
  match_property_code: boolean;
  match_campaign: boolean;
  priority: number;
  active: boolean;
}

const PRIORITY_OPTIONS = [
  { value: "1", label: "Alta Prioridade", description: "Recebe leads antes dos demais", color: "text-success" },
  { value: "2", label: "Prioridade 2", description: "Recebe depois da alta prioridade", color: "text-primary" },
  { value: "null", label: "Normal (Roleta)", description: "Entra na distribuição padrão", color: "text-muted-foreground" },
];

function LeadDistributionTab() {
  const [corretores, setCorretores] = useState<CorretorDistrib[]>([]);
  const [keywords, setKeywords] = useState<KeywordPref[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [addKwUserId, setAddKwUserId] = useState<string | null>(null);
  const [newKw, setNewKw] = useState({ keyword: "", match_property_code: true, match_campaign: true });
  const [addingKw, setAddingKw] = useState(false);

  useEffect(() => { load(); }, []);

  async function load() {
    setLoading(true);
    try {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "corretor");
      if (!roles || roles.length === 0) { setCorretores([]); return; }
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, receives_leads, distribution_priority")
        .in("id", ids)
        .order("name");
      setCorretores((profiles ?? []) as CorretorDistrib[]);

      const { data: kws } = await supabase
        .from("corretor_lead_preferences")
        .select("*")
        .in("user_id", ids)
        .order("priority");
      setKeywords((kws ?? []) as KeywordPref[]);
    } finally {
      setLoading(false);
    }
  }

  async function savePriority(userId: string, value: string) {
    setSaving(userId + "_priority");
    const priority = value === "null" ? null : Number(value);
    const { error } = await supabase
      .from("profiles")
      .update({ distribution_priority: priority })
      .eq("id", userId);
    if (error) { toast.error("Erro ao salvar prioridade"); }
    else {
      toast.success("Prioridade atualizada");
      setCorretores((prev) => prev.map((c) => c.id === userId ? { ...c, distribution_priority: priority } : c));
    }
    setSaving(null);
  }

  async function saveReceivesLeads(userId: string, val: boolean) {
    setSaving(userId + "_recv");
    const { error } = await supabase
      .from("profiles")
      .update({ receives_leads: val })
      .eq("id", userId);
    if (error) { toast.error("Erro ao salvar"); }
    else {
      toast.success(val ? "Corretor habilitado na distribuição" : "Corretor removido da distribuição");
      setCorretores((prev) => prev.map((c) => c.id === userId ? { ...c, receives_leads: val } : c));
    }
    setSaving(null);
  }

  async function addKeyword(userId: string) {
    if (!newKw.keyword.trim()) { toast.error("Informe a palavra-chave"); return; }
    setAddingKw(true);
    const { data, error } = await supabase
      .from("corretor_lead_preferences")
      .upsert({
        user_id: userId,
        keyword: newKw.keyword.trim(),
        match_property_code: newKw.match_property_code,
        match_campaign: newKw.match_campaign,
        priority: 10,
        active: true,
      }, { onConflict: "user_id,keyword" })
      .select()
      .single();
    if (error) { toast.error("Erro ao salvar preferência"); }
    else {
      toast.success(`Palavra-chave "${newKw.keyword}" adicionada`);
      setKeywords((prev) => [...prev.filter((k) => !(k.user_id === userId && k.keyword === newKw.keyword.trim())), data as KeywordPref]);
      setNewKw({ keyword: "", match_property_code: true, match_campaign: true });
      setAddKwUserId(null);
    }
    setAddingKw(false);
  }

  async function deleteKeyword(id: string, keyword: string) {
    const { error } = await supabase.from("corretor_lead_preferences").delete().eq("id", id);
    if (error) { toast.error("Erro ao remover"); }
    else {
      toast.success(`"${keyword}" removida`);
      setKeywords((prev) => prev.filter((k) => k.id !== id));
    }
  }

  if (loading) return (
    <div className="flex items-center justify-center py-16">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-xl border bg-card p-6">
        <div className="flex items-center gap-2 mb-2">
          <SlidersHorizontal className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Priorização de Leads por Corretor</h2>
        </div>
        <p className="text-sm text-muted-foreground">
          Configure a ordem de prioridade dos corretores na fila de distribuição automática. O sistema segue 3 camadas:
        </p>
        <div className="mt-3 grid gap-2 md:grid-cols-3 text-xs">
          <div className="rounded-lg bg-success/10 border border-success/20 p-3">
            <p className="font-semibold text-success mb-1">1ª — Palavra-chave</p>
            <p className="text-muted-foreground">Corretor com preferência cadastrada que casa com o imóvel/campanha do lead</p>
          </div>
          <div className="rounded-lg bg-primary/10 border border-primary/20 p-3">
            <p className="font-semibold text-primary mb-1">2ª — Prioridade Global</p>
            <p className="text-muted-foreground">Corretor com nível de prioridade definido (Alta, Prioridade 2…)</p>
          </div>
          <div className="rounded-lg bg-muted border p-3">
            <p className="font-semibold mb-1">3ª — Roleta Normal</p>
            <p className="text-muted-foreground">Demais corretores, distribuídos por menor cota do dia</p>
          </div>
        </div>
      </div>

      {/* Corretores */}
      <div className="space-y-3">
        {corretores.map((c) => {
          const userKws = keywords.filter((k) => k.user_id === c.id && k.active);
          const isAddingKwHere = addKwUserId === c.id;
          const priorityValue = c.distribution_priority === null ? "null" : String(c.distribution_priority);
          const priorityOpt = PRIORITY_OPTIONS.find((o) => o.value === priorityValue) ?? PRIORITY_OPTIONS[2];

          return (
            <div key={c.id} className={cn(
              "rounded-xl border bg-card p-5 transition-all",
              !c.receives_leads && "opacity-60"
            )}>
              <div className="flex items-start gap-4 flex-wrap">
                {/* Nome + toggle */}
                <div className="flex-1 min-w-[180px]">
                  <div className="flex items-center gap-2 mb-1">
                    <p className="font-medium">{c.name}</p>
                    {!c.receives_leads && <Badge variant="outline" className="text-[10px]">Sem distribuição</Badge>}
                    {c.distribution_priority === 1 && <Badge variant="success" className="text-[10px]">Alta Prioridade</Badge>}
                    {c.distribution_priority === 2 && <Badge variant="default" className="text-[10px]">Prioridade 2</Badge>}
                  </div>
                  <div className="flex items-center gap-2 mt-2">
                    <Switch
                      id={`recv-${c.id}`}
                      checked={c.receives_leads}
                      onCheckedChange={(v) => saveReceivesLeads(c.id, v)}
                      disabled={saving === c.id + "_recv"}
                    />
                    <Label htmlFor={`recv-${c.id}`} className="text-xs text-muted-foreground cursor-pointer">
                      {c.receives_leads ? "Recebe leads" : "Pausado"}
                    </Label>
                  </div>
                </div>

                {/* Seletor de prioridade */}
                {c.receives_leads && (
                  <div className="w-52">
                    <Label className="text-xs text-muted-foreground mb-1 block">Prioridade na fila</Label>
                    <Select
                      value={priorityValue}
                      onValueChange={(v) => savePriority(c.id, v)}
                      disabled={saving === c.id + "_priority"}
                    >
                      <SelectTrigger className="h-9 text-sm">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PRIORITY_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            <span className={opt.color}>{opt.label}</span>
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-[10px] text-muted-foreground mt-1">{priorityOpt.description}</p>
                  </div>
                )}
              </div>

              {/* Palavras-chave */}
              {c.receives_leads && (
                <div className="mt-4 pt-4 border-t">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                      <Tag className="h-3.5 w-3.5" /> Preferências por palavra-chave
                    </p>
                    {!isAddingKwHere && (
                      <button
                        type="button"
                        onClick={() => { setAddKwUserId(c.id); setNewKw({ keyword: "", match_property_code: true, match_campaign: true }); }}
                        className="text-[11px] text-primary hover:underline flex items-center gap-1"
                      >
                        <Plus className="h-3 w-3" /> Adicionar
                      </button>
                    )}
                  </div>

                  {userKws.length === 0 && !isAddingKwHere && (
                    <p className="text-[11px] text-muted-foreground italic">Nenhuma preferência — entra na fila normal</p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {userKws.map((kw) => (
                      <span key={kw.id} className="inline-flex items-center gap-1 text-[11px] bg-muted/60 border rounded px-2 py-1">
                        <Star className="h-3 w-3 text-warning" />
                        {kw.keyword}
                        {kw.match_property_code && kw.match_campaign && <span className="text-muted-foreground">(imóvel+camp)</span>}
                        {kw.match_property_code && !kw.match_campaign && <span className="text-muted-foreground">(imóvel)</span>}
                        {!kw.match_property_code && kw.match_campaign && <span className="text-muted-foreground">(campanha)</span>}
                        <button type="button" onClick={() => deleteKeyword(kw.id, kw.keyword)} className="ml-1 text-muted-foreground hover:text-destructive">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>

                  {isAddingKwHere && (
                    <div className="mt-3 rounded-lg border bg-muted/20 p-3 space-y-3">
                      <div className="flex gap-2">
                        <Input
                          placeholder="Ex: Centro, Litoral, VENDA CASA..."
                          value={newKw.keyword}
                          onChange={(e) => setNewKw((p) => ({ ...p, keyword: e.target.value }))}
                          className="h-8 text-sm flex-1"
                          onKeyDown={(e) => e.key === "Enter" && addKeyword(c.id)}
                          autoFocus
                        />
                        <Button size="sm" onClick={() => addKeyword(c.id)} disabled={addingKw} className="h-8">
                          {addingKw ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setAddKwUserId(null)} className="h-8">
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <div className="flex gap-4 text-xs">
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={newKw.match_property_code}
                            onChange={(e) => setNewKw((p) => ({ ...p, match_property_code: e.target.checked }))} />
                          Buscar no código do imóvel
                        </label>
                        <label className="flex items-center gap-1.5 cursor-pointer">
                          <input type="checkbox" checked={newKw.match_campaign}
                            onChange={(e) => setNewKw((p) => ({ ...p, match_campaign: e.target.checked }))} />
                          Buscar na campanha/conjunto
                        </label>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Usuários ─────────────────────────────────────────────────────────────────

const PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const EDGE_BASE_USERS = `https://${PROJECT_ID}.supabase.co/functions/v1`;

type UserRole = "corretor" | "admin" | "marketing" | "marketing_lead";

interface UserProfile {
  id: string;
  name: string;
  email: string | null;
  created_at: string;
  role: UserRole;
  receives_leads: boolean;
}

const ROLE_CONFIG: Record<UserRole, { label: string; description: string; icon: React.ReactNode; badgeClass: string }> = {
  corretor: {
    label: "Corretor",
    description: "Acesso ao dashboard de leads, tarefas e gamificação.",
    icon: <Users className="h-5 w-5 text-primary" />,
    badgeClass: "bg-primary/10 text-primary border-primary/20",
  },
  admin: {
    label: "Administrador",
    description: "Acesso total ao sistema, configurações e relatórios.",
    icon: <Shield className="h-5 w-5 text-destructive" />,
    badgeClass: "bg-destructive/10 text-destructive border-destructive/20",
  },
  marketing: {
    label: "Marketing",
    description: "Acesso ao pipeline de marketing e métricas.",
    icon: <Megaphone className="h-5 w-5 text-accent" />,
    badgeClass: "bg-accent/10 text-accent border-accent/20",
  },
  marketing_lead: {
    label: "Líder de Marketing",
    description: "Acesso ao marketing com permissão de gerenciar configurações e equipe.",
    icon: <Megaphone className="h-5 w-5 text-warning" />,
    badgeClass: "bg-warning/10 text-warning border-warning/20",
  },
};

function UsersTab() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "corretor" as UserRole, receives_leads: true });

  // Edit user state
  const [editOpen, setEditOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState({ name: "", email: "", password: "", role: "corretor" as UserRole, receives_leads: true });
  const [saving2, setSaving2] = useState(false);

  // Delete user state
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => { fetchUsers(); }, []);

  async function fetchUsers() {
    setLoading(true);
    try {
      const { data: roles } = await supabase
        .from("user_roles")
        .select("user_id, role");

      if (!roles || roles.length === 0) { setUsers([]); return; }

      const userIds = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, name, email, created_at, receives_leads")
        .in("id", userIds);

      const result: UserProfile[] = (profiles ?? []).map((p) => {
        const roleRow = roles.find((r) => r.user_id === p.id);
        return { ...p, role: (roleRow?.role ?? "corretor") as UserRole, receives_leads: p.receives_leads ?? true };
      }).sort((a, b) => a.name.localeCompare(b.name));

      setUsers(result);
    } finally {
      setLoading(false);
    }
  }

  async function handleAddUser() {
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
      const res = await fetch(`${EDGE_BASE_USERS}/admin-invite-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          password: form.password || undefined,
          role: form.role,
          receives_leads: form.role === "corretor" ? form.receives_leads : true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao criar usuário");

      const roleLabel = ROLE_CONFIG[form.role].label;
      toast.success(`${roleLabel} "${form.name}" adicionado com sucesso!`);
      setAddOpen(false);
      setForm({ name: "", email: "", password: "", role: "corretor", receives_leads: true });
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  function openEditUser(user: UserProfile) {
    setSelectedUser(user);
    setEditForm({ name: user.name, email: user.email ?? "", password: "", role: user.role, receives_leads: user.receives_leads });
    setEditOpen(true);
  }

  async function handleEditUser() {
    if (!selectedUser) return;
    if (!editForm.name.trim() || !editForm.email.trim()) {
      toast.error("Nome e email são obrigatórios.");
      return;
    }
    if (editForm.password && editForm.password.length < 6) {
      toast.error("A senha deve ter pelo menos 6 caracteres.");
      return;
    }
    setSaving2(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE_USERS}/admin-update-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          user_id: selectedUser.id,
          name: editForm.name.trim(),
          email: editForm.email.trim().toLowerCase(),
          password: editForm.password || undefined,
          role: editForm.role,
          receives_leads: editForm.role === "corretor" ? editForm.receives_leads : true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao atualizar usuário");

      toast.success(`Usuário "${editForm.name}" atualizado com sucesso!`);
      setEditOpen(false);
      setSelectedUser(null);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving2(false);
    }
  }

  function openDeleteUser(user: UserProfile) {
    setDeleteTarget(user);
    setDeleteOpen(true);
  }

  async function handleDeleteUser() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE_USERS}/admin-delete-user`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({ user_id: deleteTarget.id }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro ao excluir usuário");

      toast.success(`Usuário "${deleteTarget.name}" excluído com sucesso.`);
      setDeleteOpen(false);
      setDeleteTarget(null);
      fetchUsers();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  }

  const grouped = (Object.keys(ROLE_CONFIG) as UserRole[]).map((role) => ({
    role,
    config: ROLE_CONFIG[role],
    members: users.filter((u) => u.role === role),
  }));

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-lg">Gestão de Usuários</h2>
          <p className="text-sm text-muted-foreground">Cadastre corretores, administradores e membros do time de marketing.</p>
        </div>
        <Button className="gap-2" onClick={() => setAddOpen(true)}>
          <UserPlus className="h-4 w-4" />
          Adicionar Usuário
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-40">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ role, config, members }) => (
            <section key={role} className="rounded-xl border bg-card overflow-hidden">
              <div className="flex items-center gap-3 p-4 border-b bg-muted/30">
                {config.icon}
                <div>
                  <p className="font-semibold text-sm">{config.label}s</p>
                  <p className="text-xs text-muted-foreground">{config.description}</p>
                </div>
                <Badge variant="outline" className={`ml-auto text-xs ${config.badgeClass}`}>
                  {members.length} {members.length === 1 ? "usuário" : "usuários"}
                </Badge>
              </div>

              {members.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  Nenhum {config.label.toLowerCase()} cadastrado.
                </div>
              ) : (
                <div className="divide-y">
                  {members.map((user) => (
                    <div key={user.id} className="flex items-center gap-4 px-4 py-3">
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-primary/20 to-accent/20 flex items-center justify-center text-sm font-bold shrink-0">
                        {user.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm truncate">{user.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{user.email}</p>
                      </div>
                      {role === "corretor" && !user.receives_leads && (
                        <Badge variant="outline" className="text-xs shrink-0 bg-muted text-muted-foreground">
                          Sem distribuição
                        </Badge>
                      )}
                      <Badge variant="outline" className={`text-xs shrink-0 ${config.badgeClass}`}>
                        {config.label}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                        title="Editar usuário"
                        onClick={() => openEditUser(user)}
                        disabled={user.id === currentUser?.id}
                      >
                        <Edit3 className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 shrink-0 text-muted-foreground hover:text-destructive"
                        title="Excluir usuário"
                        onClick={() => openDeleteUser(user)}
                        disabled={user.id === currentUser?.id}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Add User Dialog */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Adicionar Usuário
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>Tipo de acesso <span className="text-destructive">*</span></Label>
              <Select value={form.role} onValueChange={(v) => setForm((f) => ({ ...f, role: v as UserRole }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="corretor">
                    <div className="flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" />
                      <span>Corretor</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="admin">
                    <div className="flex items-center gap-2">
                      <Shield className="h-4 w-4 text-destructive" />
                      <span>Administrador</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="marketing">
                    <div className="flex items-center gap-2">
                      <Megaphone className="h-4 w-4 text-accent" />
                      <span>Marketing</span>
                    </div>
                  </SelectItem>
                  <SelectItem value="marketing_lead">
                    <div className="flex items-center gap-2">
                      <Megaphone className="h-4 w-4 text-warning" />
                      <span>Líder de Marketing</span>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{ROLE_CONFIG[form.role].description}</p>
            </div>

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
            {form.role === "corretor" && (
              <div className="flex items-center justify-between rounded-lg border p-3">
                <div className="space-y-0.5">
                  <Label>Recebe leads do sistema</Label>
                  <p className="text-xs text-muted-foreground">
                    Se ativado, este corretor entra na distribuição automática de leads.
                  </p>
                </div>
                <Switch
                  checked={form.receives_leads}
                  onCheckedChange={(v) => setForm((f) => ({ ...f, receives_leads: v }))}
                />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setAddOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button onClick={handleAddUser} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              Criar usuário
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Change Role Dialog */}
      {/* Edit User Dialog */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCog className="h-5 w-5 text-primary" />
              Editar Usuário
            </DialogTitle>
          </DialogHeader>

          {selectedUser && (
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label>Tipo de acesso</Label>
                <Select value={editForm.role} onValueChange={(v) => setEditForm((f) => ({ ...f, role: v as UserRole }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="corretor">
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 text-primary" />
                        <span>Corretor</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="admin">
                      <div className="flex items-center gap-2">
                        <Shield className="h-4 w-4 text-destructive" />
                        <span>Administrador</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="marketing">
                      <div className="flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-accent" />
                        <span>Marketing</span>
                      </div>
                    </SelectItem>
                    <SelectItem value="marketing_lead">
                      <div className="flex items-center gap-2">
                        <Megaphone className="h-4 w-4 text-warning" />
                        <span>Líder de Marketing</span>
                      </div>
                    </SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{ROLE_CONFIG[editForm.role].description}</p>
              </div>

              <div className="space-y-2">
                <Label>Nome completo <span className="text-destructive">*</span></Label>
                <Input
                  placeholder="Ex: João Silva"
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label>Email <span className="text-destructive">*</span></Label>
                <Input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>

              <div className="space-y-2">
                <Label>Nova senha</Label>
                <Input
                  type="password"
                  placeholder="Deixe em branco para não alterar"
                  value={editForm.password}
                  onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
                />
                <p className="text-xs text-muted-foreground">Mínimo de 6 caracteres.</p>
              </div>
              {editForm.role === "corretor" && (
                <div className="flex items-center justify-between rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label>Recebe leads do sistema</Label>
                    <p className="text-xs text-muted-foreground">
                      Se ativado, este corretor entra na distribuição automática de leads.
                    </p>
                  </div>
                  <Switch
                    checked={editForm.receives_leads}
                    onCheckedChange={(v) => setEditForm((f) => ({ ...f, receives_leads: v }))}
                  />
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditOpen(false)} disabled={saving2}>
              Cancelar
            </Button>
            <Button onClick={handleEditUser} disabled={saving2} className="gap-2">
              {saving2 ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Salvar alterações
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirmation Dialog */}
      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Excluir Usuário
            </DialogTitle>
          </DialogHeader>

          {deleteTarget && (
            <div className="space-y-4 py-2">
              <p className="text-sm text-muted-foreground">
                Tem certeza que deseja excluir o usuário <strong>{deleteTarget.name}</strong> ({deleteTarget.email})?
              </p>
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">Esta ação é irreversível.</p>
                    <p className="mt-1 text-xs opacity-80">
                      Os leads atribuídos a este usuário serão devolvidos ao pool. Tarefas pendentes serão canceladas. Dados de gamificação serão removidos.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDeleteUser} disabled={deleting} className="gap-2">
              {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              Excluir permanentemente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}


// ─── Objeções ─────────────────────────────────────────────────────────────────

function ObjectionsTab({ isAdmin }: { isAdmin: boolean }) {
  const [objections, setObjections] = useState<ObjectionCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState("");
  const [editDesc, setEditDesc] = useState("");

  useEffect(() => {
    fetchObjections();
  }, []);

  async function fetchObjections() {
    setLoading(true);
    const { data } = await supabase
      .from("objection_categories")
      .select("*")
      .order("sort_order", { ascending: true });
    setObjections((data as ObjectionCategory[]) ?? []);
    setLoading(false);
  }

  async function handleAdd() {
    if (!newLabel.trim()) return;
    setSaving(true);
    const maxOrder = Math.max(0, ...objections.map((o) => o.sort_order));
    const { error } = await supabase.from("objection_categories").insert({
      label: newLabel.trim(),
      description: newDesc.trim() || null,
      sort_order: maxOrder + 1,
    });
    if (error) {
      toast.error("Erro ao adicionar objeção");
    } else {
      toast.success("Objeção adicionada!");
      setNewLabel("");
      setNewDesc("");
      await fetchObjections();
    }
    setSaving(false);
  }

  async function handleToggle(id: string, active: boolean) {
    await supabase.from("objection_categories").update({ active }).eq("id", id);
    setObjections((prev) => prev.map((o) => (o.id === id ? { ...o, active } : o)));
  }

  async function handleDelete(id: string) {
    const { error } = await supabase.from("objection_categories").delete().eq("id", id);
    if (error) toast.error("Erro ao excluir");
    else {
      toast.success("Objeção removida");
      setObjections((prev) => prev.filter((o) => o.id !== id));
    }
  }

  async function handleSaveEdit(id: string) {
    const { error } = await supabase
      .from("objection_categories")
      .update({ label: editLabel.trim(), description: editDesc.trim() || null })
      .eq("id", id);
    if (error) {
      toast.error("Erro ao salvar");
    } else {
      toast.success("Objeção atualizada!");
      setObjections((prev) =>
        prev.map((o) =>
          o.id === id ? { ...o, label: editLabel.trim(), description: editDesc.trim() || null } : o
        )
      );
      setEditingId(null);
    }
  }

  function startEdit(o: ObjectionCategory) {
    setEditingId(o.id);
    setEditLabel(o.label);
    setEditDesc(o.description ?? "");
  }

  // Rental notification settings
  const [rentalPhone, setRentalPhone] = useState("");
  const [rentalTemplate, setRentalTemplate] = useState("Lead com interesse em locação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}");
  const [loadingRental, setLoadingRental] = useState(true);
  const [savingRental, setSavingRental] = useState(false);

  // Captação notification settings
  const [captacaoPhone, setCaptacaoPhone] = useState("");
  const [captacaoTemplate, setCaptacaoTemplate] = useState("Lead com interesse em captação/avaliação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}");
  const [loadingCaptacao, setLoadingCaptacao] = useState(true);
  const [savingCaptacao, setSavingCaptacao] = useState(false);

  useEffect(() => {
    fetchRentalSettings();
    fetchCaptacaoSettings();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  async function fetchRentalSettings() {
    setLoadingRental(true);
    try {
      const { data } = await supabase
        .from("notification_settings")
        .select("value")
        .eq("key", "rental_notification")
        .maybeSingle();
      if (data?.value) {
        const v = data.value as Record<string, string>;
        if (v.target_phone) setRentalPhone(v.target_phone);
        if (v.message_template) setRentalTemplate(v.message_template);
      }
    } finally {
      setLoadingRental(false);
    }
  }

  async function fetchCaptacaoSettings() {
    setLoadingCaptacao(true);
    try {
      const { data } = await supabase
        .from("notification_settings")
        .select("value")
        .eq("key", "captacao_notification")
        .maybeSingle();
      if (data?.value) {
        const v = data.value as Record<string, string>;
        if (v.target_phone) setCaptacaoPhone(v.target_phone);
        if (v.message_template) setCaptacaoTemplate(v.message_template);
      }
    } finally {
      setLoadingCaptacao(false);
    }
  }

  async function handleSaveRental() {
    setSavingRental(true);
    try {
      const value = { target_phone: rentalPhone.replace(/\D/g, ""), message_template: rentalTemplate };
      const { data: existing } = await supabase.from("notification_settings").select("id").eq("key", "rental_notification").maybeSingle();
      if (existing) {
        await supabase.from("notification_settings").update({ value }).eq("key", "rental_notification");
      } else {
        await supabase.from("notification_settings").insert({ key: "rental_notification", value });
      }
      toast.success("Configurações de locação salvas!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingRental(false);
    }
  }

  async function handleSaveCaptacao() {
    setSavingCaptacao(true);
    try {
      const value = { target_phone: captacaoPhone.replace(/\D/g, ""), message_template: captacaoTemplate };
      const { data: existing } = await supabase.from("notification_settings").select("id").eq("key", "captacao_notification").maybeSingle();
      if (existing) {
        await supabase.from("notification_settings").update({ value }).eq("key", "captacao_notification");
      } else {
        await supabase.from("notification_settings").insert({ key: "captacao_notification", value });
      }
      toast.success("Configurações de captação salvas!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingCaptacao(false);
    }
  }

  return (
    <div className="max-w-2xl space-y-6">
      {/* Rental notification config */}
      {isAdmin && (
        <section className="rounded-xl border bg-card p-6">
          <div className="flex items-center gap-2 mb-2">
            <Building2 className="h-5 w-5 text-blue-500" />
            <h2 className="font-semibold">Notificação de Locação</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Configure o número e a mensagem enviada automaticamente quando um corretor marca um lead como "Locação".
          </p>
          {loadingRental ? (
            <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Número WhatsApp de destino</Label>
                <Input
                  value={rentalPhone}
                  onChange={(e) => setRentalPhone(e.target.value)}
                  placeholder="+5511999990000"
                />
                <p className="text-xs text-muted-foreground">Formato: código do país + DDD + número (ex: 5511999990000)</p>
              </div>
              <div className="space-y-2">
                <Label>Modelo da mensagem</Label>
                <textarea
                  className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  value={rentalTemplate}
                  onChange={(e) => setRentalTemplate(e.target.value)}
                  placeholder="Lead com interesse em locação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}"
                />
                <p className="text-xs text-muted-foreground">
                  Placeholders disponíveis: <code className="bg-muted px-1 rounded">{"{name}"}</code> <code className="bg-muted px-1 rounded">{"{phone}"}</code> <code className="bg-muted px-1 rounded">{"{email}"}</code>
                </p>
              </div>
              <Button size="sm" className="gap-2" onClick={handleSaveRental} disabled={savingRental}>
                {savingRental ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar
              </Button>
            </div>
          )}
        </section>
      )}

      {/* Captação notification config */}
      {isAdmin && (
        <section className="rounded-xl border bg-card p-6">
          <div className="flex items-center gap-2 mb-2">
            <ClipboardList className="h-5 w-5 text-purple-500" />
            <h2 className="font-semibold">Notificação de Captação</h2>
          </div>
          <p className="text-sm text-muted-foreground mb-4">
            Configure o número e a mensagem enviada automaticamente quando um corretor marca um lead como "Captação/Avaliação".
          </p>
          {loadingCaptacao ? (
            <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Número WhatsApp de destino</Label>
                <Input
                  value={captacaoPhone}
                  onChange={(e) => setCaptacaoPhone(e.target.value)}
                  placeholder="5511999990000"
                />
                <p className="text-xs text-muted-foreground">Formato: código do país + DDD + número (ex: 5511999990000)</p>
              </div>
              <div className="space-y-2">
                <Label>Modelo da mensagem</Label>
                <textarea
                  className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                  value={captacaoTemplate}
                  onChange={(e) => setCaptacaoTemplate(e.target.value)}
                  placeholder="Lead com interesse em captação/avaliação:\nNome: {name}\nTelefone: {phone}\nEmail: {email}"
                />
                <p className="text-xs text-muted-foreground">
                  Placeholders disponíveis: <code className="bg-muted px-1 rounded">{"{name}"}</code> <code className="bg-muted px-1 rounded">{"{phone}"}</code> <code className="bg-muted px-1 rounded">{"{email}"}</code>
                </p>
              </div>
              <Button size="sm" className="gap-2" onClick={handleSaveCaptacao} disabled={savingCaptacao}>
                {savingCaptacao ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar
              </Button>
            </div>
          )}
        </section>
      )}

      <section className="rounded-xl border bg-card p-6">
        <div className="flex items-center gap-2 mb-2">
          <MessageSquare className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Categorias de Objeções</h2>
          <Badge variant="outline" className="ml-auto">{objections.filter(o => o.active).length} ativas</Badge>
        </div>
        <p className="text-sm text-muted-foreground mb-5">
          Categorias que os corretores usam ao registrar uma objeção de lead. Ative, edite ou desative conforme necessário.
        </p>

        <div className="space-y-2 mb-6">
          {objections.map((obj) => (
            <div
              key={obj.id}
              className="rounded-lg border bg-background p-3 flex items-start gap-3"
            >
              <GripVertical className="h-4 w-4 text-muted-foreground mt-1 shrink-0" />
              <div className="flex-1 min-w-0">
                {editingId === obj.id ? (
                  <div className="space-y-2">
                    <Input
                      value={editLabel}
                      onChange={(e) => setEditLabel(e.target.value)}
                      className="h-8 text-sm"
                      placeholder="Nome da objeção"
                    />
                    <Input
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      className="h-8 text-sm"
                      placeholder="Descrição (opcional)"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" className="h-7 text-xs gap-1" onClick={() => handleSaveEdit(obj.id)}>
                        <Check className="h-3 w-3" /> Salvar
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 text-xs gap-1" onClick={() => setEditingId(null)}>
                        <X className="h-3 w-3" /> Cancelar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className={`font-medium text-sm ${!obj.active ? "line-through text-muted-foreground" : ""}`}>
                      {obj.label}
                    </p>
                    {obj.description && (
                      <p className="text-xs text-muted-foreground mt-0.5">{obj.description}</p>
                    )}
                  </>
                )}
              </div>
              {editingId !== obj.id && isAdmin && (
                <div className="flex items-center gap-2 shrink-0">
                  <Switch
                    checked={obj.active}
                    onCheckedChange={(v) => handleToggle(obj.id, v)}
                  />
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(obj)}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:text-destructive"
                    onClick={() => handleDelete(obj.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>

        {isAdmin && (
          <div className="rounded-lg border border-dashed bg-muted/30 p-4 space-y-3">
            <p className="text-sm font-medium">Adicionar nova objeção</p>
            <div className="grid gap-2 md:grid-cols-2">
              <Input
                placeholder="Nome da objeção *"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAdd()}
              />
              <Input
                placeholder="Descrição (opcional)"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
              />
            </div>
            <Button size="sm" className="gap-2" onClick={handleAdd} disabled={saving || !newLabel.trim()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Adicionar
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}

// ─── Notificações ─────────────────────────────────────────────────────────────

function NotificationsTab() {
  const [alerts, setAlerts] = useState<AlertSettings>({
    highCPL: true,
    lowSLA: true,
    noFirstContact: true,
    stuckLeads: false,
    cplThreshold: 80,
    slaThreshold: 20,
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    const { data } = await supabase
      .from("notification_settings")
      .select("value")
      .eq("key", "alerts")
      .maybeSingle();
    if (data?.value) setAlerts(data.value as unknown as AlertSettings);
    setLoading(false);
  }

  async function handleSave() {
    setSaving(true);
    const { error } = await supabase
      .from("notification_settings")
      .upsert({ key: "alerts", value: alerts as any }, { onConflict: "key" });
    if (error) toast.error("Erro ao salvar configurações");
    else toast.success("Configurações de notificação salvas!");
    setSaving(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  const alertItems = [
    {
      key: "highCPL" as keyof AlertSettings,
      icon: DollarSign,
      iconClass: "text-warning",
      title: "CPL Alto",
      description: "Alerta quando o CPL de uma campanha ultrapassar o limite",
      extra: alerts.highCPL ? (
        <div className="mt-2 flex items-center gap-2">
          <Label className="text-xs text-muted-foreground shrink-0">Limite (R$)</Label>
          <Input
            type="number"
            value={alerts.cplThreshold}
            onChange={(e) => setAlerts((p) => ({ ...p, cplThreshold: Number(e.target.value) }))}
            className="w-24 h-8 text-sm"
          />
        </div>
      ) : null,
    },
    {
      key: "lowSLA" as keyof AlertSettings,
      icon: Clock,
      iconClass: "text-warning",
      title: "SLA Acima do Limite",
      description: "Alerta quando um corretor estiver com tempo de resposta acima do configurado",
      extra: alerts.lowSLA ? (
        <div className="mt-2 flex items-center gap-2">
          <Label className="text-xs text-muted-foreground shrink-0">Limite (min)</Label>
          <Input
            type="number"
            value={alerts.slaThreshold}
            onChange={(e) => setAlerts((p) => ({ ...p, slaThreshold: Number(e.target.value) }))}
            className="w-24 h-8 text-sm"
          />
        </div>
      ) : null,
    },
    {
      key: "noFirstContact" as keyof AlertSettings,
      icon: AlertTriangle,
      iconClass: "text-destructive",
      title: "Leads sem 1ª Resposta",
      description: "Notifica quando um lead novo ficar sem contato por mais de 30 minutos",
      extra: null,
    },
    {
      key: "stuckLeads" as keyof AlertSettings,
      icon: AlertTriangle,
      iconClass: "text-muted-foreground",
      title: "Leads Parados",
      description: "Alerta quando um lead em atendimento ficar sem movimentação por 48 horas",
      extra: null,
    },
  ];

  return (
    <div className="max-w-2xl space-y-6">
      <section className="rounded-xl border bg-card p-6">
        <div className="flex items-center gap-2 mb-6">
          <Bell className="h-5 w-5 text-primary" />
          <h2 className="font-semibold">Alertas Automáticos</h2>
        </div>
        <div className="space-y-6">
          {alertItems.map((item, i) => {
            const Icon = item.icon;
            return (
              <div key={item.key}>
                {i > 0 && <Separator className="mb-6" />}
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <Icon className={`h-5 w-5 mt-0.5 shrink-0 ${item.iconClass}`} />
                    <div>
                      <p className="font-medium">{item.title}</p>
                      <p className="text-sm text-muted-foreground">{item.description}</p>
                      {item.extra}
                    </div>
                  </div>
                  <Switch
                    checked={!!alerts[item.key]}
                    onCheckedChange={(v) => setAlerts((p) => ({ ...p, [item.key]: v }))}
                  />
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-6 pt-4 border-t flex justify-end">
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar Alertas
          </Button>
        </div>
      </section>
    </div>
  );
}

// ─── Gamificação ──────────────────────────────────────────────────────────────

interface LevelConfig { level: number; name: string; min_points: number; }

function GamificationTab() {
  const [points, setPoints] = useState<TaskPoints>({
    FIRST_MESSAGE_SENT: 10,
    FOLLOWUP_SCHEDULED: 8,
    OBJECTION_LOGGED: 15,
    VISIT_SCHEDULED: 20,
    FOLLOWUP_DONE: 12,
    PROPOSAL_SENT: 18,
  });
  const [quota, setQuota] = useState<QuotaSettings>({
    base_limit: 15,
    min_completion_pct: 50,
  });
  const [levels, setLevels] = useState<LevelConfig[]>([
    { level: 1, name: "Iniciante", min_points: 0 },
    { level: 2, name: "Bronze", min_points: 250 },
    { level: 3, name: "Prata", min_points: 800 },
    { level: 4, name: "Ouro", min_points: 2000 },
    { level: 5, name: "Platina", min_points: 5000 },
    { level: 6, name: "Diamante", min_points: 10000 },
  ]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingLevels, setSavingLevels] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  async function fetchSettings() {
    const { data } = await supabase.from("gamification_settings").select("key, value");
    (data ?? []).forEach((row: any) => {
      if (row.key === "task_points") setPoints(row.value as TaskPoints);
      if (row.key === "quota") setQuota(row.value as QuotaSettings);
      if (row.key === "levels" && Array.isArray(row.value)) setLevels(row.value as LevelConfig[]);
    });
    setLoading(false);
  }

  async function handleSave() {
    setSaving(true);
    const upserts = [
      { key: "task_points", value: points as any },
      { key: "quota", value: quota as any },
    ];
    const errors = await Promise.all(
      upserts.map((u) => supabase.from("gamification_settings").upsert(u, { onConflict: "key" }).then((r) => r.error))
    );
    if (errors.some(Boolean)) toast.error("Erro ao salvar configurações");
    else toast.success("Configurações de gamificação salvas!");
    setSaving(false);
  }

  async function saveLevels() {
    setSavingLevels(true);
    try {
      const sorted = [...levels].sort((a, b) => a.level - b.level);
      for (let i = 1; i < sorted.length; i++) {
        if (sorted[i].min_points <= sorted[i - 1].min_points) {
          toast.error("Os pontos mínimos devem ser crescentes para cada nível."); return;
        }
      }
      const { error } = await supabase.from("gamification_settings").upsert({ key: "levels", value: sorted as any }, { onConflict: "key" });
      if (error) throw error;
      toast.success("Tabela de níveis salva!");
    } catch (e: any) {
      toast.error("Erro ao salvar: " + e.message);
    } finally {
      setSavingLevels(false);
    }
  }

  if (loading) {
    return <div className="flex items-center justify-center h-40"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  }

  const taskRows: { key: keyof TaskPoints; label: string; icon: React.ReactNode }[] = [
    { key: "FIRST_MESSAGE_SENT", label: "1ª Mensagem Enviada", icon: <MessageSquare className="h-4 w-4 text-primary" /> },
    { key: "FOLLOWUP_SCHEDULED", label: "Follow-up Agendado", icon: <Clock className="h-4 w-4 text-primary" /> },
    { key: "OBJECTION_LOGGED", label: "Objeção Registrada", icon: <AlertTriangle className="h-4 w-4 text-warning" /> },
    { key: "VISIT_SCHEDULED", label: "Visita Agendada", icon: <Target className="h-4 w-4 text-success" /> },
    { key: "FOLLOWUP_DONE", label: "Follow-up Realizado", icon: <Users className="h-4 w-4 text-primary" /> },
    { key: "PROPOSAL_SENT", label: "Proposta Enviada", icon: <DollarSign className="h-4 w-4 text-violet-500" /> },
  ];

  return (
    <Tabs defaultValue="config" className="space-y-4">
      <TabsList className="grid w-full grid-cols-2 max-w-xs">
        <TabsTrigger value="config" className="gap-1.5 text-xs">
          <Zap className="h-3.5 w-3.5" /> Configurações
        </TabsTrigger>
        <TabsTrigger value="guide" className="gap-1.5 text-xs">
          <Info className="h-3.5 w-3.5" /> Guia
        </TabsTrigger>
      </TabsList>

      <TabsContent value="config">
        <div className="max-w-2xl space-y-6">
          {/* Pontos por tarefa */}
          <section className="rounded-xl border bg-card p-6">
            <div className="flex items-center gap-2 mb-2">
              <Zap className="h-5 w-5 text-accent" />
              <h2 className="font-semibold">Pontos por Tarefa — Corretores</h2>
            </div>
            <p className="text-sm text-muted-foreground mb-5">
              Quantos pontos o corretor ganha ao concluir cada tipo de tarefa.
            </p>
            <div className="space-y-4">
              {taskRows.map((row) => (
                <div key={row.key} className="flex items-center gap-4">
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    {row.icon}
                    <span className="text-sm font-medium truncate">{row.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Input
                      type="number" min={0} max={999}
                      value={points[row.key]}
                      onChange={(e) => setPoints((p) => ({ ...p, [row.key]: Number(e.target.value) }))}
                      className="w-20 h-8 text-sm text-center"
                    />
                    <span className="text-xs text-muted-foreground">pts</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Distribuição */}
          <section className="rounded-xl border bg-card p-6">
            <div className="flex items-center gap-2 mb-2">
              <SlidersHorizontal className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Distribuição de Leads</h2>
            </div>
            <p className="text-sm text-muted-foreground mb-4">
              O sistema usa 3 camadas para distribuir leads. Configure prioridades na aba <strong>Distribuição</strong>.
            </p>
            <div className="grid gap-2 md:grid-cols-3 text-xs">
              <div className="rounded-lg bg-success/10 border border-success/20 p-3">
                <p className="font-semibold text-success mb-1">1ª — Palavra-chave</p>
                <p className="text-muted-foreground">Corretor com preferência que casa com imóvel/campanha</p>
              </div>
              <div className="rounded-lg bg-primary/10 border border-primary/20 p-3">
                <p className="font-semibold text-primary mb-1">2ª — Prioridade Global</p>
                <p className="text-muted-foreground">Corretores com prioridade Alta ou Prioridade 2</p>
              </div>
              <div className="rounded-lg bg-muted border p-3">
                <p className="font-semibold mb-1">3ª — Roleta por Cota</p>
                <p className="text-muted-foreground">Demais corretores, quem tem menos leads no dia recebe primeiro</p>
              </div>
            </div>
          </section>

          {/* Cota diária */}
          <section className="rounded-xl border bg-card p-6">
            <div className="flex items-center gap-2 mb-2">
              <Target className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Regras de Cota Diária</h2>
            </div>
            <p className="text-sm text-muted-foreground mb-5">Configure o limite automático de leads por dia e a % mínima de tarefas para solicitar extras.</p>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <Label className="text-sm">Limite base (leads/dia)</Label>
                <Input type="number" min={1} value={quota.base_limit}
                  onChange={(e) => setQuota((p) => ({ ...p, base_limit: Number(e.target.value) }))} className="h-9" />
                <p className="text-xs text-muted-foreground">Padrão: 15 leads por corretor</p>
              </div>
              <div className="space-y-2">
                <Label className="text-sm">Mínimo para solicitar extras (%)</Label>
                <Input type="number" min={0} max={100} value={quota.min_completion_pct}
                  onChange={(e) => setQuota((p) => ({ ...p, min_completion_pct: Number(e.target.value) }))} className="h-9" />
                <p className="text-xs text-muted-foreground">% de tarefas concluídas para liberar "Solicitar Lead"</p>
              </div>
            </div>
          </section>

          {/* Regras de desbloqueio */}
          <section className="rounded-xl border bg-card p-6">
            <div className="flex items-center gap-2 mb-2">
              <CheckCircle className="h-5 w-5 text-success" />
              <h2 className="font-semibold">Regras para Solicitar Lead</h2>
            </div>
            <p className="text-sm text-muted-foreground mb-5">
              O botão "Solicitar Lead" fica sempre visível. Para usá-lo, o corretor precisa ter pelo menos <strong>{quota.min_completion_pct}%</strong> das tarefas concluídas. Não há limite de extras — pode solicitar quantos quiser enquanto cumprir a regra.
            </p>
            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-xs text-muted-foreground leading-relaxed">
                💡 Se o corretor não possui nenhum lead ativo ou tarefa pendente, o botão é liberado automaticamente.
              </p>
            </div>
          </section>

          <div className="flex justify-end">
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Salvar Configurações
            </Button>
          </div>

          {/* Tabela de Níveis */}
          <section className="rounded-xl border bg-card p-6">
            <div className="flex items-center justify-between mb-1">
              <div className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-primary" />
                <h2 className="font-semibold">Tabela de Níveis — Corretores</h2>
              </div>
              <Button size="sm" onClick={saveLevels} disabled={savingLevels} className="gap-2">
                {savingLevels ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                Salvar Níveis
              </Button>
            </div>
            <p className="text-sm text-muted-foreground mb-5">Edite nome e pontuação mínima de cada nível.</p>
            <div className="space-y-3">
              {["🥉","🥉","🥈","🥇","💎","👑"].map((emoji, i) => {
                const lv = levels[i];
                if (!lv) return null;
                return (
                  <div key={lv.level} className="flex items-center gap-3 p-3 rounded-lg border bg-muted/20">
                    <span className="text-xl w-8 text-center shrink-0">{emoji}</span>
                    <span className="text-xs text-muted-foreground shrink-0 w-12">Nível {lv.level}</span>
                    <Input value={lv.name}
                      onChange={(e) => setLevels((prev) => prev.map((l, j) => j === i ? { ...l, name: e.target.value } : l))}
                      className="flex-1 h-8 text-sm font-medium" placeholder="Nome do nível" />
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Input type="number" min={0} disabled={lv.level === 1} value={lv.min_points}
                        onChange={(e) => setLevels((prev) => prev.map((l, j) => j === i ? { ...l, min_points: Number(e.target.value) } : l))}
                        className="w-24 text-right h-8 text-sm disabled:opacity-50" />
                      <span className="text-xs text-muted-foreground w-6">pts</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <SealsConfigSection type="corretor" />
          <SealsConfigSection type="marketing" />
        </div>
      </TabsContent>

      <TabsContent value="guide">
        <div className="max-w-2xl space-y-6">
          {/* Guia: Distribuição de Leads */}
          <section className="rounded-xl border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Como funciona a Distribuição de Leads</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O sistema distribui leads automaticamente para todos os corretores de vendas, de forma aleatória e sem depender de status online/offline.
            </p>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">1️⃣</span> Distribuição Automática
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                Leads chegam e são distribuídos <strong>aleatoriamente</strong> entre todos os corretores do departamento de vendas que ainda possuem cota disponível no dia. O limite padrão é de <strong>{quota.base_limit} leads/dia</strong> por corretor.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">2️⃣</span> SLA: 10 minutos
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                Ao receber um lead, o corretor tem <strong>10 minutos</strong> para registrar a 1ª mensagem. Se não fizer, o lead é automaticamente redistribuído para outro corretor e a cota do corretor anterior é devolvida.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">3️⃣</span> Solicitar Mais Leads
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                O botão "Solicitar Lead" está sempre visível no dashboard. Para usá-lo, o corretor precisa ter completado pelo menos <strong>{quota.min_completion_pct}%</strong> das tarefas. Não há limite de leads extras — pode solicitar quantos quiser enquanto cumprir a regra.
              </p>
              <p className="text-xs text-muted-foreground ml-8 mt-1 italic">
                💡 Se o corretor não possui nenhum lead ativo ou tarefa pendente, o botão é liberado automaticamente.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">4️⃣</span> Penalidade D+1
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                Se o corretor completou menos de <strong>50%</strong> das tarefas no dia anterior, a cota do dia seguinte é reduzida para <strong>5 leads</strong>.
              </p>
            </div>

            {/* Resumo visual */}
            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="text-xs font-semibold text-center mb-3">Fluxo Resumido</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📥</div>
                  <p className="text-xs font-semibold">Lead chega</p>
                  <p className="text-[10px] text-muted-foreground">via webhook/manual</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">🎲</div>
                  <p className="text-xs font-semibold">Sorteio aleatório</p>
                  <p className="text-[10px] text-muted-foreground">corretor com cota</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📋</div>
                  <p className="text-xs font-semibold">Cria tarefas</p>
                  <p className="text-[10px] text-muted-foreground">D0 + D1 automáticas</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">✅</div>
                  <p className="text-xs font-semibold">Corretor atende</p>
                  <p className="text-[10px] text-muted-foreground">ganha pontos</p>
                </div>
              </div>
            </div>
          </section>

          {/* Guia: Gamificação */}
          <section className="rounded-xl border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Como funciona a Gamificação</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O sistema de gamificação incentiva os corretores a completar tarefas, atender leads rapidamente e manter um desempenho consistente.
            </p>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <Zap className="h-4 w-4 text-accent" /> Pontos por Tarefa
              </p>
              <p className="text-xs text-muted-foreground ml-6 leading-relaxed">
                Cada tipo de tarefa concluída dá uma quantidade diferente de pontos:
              </p>
              <div className="ml-6 grid grid-cols-2 gap-x-6 gap-y-1 mt-2">
                {taskRows.map((row) => (
                  <div key={row.key} className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5">{row.icon} {row.label}</span>
                    <span className="font-semibold text-primary">{points[row.key]} pts</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" /> Níveis e Progressão
              </p>
              <p className="text-xs text-muted-foreground ml-6 leading-relaxed">
                Os pontos acumulados definem o nível do corretor. Níveis mais altos demonstram experiência e dedicação:
              </p>
              <div className="ml-6 space-y-1 mt-2">
                {levels.map((lv, i) => (
                  <div key={lv.level} className="flex items-center gap-2 text-xs">
                    <span className="w-6 text-center">{["🥉","🥉","🥈","🥇","💎","👑"][i]}</span>
                    <span className="font-medium w-20">{lv.name}</span>
                    <span className="text-muted-foreground">a partir de {lv.min_points.toLocaleString("pt-BR")} pts</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">🏅</span> Selos de Conquista
              </p>
              <p className="text-xs text-muted-foreground ml-6 leading-relaxed">
                Além dos níveis, corretores podem conquistar selos especiais ao atingir marcos específicos (ex: 10 leads qualificados,
                100% de tarefas no dia, etc.). Os selos aparecem no perfil e no ranking para reconhecimento público.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">📊</span> Ranking Mensal
              </p>
              <p className="text-xs text-muted-foreground ml-6 leading-relaxed">
                O ranking é zerado mensalmente para dar oportunidade a todos. Todos os corretores aparecem no ranking —
                mesmo sem pontuação — para estimular a competição. Administradores podem consultar rankings de meses anteriores.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">⚡</span> Bônus e Penalidades
              </p>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li><strong>Penalidade D+1:</strong> Se concluir menos de 50% das tarefas no dia anterior, a cota é reduzida para 5 leads</li>
                <li><strong>Solicitar extras:</strong> Ao cumprir {quota.min_completion_pct}% das tarefas, o corretor pode solicitar leads adicionais sem limite</li>
              </ul>
            </div>
          </section>
        </div>
      </TabsContent>
    </Tabs>
  );
}

// ─── Configuração de Selos ───────────────────────────────────────────────────

import { CORRETOR_SEALS, MARKETING_SEALS } from "@/components/gamification/Seals";

function SealsConfigSection({ type }: { type: "corretor" | "marketing" }) {
  const defaults = type === "corretor" ? CORRETOR_SEALS : MARKETING_SEALS;
  const [seals, setSeals] = useState(defaults);
  const [saving, setSaving] = useState(false);
  const key = type === "corretor" ? "corretor_seals" : "marketing_seals";
  const title = type === "corretor" ? "Selos — Corretores" : "Selos — Marketing";

  useEffect(() => {
    supabase.from("gamification_settings").select("value").eq("key", key).maybeSingle().then(({ data }) => {
      if (data?.value && Array.isArray(data.value)) {
        const saved = data.value as any[];
        setSeals(defaults.map((def) => {
          const s = saved.find((x) => x.id === def.id);
          return s ? { ...def, enabled: s.enabled, threshold: s.threshold ?? def.threshold } : def;
        }));
      }
    });
  }, []);

  async function handleSave() {
    setSaving(true);
    const { error } = await supabase.from("gamification_settings").upsert(
      { key, value: seals as any },
      { onConflict: "key" }
    );
    if (error) toast.error("Erro ao salvar selos");
    else toast.success("Selos salvos!");
    setSaving(false);
  }

  return (
    <section className="rounded-xl border bg-card p-6">
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <span className="text-lg">🏅</span>
          <h2 className="font-semibold">{title}</h2>
        </div>
        <Button size="sm" onClick={handleSave} disabled={saving} className="gap-2">
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
          Salvar Selos
        </Button>
      </div>
      <p className="text-sm text-muted-foreground mb-5">
        Ative/desative selos e configure a quantidade mínima para conquistar cada um.
      </p>
      <div className="space-y-3">
        {seals.map((seal, i) => (
          <div key={seal.id} className={cn(
            "flex items-center gap-4 p-3 rounded-lg border transition-all",
            seal.enabled ? "bg-muted/20" : "opacity-50 bg-muted/10"
          )}>
            <span className="text-2xl shrink-0">{seal.emoji}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">{seal.label}</p>
              <p className="text-xs text-muted-foreground">{seal.description}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <div className="flex items-center gap-1.5">
                <Label className="text-xs whitespace-nowrap">Mín.</Label>
                <Input
                  type="number" min={1} max={999}
                  value={seal.threshold}
                  onChange={(e) => setSeals((prev) => prev.map((s, j) => j === i ? { ...s, threshold: Number(e.target.value) } : s))}
                  className="w-16 h-7 text-xs text-center"
                />
              </div>
              <Switch
                checked={seal.enabled}
                onCheckedChange={(v) => setSeals((prev) => prev.map((s, j) => j === i ? { ...s, enabled: v } : s))}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}


interface AuditEvent {
  id: string;
  action: string;
  lead_id: string | null;
  user_id: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
}

interface GpMapping {
  id: string;
  label: string;
  page_id: string | null;
  url_pattern: string | null;
  property_code: string | null;
  campaign: string | null;
  source: string;
  active: boolean;
  created_at: string;
}

const ENDPOINT = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lead-intake`;

const ACTION_CONFIG: Record<string, { label: string; color: string; icon: "in" | "out" | "info" }> = {
  INTAKE_CREATED:      { label: "Lead Recebido",       color: "text-success",  icon: "in" },
  INTAKE_DEDUPLICATED: { label: "Duplicado Ignorado",  color: "text-warning",  icon: "out" },
  AUTO_DISTRIBUTED:    { label: "Distribuído",          color: "text-primary",  icon: "out" },
  LEAD_WON:            { label: "Lead Ganho",           color: "text-success",  icon: "out" },
  LEAD_LOST:           { label: "Lead Perdido",         color: "text-destructive", icon: "out" },
  VISIT_SCHEDULED:     { label: "Visita Agendada",      color: "text-accent",   icon: "out" },
  SLA_TIMEOUT:         { label: "SLA Expirado",         color: "text-destructive", icon: "out" },
};

const SOURCES = [
  { value: "landing_page", label: "Landing Page" },
  { value: "facebook",     label: "Facebook Ads" },
  { value: "google",       label: "Google Ads" },
  { value: "instagram",    label: "Instagram" },
  { value: "site",         label: "Site" },
  { value: "manual",       label: "Manual" },
];

const DEFAULT_SOURCE_MAPPING: Record<string, string> = {
  meta_ads: "Facebook",
  google_ads: "Google",
  landing_page: "Site",
  manual: "Indicação",
  website_form: "Site",
};

const IMOVIEW_MIDIA_OPTIONS = [
  "Facebook", "Google", "Site", "Indicação", "Plantão Celular",
  "Relacionamento", "Tráfego Pago", "Prospecção Telefônica",
  "Instagram", "WhatsApp", "Outros",
];

function ImoviewSection() {
  const [settings, setSettings] = useState<{ enabled: boolean } | null>(null);
  const [syncLogs, setSyncLogs] = useState<Array<{ id: string; status: string; started_at: string; finished_at: string | null; items_processed: number; items_created: number; items_updated: number; items_errored: number }>>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [testing, setTesting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [sourceMapping, setSourceMapping] = useState<Record<string, string>>(DEFAULT_SOURCE_MAPPING);
  const [savingMapping, setSavingMapping] = useState(false);
  const [knownSources, setKnownSources] = useState<string[]>([]);
  const [newSourceKey, setNewSourceKey] = useState("");

  useEffect(() => {
    async function fetchData() {
      const [settingsRes, logsRes, sourcesRes] = await Promise.all([
        supabase.from("integration_imoview_settings").select("enabled, field_mapping").limit(1).maybeSingle(),
        supabase.from("integration_sync_logs").select("*").eq("integration", "imoview").order("started_at", { ascending: false }).limit(5),
        supabase.from("leads").select("source"),
      ]);
      setSettings(settingsRes.data ? { enabled: settingsRes.data.enabled } : null);
      if (settingsRes.data?.field_mapping && typeof settingsRes.data.field_mapping === "object") {
        const fm = settingsRes.data.field_mapping as Record<string, unknown>;
        if (fm.source_mapping && typeof fm.source_mapping === "object") {
          setSourceMapping({ ...DEFAULT_SOURCE_MAPPING, ...(fm.source_mapping as Record<string, string>) });
        }
      }
      setSyncLogs((logsRes.data as any[]) ?? []);
      // Distinct sources
      const sources = [...new Set((sourcesRes.data ?? []).map((l: any) => l.source as string))].sort();
      setKnownSources(sources);
      setLoadingSettings(false);
    }
    fetchData();
  }, []);

  async function handleToggle() {
    if (!settings) {
      await supabase.from("integration_imoview_settings").insert({ enabled: true });
      setSettings({ enabled: true });
    } else {
      await supabase.from("integration_imoview_settings").update({ enabled: !settings.enabled }).neq("id", "00000000-0000-0000-0000-000000000000");
      setSettings({ enabled: !settings.enabled });
    }
    toast.success(settings?.enabled ? "Imoview desativado" : "Imoview ativado");
  }

  async function refreshLogs() {
    const { data } = await supabase
      .from("integration_sync_logs")
      .select("*")
      .eq("integration", "imoview")
      .order("started_at", { ascending: false })
      .limit(5);
    setSyncLogs((data as any[]) ?? []);
  }

  async function handleTestConnection() {
    setTesting(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE_USERS}/imoview-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ test_only: true }),
      });
      const data = await res.json();
      if (res.ok) toast.success("Conexão com Imoview OK! ✅");
      else toast.error("Erro: " + (data.error ?? "Falha na conexão"));
    } catch (err: any) {
      toast.error("Erro ao testar: " + err.message);
    } finally {
      setTesting(false);
      refreshLogs();
    }
  }

  async function handleSyncBatch() {
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE_USERS}/imoview-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({ sync_batch: true }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        toast.success(`Sincronização concluída! ${data.created} criados, ${data.errored} erros de ${data.processed} processados.`);
      } else {
        toast.error("Erro: " + (data.error ?? "Falha na sincronização"));
      }
    } catch (err: any) {
      toast.error("Erro ao sincronizar: " + err.message);
    } finally {
      setSyncing(false);
      refreshLogs();
    }
  }

  if (loadingSettings) {
    return (
      <section className="rounded-xl border bg-card p-6">
        <div className="flex items-center justify-center h-20">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl border bg-card overflow-hidden">
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="h-5 w-5 text-primary" />
          <span className="font-semibold">Integração Imoview</span>
          <Badge variant={settings?.enabled ? "default" : "secondary"} className="text-xs ml-2">
            {settings?.enabled ? "Ativo" : "Inativo"}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={settings?.enabled ?? false} onCheckedChange={handleToggle} />
        </div>
      </div>

      <div className="p-5 space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <Button size="sm" variant="outline" className="gap-1.5" onClick={handleTestConnection} disabled={testing || !settings?.enabled}>
            {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Activity className="h-3.5 w-3.5" />}
            Testar Conexão
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-gradient-to-r from-primary to-blue-600 hover:from-primary/90 hover:to-blue-600/90 btn-glow"
            onClick={handleSyncBatch}
            disabled={syncing || !settings?.enabled}
          >
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Sincronizar Agora
          </Button>
        </div>

        {/* Sync logs */}
        {syncLogs.length > 0 && (
          <div>
            <p className="text-sm font-medium mb-2">Últimas sincronizações</p>
            <div className="space-y-2">
              {syncLogs.map((log) => (
                <div key={log.id} className="rounded-lg border bg-muted/20 p-3 flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    {log.status === "success" ? (
                      <CheckCircle className="h-4 w-4 text-success" />
                    ) : log.status === "error" ? (
                      <X className="h-4 w-4 text-destructive" />
                    ) : (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    )}
                    <span className="text-xs text-muted-foreground">
                      {formatDistanceToNow(new Date(log.started_at), { addSuffix: true, locale: ptBR })}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span>{log.items_processed} processados</span>
                    {log.items_errored > 0 && <span className="text-destructive">{log.items_errored} erros</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {syncLogs.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            Nenhuma sincronização registrada ainda.
          </p>
        )}

        {/* ── Mapeamento de Origens ── */}
        <Separator className="my-2" />
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <ArrowUpCircle className="h-4 w-4 text-primary shrink-0" />
            <p className="text-sm font-semibold">Mapeamento de Origens → Mídia Imoview</p>
          </div>
          <p className="text-xs text-muted-foreground">
            Configure qual mídia do Imoview será usada para cada origem de lead do sistema.
            Origens não mapeadas serão enviadas como "Outros".
          </p>

          <div className="space-y-2">
            {Object.entries(sourceMapping).map(([source, midia]) => (
              <div key={source} className="flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <Input value={source} disabled className="text-xs h-8 bg-muted/30" />
                </div>
                <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <div className="flex-1 min-w-0">
                  <Select value={midia} onValueChange={(v) => setSourceMapping((prev) => ({ ...prev, [source]: v }))}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IMOVIEW_MIDIA_OPTIONS.map((opt) => (
                        <SelectItem key={opt} value={opt} className="text-xs">{opt}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {!Object.keys(DEFAULT_SOURCE_MAPPING).includes(source) && (
                  <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => {
                    setSourceMapping((prev) => {
                      const next = { ...prev };
                      delete next[source];
                      return next;
                    });
                  }}>
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            ))}
          </div>

          {/* Add sources from DB that aren't mapped */}
          {knownSources.filter((s) => !sourceMapping[s]).length > 0 && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-3">
              <p className="text-xs font-medium text-warning mb-2">Origens não mapeadas encontradas:</p>
              <div className="flex flex-wrap gap-1.5">
                {knownSources.filter((s) => !sourceMapping[s]).map((s) => (
                  <Button key={s} size="sm" variant="outline" className="text-xs h-7 gap-1" onClick={() => setSourceMapping((prev) => ({ ...prev, [s]: "Outros" }))}>
                    <Plus className="h-3 w-3" /> {s}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Add custom */}
          <div className="flex items-center gap-2">
            <Input
              placeholder="Nova origem personalizada..."
              value={newSourceKey}
              onChange={(e) => setNewSourceKey(e.target.value)}
              className="text-xs h-8 flex-1"
            />
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1" disabled={!newSourceKey.trim()} onClick={() => {
              if (newSourceKey.trim()) {
                setSourceMapping((prev) => ({ ...prev, [newSourceKey.trim()]: "Outros" }));
                setNewSourceKey("");
              }
            }}>
              <Plus className="h-3 w-3" /> Adicionar
            </Button>
          </div>

          <Button
            size="sm"
            className="gap-1.5"
            disabled={savingMapping || !settings?.enabled}
            onClick={async () => {
              setSavingMapping(true);
              try {
                await supabase
                  .from("integration_imoview_settings")
                  .update({ field_mapping: { source_mapping: sourceMapping } })
                  .neq("id", "00000000-0000-0000-0000-000000000000");
                toast.success("Mapeamento de origens salvo com sucesso!");
              } catch (err: any) {
                toast.error("Erro ao salvar: " + err.message);
              } finally {
                setSavingMapping(false);
              }
            }}
          >
            {savingMapping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Salvar Mapeamento
          </Button>
        </div>

      </div>
    </section>
  );
}

function IntegrationsTab() {

  const { isAdmin } = useAuth();
  const [scriptExpanded, setScriptExpanded] = useState(false);
  const [scriptTab, setScriptTab] = useState<"snippet" | "config">("snippet");
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventFilter, setEventFilter] = useState<"all" | "in" | "out">("all");
  const liveRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const [mappings, setMappings] = useState<GpMapping[]>([]);
  const [mappingsLoading, setMappingsLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [leadCounts, setLeadCounts] = useState<Record<string, number>>({});
  const emptyForm = { label: "", page_id: "", url_pattern: "", property_code: "", campaign: "", source: "landing_page" };
  const [form, setForm] = useState(emptyForm);
  const [recentWebhooks, setRecentWebhooks] = useState<Array<{ id: string; created_at: string; metadata: any }>>([]);
  const [loadingWebhooks, setLoadingWebhooks] = useState(false);
  const [eventsCollapsed, setEventsCollapsed] = useState(false);

  async function fetchEvents() {
    setEventsLoading(true);
    const { data } = await supabase.from("audit_events").select("id, action, created_at, lead_id, metadata, user_id")
      .in("action", ["INTAKE_CREATED","INTAKE_DEDUPLICATED","LEAD_WON","LEAD_LOST","VISIT_SCHEDULED","SLA_TIMEOUT","AUTO_DISTRIBUTED"])
      .order("created_at", { ascending: false }).limit(100);
    setEvents((data as AuditEvent[]) ?? []);
    setEventsLoading(false);
  }

  useEffect(() => {
    fetchEvents();
    const ch = supabase.channel("audit-events-settings")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "audit_events" }, (payload) => {
        setEvents((prev) => [payload.new as AuditEvent, ...prev].slice(0, 100));
      }).subscribe();
    liveRef.current = ch;
    return () => { ch.unsubscribe(); };
  }, []);

  async function fetchMappings() {
    setMappingsLoading(true);
    const { data } = await supabase.from("greatpages_mappings").select("*").order("created_at", { ascending: false });
    const maps = (data as GpMapping[]) ?? [];
    setMappings(maps);
    setMappingsLoading(false);
    if (maps.length > 0) {
      const { data: evts } = await supabase.from("audit_events").select("metadata").eq("action", "INTAKE_CREATED");
      if (evts) {
        const counts: Record<string, number> = {};
        maps.forEach((m) => { counts[m.id] = 0; });
        evts.forEach((ev) => {
          const meta = ev.metadata as Record<string, any> ?? {};
          maps.forEach((m) => {
            if ((m.page_id && String(meta.gp_page_id) === String(m.page_id)) ||
                (m.url_pattern && typeof meta.gp_url === "string" && meta.gp_url.includes(m.url_pattern))) {
              counts[m.id] = (counts[m.id] ?? 0) + 1;
            }
          });
        });
        setLeadCounts(counts);
      }
    }
  }

  useEffect(() => { fetchMappings(); }, []);

  async function fetchRecentWebhooks() {
    setLoadingWebhooks(true);
    try {
      const { data } = await supabase.from("audit_events").select("id, created_at, metadata").eq("action", "INTAKE_CREATED").not("metadata->gp_page_id", "is", null).order("created_at", { ascending: false }).limit(20);
      const { data: urlData } = await supabase.from("audit_events").select("id, created_at, metadata").eq("action", "INTAKE_CREATED").not("metadata->gp_url", "is", null).order("created_at", { ascending: false }).limit(20);
      const all = [...(data ?? []), ...(urlData ?? [])];
      const seen = new Set<string>();
      const unique = all.filter((e) => { if (seen.has(e.id)) return false; seen.add(e.id); const m = e.metadata as Record<string, any>; return m?.gp_page_id || m?.gp_url; });
      unique.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
      setRecentWebhooks(unique.slice(0, 15));
    } finally { setLoadingWebhooks(false); }
  }

  async function handleSaveMapping() {
    const labelStr = String(form.label ?? "").trim();
    const pageIdStr = String(form.page_id ?? "").trim();
    const urlPatternStr = String(form.url_pattern ?? "").trim();
    if (!labelStr) { toast.error("Informe um nome para o mapeamento."); return; }
    if (!pageIdStr && !urlPatternStr) { toast.error("Informe o Page ID ou o padrão de URL."); return; }
    setSaving(true);
    try {
      const payload = { label: labelStr, page_id: pageIdStr || null, url_pattern: urlPatternStr || null, property_code: String(form.property_code ?? "").trim() || null, campaign: String(form.campaign ?? "").trim() || null, source: form.source };
      if (editingId) {
        const { error } = await supabase.from("greatpages_mappings").update(payload).eq("id", editingId);
        if (error) throw error;
        toast.success("Mapeamento atualizado!");
      } else {
        const { error } = await supabase.from("greatpages_mappings").insert(payload).select();
        if (error) throw error;
        toast.success("Mapeamento criado!");
      }
    } catch (err: any) {
      toast.error("Erro: " + (err.message ?? "verifique sua conexão."));
    } finally {
      setSaving(false); setShowForm(false); setEditingId(null); setForm(emptyForm);
    }
    await fetchMappings();
  }

  async function handleToggleActive(m: GpMapping) {
    await supabase.from("greatpages_mappings").update({ active: !m.active }).eq("id", m.id);
    fetchMappings();
  }

  async function handleDelete(id: string) {
    setDeleting(id);
    await supabase.from("greatpages_mappings").delete().eq("id", id);
    setMappings((prev) => prev.filter((m) => m.id !== id));
    setDeleting(null);
    toast.success("Mapeamento removido.");
  }

  function startEdit(m: GpMapping) {
    setEditingId(m.id);
    setForm({ label: String(m.label ?? ""), page_id: String(m.page_id ?? ""), url_pattern: String(m.url_pattern ?? ""), property_code: String(m.property_code ?? ""), campaign: String(m.campaign ?? ""), source: m.source });
    setShowForm(true);
  }

  const embedScript = `<!-- LeadFlow Capture Script -->\n<script>\n(function(){\n  var ENDPOINT = "${ENDPOINT}";\n  var SOURCE   = "website_form";\n  function extractPropertyCode() {\n    var path = window.location.pathname;\n    var match = path.match(/\\/imovel[^\\/]*\\/([^\\/\\?#]+)/i);\n    if (match) return match[1];\n    var params = new URLSearchParams(window.location.search);\n    return params.get("codigo") || params.get("imovel") || params.get("ref") || "";\n  }\n  function extractPropertyName() {\n    var h1 = document.querySelector("h1");\n    if (h1 && h1.textContent.trim()) return h1.textContent.trim().substring(0, 200);\n    var title = document.title || "";\n    return title.replace(/\\s*[\\|\\-\\u2013]\\s*(imobili[a\\u00e1]ria).*$/i, "").trim().substring(0, 200);\n  }\n  function extractFields(form) {\n    var data = {};\n    form.querySelectorAll("input,select,textarea").forEach(function(f) {\n      var k = (f.name || f.id || "").toLowerCase().trim();\n      var v = f.value ? f.value.trim() : "";\n      if (!k || !v) return;\n      if (/nome|name/i.test(k))    data.name  = data.name  || v;\n      if (/fone|phone|celular|whats/i.test(k)) data.phone = data.phone || v;\n      if (/email/i.test(k))        data.email = data.email || v;\n      if (/imovel|codigo|property/i.test(k)) data.property_code = v;\n      if (/cidade|region|regiao/i.test(k))  data.region = v;\n      if (/invest|preco|faixa/i.test(k))    data.price_range = v;\n    });\n    return data;\n  }\n  function send(data) {\n    if (!data.name) return;\n    data.source = SOURCE;\n    data.page_url = window.location.href;\n    data.referrer = document.referrer || "";\n    if (!data.property_code) { var code = extractPropertyCode(); if (code) data.property_code = code; }\n    data.property_name = extractPropertyName();\n    var params = new URLSearchParams(window.location.search);\n    ["utm_source","utm_medium","utm_campaign","utm_content","utm_term"].forEach(function(k){ if (params.get(k)) data[k] = params.get(k); });\n    fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).catch(function(){});\n  }\n  document.addEventListener("submit", function(e) { var f = e.target; if (f && f.tagName === "FORM") send(extractFields(f)); }, true);\n})();\n</script>`;

  const filteredEvents = events.filter((e) => { if (eventFilter === "all") return true; const cfg = ACTION_CONFIG[e.action]; return cfg ? cfg.icon === eventFilter : false; });

  return (
    <Tabs defaultValue="config" className="space-y-4">
      <TabsList className="grid w-full grid-cols-2 max-w-xs">
        <TabsTrigger value="config" className="gap-1.5 text-xs">
          <Zap className="h-3.5 w-3.5" /> Configurações
        </TabsTrigger>
        <TabsTrigger value="guide" className="gap-1.5 text-xs">
          <Info className="h-3.5 w-3.5" /> Guia
        </TabsTrigger>
      </TabsList>

      <TabsContent value="config">
        <div className="space-y-8">
          {/* Imoview Integration */}
          <ImoviewSection />

          {/* Monitor */}
          <section className="rounded-xl border bg-card overflow-hidden">
            <button
              type="button"
              onClick={() => setEventsCollapsed((v) => !v)}
              className="w-full px-5 py-4 border-b flex items-center justify-between gap-4 flex-wrap hover:bg-muted/20 transition-colors"
            >
              <div className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-primary" />
                <span className="font-semibold">Monitor de Eventos</span>
                <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
                <span className="text-xs text-muted-foreground">{events.length} eventos</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">{eventsCollapsed ? "Expandir" : "Ocultar"}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", eventsCollapsed && "rotate-180")} />
              </div>
            </button>

            {!eventsCollapsed && (
              <>
                <div className="px-5 py-2 border-b flex items-center gap-2 flex-wrap bg-muted/10">
                  {(["all", "in", "out"] as const).map((f) => (
                    <button key={f} onClick={(e) => { e.stopPropagation(); setEventFilter(f); }} className={cn("flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium border transition-colors", eventFilter === f ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border hover:bg-muted/50")}>
                      {f === "all" ? "Todos" : f === "in" ? <><ArrowDownCircle className="h-3 w-3 text-success" />Recebidos</> : <><ArrowUpCircle className="h-3 w-3 text-primary" />Enviados</>}
                    </button>
                  ))}
                  <Button variant="ghost" size="icon" className="h-7 w-7 ml-auto" onClick={(e) => { e.stopPropagation(); fetchEvents(); }}><RefreshCw className="h-3.5 w-3.5" /></Button>
                </div>
                <div className="divide-y max-h-72 overflow-y-auto">
                  {eventsLoading ? <div className="flex items-center justify-center h-20"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
                  : filteredEvents.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">Nenhum evento encontrado.</div>
                  : filteredEvents.map((ev) => {
                    const cfg = ACTION_CONFIG[ev.action] ?? { label: ev.action, color: "text-foreground", icon: "info" as const };
                    const meta = ev.metadata as Record<string, any> ?? {};
                    return (
                      <div key={ev.id} className="px-5 py-3 flex items-start gap-3 hover:bg-muted/20">
                        <div className="mt-0.5 shrink-0">
                          {cfg.icon === "in" ? <ArrowDownCircle className="h-4 w-4 text-success" /> : cfg.icon === "out" ? <ArrowUpCircle className="h-4 w-4 text-primary" /> : <Info className="h-4 w-4 text-warning" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={cn("text-xs font-semibold", cfg.color)}>{cfg.label}</span>
                            {meta.source && <span className="text-xs bg-muted px-1.5 py-0.5 rounded font-mono">{meta.source}</span>}
                            {meta.campaign && <span className="text-xs text-muted-foreground truncate max-w-[120px]">{meta.campaign}</span>}
                          </div>
                          {ev.lead_id && <span className="text-xs text-muted-foreground font-mono">{ev.lead_id.slice(0, 8)}…</span>}
                        </div>
                        <span className="text-xs text-muted-foreground shrink-0">{formatDistanceToNow(new Date(ev.created_at), { addSuffix: true, locale: ptBR })}</span>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          {/* Mapeamentos GP */}
          <section>
            <h2 className="text-lg font-semibold mb-1 flex items-center gap-2"><MapPin className="h-5 w-5 text-primary" />Mapeamentos GreatPages</h2>
            <p className="text-sm text-muted-foreground mb-4">Associe cada LP do GreatPages a um imóvel e campanha para injeção automática nos leads.</p>
            <div className="rounded-xl border bg-card overflow-hidden">
              <div className="px-5 py-4 border-b flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">LPs configuradas</p>
                  <p className="text-xs text-muted-foreground">{mappings.length} mapeamento{mappings.length !== 1 ? "s" : ""}</p>
                </div>
                {isAdmin && <Button size="sm" className="gap-1.5" onClick={() => { setShowForm(true); setEditingId(null); setForm(emptyForm); }}><Plus className="h-4 w-4" />Novo mapeamento</Button>}
              </div>
              {showForm && (
                <div className="px-5 py-5 border-b bg-muted/20 space-y-4">
                  <p className="text-sm font-semibold flex items-center gap-2"><MapPin className="h-4 w-4 text-primary" />{editingId ? "Editar" : "Novo"} mapeamento</p>
                  <div className="rounded-lg border border-dashed border-primary/30 bg-primary/5 p-3">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <span className="text-sm text-muted-foreground flex items-center gap-2"><Code2 className="h-4 w-4 text-primary" />Pré-preencher com webhook recebido</span>
                      <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={fetchRecentWebhooks} disabled={loadingWebhooks}>{loadingWebhooks ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}Carregar</Button>
                    </div>
                    {recentWebhooks.length > 0 && (
                      <div className="mt-3 space-y-1.5 max-h-44 overflow-y-auto pr-1">
                        {(() => {
                          const mappedPageIds = new Set(mappings.map(m => m.page_id).filter(Boolean));
                          const filtered = recentWebhooks.filter((wh) => {
                            const m = wh.metadata as Record<string, any>;
                            const pageId = m?.gp_page_id ?? "";
                            return !pageId || !mappedPageIds.has(pageId);
                          });
                          if (filtered.length === 0) return <p className="text-xs text-muted-foreground text-center py-2">Todos os webhooks recentes já estão mapeados.</p>;
                          return filtered.map((wh) => {
                            const m = wh.metadata as Record<string, any>;
                            const pageId = m?.gp_page_id ?? ""; const url = m?.gp_url ?? ""; const campaign = m?.campaign ?? ""; const src = m?.source ?? "landing_page";
                            const label = new Date(wh.created_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
                            let urlPattern = ""; try { urlPattern = url ? new URL(url).pathname.replace(/\/$/, "").split("/").pop() ?? "" : ""; } catch { urlPattern = ""; }
                            return (
                              <button key={wh.id} type="button" onClick={() => setForm((f) => ({ ...f, page_id: pageId || f.page_id, url_pattern: urlPattern || f.url_pattern, campaign: campaign || f.campaign, source: src || f.source }))}
                                className="w-full text-left rounded-md border bg-card hover:border-primary/40 px-3 py-2 text-xs transition-colors">
                                <div className="flex items-center gap-2 flex-wrap"><span className="text-muted-foreground">{label}</span>{pageId && <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[10px]">ID: {pageId}</span>}{campaign && <span className="text-primary/80">📣 {campaign}</span>}</div>
                                <p className="text-primary text-[10px] mt-1 font-medium">↑ clique para usar</p>
                              </button>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><Label className="mb-1.5 block">Nome amigável *</Label><Input placeholder="Ex: LP Apto Vista Mar" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} /></div>
                    <div><Label className="mb-1.5 block">Origem</Label>
                      <select className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                        {SOURCES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                    <div><Label className="mb-1.5 block">Page ID <span className="text-xs text-muted-foreground">(Id_da_pagina)</span></Label><Input placeholder="Ex: 83729" value={form.page_id} onChange={(e) => setForm({ ...form, page_id: e.target.value })} /></div>
                    <div><Label className="mb-1.5 block">Padrão de URL</Label><Input placeholder="Ex: vista-mar" value={form.url_pattern} onChange={(e) => setForm({ ...form, url_pattern: e.target.value })} /></div>
                    <div><Label className="mb-1.5 block">Imóvel a injetar</Label><Input placeholder="Ex: APT-201" value={form.property_code} onChange={(e) => setForm({ ...form, property_code: e.target.value })} /></div>
                    <div><Label className="mb-1.5 block">Campanha a injetar</Label><Input placeholder="Ex: lancamento-2025" value={form.campaign} onChange={(e) => setForm({ ...form, campaign: e.target.value })} /></div>
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={handleSaveMapping} disabled={saving} className="gap-2">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Salvar</Button>
                    <Button variant="outline" onClick={() => { setShowForm(false); setEditingId(null); }} className="gap-2"><X className="h-4 w-4" />Cancelar</Button>
                  </div>
                </div>
              )}
              {mappingsLoading ? <div className="flex items-center justify-center h-20"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
              : mappings.length === 0 ? <div className="py-8 text-center text-sm text-muted-foreground">Nenhum mapeamento configurado ainda.</div>
              : <div className="divide-y">{mappings.map((m) => (
                <div key={m.id} className={cn("px-5 py-4 flex items-center gap-4", !m.active && "opacity-50")}>
                  <div className={cn("w-2 h-2 rounded-full shrink-0", m.active ? "bg-success" : "bg-muted-foreground")} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{m.label}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1">
                      {m.page_id && <span className="text-xs font-mono bg-muted px-1 rounded">page_id: {m.page_id}</span>}
                      {m.url_pattern && <span className="text-xs font-mono bg-muted px-1 rounded">url: …{m.url_pattern}…</span>}
                      {m.property_code && <span className="text-xs text-success">🏠 {m.property_code}</span>}
                      {m.campaign && <span className="text-xs text-primary">📣 {m.campaign}</span>}
                    </div>
                    <div className="mt-1.5">
                      <span className={cn("inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full", (leadCounts[m.id] ?? 0) > 0 ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>
                        <ArrowDownCircle className="h-3 w-3" />{leadCounts[m.id] ?? 0} leads recebidos
                      </span>
                    </div>
                  </div>
                  {isAdmin && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => handleToggleActive(m)} className={cn("text-xs px-2.5 py-1 rounded-full border font-medium transition-colors", m.active ? "border-success/40 text-success hover:bg-success/10" : "border-border text-muted-foreground hover:bg-muted/40")}>{m.active ? "Ativo" : "Inativo"}</button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(m)}><Edit3 className="h-3.5 w-3.5" /></Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:bg-destructive/10" onClick={() => handleDelete(m.id)} disabled={deleting === m.id}>{deleting === m.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}</Button>
                    </div>
                  )}
                </div>
              ))}</div>}
            </div>
          </section>

          {/* Script */}
          <section>
            <h2 className="text-lg font-semibold mb-4 flex items-center gap-2"><Code2 className="h-5 w-5 text-primary" />Script de Captação para Site</h2>
            <div className="rounded-xl border bg-card overflow-hidden">
              <div className="p-5 flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-sm">Captura Universal de Formulários</h3>
                  <p className="text-xs text-muted-foreground mt-1">Cole no <code className="bg-muted px-1 rounded">&lt;head&gt;</code> do site. Captura qualquer formulário sem modificar o código existente.</p>
                </div>
                <button onClick={() => setScriptExpanded((v) => !v)} className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
                  {scriptExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{scriptExpanded ? "Recolher" : "Expandir"}
                </button>
              </div>
              <div className="px-5 pb-5">
                <div className="flex border-b mb-4">
                  {([{ id: "snippet" as const, label: "Código", icon: Terminal }, { id: "config" as const, label: "Como usar", icon: Info }]).map(({ id, label, icon: Icon }) => (
                    <button key={id} onClick={() => setScriptTab(id)} className={cn("flex items-center gap-1.5 px-4 py-2 text-sm border-b-2 -mb-px transition-colors", scriptTab === id ? "border-primary text-primary font-medium" : "border-transparent text-muted-foreground hover:text-foreground")}>
                      <Icon className="h-3.5 w-3.5" />{label}
                    </button>
                  ))}
                </div>
                {scriptTab === "snippet" ? (
                  <div>
                    <div className="relative">
                      <pre className={cn("bg-muted/60 rounded-lg p-4 text-xs font-mono text-foreground overflow-x-auto border", scriptExpanded ? "max-h-none" : "max-h-40 overflow-hidden")}>{embedScript}</pre>
                      {!scriptExpanded && <div className="absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t from-muted/80 to-transparent rounded-b-lg" />}
                    </div>
                    <div className="flex gap-2 mt-3">
                      <Button onClick={() => { navigator.clipboard.writeText(embedScript); toast.success("Script copiado!"); }} className="gap-2"><Copy className="h-4 w-4" />Copiar Script</Button>
                      <Button variant="outline" onClick={() => setScriptExpanded((v) => !v)} className="gap-2">{scriptExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}{scriptExpanded ? "Recolher" : "Ver completo"}</Button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {[{ step: "1", title: "Instalar o script", desc: "Cole no <head> de todas as páginas ou use o Google Tag Manager." }, { step: "2", title: "Campos detectados automaticamente", desc: "name/nome, phone/fone/celular, email, imovel/codigo, cidade/region." }, { step: "3", title: "Personalizar SOURCE", desc: "Altere a variável SOURCE para identificar de qual parte do site veio o lead." }].map(({ step, title, desc }) => (
                      <div key={step} className="rounded-lg border bg-muted/30 p-4">
                        <h4 className="font-medium flex items-center gap-2 text-sm"><span className="w-5 h-5 rounded-full bg-primary text-primary-foreground text-xs flex items-center justify-center font-bold shrink-0">{step}</span>{title}</h4>
                        <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{desc}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Endpoint */}
          <div className="rounded-xl border bg-primary/5 border-primary/20 p-5">
            <div className="flex items-start gap-3">
              <Info className="h-4 w-4 text-primary mt-0.5 shrink-0" />
              <div className="min-w-0 w-full">
                <p className="text-sm font-semibold mb-1">Endpoint de ingestão de leads (Webhook)</p>
                <p className="text-xs text-muted-foreground mb-3">Aceita <code className="bg-muted px-1 rounded">POST</code> com JSON ou form-urlencoded. Deduplicação automática em 30 dias.</p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 text-xs bg-background border rounded px-3 py-2 font-mono truncate">{ENDPOINT}</code>
                  <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={() => { navigator.clipboard.writeText(ENDPOINT); toast.success("URL copiada!"); }}><Copy className="h-3.5 w-3.5" />Copiar</Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="guide">
        <div className="max-w-2xl space-y-6">

          {/* ═══ Guia: Imoview ═══ */}
          <section className="rounded-xl border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Globe className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Integração Imoview — Como Funciona</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              A integração conecta o Pulse ao CRM Imoview para manter os dois sistemas sincronizados automaticamente.
            </p>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">1. Envio de Leads para o Imoview</p>
              </div>
              <p className="text-xs text-muted-foreground leading-relaxed ml-6">
                O lead é criado no Imoview <strong>somente após o corretor registrar o primeiro contato</strong> (tarefa FIRST_MESSAGE_SENT concluída),
                garantindo que o corretor definitivo seja vinculado ao card.
              </p>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li><strong>Nome, telefone e email</strong> são enviados via <code className="bg-muted px-1 rounded text-[11px]">IncluirLead</code></li>
                <li><strong>Mídia</strong> é preenchida com base na origem (configurável no mapeamento)</li>
                <li><strong>Campanha</strong>, <strong>código do imóvel</strong> e <strong>anotações</strong> complementam o card</li>
                <li><strong>Deduplicação</strong>: verifica se já existe lead sincronizado antes de enviar</li>
                <li><strong>Redistribuição</strong>: se o lead for redistribuído antes do 1º contato, a sincronização acompanha o corretor final</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">2. Sincronização de Atividades na Agenda</p>
                <Badge variant="outline" className="text-[10px] ml-auto text-success border-success/30">Ativo</Badge>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li><strong>Tarefa concluída</strong> (visita, follow-up, primeiro contato) → cria atividade na agenda do Imoview e marca como realizada</li>
                <li>O corretor é identificado pelo mapeamento de agentes sincronizados</li>
                <li>A sincronização é <strong>não-bloqueante</strong> — não impacta o fluxo do corretor</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <ArrowUpCircle className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">3. Atualização de Status do Lead</p>
                <Badge variant="outline" className="text-[10px] ml-auto text-success border-success/30">Ativo</Badge>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li>Quando o corretor altera o <strong>status do lead</strong> (qualificado, visita, proposta, etc.), a mudança é refletida no Imoview</li>
                <li>Mapeamento automático de estágios: <code className="bg-muted px-1 rounded text-[11px]">novo → 1, qualificado → 3, visita → 4, proposta → 5</code></li>
                <li>Sincronização <strong>não-bloqueante</strong> — o corretor não percebe atraso</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">4. Sincronização de Notas e Qualificação</p>
                <Badge variant="outline" className="text-[10px] ml-auto text-success border-success/30">Ativo</Badge>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li><strong>Observações</strong>, <strong>faixa de preço</strong>, <strong>região</strong> e <strong>objeção</strong> são enviadas ao prontuário do lead no Imoview</li>
                <li>Ao salvar a qualificação no Pulse, os dados são sincronizados automaticamente</li>
                <li>As anotações incluem data/hora da última atualização para rastreabilidade</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">5. Agendamento de Visitas → Agenda Imoview</p>
                <Badge variant="outline" className="text-[10px] ml-auto text-success border-success/30">Ativo</Badge>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li>Visitas agendadas no Pulse criam automaticamente um <strong>compromisso na agenda</strong> do corretor no Imoview</li>
                <li>O código do imóvel é vinculado ao compromisso quando disponível</li>
                <li>Data, horário e observações são enviados para o Imoview</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">6. Importação de Imóveis</p>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li>Catálogo sincronizado a cada <strong>30 minutos</strong> automaticamente (pg_cron)</li>
                <li>Paginação otimizada com batch upsert de 100 registros por vez</li>
                <li>Fotos, endereço, preço, área, quartos, banheiros e vagas</li>
                <li>Dados financeiros (condomínio, IPTU, valor/m²)</li>
                <li>Imóveis removidos da API são <strong>desativados automaticamente</strong></li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-primary shrink-0" />
                <p className="text-sm font-semibold">7. Mapeamento de Corretores</p>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li>Mapeamento automático por email (mesmo email nos dois sistemas)</li>
                <li>Novos corretores são mapeados ao sincronizar</li>
                <li>O <code className="bg-muted px-1 rounded text-[11px]">codigousuario</code> do Imoview é usado para vincular leads ao corretor correto</li>
              </ul>
            </div>

            <div className="rounded-lg border border-warning/30 bg-warning/5 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
                <p className="text-sm font-semibold text-warning">Limitações</p>
              </div>
              <ul className="text-xs text-muted-foreground ml-6 space-y-1 list-disc list-inside">
                <li><strong>Integração unidirecional</strong> — dados são enviados ao Imoview, mas alterações lá não voltam ao Pulse</li>
                <li><strong>Transferências pós-sync</strong> — reatribuições após o registro inicial não são refletidas no Imoview</li>
              </ul>
              <p className="text-xs text-muted-foreground ml-6 mt-2 italic">
                💡 O corretor pode trabalhar <strong>exclusivamente no Pulse</strong> — status, notas, visitas e atividades são espelhados automaticamente no Imoview.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="text-xs font-semibold text-center mb-3">Resumo do Fluxo Imoview</p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📥</div>
                  <p className="text-xs font-semibold">Lead recebido</p>
                  <p className="text-[10px] text-muted-foreground">Atribuído ao corretor</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">💬</div>
                  <p className="text-xs font-semibold">1º Contato</p>
                  <p className="text-[10px] text-muted-foreground">→ Criado no Imoview</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📊</div>
                  <p className="text-xs font-semibold">Status & Notas</p>
                  <p className="text-[10px] text-muted-foreground">Sync automático</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📅</div>
                  <p className="text-xs font-semibold">Visitas</p>
                  <p className="text-[10px] text-muted-foreground">→ Agenda Imoview</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">✅</div>
                  <p className="text-xs font-semibold">Atividades</p>
                  <p className="text-[10px] text-muted-foreground">Tarefas → Agenda</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">🏠</div>
                  <p className="text-xs font-semibold">Imóveis</p>
                  <p className="text-[10px] text-muted-foreground">Sync a cada 30min</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">👥</div>
                  <p className="text-xs font-semibold">Corretores</p>
                  <p className="text-[10px] text-muted-foreground">Mapeados por email</p>
                </div>
              </div>
            </div>
          </section>

          {/* ═══ Guia: GreatPages ═══ */}
          <section className="rounded-xl border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <MapPin className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Mapeamentos GreatPages — Como Funciona</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O GreatPages é utilizado para landing pages de captação de leads. Cada LP envia os dados via webhook para o sistema,
              e o mapeamento associa automaticamente informações como imóvel e campanha ao lead.
            </p>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">1️⃣</span> O que é um mapeamento?
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                Cada mapeamento conecta uma landing page do GreatPages a um <strong>imóvel</strong> e uma <strong>campanha</strong>.
                Quando um lead chega pelo webhook da LP, o sistema identifica a página pela <code className="bg-muted px-1 rounded text-[11px]">page_id</code> ou
                pelo padrão de URL e injeta automaticamente o código do imóvel e o nome da campanha no lead.
              </p>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">2️⃣</span> Como configurar
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>Acesse a aba <strong>Configurações</strong> → crie um <strong>Novo mapeamento</strong></li>
                <li>Informe o <strong>Page ID</strong> (encontrado na URL do GreatPages) ou o <strong>padrão de URL</strong></li>
                <li>Defina o <strong>imóvel</strong> e a <strong>campanha</strong> que serão injetados</li>
                <li>Use o botão "Carregar" para pré-preencher com webhooks recebidos recentemente</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">3️⃣</span> O que acontece quando um lead chega
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>O webhook do GreatPages envia os dados para o endpoint de ingestão</li>
                <li>O sistema identifica a LP e aplica o mapeamento (imóvel + campanha)</li>
                <li>O lead é criado com <strong>deduplicação automática</strong> (30 dias por email/telefone)</li>
                <li>Se houver corretores online, o lead é distribuído automaticamente</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">4️⃣</span> Metadados capturados
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                Além dos dados do formulário, o sistema captura automaticamente:
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>URL da página (<code className="bg-muted px-1 rounded text-[11px]">gp_url</code>)</li>
                <li>ID da página (<code className="bg-muted px-1 rounded text-[11px]">gp_page_id</code>)</li>
                <li>Parâmetros UTM (utm_source, utm_medium, utm_campaign, etc.)</li>
                <li>Dispositivo, país e referrer</li>
              </ul>
            </div>
          </section>

          {/* ═══ Guia: Script de Captação ═══ */}
          <section className="rounded-xl border bg-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Code2 className="h-5 w-5 text-primary" />
              <h2 className="font-semibold">Script de Captação — Como Funciona</h2>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed">
              O script universal de captação permite capturar leads de <strong>qualquer formulário</strong> do seu site,
              sem precisar modificar o código existente. Basta colar o snippet no <code className="bg-muted px-1 rounded">&lt;head&gt;</code>.
            </p>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">1️⃣</span> Instalação
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>Copie o script na aba <strong>Configurações</strong> → <strong>Script de Captação</strong></li>
                <li>Cole no <code className="bg-muted px-1 rounded text-[11px]">&lt;head&gt;</code> de todas as páginas do site</li>
                <li>Alternativa: use o <strong>Google Tag Manager</strong> para injetar o script</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">2️⃣</span> Como funciona
              </p>
              <p className="text-xs text-muted-foreground ml-8 leading-relaxed">
                O script intercepta automaticamente o envio de qualquer formulário na página (<code className="bg-muted px-1 rounded text-[11px]">submit</code>).
                Ele extrai os campos por nome/id usando padrões inteligentes:
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li><strong>Nome:</strong> campos com nome/id contendo "nome" ou "name"</li>
                <li><strong>Telefone:</strong> campos com "fone", "phone", "celular" ou "whats"</li>
                <li><strong>Email:</strong> campos com "email"</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">3️⃣</span> Personalização
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>Altere a variável <code className="bg-muted px-1 rounded text-[11px]">SOURCE</code> para identificar a origem (ex: "website_contato", "website_imovel")</li>
                <li>A origem definida no SOURCE aparece no lead e pode ser mapeada para a mídia do Imoview</li>
                <li>O script também captura a <strong>URL da página</strong> e o <strong>referrer</strong> para rastreabilidade</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/20 p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-2">
                <span className="text-lg">4️⃣</span> Fluxo após captura
              </p>
              <ul className="text-xs text-muted-foreground ml-8 space-y-1 list-disc list-inside">
                <li>O lead é enviado para o endpoint de ingestão via <code className="bg-muted px-1 rounded text-[11px]">POST</code></li>
                <li><strong>Deduplicação automática</strong> em janela de 30 dias (email ou telefone)</li>
                <li>Se houver corretores online, o lead é distribuído automaticamente</li>
                <li>O lead também é sincronizado com o Imoview (se a integração estiver ativa)</li>
              </ul>
            </div>

            <div className="rounded-lg border bg-muted/30 p-4">
              <p className="text-xs font-semibold text-center mb-3">Resumo do Fluxo de Captação</p>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-center">
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">🌐</div>
                  <p className="text-xs font-semibold">Formulário</p>
                  <p className="text-[10px] text-muted-foreground">Usuário preenche</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📡</div>
                  <p className="text-xs font-semibold">Script captura</p>
                  <p className="text-[10px] text-muted-foreground">Envia ao endpoint</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">🔍</div>
                  <p className="text-xs font-semibold">Deduplicação</p>
                  <p className="text-[10px] text-muted-foreground">Verifica 30 dias</p>
                </div>
                <div className="rounded-lg border bg-card p-3">
                  <div className="text-2xl mb-1">📋</div>
                  <p className="text-xs font-semibold">Lead criado</p>
                  <p className="text-[10px] text-muted-foreground">Distribuído ao corretor</p>
                </div>
              </div>
            </div>
          </section>
        </div>
      </TabsContent>
    </Tabs>
  );
}


// ─── WhatsApp Tab ─────────────────────────────────────────────────────────────

const EDGE_BASE_WA = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1`;

interface WhatsAppInstance {
  id: string;
  instance_name: string;
  status: string;
  owner_jid: string | null;
  profile_name: string | null;
  connection_state: string | null;
  webhook_url: string | null;
  webhook_enabled: boolean;
  is_active: boolean;
  last_seen_at: string | null;
  created_at: string;
}

interface TagRule {
  id: string;
  rule_name: string;
  priority: number;
  contains_any: string[];
  add_tags: string[];
  is_active: boolean;
}
interface AutoReplyRule {
  id: string;
  rule_type: "welcome" | "keyword";
  trigger_keywords: string[];
  reply_message: string;
  is_active: boolean;
  priority: number;
  delay_minutes: number;
}

// ── Phone Blacklist Section ──
function BlacklistSection() {
  const [numbers, setNumbers] = useState<Array<{ id: string; phone: string; label: string | null; created_at: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [phone, setPhone] = useState("");
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);

  useEffect(() => { fetchNumbers(); }, []);

  async function fetchNumbers() {
    setLoading(true);
    const { data } = await supabase.from("phone_blacklist").select("*").order("created_at", { ascending: false });
    setNumbers(data ?? []);
    setLoading(false);
  }

  async function handleAdd() {
    const cleaned = phone.replace(/\D/g, "");
    if (!cleaned || cleaned.length < 10) {
      toast.error("Número inválido. Use o formato com DDD e código do país.");
      return;
    }
    setSaving(true);
    const { error } = await supabase.from("phone_blacklist").insert({ phone: cleaned, label: label.trim() || null });
    setSaving(false);
    if (error) {
      if (error.code === "23505") toast.error("Este número já está na blacklist.");
      else toast.error("Erro ao adicionar: " + error.message);
      return;
    }
    toast.success("Número adicionado à blacklist.");
    setPhone("");
    setLabel("");
    fetchNumbers();
  }

  async function handleRemove(id: string) {
    setDeleting(id);
    await supabase.from("phone_blacklist").delete().eq("id", id);
    setDeleting(null);
    toast.success("Número removido da blacklist.");
    fetchNumbers();
  }

  return (
    <section className="mb-8">
      <div className="mb-4">
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <ShieldBan className="h-5 w-5 text-destructive" />
          Blacklist de Números
        </h2>
        <p className="text-sm text-muted-foreground">
          Números bloqueados não geram leads, não recebem mensagens automáticas e são ignorados pelo sistema.
        </p>
      </div>

      <div className="rounded-xl border bg-card p-5 mb-4">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <Label className="text-xs mb-1">Número (com DDI + DDD)</Label>
            <Input
              placeholder="Ex: 5547999990000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div className="flex-1">
            <Label className="text-xs mb-1">Identificação (opcional)</Label>
            <Input
              placeholder="Ex: Número de teste"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div className="flex items-end">
            <Button onClick={handleAdd} disabled={saving || !phone.trim()} className="gap-2">
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />}
              Bloquear
            </Button>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-6"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
      ) : numbers.length === 0 ? (
        <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          Nenhum número bloqueado.
        </div>
      ) : (
        <div className="space-y-2">
          {numbers.map((n) => (
            <div key={n.id} className="rounded-lg border bg-card px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Ban className="h-4 w-4 text-destructive shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-mono font-semibold">{n.phone}</p>
                  {n.label && <p className="text-xs text-muted-foreground truncate">{n.label}</p>}
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 text-destructive hover:bg-destructive/10 shrink-0"
                onClick={() => handleRemove(n.id)}
                disabled={deleting === n.id}
              >
                {deleting === n.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function AutoReplySection() {
  const [rules, setRules] = useState<AutoReplyRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({
    rule_type: "welcome" as "welcome" | "keyword",
    trigger_keywords: "",
    reply_message: "",
    priority: "100",
    delay_minutes: "0",
  });

  useEffect(() => { fetchRules(); }, []);

  async function fetchRules() {
    setLoading(true);
    const { data } = await supabase
      .from("whatsapp_auto_replies")
      .select("*")
      .order("priority", { ascending: true });
    setRules((data as unknown as AutoReplyRule[]) ?? []);
    setLoading(false);
  }

  async function handleSave() {
    if (!form.reply_message.trim()) {
      toast.error("A mensagem de resposta é obrigatória.");
      return;
    }
    if (form.rule_type === "keyword" && !form.trigger_keywords.trim()) {
      toast.error("Informe as palavras-chave para regras do tipo Palavra-chave.");
      return;
    }

    const payload = {
      rule_type: form.rule_type,
      trigger_keywords: form.rule_type === "keyword"
        ? form.trigger_keywords.split(",").map((s) => s.trim()).filter(Boolean)
        : [],
      reply_message: form.reply_message.trim(),
      priority: parseInt(form.priority) || 100,
      delay_minutes: parseInt(form.delay_minutes) || 0,
      is_active: true,
    };

    if (editingId) {
      await supabase.from("whatsapp_auto_replies").update(payload).eq("id", editingId);
      toast.success("Regra atualizada!");
    } else {
      await supabase.from("whatsapp_auto_replies").insert(payload);
      toast.success("Regra criada!");
    }
    resetForm();
    fetchRules();
  }

  async function handleDelete(id: string) {
    await supabase.from("whatsapp_auto_replies").delete().eq("id", id);
    toast.success("Regra removida.");
    fetchRules();
  }

  async function handleToggle(rule: AutoReplyRule) {
    await supabase.from("whatsapp_auto_replies").update({ is_active: !rule.is_active }).eq("id", rule.id);
    fetchRules();
  }

  function resetForm() {
    setShowForm(false);
    setEditingId(null);
    setForm({ rule_type: "welcome", trigger_keywords: "", reply_message: "", priority: "100", delay_minutes: "0" });
  }

  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="font-semibold text-lg flex items-center gap-2">
            <Zap className="h-5 w-5 text-warning" />
            Respostas Automáticas
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure mensagens automáticas na primeira mensagem recebida
          </p>
        </div>
        <Button variant="outline" className="gap-2" onClick={() => {
          setEditingId(null);
          setForm({ rule_type: "welcome", trigger_keywords: "", reply_message: "", priority: "100", delay_minutes: "0" });
          setShowForm(true);
        }}>
          <Plus className="h-4 w-4" />
          Nova Regra
        </Button>
      </div>

      {showForm && (
        <div className="rounded-xl border bg-card p-5 mb-4 space-y-4">
          <h3 className="font-medium text-sm">{editingId ? "Editar Regra" : "Nova Regra de Auto-Resposta"}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select value={form.rule_type} onValueChange={(v) => setForm((f) => ({ ...f, rule_type: v as any }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="welcome">Boas-vindas (primeira mensagem)</SelectItem>
                  <SelectItem value="keyword">Palavra-chave</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Prioridade</Label>
              <Input type="number" placeholder="100" value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))} />
            </div>
            <div className="space-y-2">
              <Label>Atraso (minutos)</Label>
              <Input type="number" min="0" placeholder="0" value={form.delay_minutes}
                onChange={(e) => setForm((f) => ({ ...f, delay_minutes: e.target.value }))} />
              <p className="text-xs text-muted-foreground">0 = envio imediato. Ex: 5 = envia após 5 minutos.</p>
            </div>
            {form.rule_type === "keyword" && (
              <div className="space-y-2 sm:col-span-2">
                <Label>Palavras-chave (separadas por vírgula)</Label>
                <Input placeholder="preço, valor, quanto custa" value={form.trigger_keywords}
                  onChange={(e) => setForm((f) => ({ ...f, trigger_keywords: e.target.value }))} />
                <p className="text-xs text-muted-foreground">A resposta será enviada se a mensagem contiver qualquer uma dessas palavras.</p>
              </div>
            )}
            <div className="space-y-2 sm:col-span-2">
              <Label>Mensagem de Resposta</Label>
              <textarea
                className="flex min-h-[100px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Olá! Obrigado por entrar em contato. Um de nossos corretores irá atendê-lo em breve."
                value={form.reply_message}
                onChange={(e) => setForm((f) => ({ ...f, reply_message: e.target.value }))}
              />
            </div>
          </div>
          <div className="flex gap-2">
            <Button onClick={handleSave} className="gap-2">
              <Save className="h-4 w-4" />
              Salvar
            </Button>
            <Button variant="outline" onClick={resetForm}>Cancelar</Button>
          </div>
        </div>
      )}

      <div className="rounded-xl border bg-card overflow-hidden">
        {loading ? (
          <div className="p-8 flex items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>
        ) : rules.length === 0 ? (
          <div className="p-8 text-center text-muted-foreground text-sm">
            Nenhuma regra de auto-resposta configurada.
          </div>
        ) : (
          <div className="divide-y">
            {rules.map((rule) => (
              <div key={rule.id} className="flex items-center gap-4 p-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={cn("text-xs",
                      rule.rule_type === "welcome" ? "border-warning text-warning" : "border-accent text-accent"
                    )}>
                      {rule.rule_type === "welcome" ? "Boas-vindas" : "Palavra-chave"}
                    </Badge>
                    <Badge variant="outline" className="text-xs">P{rule.priority}</Badge>
                    {(rule.delay_minutes ?? 0) > 0 && (
                      <Badge variant="outline" className="text-xs border-primary/50 text-primary">
                        ⏱ {rule.delay_minutes}min
                      </Badge>
                    )}
                    {!rule.is_active && <Badge variant="outline" className="text-xs text-muted-foreground">Inativo</Badge>}
                  </div>
                  {rule.rule_type === "keyword" && rule.trigger_keywords.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      Palavras: {rule.trigger_keywords.join(", ")}
                    </p>
                  )}
                  <p className={cn("text-sm mt-1 line-clamp-2", !rule.is_active && "text-muted-foreground")}>
                    {rule.reply_message}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleToggle(rule)}>
                    {rule.is_active ? <CheckCircle className="h-4 w-4 text-success" /> : <X className="h-4 w-4 text-muted-foreground" />}
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => {
                    setEditingId(rule.id);
                    setForm({
                      rule_type: rule.rule_type,
                      trigger_keywords: rule.trigger_keywords.join(", "),
                      reply_message: rule.reply_message,
                      priority: String(rule.priority),
                      delay_minutes: String(rule.delay_minutes ?? 0),
                    });
                    setShowForm(true);
                  }}>
                    <Edit3 className="h-4 w-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDelete(rule.id)}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

// ─── Agent WhatsApp Notify Section ────────────────────────────────────────────

function AgentWhatsAppNotifySection() {
  const [enabled, setEnabled] = useState(false);
  const [agents, setAgents] = useState<{ id: string; name: string; phone: string | null }[]>([]);
  const [phones, setPhones] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    loadData();
  }, []);

  async function loadData() {
    setLoading(true);
    try {
      const [toggleRes, rolesRes] = await Promise.all([
        supabase.from("notification_settings").select("value").eq("key", "whatsapp_agent_notify").maybeSingle(),
        supabase.from("user_roles").select("user_id").eq("role", "corretor"),
      ]);

      const toggleVal = toggleRes.data?.value;
      setEnabled(toggleVal === true || (toggleVal as any)?.enabled === true);

      if (rolesRes.data && rolesRes.data.length > 0) {
        const ids = rolesRes.data.map((r) => r.user_id);
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, name, phone")
          .in("id", ids)
          .order("name");

        const agentList = (profiles ?? []).map((p) => ({ id: p.id, name: p.name, phone: p.phone }));
        setAgents(agentList);
        const phoneMap: Record<string, string> = {};
        agentList.forEach((a) => { phoneMap[a.id] = a.phone ?? ""; });
        setPhones(phoneMap);
      }
    } catch (err) {
      console.error("[AgentWhatsAppNotify] loadData error:", err);
    } finally {
      setLoading(false);
    }
  }

  async function handleToggle(val: boolean) {
    setEnabled(val);
    await supabase.from("notification_settings").upsert(
      { key: "whatsapp_agent_notify", value: val as any, updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
    toast.success(val ? "Notificação WhatsApp ativada" : "Notificação WhatsApp desativada");
  }

  async function handleSavePhones() {
    setSaving(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      const promises = agents.map((agent) => {
        const phone = (phones[agent.id] ?? "").replace(/\D/g, "");
        if (phone === (agent.phone ?? "")) return Promise.resolve();
        return fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-update-user`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ user_id: agent.id, phone }),
        });
      });
      await Promise.all(promises);
      toast.success("Telefones atualizados com sucesso!");
      loadData();
    } catch {
      toast.error("Erro ao salvar telefones");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <section className="space-y-4 mt-8">
        <div className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin" /><span className="text-sm text-muted-foreground">Carregando...</span></div>
      </section>
    );
  }

  return (
    <section className="space-y-4 mt-8">
      <Separator />
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-green-500" />
            Notificação WhatsApp para Corretores
          </h3>
          <p className="text-sm text-muted-foreground">
            Envia alerta via WhatsApp quando um lead é atribuído ao corretor
          </p>
        </div>
        <Switch checked={enabled} onCheckedChange={handleToggle} />
      </div>

      {enabled && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">
            Informe o número WhatsApp de cada corretor no formato DDI+DDD+número (ex: 5547999990000)
          </p>
          <div className="space-y-2">
            {agents.map((agent) => (
              <div key={agent.id} className="flex items-center gap-3">
                <span className="text-sm font-medium w-40 truncate">{agent.name}</span>
                <Input
                  placeholder="5547999990000"
                  value={phones[agent.id] ?? ""}
                  onChange={(e) => setPhones((prev) => ({ ...prev, [agent.id]: e.target.value }))}
                  className="max-w-[220px] font-mono text-sm"
                />
              </div>
            ))}
          </div>
          {agents.length === 0 && (
            <p className="text-sm text-muted-foreground">Nenhum corretor encontrado.</p>
          )}
          {agents.length > 0 && (
            <Button onClick={handleSavePhones} disabled={saving} size="sm">
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
              Salvar Telefones
            </Button>
          )}
        </div>
      )}
    </section>
  );
}

function WhatsAppTab() {
  const [instances, setInstances] = useState<WhatsAppInstance[]>([]);
  const [tagRules, setTagRules] = useState<TagRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Instance form
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ instance_name: "", zapi_instance_id: "", zapi_token: "", zapi_client_token: "" });

  // QR Code modal
  const [qrOpen, setQrOpen] = useState(false);
  const [qrData, setQrData] = useState<string | null>(null);
  const [qrInstance, setQrInstance] = useState<string | null>(null);
  const [qrPolling, setQrPolling] = useState(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Tag rule form
  const [showTagForm, setShowTagForm] = useState(false);
  const [tagForm, setTagForm] = useState({ rule_name: "", contains_any: "", add_tags: "", priority: "100" });
  const [editingTagId, setEditingTagId] = useState<string | null>(null);

  useEffect(() => {
    fetchData();
    const channel = supabase
      .channel("whatsapp-instances-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "whatsapp_instances" }, () => {
        fetchInstances();
      })
      .subscribe();
    return () => { channel.unsubscribe(); if (pollingRef.current) clearInterval(pollingRef.current); };
  }, []);

  async function fetchData() {
    setLoading(true);
    await Promise.all([fetchInstances(), fetchTagRules()]);
    setLoading(false);
  }

  async function fetchInstances() {
    const { data } = await supabase
      .from("whatsapp_instances")
      .select("id, instance_name, status, owner_jid, profile_name, connection_state, webhook_url, webhook_enabled, is_active, last_seen_at, created_at")
      .eq("is_active", true)
      .order("created_at", { ascending: false });
    setInstances((data as unknown as WhatsAppInstance[]) ?? []);
  }

  async function fetchTagRules() {
    const { data } = await supabase
      .from("whatsapp_tag_rules")
      .select("*")
      .order("priority", { ascending: true });
    setTagRules((data as unknown as TagRule[]) ?? []);
  }

  async function callZapiAdmin(action: string, instanceName?: string, body?: any) {
    const { data: { session } } = await supabase.auth.getSession();
    const params = new URLSearchParams({ action });
    if (instanceName) params.set("instance", instanceName);

    const res = await fetch(`${EDGE_BASE_WA}/zapi-admin?${params}`, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token}`,
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return res.json();
  }

  async function handleRegisterInstance() {
    if (!form.instance_name.trim() || !form.zapi_instance_id.trim() || !form.zapi_token.trim()) {
      toast.error("Preencha Nome, Instance ID e Token.");
      return;
    }
    setActionLoading("create");
    try {
      const result = await callZapiAdmin("register_instance", undefined, {
        instance_name: form.instance_name.trim(),
        zapi_instance_id: form.zapi_instance_id.trim(),
        zapi_token: form.zapi_token.trim(),
        zapi_client_token: form.zapi_client_token.trim() || undefined,
      });
      if (result.success) {
        toast.success("Instância registrada com sucesso!");
        setShowForm(false);
        setForm({ instance_name: "", zapi_instance_id: "", zapi_token: "", zapi_client_token: "" });
        fetchInstances();
      } else {
        toast.error(result.error ?? "Erro ao registrar instância");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setActionLoading(null);
    }
  }

  async function handleTestConnection(inst: WhatsAppInstance) {
    setActionLoading(`test-${inst.id}`);
    try {
      const result = await callZapiAdmin("test_connection", inst.instance_name);
      if (result.success) {
        toast.success("Conexão com Z-API OK!");
      } else {
        toast.error("Falha na conexão com Z-API");
      }
    } catch { toast.error("Erro ao testar conexão"); }
    finally { setActionLoading(null); }
  }

  async function handleConnect(inst: WhatsAppInstance) {
    setActionLoading(`connect-${inst.id}`);
    setQrInstance(inst.instance_name);
    try {
      const result = await callZapiAdmin("connect", inst.instance_name);
      if (result.success && result.data) {
        const base64 = result.data.value ?? null;
        setQrData(base64);
        setQrOpen(true);

        // Start polling for connection state
        setQrPolling(true);
        if (pollingRef.current) clearInterval(pollingRef.current);
        pollingRef.current = setInterval(async () => {
          const stateResult = await callZapiAdmin("connection_state", inst.instance_name);
          if (stateResult.state === "open") {
            setQrPolling(false);
            setQrOpen(false);
            setQrData(null);
            if (pollingRef.current) clearInterval(pollingRef.current);
            toast.success("WhatsApp conectado com sucesso!");
            fetchInstances();
          }
        }, 3000);
      } else {
        toast.error("Erro ao obter QR Code");
      }
    } catch { toast.error("Erro ao conectar"); }
    finally { setActionLoading(null); }
  }

  async function handleSetWebhook(inst: WhatsAppInstance) {
    setActionLoading(`webhook-${inst.id}`);
    try {
      const webhookUrl = `${EDGE_BASE_WA}/zapi-webhook`;
      const result = await callZapiAdmin("set_webhook", inst.instance_name, { webhook_url: webhookUrl });
      if (result.success) {
        toast.success("Webhook ativado!");
        fetchInstances();
      } else {
        toast.error("Erro ao ativar webhook");
      }
    } catch { toast.error("Erro ao ativar webhook"); }
    finally { setActionLoading(null); }
  }

  async function handleSyncStatus(inst: WhatsAppInstance) {
    setActionLoading(`sync-${inst.id}`);
    try {
      await callZapiAdmin("sync_status", inst.instance_name);
      toast.success("Status sincronizado!");
      fetchInstances();
    } catch { toast.error("Erro ao sincronizar"); }
    finally { setActionLoading(null); }
  }

  async function handleLogout(inst: WhatsAppInstance) {
    setActionLoading(`logout-${inst.id}`);
    try {
      await callZapiAdmin("logout", inst.instance_name);
      toast.success("Desconectado com sucesso");
      fetchInstances();
    } catch { toast.error("Erro ao desconectar"); }
    finally { setActionLoading(null); }
  }

  // Tag rules
  async function handleSaveTagRule() {
    const name = tagForm.rule_name.trim();
    const containsArr = tagForm.contains_any.split(",").map(s => s.trim()).filter(Boolean);
    const tagsArr = tagForm.add_tags.split(",").map(s => s.trim()).filter(Boolean);
    if (!name || containsArr.length === 0 || tagsArr.length === 0) {
      toast.error("Preencha todos os campos da regra.");
      return;
    }
    const payload = {
      rule_name: name,
      contains_any: containsArr,
      add_tags: tagsArr,
      priority: parseInt(tagForm.priority) || 100,
      is_active: true,
    };
    if (editingTagId) {
      await supabase.from("whatsapp_tag_rules").update(payload).eq("id", editingTagId);
      toast.success("Regra atualizada!");
    } else {
      await supabase.from("whatsapp_tag_rules").insert(payload);
      toast.success("Regra criada!");
    }
    setShowTagForm(false);
    setEditingTagId(null);
    setTagForm({ rule_name: "", contains_any: "", add_tags: "", priority: "100" });
    fetchTagRules();
  }

  async function handleDeleteTagRule(id: string) {
    await supabase.from("whatsapp_tag_rules").delete().eq("id", id);
    toast.success("Regra removida.");
    fetchTagRules();
  }

  async function handleToggleTagRule(rule: TagRule) {
    await supabase.from("whatsapp_tag_rules").update({ is_active: !rule.is_active }).eq("id", rule.id);
    fetchTagRules();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-4xl">
      {/* ── Instâncias ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <MessageCircle className="h-5 w-5 text-primary" />
              Instâncias WhatsApp
            </h2>
            <p className="text-sm text-muted-foreground">Conecte números de WhatsApp via Z-API</p>
          </div>
          <Button className="gap-2" onClick={() => setShowForm(true)}>
            <Plus className="h-4 w-4" />
            Nova Instância
          </Button>
        </div>

        {/* Create form */}
        {showForm && (
          <div className="rounded-xl border bg-card p-5 mb-4 space-y-4">
            <h3 className="font-medium text-sm">Registrar Instância Z-API</h3>
            <p className="text-xs text-muted-foreground">
              Crie a instância no <a href="https://admin.z-api.io" target="_blank" rel="noopener noreferrer" className="text-primary underline">painel Z-API</a> e copie os dados abaixo.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Nome (identificador interno)</Label>
                <Input placeholder="minha-instancia" value={form.instance_name}
                  onChange={(e) => setForm(f => ({ ...f, instance_name: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Instance ID <span className="text-destructive">*</span></Label>
                <Input placeholder="ID da instância Z-API" value={form.zapi_instance_id}
                  onChange={(e) => setForm(f => ({ ...f, zapi_instance_id: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Token <span className="text-destructive">*</span></Label>
                <Input type="password" placeholder="Token da instância" value={form.zapi_token}
                  onChange={(e) => setForm(f => ({ ...f, zapi_token: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Client-Token (opcional)</Label>
                <Input type="password" placeholder="Token de segurança da conta" value={form.zapi_client_token}
                  onChange={(e) => setForm(f => ({ ...f, zapi_client_token: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleRegisterInstance} disabled={actionLoading === "create"} className="gap-2">
                {actionLoading === "create" && <Loader2 className="h-4 w-4 animate-spin" />}
                Registrar Instância
              </Button>
              <Button variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
            </div>
          </div>
        )}

        {/* Instance cards */}
        {instances.length === 0 ? (
          <div className="rounded-xl border bg-card p-8 text-center text-muted-foreground text-sm">
            Nenhuma instância cadastrada.
          </div>
        ) : (
          <div className="space-y-3">
            {instances.map((inst) => (
              <div key={inst.id} className="rounded-xl border bg-card p-5">
                <div className="flex items-start justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3">
                    <div className={cn(
                      "w-3 h-3 rounded-full",
                      inst.connection_state === "open" ? "bg-success" : "bg-muted-foreground"
                    )} />
                    <div>
                      <p className="font-semibold text-sm">{inst.instance_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {inst.profile_name ?? "Sem perfil"} {inst.owner_jid ? `• ${inst.owner_jid}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="outline" className={cn("text-xs",
                      inst.connection_state === "open" ? "border-success text-success" : "border-muted-foreground"
                    )}>
                      {inst.connection_state === "open" ? <><Wifi className="h-3 w-3 mr-1" />Conectado</> : <><WifiOff className="h-3 w-3 mr-1" />Desconectado</>}
                    </Badge>
                    <Badge variant="outline" className={cn("text-xs",
                      inst.webhook_enabled ? "border-accent text-accent" : ""
                    )}>
                      {inst.webhook_enabled ? "Webhook ativo" : "Webhook inativo"}
                    </Badge>
                  </div>
                </div>

                {inst.last_seen_at && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Última atividade: {formatDistanceToNow(new Date(inst.last_seen_at), { addSuffix: true, locale: ptBR })}
                  </p>
                )}

                <Separator className="my-3" />

                <div className="flex gap-2 flex-wrap">
                  <Button variant="outline" size="sm" className="gap-1.5 text-xs"
                    onClick={() => handleTestConnection(inst)} disabled={!!actionLoading}>
                    {actionLoading === `test-${inst.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Activity className="h-3 w-3" />}
                    Testar API
                  </Button>
                  {inst.connection_state !== "open" && (
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs"
                      onClick={() => handleConnect(inst)} disabled={!!actionLoading}>
                      {actionLoading === `connect-${inst.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <QrCode className="h-3 w-3" />}
                      Conectar (QR)
                    </Button>
                  )}
                  {!inst.webhook_enabled && (
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs"
                      onClick={() => handleSetWebhook(inst)} disabled={!!actionLoading}>
                      {actionLoading === `webhook-${inst.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Play className="h-3 w-3" />}
                      Ativar Webhook
                    </Button>
                  )}
                  <Button variant="outline" size="sm" className="gap-1.5 text-xs"
                    onClick={() => handleSyncStatus(inst)} disabled={!!actionLoading}>
                    {actionLoading === `sync-${inst.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                    Sincronizar
                  </Button>
                  {inst.connection_state === "open" && (
                    <Button variant="outline" size="sm" className="gap-1.5 text-xs text-destructive"
                      onClick={() => handleLogout(inst)} disabled={!!actionLoading}>
                      {actionLoading === `logout-${inst.id}` ? <Loader2 className="h-3 w-3 animate-spin" /> : <Power className="h-3 w-3" />}
                      Desconectar
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── QR Code Modal ── */}
      <Dialog open={qrOpen} onOpenChange={(open) => {
        if (!open && pollingRef.current) { clearInterval(pollingRef.current); setQrPolling(false); }
        setQrOpen(open);
      }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-primary" />
              Conectar WhatsApp — {qrInstance}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4 py-4">
            {qrData ? (
              qrData.startsWith("data:") || qrData.startsWith("iVBOR") || qrData.length > 100 ? (
                <img
                  src={qrData.startsWith("data:") ? qrData : `data:image/png;base64,${qrData}`}
                  alt="QR Code WhatsApp"
                  className="w-64 h-64 rounded-lg border"
                />
              ) : (
                <div className="text-center">
                  <p className="text-sm text-muted-foreground mb-2">Pairing Code:</p>
                  <p className="text-2xl font-mono font-bold tracking-widest">{qrData}</p>
                </div>
              )
            ) : (
              <div className="w-64 h-64 rounded-lg border flex items-center justify-center">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            )}
            {qrPolling && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
                Aguardando conexão...
              </div>
            )}
            <p className="text-xs text-muted-foreground text-center">
              Abra o WhatsApp no celular → Dispositivos conectados → Conectar dispositivo → Escaneie o QR Code
            </p>
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Blacklist ── */}
      <BlacklistSection />

      {/* ── Auto-Respostas ── */}
      <AutoReplySection />

      {/* ── Regras de Tag ── */}
      <section>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="font-semibold text-lg flex items-center gap-2">
              <Tag className="h-5 w-5 text-accent" />
              Regras de Tagueamento
            </h2>
            <p className="text-sm text-muted-foreground">Configure palavras-chave para taguear leads automaticamente</p>
          </div>
          <Button variant="outline" className="gap-2" onClick={() => {
            setEditingTagId(null);
            setTagForm({ rule_name: "", contains_any: "", add_tags: "", priority: "100" });
            setShowTagForm(true);
          }}>
            <Plus className="h-4 w-4" />
            Nova Regra
          </Button>
        </div>

        {showTagForm && (
          <div className="rounded-xl border bg-card p-5 mb-4 space-y-4">
            <h3 className="font-medium text-sm">{editingTagId ? "Editar Regra" : "Nova Regra"}</h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>Nome da Regra</Label>
                <Input placeholder="Ex: Apartamento" value={tagForm.rule_name}
                  onChange={(e) => setTagForm(f => ({ ...f, rule_name: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Prioridade</Label>
                <Input type="number" placeholder="100" value={tagForm.priority}
                  onChange={(e) => setTagForm(f => ({ ...f, priority: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Palavras-chave (separadas por vírgula)</Label>
                <Input placeholder="apartamento, apto, ap" value={tagForm.contains_any}
                  onChange={(e) => setTagForm(f => ({ ...f, contains_any: e.target.value }))} />
              </div>
              <div className="space-y-2">
                <Label>Tags a aplicar (separadas por vírgula)</Label>
                <Input placeholder="apartamento" value={tagForm.add_tags}
                  onChange={(e) => setTagForm(f => ({ ...f, add_tags: e.target.value }))} />
              </div>
            </div>
            <div className="flex gap-2">
              <Button onClick={handleSaveTagRule} className="gap-2">
                <Save className="h-4 w-4" />
                Salvar
              </Button>
              <Button variant="outline" onClick={() => { setShowTagForm(false); setEditingTagId(null); }}>Cancelar</Button>
            </div>
          </div>
        )}

        <div className="rounded-xl border bg-card overflow-hidden">
          {tagRules.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground text-sm">Nenhuma regra cadastrada.</div>
          ) : (
            <div className="divide-y">
              {tagRules.map((rule) => (
                <div key={rule.id} className="flex items-center gap-4 p-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className={cn("text-sm font-medium", !rule.is_active && "text-muted-foreground line-through")}>
                        {rule.rule_name}
                      </p>
                      <Badge variant="outline" className="text-xs">P{rule.priority}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Palavras: {rule.contains_any.join(", ")} → Tags: {rule.add_tags.join(", ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => handleToggleTagRule(rule)}>
                      {rule.is_active ? <CheckCircle className="h-4 w-4 text-success" /> : <X className="h-4 w-4 text-muted-foreground" />}
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => {
                      setEditingTagId(rule.id);
                      setTagForm({
                        rule_name: rule.rule_name,
                        contains_any: rule.contains_any.join(", "),
                        add_tags: rule.add_tags.join(", "),
                        priority: String(rule.priority),
                      });
                      setShowTagForm(true);
                    }}>
                      <Edit3 className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => handleDeleteTagRule(rule.id)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ── Notificação WhatsApp para Corretores ── */}
      <AgentWhatsAppNotifySection />
    </div>
  );
}



interface MetaAdsSettings {
  access_token: string;
  ad_account_id: string;
  dataset_id: string;
  catalog_id: string;
  commerce_catalog_id: string;
  auto_conversions: boolean;
}

function MetaAdsTab() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [testing, setTesting] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [syncingCatalog, setSyncingCatalog] = useState(false);
  const [syncingCommerce, setSyncingCommerce] = useState(false);
  const [settings, setSettings] = useState<MetaAdsSettings>({
    access_token: "",
    ad_account_id: "",
    dataset_id: "",
    catalog_id: "",
    commerce_catalog_id: "",
    auto_conversions: false,
  });

  const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
  const feedUrls = {
    homeListings: `${SUPABASE_URL}/functions/v1/meta-catalog-feed`,
    commerce: `${SUPABASE_URL}/functions/v1/meta-catalog-feed-commerce`,
  };

  function copyToClipboard(url: string, label: string) {
    navigator.clipboard.writeText(url);
    toast.success(`URL do feed ${label} copiada!`);
  }

  useEffect(() => {
    loadSettings();
  }, []);

  async function loadSettings() {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("notification_settings")
        .select("key, value")
        .in("key", ["meta_ads_settings"]);
      if (data && data.length > 0) {
        const val = data[0].value as any;
        setSettings((prev) => ({ ...prev, ...val }));
      }
    } catch {
      toast.error("Erro ao carregar configurações Meta Ads");
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const { error } = await supabase
        .from("notification_settings")
        .upsert(
          { key: "meta_ads_settings", value: settings as any, updated_at: new Date().toISOString() },
          { onConflict: "key" }
        );
      if (error) throw error;
      toast.success("Configurações do Meta Ads salvas!");
    } catch (err: any) {
      toast.error("Erro ao salvar: " + err.message);
    } finally {
      setSaving(false);
    }
  }

  async function handleTestConnection() {
    setTesting(true);
    try {
      const { data, error } = await supabase.functions.invoke("meta-sync-campaigns", {
        body: { test_connection: true },
      });

      if (error) throw error;

      if (data?.success) {
        toast.success(`✅ Conexão OK! Conta: ${data.name} (status: ${data.account_status === 1 ? "Ativa" : data.account_status})`);
      } else {
        toast.error(`❌ Erro: ${data?.details?.message ?? data?.error ?? "Falha desconhecida"}`);
      }
    } catch (err: any) {
      toast.error("Erro ao testar: " + err.message);
    } finally {
      setTesting(false);
    }
  }

  async function handleSyncCampaigns() {
    setSyncing(true);
    try {
      const { data, error } = await supabase.functions.invoke("meta-sync-campaigns", {
        body: {},
      });
      if (error) throw error;
      if (data?.success) {
        toast.success(`✅ Sincronização concluída! ${data.synced} registros sincronizados.`);
      } else {
        toast.error(`Erro: ${data?.error ?? "Falha desconhecida"}`);
      }
    } catch (err: any) {
      toast.error("Erro ao sincronizar: " + err.message);
    } finally {
      setSyncing(false);
    }
  }

  async function handleSyncCatalog() {
    setSyncingCatalog(true);
    try {
      const { data, error } = await supabase.functions.invoke("meta-sync-catalog", {
        body: { catalog_id: settings.catalog_id },
      });
      if (error) throw error;
      if (data?.ok) {
        toast.success(`✅ Catálogo de imóveis sincronizado! ${data.synced} enviados.`);
      } else {
        toast.error(`Erro: ${data?.error ?? "Falha desconhecida"}`);
      }
    } catch (err: any) {
      toast.error("Erro ao sincronizar catálogo: " + err.message);
    } finally {
      setSyncingCatalog(false);
    }
  }

  async function handleSyncCommerce() {
    setSyncingCommerce(true);
    try {
      const { data, error } = await supabase.functions.invoke("meta-sync-catalog", {
        body: { catalog_id: settings.commerce_catalog_id },
      });
      if (error) throw error;
      if (data?.ok) {
        toast.success(`✅ Catálogo de comércio sincronizado! ${data.synced} produtos enviados.`);
      } else {
        toast.error(`Erro: ${data?.error ?? "Falha desconhecida"}`);
      }
    } catch (err: any) {
      toast.error("Erro ao sincronizar catálogo de comércio: " + err.message);
    } finally {
      setSyncingCommerce(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-40">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h2 className="font-semibold text-lg flex items-center gap-2">
          <Target className="h-5 w-5 text-primary" />
          Integração Meta Ads
        </h2>
        <p className="text-sm text-muted-foreground mt-1">
          Configure as credenciais do Meta Business Manager para sincronizar campanhas e enviar eventos de conversão.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-6 space-y-5">
        <div className="space-y-2">
          <Label className="font-medium">Access Token (opcional / fallback)</Label>
          <p className="text-xs text-muted-foreground">
            O sistema usa primeiro o token seguro salvo no backend. Este campo fica apenas como fallback legado, caso o secret não esteja configurado.
          </p>
          <div className="relative">
            <Input
              type={showToken ? "text" : "password"}
              placeholder="Token de acesso do Meta"
              value={settings.access_token}
              onChange={(e) => setSettings((s) => ({ ...s, access_token: e.target.value }))}
            />
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              onClick={() => setShowToken(!showToken)}
            >
              {showToken ? <X className="h-4 w-4" /> : <Activity className="h-4 w-4" />}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <Label className="font-medium">Ad Account ID</Label>
          <p className="text-xs text-muted-foreground">
            ID da conta de anúncios no formato <code className="bg-muted px-1 rounded">act_XXXXXXXXX</code>.
          </p>
          <Input
            placeholder="act_123456789"
            value={settings.ad_account_id}
            onChange={(e) => setSettings((s) => ({ ...s, ad_account_id: e.target.value }))}
          />
        </div>

        <div className="space-y-2">
          <Label className="font-medium">Dataset ID (Pixel)</Label>
          <p className="text-xs text-muted-foreground">
            ID do dataset/pixel para enviar eventos de conversão via Conversions API.
          </p>
          <Input
            placeholder="123456789012345"
            value={settings.dataset_id}
            onChange={(e) => setSettings((s) => ({ ...s, dataset_id: e.target.value }))}
          />
        </div>

        <div className="space-y-2">
          <Label className="font-medium">Catalog ID (Catálogo de Imóveis)</Label>
          <p className="text-xs text-muted-foreground">
            ID do catálogo tipo <strong>Home Listing</strong> criado no Commerce Manager do Meta.
          </p>
          <Input
            placeholder="123456789012345"
            value={settings.catalog_id}
            onChange={(e) => setSettings((s) => ({ ...s, catalog_id: e.target.value }))}
          />
        </div>

        <div className="space-y-2">
          <Label className="font-medium">Catalog ID (Catálogo de Comércio)</Label>
          <p className="text-xs text-muted-foreground">
            ID do catálogo tipo <strong>E-commerce / Produtos</strong> criado no Commerce Manager do Meta.
          </p>
          <Input
            placeholder="123456789012345"
            value={settings.commerce_catalog_id}
            onChange={(e) => setSettings((s) => ({ ...s, commerce_catalog_id: e.target.value }))}
          />
        </div>

        <Separator />

        {/* Feed URLs */}
        <div className="space-y-3">
          <Label className="font-medium text-sm">URLs dos Feeds XML</Label>
          
          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-md border bg-muted/50 px-3 py-2 text-xs font-mono truncate">
              {feedUrls.homeListings}
            </div>
            <Button size="sm" variant="ghost" className="shrink-0 gap-1.5" onClick={() => copyToClipboard(feedUrls.homeListings, "Home Listings")}>
              <Copy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Copiar</span>
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground -mt-1">Feed <strong>Home Listings</strong> — para catálogo de imóveis</p>

          <div className="flex items-center gap-2">
            <div className="flex-1 rounded-md border bg-muted/50 px-3 py-2 text-xs font-mono truncate">
              {feedUrls.commerce}
            </div>
            <Button size="sm" variant="ghost" className="shrink-0 gap-1.5" onClick={() => copyToClipboard(feedUrls.commerce, "Comércio")}>
              <Copy className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Copiar</span>
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground -mt-1">Feed <strong>E-commerce</strong> — para catálogo de produtos/loja</p>
        </div>

        <Separator />

        <div className="flex items-center justify-between">
          <div>
            <Label className="font-medium">Envio automático de conversões</Label>
            <p className="text-xs text-muted-foreground">
              Envia eventos automaticamente ao Meta quando leads são qualificados ou agendam visitas.
            </p>
          </div>
          <Switch
            checked={settings.auto_conversions}
            onCheckedChange={(v) => setSettings((s) => ({ ...s, auto_conversions: v }))}
          />
        </div>

        <div className="pt-2 flex flex-wrap gap-2">
          <Button className="gap-2" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar Configurações
          </Button>
          <Button variant="outline" className="gap-2" onClick={handleTestConnection} disabled={testing || !settings.ad_account_id}>
            {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle className="h-4 w-4" />}
            Testar Conexão
          </Button>
          <Button variant="outline" className="gap-2" onClick={handleSyncCampaigns} disabled={syncing || !settings.ad_account_id}>
            {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Sincronizar Campanhas
          </Button>
          {settings.catalog_id && (
            <Button variant="outline" className="gap-2" onClick={handleSyncCatalog} disabled={syncingCatalog || !settings.catalog_id}>
              {syncingCatalog ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Sync Imóveis
            </Button>
          )}
          {settings.commerce_catalog_id && (
            <Button variant="outline" className="gap-2" onClick={handleSyncCommerce} disabled={syncingCommerce || !settings.commerce_catalog_id}>
              {syncingCommerce ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Sync Comércio
            </Button>
          )}
        </div>
      </section>

      <section className="rounded-xl border bg-muted/30 p-4 space-y-2">
        <h3 className="font-medium text-sm flex items-center gap-2">
          <Info className="h-4 w-4 text-muted-foreground" />
          Como obter as credenciais
        </h3>
        <ol className="text-xs text-muted-foreground space-y-1.5 list-decimal list-inside">
          <li>Acesse o <strong>Meta Business Manager</strong> → Configurações → Usuários do sistema.</li>
          <li>Crie um <strong>System User</strong> e gere um token com permissões <code className="bg-muted px-1 rounded">ads_read</code> e <code className="bg-muted px-1 rounded">ads_management</code>.</li>
          <li>O <strong>Ad Account ID</strong> está em Configurações da conta de anúncios (formato act_XXX).</li>
          <li>O <strong>Dataset ID</strong> está em Gerenciador de Eventos → Selecione o pixel → ID aparece no topo.</li>
        </ol>
      </section>

      <Separator className="my-6" />

      <CampaignTagsManager />

      <div className="pb-16" />
    </div>
  );
}

// ─── Campaign Tags Manager ────────────────────────────────────────────────────

interface CampaignTagItem {
  id: string;
  label: string;
  match_keywords: string[];
  match_mode: string;
  campaign_name: string | null;
  ad_name: string | null;
  ad_platform: string;
  is_active: boolean;
  priority: number;
  created_at: string;
}

function CampaignTagsManager() {
  const [tags, setTags] = useState<CampaignTagItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [platformFilter, setPlatformFilter] = useState<"all" | "meta" | "google">("all");
  const emptyForm = { label: "", keywords: "", match_mode: "contains_any", campaign_name: "", ad_name: "", ad_platform: "meta" };
  const [form, setForm] = useState(emptyForm);
  const [backfilling, setBackfilling] = useState(false);

  async function handleBackfill() {
    setBackfilling(true);
    try {
      const { data, error } = await supabase.functions.invoke("backfill-campaign-tags");
      if (error) throw error;
      const result = data as any;
      if (result?.success) {
        toast.success(`Backfill concluído: ${result.updated} leads atualizados de ${result.checked} verificados.`);
      } else {
        toast.error(result?.error || "Erro no backfill");
      }
    } catch (err: any) {
      toast.error("Erro ao executar backfill: " + err.message);
    } finally {
      setBackfilling(false);
    }
  }
  const [metaCampaignNames, setMetaCampaignNames] = useState<string[]>([]);

  async function fetchTags() {
    setLoading(true);
    const { data } = await supabase
      .from("whatsapp_campaign_tags")
      .select("*")
      .order("priority", { ascending: true });
    setTags((data as any[]) ?? []);
    setLoading(false);
  }

  async function fetchMetaCampaigns() {
    const { data } = await supabase
      .from("meta_campaigns")
      .select("campaign_name")
      .not("campaign_name", "is", null)
      .order("campaign_name");
    const unique = [...new Set((data ?? []).map((r: any) => r.campaign_name).filter(Boolean))] as string[];
    setMetaCampaignNames(unique);
  }

  useEffect(() => { fetchTags(); fetchMetaCampaigns(); }, []);

  async function handleSave() {
    const labelStr = form.label.trim();
    const keywordsStr = form.keywords.trim();
    if (!labelStr) { toast.error("Informe um nome para a regra."); return; }
    if (!keywordsStr) { toast.error("Informe ao menos uma palavra-chave."); return; }
    setSaving(true);
    try {
      const keywords = keywordsStr.split(",").map((k) => k.trim()).filter(Boolean);
      const payload = {
        label: labelStr,
        match_keywords: keywords,
        match_mode: form.match_mode,
        campaign_name: form.campaign_name.trim() || null,
        ad_name: form.ad_name.trim() || null,
        ad_platform: form.ad_platform,
      } as any;
      if (editingId) {
        const { error } = await supabase.from("whatsapp_campaign_tags").update(payload).eq("id", editingId);
        if (error) throw error;
        toast.success("Regra atualizada!");
      } else {
        const { error } = await supabase.from("whatsapp_campaign_tags").insert(payload).select();
        if (error) throw error;
        toast.success("Regra criada!");
      }
    } catch (err: any) {
      toast.error("Erro: " + (err.message ?? "tente novamente"));
    } finally {
      setSaving(false);
      setShowForm(false);
      setEditingId(null);
      setForm(emptyForm);
      fetchTags();
    }
  }

  async function handleToggle(tag: CampaignTagItem) {
    await supabase.from("whatsapp_campaign_tags").update({ is_active: !tag.is_active }).eq("id", tag.id);
    fetchTags();
  }

  async function handleDelete(id: string) {
    setDeleting(id);
    await supabase.from("whatsapp_campaign_tags").delete().eq("id", id);
    setTags((prev) => prev.filter((t) => t.id !== id));
    setDeleting(null);
    toast.success("Regra removida.");
  }

  function startEdit(tag: CampaignTagItem) {
    setEditingId(tag.id);
    setForm({
      label: tag.label,
      keywords: tag.match_keywords.join(", "),
      match_mode: tag.match_mode,
      campaign_name: tag.campaign_name ?? "",
      ad_name: tag.ad_name ?? "",
      ad_platform: tag.ad_platform ?? "meta",
    });
    setShowForm(true);
  }

  const filteredTags = platformFilter === "all" ? tags : tags.filter((t) => (t.ad_platform ?? "meta") === platformFilter);

  return (
    <div className="mt-8">
      <div className="flex items-center gap-2 mb-4">
        <Target className="h-5 w-5 text-primary" />
        <h3 className="font-semibold text-lg">Rastreamento de Campanhas WhatsApp</h3>
      </div>
      <p className="text-sm text-muted-foreground mb-4">
        Associe mensagens pré-preenchidas do Meta Ads ou Google Ads (Click-to-WhatsApp) a campanhas específicas.
        O sistema identifica automaticamente a campanha pela primeira mensagem do lead.
      </p>

      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-4 border-b flex items-center justify-between gap-3 flex-wrap">
          <div>
            <p className="text-sm font-medium">Regras de rastreamento</p>
            <p className="text-xs text-muted-foreground">{filteredTags.length} de {tags.length} regra{tags.length !== 1 ? "s" : ""}</p>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg border overflow-hidden text-xs">
              {(["all", "meta", "google"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setPlatformFilter(p)}
                  className={cn(
                    "px-3 py-1.5 transition-colors",
                    platformFilter === p ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                  )}
                >
                  {p === "all" ? "Todas" : p === "meta" ? "Meta Ads" : "Google Ads"}
                </button>
              ))}
            </div>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              onClick={handleBackfill}
              disabled={backfilling}
            >
              {backfilling ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              {backfilling ? "Aplicando..." : "Aplicar em leads antigos"}
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => { setShowForm(true); setEditingId(null); setForm(emptyForm); }}
            >
              <Plus className="h-4 w-4" />
              Nova regra
            </Button>
          </div>
        </div>

        {showForm && (
          <div className="px-5 py-5 border-b bg-muted/20">
            <p className="text-sm font-semibold mb-4 flex items-center gap-2">
              <Target className="h-4 w-4 text-primary" />
              {editingId ? "Editar regra" : "Nova regra de rastreamento"}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label className="mb-1.5 block">Plataforma *</Label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                  value={form.ad_platform}
                  onChange={(e) => setForm({ ...form, ad_platform: e.target.value })}
                >
                  <option value="meta">Meta Ads</option>
                  <option value="google">Google Ads</option>
                </select>
              </div>
              <div>
                <Label className="mb-1.5 block">Nome da regra *</Label>
                <Input placeholder="Ex: Residencial Aurora - Instagram" value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} />
              </div>
              <div>
                <Label className="mb-1.5 block">Modo de match</Label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                  value={form.match_mode}
                  onChange={(e) => setForm({ ...form, match_mode: e.target.value })}
                >
                  <option value="contains_any">Contém qualquer palavra</option>
                  <option value="exact">Match exato</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <Label className="mb-1.5 block">
                  Palavras-chave *
                  <span className="ml-1 text-xs text-muted-foreground">(separadas por vírgula)</span>
                </Label>
                <Input
                  placeholder='Ex: residencial aurora, aurora, quero saber sobre aurora'
                  value={form.keywords}
                  onChange={(e) => setForm({ ...form, keywords: e.target.value })}
                />
              </div>
              <div>
                <Label className="mb-1.5 block">{form.ad_platform === "google" ? "Nome da Campanha Google" : "Nome da Campanha Meta"}</Label>
                {form.ad_platform === "meta" && metaCampaignNames.length > 0 ? (
                  <select
                    className="w-full h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm"
                    value={form.campaign_name}
                    onChange={(e) => setForm({ ...form, campaign_name: e.target.value })}
                  >
                    <option value="">Selecione uma campanha...</option>
                    {metaCampaignNames.map((name) => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </select>
                ) : (
                  <Input placeholder="Ex: Campanha Aurora 2025" value={form.campaign_name} onChange={(e) => setForm({ ...form, campaign_name: e.target.value })} />
                )}
              </div>
              <div>
                <Label className="mb-1.5 block">{form.ad_platform === "google" ? "Grupo de Anúncios (opcional)" : "Nome do Anúncio (opcional)"}</Label>
                <Input placeholder={form.ad_platform === "google" ? "Ex: Grupo LP Aurora" : "Ex: Ad Stories Aurora"} value={form.ad_name} onChange={(e) => setForm({ ...form, ad_name: e.target.value })} />
              </div>
            </div>
            <div className="flex gap-2 mt-4">
              <Button onClick={handleSave} disabled={saving} className="gap-2">
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                Salvar
              </Button>
              <Button variant="outline" onClick={() => { setShowForm(false); setEditingId(null); }} className="gap-2">
                <X className="h-4 w-4" />
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center h-24">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : filteredTags.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            {tags.length === 0
              ? "Nenhuma regra configurada. Crie regras para associar mensagens pré-preenchidas a campanhas."
              : "Nenhuma regra encontrada para esta plataforma."}
          </div>
        ) : (
          <div className="divide-y">
            {filteredTags.map((tag) => (
              <div key={tag.id} className={cn("px-5 py-4 flex items-center gap-4", !tag.is_active && "opacity-50")}>
                <div className={cn("w-2 h-2 rounded-full shrink-0", tag.is_active ? "bg-success" : "bg-muted-foreground")} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold truncate">{tag.label}</p>
                    <Badge variant="outline" className={cn("text-[10px] shrink-0", (tag.ad_platform ?? "meta") === "google" ? "border-blue-500/40 text-blue-600" : "border-primary/40 text-primary")}>
                      {(tag.ad_platform ?? "meta") === "google" ? "Google" : "Meta"}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                    <span className="text-xs text-muted-foreground">
                      Palavras: <span className="font-mono bg-muted px-1 rounded">{tag.match_keywords.join(", ")}</span>
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Modo: {tag.match_mode === "exact" ? "Exato" : "Contém"}
                    </span>
                    {tag.campaign_name && (
                      <span className="text-xs text-primary">📣 {tag.campaign_name}</span>
                    )}
                    {tag.ad_name && (
                      <span className="text-xs text-muted-foreground">🎯 {tag.ad_name}</span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleToggle(tag)}
                    className={cn(
                      "text-xs px-2.5 py-1 rounded-full border font-medium transition-colors",
                      tag.is_active
                        ? "border-success/40 text-success hover:bg-success/10"
                        : "border-border text-muted-foreground hover:bg-muted/40"
                    )}
                  >
                    {tag.is_active ? "Ativo" : "Inativo"}
                  </button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => startEdit(tag)}>
                    <Edit3 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive hover:bg-destructive/10"
                    onClick={() => handleDelete(tag.id)}
                    disabled={deleting === tag.id}
                  >
                    {deleting === tag.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}