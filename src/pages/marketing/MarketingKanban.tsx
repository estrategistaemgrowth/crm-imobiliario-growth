import { useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useMarketingCards, useUpdateCardStatus, useDeleteCard, type MarketingCard } from "@/hooks/useMarketingCards";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  PriorityBadge, StatusBadge, ChannelBadge, STATUS_CONFIG, PRIORITY_CONFIG,
} from "@/components/marketing/CardBadge";
import { CardDetailDrawer } from "@/components/marketing/CardDetailDrawer";
import { AssigneeModal } from "@/components/marketing/AssigneeModal";
import { MarketingRequestModal } from "@/components/marketing/MarketingRequestModal";
import { type KanbanColumn } from "@/pages/marketing/MarketingSettings";
import {
  Plus, Search, Loader2, Clock, CheckSquare,
  SlidersHorizontal, X, User, TrendingUp, FileCheck, Layers, BarChart3,
  LayoutGrid, List, TableProperties, ChevronLeft, ChevronRight,
  Rocket, Trash2, Zap,
} from "lucide-react";
import { format, startOfDay, endOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";

const COLUMN_STYLES: Record<string, { color: string; dotColor: string }> = {
  BRIEFING:        { color: "bg-cyan-50 dark:bg-cyan-950/20 border-cyan-200 dark:border-cyan-800",   dotColor: "bg-cyan-500" },
  PRODUCTION:      { color: "bg-warning/5 border-warning/20",   dotColor: "bg-warning" },
  APPROVAL:        { color: "bg-purple-50 dark:bg-purple-950/20 border-purple-200 dark:border-purple-800",   dotColor: "bg-purple-500" },
  SCHEDULED:       { color: "bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800",       dotColor: "bg-blue-500" },
  PUBLISHED:       { color: "bg-success/5 border-success/20",   dotColor: "bg-success" },
  INTERNAL_ACTION: { color: "bg-pink-50 dark:bg-pink-950/20 border-pink-200 dark:border-pink-800", dotColor: "bg-pink-500" },
  ARCHIVED:        { color: "bg-muted/30 border-border",        dotColor: "bg-muted-foreground" },
};

const DEFAULT_COLUMNS: KanbanColumn[] = [
  { key: "BRIEFING",        label: "Briefing",  visible: true, requires_assignee: false, locked: true,  order: 0 },
  { key: "PRODUCTION",      label: "Produção",  visible: true, requires_assignee: true,  locked: false, order: 1 },
  { key: "APPROVAL",        label: "Aguardando Aprovação", visible: true, requires_assignee: false, locked: false, order: 2 },
  { key: "SCHEDULED",       label: "Aprovado",  visible: true, requires_assignee: false, locked: false, order: 3 },
  { key: "PUBLISHED",       label: "Publicado", visible: true, requires_assignee: false, locked: true,  order: 4 },
  { key: "INTERNAL_ACTION", label: "Ação Interna", visible: true, requires_assignee: false, locked: false, order: 5 },
  { key: "ARCHIVED",        label: "Arquivado", visible: true, requires_assignee: false, locked: false, order: 6 },
];

const STATUS_COLORS: Record<string, string> = {
  BRIEFING: "bg-cyan-100 text-cyan-700 border-cyan-200",
  PRODUCTION: "bg-warning/10 text-warning border-warning/20",
  APPROVAL: "bg-purple-100 text-purple-700 border-purple-200",
  SCHEDULED: "bg-blue-100 text-blue-700 border-blue-200",
  PUBLISHED: "bg-success/10 text-success border-success/20",
  INTERNAL_ACTION: "bg-pink-100 text-pink-700 border-pink-200",
  ARCHIVED: "bg-muted text-muted-foreground border-border",
};

interface Filters {
  search: string; status: string; priority: string; channel: string; assignee: string; dateFrom: string; dateTo: string; overdue: boolean;
}

const DEFAULT_FILTERS: Filters = { search: "", status: "all", priority: "all", channel: "all", assignee: "all", dateFrom: "", dateTo: "", overdue: false };
const PAGE_SIZE = 20;

export default function MarketingKanban() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { data: cards = [], isLoading: loading, refetch: refetchCards } = useMarketingCards();
  const updateCardStatus = useUpdateCardStatus();
  const deleteCard = useDeleteCard();
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const [view, setView] = useState<"kanban" | "list" | "table">((searchParams.get("view") as any) || "kanban");
  const [tablePage, setTablePage] = useState(0);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [kanbanColumns, setKanbanColumns] = useState<KanbanColumn[]>(DEFAULT_COLUMNS);
  const [filters, setFilters] = useState<Filters>({
    search: searchParams.get("q") || "",
    status: searchParams.get("status") || "all",
    priority: searchParams.get("priority") || "all",
    channel: searchParams.get("channel") || "all",
    assignee: searchParams.get("assignee") || "all",
    dateFrom: searchParams.get("dateFrom") || "",
    dateTo: searchParams.get("dateTo") || "",
    overdue: searchParams.get("overdue") === "true",
  });
  const [myCardsOnly, setMyCardsOnly] = useState(searchParams.get("mine") === "true");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<MarketingCard | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCardOpen, setNewCardOpen] = useState(false);
  const [assigneeModal, setAssigneeModal] = useState<{ open: boolean; cardId: string; cardTitle: string; fromStatus: string } | null>(null);
  const pendingDropRef = useRef<{ cardId: string; targetStatus: string } | null>(null);

  // Sync filters to URL
  useEffect(() => {
    const params = new URLSearchParams();
    if (view !== "kanban") params.set("view", view);
    if (filters.search) params.set("q", filters.search);
    if (filters.status !== "all") params.set("status", filters.status);
    if (filters.priority !== "all") params.set("priority", filters.priority);
    if (filters.channel !== "all") params.set("channel", filters.channel);
    if (filters.assignee !== "all") params.set("assignee", filters.assignee);
    if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
    if (filters.dateTo) params.set("dateTo", filters.dateTo);
    if (filters.overdue) params.set("overdue", "true");
    if (myCardsOnly) params.set("mine", "true");
    setSearchParams(params, { replace: true });
  }, [filters, view, myCardsOnly, setSearchParams]);

  const visibleColumns = kanbanColumns.filter(c => c.visible);
  const STATUS_ORDER = kanbanColumns.map(c => c.key);
  const columnRequiresAssignee = (key: string) => kanbanColumns.find(c => c.key === key)?.requires_assignee ?? false;

  useEffect(() => {
    async function init() {
      const [rolesRes, colRes] = await Promise.all([
        supabase.from("user_roles").select("user_id").in("role", ["marketing", "marketing_lead"]),
        supabase.from("marketing_settings").select("value").eq("key", "marketing_kanban_columns").maybeSingle(),
      ]);
      if (rolesRes.data) {
        const ids = rolesRes.data.map((r: any) => r.user_id);
        const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ids);
        setUsers(profiles ?? []);
      }
      if (colRes.data?.value && Array.isArray(colRes.data.value)) {
        const saved = (colRes.data.value as unknown) as KanbanColumn[];
        const merged = DEFAULT_COLUMNS.map(def => { const found = saved.find(s => s.key === def.key); return found ? { ...def, ...found, locked: def.locked } : def; });
        merged.sort((a, b) => a.order - b.order);
        setKanbanColumns(merged);
      }
    }
    init();
  }, []);

  const isOverdue = (card: MarketingCard) => {
    if (!card.due_date || card.status === "PUBLISHED" || card.status === "ARCHIVED" || card.status === "INTERNAL_ACTION") return false;
    // Extract just the date portion to avoid timezone shift issues
    const dueDateStr = card.due_date.slice(0, 10); // "YYYY-MM-DD"
    const todayStr = new Date().toLocaleDateString("en-CA"); // "YYYY-MM-DD" in local tz
    return dueDateStr < todayStr;
  };

  const activeFilterCount = Object.entries(filters).filter(([k, v]) => {
    if (k === "overdue") return v === true;
    return v !== "all" && v !== "" && v !== DEFAULT_FILTERS[k as keyof Filters];
  }).length;

  const filteredCards = cards.filter(c => {
    if (myCardsOnly && c.assignee_id !== user?.id) return false;
    if (filters.search) {
      const q = filters.search.toLowerCase();
      const match = c.title.toLowerCase().includes(q) || (c.property_code ?? "").toLowerCase().includes(q) || (c.requester?.name ?? "").toLowerCase().includes(q) || (c.assignee?.name ?? "").toLowerCase().includes(q) || (c.tags ?? []).some(t => t.toLowerCase().includes(q));
      if (!match) return false;
    }
    if (filters.status !== "all" && c.status !== filters.status) return false;
    if (filters.priority !== "all" && c.priority !== filters.priority) return false;
    if (filters.channel !== "all" && c.channel !== filters.channel) return false;
    if (filters.assignee !== "all" && c.assignee_id !== filters.assignee) return false;
    if (filters.overdue && !isOverdue(c)) return false;
    if (filters.dateFrom && c.due_date && new Date(c.due_date) < startOfDay(new Date(filters.dateFrom))) return false;
    if (filters.dateTo && c.due_date && new Date(c.due_date) > endOfDay(new Date(filters.dateTo))) return false;
    return true;
  });

  const kpi = {
    total: filteredCards.length,
    published: filteredCards.filter(c => c.status === "PUBLISHED").length,
    in_production: filteredCards.filter(c => c.status === "PRODUCTION").length,
    overdue: filteredCards.filter(isOverdue).length,
    tasks_done: filteredCards.reduce((s, c) => s + (c.tasks_done ?? 0), 0),
    tasks_total: filteredCards.reduce((s, c) => s + (c.tasks_total ?? 0), 0),
  };

  const byStatus = STATUS_ORDER.reduce<Record<string, MarketingCard[]>>((acc, s) => {
    acc[s] = filteredCards.filter(c => c.status === s).sort((a, b) => {
      // Newest cards first (created_at DESC) so new cards appear at top
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
    return acc;
  }, {});

  // Valid flow transitions
  const VALID_TRANSITIONS: Record<string, string[]> = {
    BRIEFING:        ["PRODUCTION", "INTERNAL_ACTION"],
    PRODUCTION:      ["APPROVAL", "INTERNAL_ACTION"],
    APPROVAL:        ["SCHEDULED", "PRODUCTION", "INTERNAL_ACTION"],
    SCHEDULED:       ["PUBLISHED", "INTERNAL_ACTION"],
    PUBLISHED:       ["ARCHIVED", "INTERNAL_ACTION"],
    INTERNAL_ACTION: ["BRIEFING", "PRODUCTION", "APPROVAL", "SCHEDULED", "PUBLISHED", "ARCHIVED"],
    ARCHIVED:        ["INTERNAL_ACTION"],
  };

  const FLOW_LABELS: Record<string, string> = {
    BRIEFING: "Briefing",
    PRODUCTION: "Produção",
    APPROVAL: "Aguardando Aprovação",
    SCHEDULED: "Aprovado",
    PUBLISHED: "Publicado",
    INTERNAL_ACTION: "Ação Interna",
    ARCHIVED: "Arquivado",
  };

  async function handleKanbanMove(cardId: string, _from: string, targetStatus: string) {
    const card = cards.find(c => c.id === cardId);
    if (!card || card.status === targetStatus) return;

    // Validate flow
    const allowed = VALID_TRANSITIONS[card.status] ?? [];
    if (!allowed.includes(targetStatus)) {
      const fromLabel = FLOW_LABELS[card.status] ?? card.status;
      const toLabel = FLOW_LABELS[targetStatus] ?? targetStatus;
      toast.error(`Não é possível mover de "${fromLabel}" para "${toLabel}". Siga o fluxo: Briefing → Produção → Aguardando Aprovação → Aprovado → Publicado.`, { duration: 4000 });
      return;
    }

    if (columnRequiresAssignee(targetStatus) && !card.assignee_id) {
      const colLabel = kanbanColumns.find(c => c.key === targetStatus)?.label ?? targetStatus;
      toast.info(`Este card precisa de um responsável para ir para "${colLabel}"`, { duration: 3000 });
      pendingDropRef.current = { cardId, targetStatus };
      setAssigneeModal({ open: true, cardId, cardTitle: card.title, fromStatus: card.status });
      return;
    }

    // If rejecting from APPROVAL back to PRODUCTION, show rejection message
    if (card.status === "APPROVAL" && targetStatus === "PRODUCTION") {
      toast.warning(`Card "${card.title}" reprovado e devolvido para Produção para alterações.`, { duration: 5000, icon: "🔄" });
    }

    updateCardStatus.mutate({ cardId, status: targetStatus });
  }

  async function handleAssigneeConfirm(assigneeId: string) {
    const pending = pendingDropRef.current;
    if (!pending) return;
    pendingDropRef.current = null;
    updateCardStatus.mutate({ cardId: pending.cardId, status: pending.targetStatus, assigneeId });
  }

  function clearFilters() { setFilters(DEFAULT_FILTERS); }
  function openCard(card: MarketingCard) { setSelectedCard(card); setDrawerOpen(true); }

  return (
    <AppLayout>
      <PageHeader
        title="Marketing"
        description="Gerencie todas as demandas de marketing"
        action={
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Tabs value={view} onValueChange={v => { setView(v as any); setTablePage(0); }} className="flex-1 sm:flex-none">
                <TabsList className="h-9 w-full sm:w-auto grid grid-cols-3 sm:flex">
                  <TabsTrigger value="kanban" className="gap-1.5 text-xs px-2 sm:px-3"><LayoutGrid className="h-3.5 w-3.5" /> Kanban</TabsTrigger>
                  <TabsTrigger value="list" className="gap-1.5 text-xs px-2 sm:px-3"><List className="h-3.5 w-3.5" /> Agrupado</TabsTrigger>
                  <TabsTrigger value="table" className="gap-1.5 text-xs px-2 sm:px-3"><TableProperties className="h-3.5 w-3.5" /> Tabela</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
            <div className="flex items-center gap-2">
              <Button
                variant={myCardsOnly ? "default" : "outline"}
                size="sm"
                className="gap-1.5 text-xs flex-1 sm:flex-none"
                onClick={() => setMyCardsOnly(v => !v)}
              >
                <User className="h-3.5 w-3.5" />
                Meus Cards
              </Button>
              <Button className="gap-2 flex-1 sm:flex-none" onClick={() => setNewCardOpen(true)}><Plus className="h-4 w-4" /> Novo Card</Button>
            </div>
          </div>
        }
      />

      {(view === "list" || view === "table") && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4 mb-6">
          {[
            { label: "Total", value: kpi.total, icon: Layers, color: "text-primary" },
            { label: "Em Produção", value: kpi.in_production, icon: TrendingUp, color: "text-warning" },
            { label: "Publicados", value: kpi.published, icon: FileCheck, color: "text-success" },
            { label: "Atrasados", value: kpi.overdue, icon: Clock, color: "text-destructive" },
            { label: "Tarefas", value: `${kpi.tasks_done}/${kpi.tasks_total}`, icon: CheckSquare, color: "text-muted-foreground" },
          ].map(item => (
            <Card key={item.label} className="border">
              <CardContent className="p-4 flex items-center gap-3">
                <item.icon className={cn("h-5 w-5 shrink-0", item.color)} />
                <div>
                  <p className="text-xs text-muted-foreground">{item.label}</p>
                  <p className={cn("text-xl font-bold", item.color)}>{item.value}</p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Filters - unified across all views */}
      <div className="flex flex-col sm:flex-row flex-wrap gap-3 mb-6">
        <div className="relative flex-1 min-w-0 w-full sm:min-w-[220px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Buscar..." className="pl-10" value={filters.search} onChange={e => setFilters(f => ({ ...f, search: e.target.value }))} />
        </div>
        <div className="flex gap-2 w-full sm:w-auto flex-wrap">
          <Select value={filters.priority} onValueChange={v => setFilters(f => ({ ...f, priority: v }))}>
            <SelectTrigger className="w-full sm:w-[140px]"><SelectValue placeholder="Prioridade" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas prioridades</SelectItem>
              {Object.entries(PRIORITY_CONFIG).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={filters.channel} onValueChange={v => setFilters(f => ({ ...f, channel: v }))}>
            <SelectTrigger className="w-full sm:w-[140px]"><SelectValue placeholder="Canal" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos canais</SelectItem>
              <SelectItem value="INSTAGRAM">📸 Instagram</SelectItem>
              <SelectItem value="TIKTOK">🎵 TikTok</SelectItem>
              <SelectItem value="YOUTUBE">▶️ YouTube</SelectItem>
              <SelectItem value="SITE">🌐 Site</SelectItem>
              <SelectItem value="PORTAIS">🏠 Portais</SelectItem>
              <SelectItem value="OTHER">📢 Outro</SelectItem>
            </SelectContent>
          </Select>
          <Select value={filters.assignee} onValueChange={v => setFilters(f => ({ ...f, assignee: v }))}>
            <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Responsável" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos responsáveis</SelectItem>
              {users.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="icon" className="shrink-0" title="Mais filtros">
                <SlidersHorizontal className="h-4 w-4" />
                {activeFilterCount > 0 && <span className="absolute -top-1 -right-1 h-4 w-4 rounded-full bg-primary text-[10px] text-primary-foreground flex items-center justify-center">{activeFilterCount}</span>}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-4" align="end">
              <div className="flex items-center justify-between mb-4">
                <p className="font-medium text-sm">Mais filtros</p>
                {activeFilterCount > 0 && <Button variant="ghost" size="sm" onClick={clearFilters} className="h-7 text-xs gap-1"><X className="h-3 w-3" /> Limpar</Button>}
              </div>
              <div className="space-y-3">
                <div className="space-y-1.5"><Label className="text-xs">Status</Label><Select value={filters.status} onValueChange={v => setFilters(f => ({ ...f, status: v }))}><SelectTrigger className="h-8 text-xs"><SelectValue placeholder="Todos" /></SelectTrigger><SelectContent><SelectItem value="all">Todos</SelectItem>{STATUS_ORDER.map(s => <SelectItem key={s} value={s}>{STATUS_CONFIG[s as keyof typeof STATUS_CONFIG]?.label ?? s}</SelectItem>)}</SelectContent></Select></div>
                <Separator />
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1.5"><Label className="text-xs">Prazo de</Label><Input type="date" className="h-8 text-xs" value={filters.dateFrom} onChange={e => setFilters(f => ({ ...f, dateFrom: e.target.value }))} /></div>
                  <div className="space-y-1.5"><Label className="text-xs">Prazo até</Label><Input type="date" className="h-8 text-xs" value={filters.dateTo} onChange={e => setFilters(f => ({ ...f, dateTo: e.target.value }))} /></div>
                </div>
                <div className="flex items-center gap-2">
                  <input type="checkbox" id="overdue-filter" checked={filters.overdue} onChange={e => setFilters(f => ({ ...f, overdue: e.target.checked }))} className="rounded" />
                  <Label htmlFor="overdue-filter" className="text-xs cursor-pointer">Apenas atrasados</Label>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        {activeFilterCount > 0 && <Button variant="ghost" size="sm" onClick={clearFilters} className="gap-1 text-muted-foreground"><X className="h-4 w-4" /> Limpar filtros</Button>}
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-16"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
      ) : view === "kanban" ? (
        <KanbanBoard
          columns={visibleColumns.map(col => ({ key: col.key, label: col.label, color: COLUMN_STYLES[col.key]?.color ?? "bg-muted/30 border-border", dotColor: COLUMN_STYLES[col.key]?.dotColor ?? "bg-muted-foreground" }))}
          items={[...filteredCards].sort((a, b) => {
            const da = a.due_date ?? "";
            const db = b.due_date ?? "";
            if (!da && !db) return 0;
            if (!da) return 1;
            if (!db) return -1;
            return da.localeCompare(db);
          })}
          getItemStatus={card => card.status}
          onCardClick={openCard}
          onMove={handleKanbanMove}
          renderCard={(card, isDragging) => {
            const overdue = isOverdue(card);
            return (
              <div className={cn(
                "transition-all hover:shadow-md",
                isDragging && "shadow-2xl",
                overdue && "ring-1 ring-destructive/50"
              )}>
                <div className="px-2.5 py-2 space-y-1.5">
                  <div className="flex items-start justify-between gap-1.5">
                    <p className="text-xs font-medium leading-snug flex-1 line-clamp-2">{card.title}</p>
                    <PriorityBadge priority={card.priority as any} className="shrink-0 text-[10px] px-1.5 py-0" />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    <ChannelBadge channel={card.channel as any} className="text-[10px] px-1.5 py-0" />
                    {card.property_code && <Badge variant="outline" className="text-[10px] px-1.5 py-0">{card.property_code}</Badge>}
                  </div>
                  {(card.tasks_total ?? 0) > 0 && (
                    <div className="flex items-center gap-2">
                      <Progress value={Math.round(((card.tasks_done ?? 0) / (card.tasks_total ?? 1)) * 100)} size="sm" variant={(card.tasks_done ?? 0) === (card.tasks_total ?? 0) ? "success" : "default"} className="flex-1" />
                      <span className="text-[10px] text-muted-foreground whitespace-nowrap">{card.tasks_done}/{card.tasks_total}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    {card.due_date ? (
                      <span className={cn("flex items-center gap-1 text-[11px]", overdue ? "text-destructive font-medium" : "text-muted-foreground")}>
                        <Clock className="h-2.5 w-2.5" />{overdue ? "ATRASADO" : format(new Date(card.due_date), "dd/MM", { locale: ptBR })}
                      </span>
                    ) : <span />}
                    {card.assignee?.name && (
                      <div className="flex items-center gap-1">
                        <div className="w-4 h-4 rounded-full bg-accent/20 flex items-center justify-center text-[9px] font-semibold text-accent-foreground">{card.assignee.name.slice(0, 2).toUpperCase()}</div>
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-0.5 px-2 py-1 border-t border-border/40 bg-muted/20" onPointerDown={(e) => e.stopPropagation()}>
                  {/* Briefing → next step is Produção (needs assignee) */}
                  {card.status === "BRIEFING" && (
                    <button title="Enviar p/ Produção" onClick={(e) => { e.stopPropagation(); e.preventDefault(); handleKanbanMove(card.id, card.status, "PRODUCTION"); }} className="p-1 rounded hover:bg-warning/20 text-warning transition-colors"><TrendingUp className="h-3.5 w-3.5" /></button>
                  )}
                  {/* Produção → next step is Aguardando Aprovação */}
                  {card.status === "PRODUCTION" && (
                    <button title="Enviar p/ Aprovação" onClick={(e) => { e.stopPropagation(); e.preventDefault(); updateCardStatus.mutate({ cardId: card.id, status: "APPROVAL" }); }} className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/30 text-purple-500 transition-colors"><CheckSquare className="h-3.5 w-3.5" /></button>
                  )}
                  {/* Aguardando Aprovação → Aprovar ou Reprovar */}
                  {card.status === "APPROVAL" && (
                    <>
                      <button title="Aprovar" onClick={(e) => { e.stopPropagation(); e.preventDefault(); updateCardStatus.mutate({ cardId: card.id, status: "SCHEDULED" }); }} className="p-1 rounded hover:bg-success/20 text-success transition-colors"><CheckSquare className="h-3.5 w-3.5" /></button>
                      <button title="Reprovar (voltar p/ Produção)" onClick={(e) => { e.stopPropagation(); e.preventDefault(); toast.warning(`Card "${card.title}" reprovado e devolvido para Produção para alterações.`, { duration: 5000, icon: "🔄" }); updateCardStatus.mutate({ cardId: card.id, status: "PRODUCTION" }); }} className="p-1 rounded hover:bg-destructive/10 text-destructive transition-colors"><X className="h-3.5 w-3.5" /></button>
                    </>
                  )}
                  {/* Aprovado → Publicar */}
                  {card.status === "SCHEDULED" && (
                    <button title="Publicar" onClick={(e) => { e.stopPropagation(); e.preventDefault(); updateCardStatus.mutate({ cardId: card.id, status: "PUBLISHED" }); }} className="p-1 rounded hover:bg-success/20 text-success transition-colors"><Rocket className="h-3.5 w-3.5" /></button>
                  )}
                  {/* Any status (except INTERNAL_ACTION and ARCHIVED) → Ação Interna */}
                  {!["INTERNAL_ACTION", "ARCHIVED"].includes(card.status) && (
                    <button title="Mover p/ Ação Interna" onClick={(e) => { e.stopPropagation(); e.preventDefault(); updateCardStatus.mutate({ cardId: card.id, status: "INTERNAL_ACTION" }); }} className="p-1 rounded hover:bg-pink-100 dark:hover:bg-pink-900/30 text-pink-500 transition-colors"><Zap className="h-3.5 w-3.5" /></button>
                  )}
                  <button title={card.assignee_id ? "Alterar responsável" : "Atribuir responsável"} onClick={(e) => { e.stopPropagation(); e.preventDefault(); setAssigneeModal({ open: true, cardId: card.id, cardTitle: card.title, fromStatus: card.status }); pendingDropRef.current = { cardId: card.id, targetStatus: card.status }; }} className={cn("p-1 rounded transition-colors", card.assignee_id ? "hover:bg-primary/10 text-primary" : "hover:bg-warning/10 text-warning")}><User className="h-3.5 w-3.5" /></button>
                  <div className="flex-1" />
                  <button title="Excluir card" onClick={(e) => { e.stopPropagation(); e.preventDefault(); setDeleteConfirmId(card.id); }} className="p-1 rounded hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
              </div>
            );
          }}
        />
      ) : (
        /* LIST / TABLE views */
        filteredCards.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground"><BarChart3 className="h-12 w-12 mx-auto mb-3 opacity-30" /><p className="text-lg font-medium">Nenhum card encontrado</p><p className="text-sm">Tente ajustar os filtros</p></div>
        ) : view === "list" ? (
          <div className="space-y-6">
            {STATUS_ORDER.map(status => {
              const group = byStatus[status] ?? [];
              if (group.length === 0) return null;
              return (
                <div key={status}>
                  <div className="flex items-center gap-3 mb-3">
                    <Badge className={cn("text-sm font-semibold px-3 py-1 border", STATUS_COLORS[status])}>{kanbanColumns.find(c => c.key === status)?.label ?? status}</Badge>
                    <span className="text-sm text-muted-foreground">{group.length} card{group.length !== 1 ? "s" : ""}</span>
                    <div className="flex-1 h-px bg-border" />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                    {group.map(card => {
                      const overdue = isOverdue(card);
                      const taskPct = (card.tasks_total ?? 0) > 0 ? Math.round(((card.tasks_done ?? 0) / (card.tasks_total ?? 1)) * 100) : null;
                      return (
                        <button key={card.id} onClick={() => openCard(card)} className={cn("bg-card rounded-xl border p-4 text-left transition-all hover:shadow-md hover:-translate-y-0.5 cursor-pointer w-full", overdue && "border-destructive/30")}>
                          <div className="flex items-start justify-between gap-2 mb-3"><p className="text-sm font-medium leading-snug flex-1 line-clamp-2">{card.title}</p><PriorityBadge priority={card.priority as any} className="shrink-0" /></div>
                          <div className="flex flex-wrap gap-1 mb-3"><ChannelBadge channel={card.channel as any} />{card.property_code && <Badge variant="outline" className="text-xs">{card.property_code}</Badge>}{overdue && <Badge variant="destructive" className="text-xs">Atrasado</Badge>}</div>
                          {card.tags && card.tags.length > 0 && <div className="flex flex-wrap gap-1 mb-3">{card.tags.slice(0, 3).map(tag => <span key={tag} className="text-xs bg-muted px-1.5 py-0.5 rounded-full text-muted-foreground">{tag}</span>)}</div>}
                          <div className="flex items-center justify-between text-xs text-muted-foreground mb-2">
                            {card.due_date ? <span className={cn("flex items-center gap-1", overdue && "text-destructive font-medium")}><Clock className="h-3 w-3" />{format(new Date(card.due_date), "dd/MM/yy", { locale: ptBR })}</span> : <span />}
                            {card.assignee?.name && <span className="flex items-center gap-1 truncate max-w-[120px]"><User className="h-3 w-3 shrink-0" />{card.assignee.name}</span>}
                          </div>
                          {taskPct !== null && (
                            <div className="space-y-1">
                              <div className="flex justify-between text-xs text-muted-foreground"><span className="flex items-center gap-1"><CheckSquare className="h-3 w-3" /> Tarefas</span><span>{card.tasks_done}/{card.tasks_total} ({taskPct}%)</span></div>
                              <Progress value={taskPct} className="h-1.5" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* TABLE */
          (() => {
            const tableCards = filteredCards;
            const totalPages = Math.ceil(tableCards.length / PAGE_SIZE);
            const pageCards = tableCards.slice(tablePage * PAGE_SIZE, tablePage * PAGE_SIZE + PAGE_SIZE);
            return (
              <div className="rounded-xl border bg-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full">
                    <thead><tr className="border-b bg-muted/30">{["Título", "Tipo", "Status", "Prioridade", "Canal", "Responsável", "Prazo", "Tags"].map(h => <th key={h} className="text-left p-4 text-sm font-medium text-muted-foreground">{h}</th>)}</tr></thead>
                    <tbody className="divide-y">
                      {pageCards.map(card => {
                        const overdue = isOverdue(card);
                        return (
                          <tr key={card.id} className="group hover:bg-muted/30 transition-colors cursor-pointer" onClick={() => openCard(card)}>
                            <td className="p-4"><p className="font-medium text-sm truncate max-w-[200px]">{card.title}</p>{card.property_code && <p className="text-xs text-muted-foreground mt-0.5">{card.property_code}</p>}</td>
                            <td className="p-4"><Badge variant="outline" className="text-xs">{card.type}</Badge></td>
                            <td className="p-4"><StatusBadge status={card.status as any} /></td>
                            <td className="p-4"><PriorityBadge priority={card.priority as any} /></td>
                            <td className="p-4"><ChannelBadge channel={card.channel as any} /></td>
                            <td className="p-4"><span className="text-sm text-muted-foreground">{card.assignee?.name ?? "—"}</span></td>
                            <td className="p-4">{card.due_date ? <span className={cn("flex items-center gap-1 text-xs", overdue ? "text-destructive font-medium" : "text-muted-foreground")}><Clock className="h-3 w-3" />{overdue ? "ATRASADO" : format(new Date(card.due_date), "dd/MM/yy")}</span> : <span className="text-muted-foreground text-sm">—</span>}</td>
                            <td className="p-4"><div className="flex flex-wrap gap-1">{(card.tags ?? []).slice(0, 2).map(t => <span key={t} className="text-xs bg-muted px-1.5 py-0.5 rounded-full text-muted-foreground">{t}</span>)}{(card.tags ?? []).length > 2 && <span className="text-xs text-muted-foreground">+{card.tags.length - 2}</span>}</div></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {pageCards.length === 0 && <div className="p-12 text-center"><p className="text-muted-foreground">Nenhum card encontrado.</p></div>}
                </div>
                {totalPages > 1 && (
                  <div className="flex items-center justify-between p-4 border-t">
                    <p className="text-sm text-muted-foreground">{tableCards.length} cards</p>
                    <div className="flex items-center gap-2">
                      <Button variant="outline" size="icon" onClick={() => setTablePage(p => p - 1)} disabled={tablePage === 0}><ChevronLeft className="h-4 w-4" /></Button>
                      <span className="text-sm">{tablePage + 1} / {totalPages}</span>
                      <Button variant="outline" size="icon" onClick={() => setTablePage(p => p + 1)} disabled={tablePage >= totalPages - 1}><ChevronRight className="h-4 w-4" /></Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )
      )}

      <CardDetailDrawer card={selectedCard} open={drawerOpen} onOpenChange={setDrawerOpen} onUpdate={() => refetchCards()} />
      <MarketingRequestModal open={newCardOpen} onOpenChange={setNewCardOpen} onSuccess={() => refetchCards()} />
      {assigneeModal && (
        <AssigneeModal open={assigneeModal.open}
          onOpenChange={(open: boolean) => { if (!open) { setAssigneeModal(null); pendingDropRef.current = null; } }}
          cardTitle={assigneeModal.cardTitle}
          fromStatus={assigneeModal.fromStatus}
          toStatus={pendingDropRef.current?.targetStatus ?? "PRODUCTION"}
          onConfirm={handleAssigneeConfirm} />
      )}

      {/* Delete confirmation dialog */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={(open) => { if (!open) setDeleteConfirmId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir card</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir este card? Todas as tarefas, comentários e arquivos vinculados serão removidos permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (deleteConfirmId) { deleteCard.mutate(deleteConfirmId); setDeleteConfirmId(null); } }}
            >
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
