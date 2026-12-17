import { useState, useEffect, useCallback } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { CHANNEL_CONFIG, STATUS_CONFIG } from "@/components/marketing/CardBadge";
import { CardDetailDrawer } from "@/components/marketing/CardDetailDrawer";
import { MarketingRequestModal } from "@/components/marketing/MarketingRequestModal";
import {
  Plus, ChevronLeft, ChevronRight, Loader2, Calendar,
  Camera, Video, Film, MapPin, Clock, Palette, LayoutGrid,
  Trash2, X, CheckCircle2, CalendarClock, MoreHorizontal, User,
  CalendarDays, CalendarRange, Grid3X3, UserCog, Check,
  ArrowRightLeft, Edit3, Save, LayoutList, Repeat, AlertTriangle,
} from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { useDeleteCard } from "@/hooks/useMarketingCards";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  isSameMonth, isSameDay, isToday, addMonths, subMonths,
  startOfWeek, endOfWeek, parseISO, addWeeks, subWeeks,
  addDays, subDays,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CorretoresCalendarTab } from "@/components/marketing/CorretoresCalendarTab";
import { OverdueItemsTab } from "@/components/marketing/OverdueItemsTab";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Card {
  id: string;
  title: string;
  type: string;
  priority: string;
  status: string;
  due_date?: string;
  channel: string;
  tags: string[];
  property_code?: string;
  requester_id: string;
  assignee_id?: string;
  assignee_name?: string;
  description?: string;
  created_at: string;
  _kind: "card";
}

interface TaskItem {
  id: string;
  title: string;
  card_id: string;
  card_title: string;
  assignee_id?: string;
  assignee_name?: string;
  due_date: string;
  status: string;
  task_type: string;
  _kind: "task";
}

interface CalendarEvent {
  id: string;
  title: string;
  event_type: string;
  description?: string;
  event_date: string;
  event_time?: string;
  end_time?: string;
  location?: string;
  color: string;
  created_by: string;
  created_by_name?: string;
  assignee_id?: string;
  assignee_name?: string;
  status: string;
  recurrence_type?: string | null;
  recurrence_group_id?: string | null;
  _kind: "event";
}

type DayItem = Card | CalendarEvent | TaskItem;

type ViewMode = "month" | "week" | "day";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const RECURRENCE_OPTIONS = [
  { value: "none", label: "Não repetir" },
  { value: "daily", label: "Diariamente" },
  { value: "weekly", label: "Semanalmente" },
  { value: "monthly", label: "Mensalmente" },
  { value: "custom", label: "Personalizado (a cada X dias)" },
];

const WEEKDAY_LABELS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const EVENT_TYPES = [
  { value: "VISIT_RECORDING", label: "Visita para Gravação", icon: Camera, color: "purple" },
  { value: "VIDEO_RECORDING", label: "Gravação de Vídeo", icon: Video, color: "red" },
  { value: "VIDEO_EDITING", label: "Edição de Vídeo/Arte", icon: Film, color: "rose" },
  { value: "PHOTO_SESSION", label: "Sessão de Fotos", icon: Camera, color: "pink" },
  { value: "TEAM_MEETING", label: "Reunião de Equipe", icon: LayoutGrid, color: "blue" },
  { value: "DEADLINE", label: "Prazo / Entrega", icon: Clock, color: "orange" },
  { value: "DESIGN_SPRINT", label: "Sprint de Design", icon: Palette, color: "indigo" },
  { value: "EXTERNAL_EVENT", label: "Evento Externo", icon: MapPin, color: "green" },
  { value: "OTHER", label: "Outro", icon: Calendar, color: "gray" },
];

const COLOR_MAP: Record<string, { bg: string; text: string; dot: string }> = {
  purple: { bg: "bg-purple-100 dark:bg-purple-900/40", text: "text-purple-700 dark:text-purple-300", dot: "bg-purple-500" },
  red:    { bg: "bg-destructive/10", text: "text-destructive", dot: "bg-destructive" },
  pink:   { bg: "bg-pink-100 dark:bg-pink-900/40", text: "text-pink-700 dark:text-pink-300", dot: "bg-pink-500" },
  rose:   { bg: "bg-pink-100 dark:bg-pink-900/40", text: "text-pink-700 dark:text-pink-300", dot: "bg-pink-500" },
  blue:   { bg: "bg-primary/10", text: "text-primary", dot: "bg-primary" },
  orange: { bg: "bg-warning/10", text: "text-warning", dot: "bg-warning" },
  indigo: { bg: "bg-indigo-100 dark:bg-indigo-900/40", text: "text-indigo-700 dark:text-indigo-300", dot: "bg-indigo-500" },
  green:  { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  gray:   { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
};

const CARD_STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  BRIEFING:        { bg: "bg-cyan-100 dark:bg-cyan-900/40", text: "text-cyan-700 dark:text-cyan-300" },
  PRODUCTION:      { bg: "bg-warning/20", text: "text-warning" },
  APPROVAL:        { bg: "bg-purple-100 dark:bg-purple-900/40", text: "text-purple-700 dark:text-purple-300" },
  SCHEDULED:       { bg: "bg-blue-100 dark:bg-blue-900/40", text: "text-blue-700 dark:text-blue-300" },
  PUBLISHED:       { bg: "bg-success/15", text: "text-success" },
  INTERNAL_ACTION: { bg: "bg-pink-100 dark:bg-pink-900/40", text: "text-pink-700 dark:text-pink-300" },
  ARCHIVED:        { bg: "bg-muted", text: "text-muted-foreground" },
};

const ASSIGNEE_COLORS = [
  "bg-blue-500", "bg-emerald-500", "bg-violet-500", "bg-amber-500",
  "bg-pink-500", "bg-cyan-500", "bg-red-500", "bg-indigo-500",
  "bg-teal-500", "bg-orange-500",
];

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function MarketingCalendar() {
  const { user, isMarketing, isAdmin, isMarketingLead } = useAuth();
  const canManage = isMarketing || isAdmin || isMarketingLead;

  const [cards, setCards] = useState<Card[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [filterAssignee, setFilterAssignee] = useState<string>("all");
  const [viewMode, setViewMode] = useState<ViewMode>("month");

  // Card drawer
  const [selectedCard, setSelectedCard] = useState<Card | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [newCardOpen, setNewCardOpen] = useState(false);

  // Event dialog
  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [savingEvent, setSavingEvent] = useState(false);
  const [eventStep, setEventStep] = useState(1);
  const [newEvent, setNewEvent] = useState({
    title: "",
    event_type: "VISIT_RECORDING",
    description: "",
    event_date: "",
    event_time: "",
    end_time: "",
    location: "",
    assignee_id: "",
    createCard: true,
    recurrence_type: "none",
    recurrence_days: [] as number[],
    recurrence_interval: 2,
    recurrence_end_date: "",
  });

  // Selected day detail
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);

  // Event detail/edit
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null);
  const [eventDetailOpen, setEventDetailOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(false);
  const [editEvent, setEditEvent] = useState({ title: "", event_type: "", description: "", event_date: "", event_time: "", end_time: "", location: "", assignee_id: "" });
  const [savingEditEvent, setSavingEditEvent] = useState(false);
  const [convertingToCard, setConvertingToCard] = useState(false);

  // Drag state
  const [dragItem, setDragItem] = useState<DayItem | null>(null);
  const [dragOverDay, setDragOverDay] = useState<Date | null>(null);

  // Assignee list for filter
  const [assignees, setAssignees] = useState<{ id: string; name: string }[]>([]);

  // Card actions
  const [assigneeModalCardId, setAssigneeModalCardId] = useState<string | null>(null);
  const [marketingMembers, setMarketingMembers] = useState<{ id: string; name: string }[]>([]);
  const deleteCardMut = useDeleteCard();

  // ---------------------------------------------------------------------------
  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const start = startOfMonth(currentMonth);
      const end = endOfMonth(currentMonth);

      // Fetch marketing user IDs to filter calendar_events
      const { data: mktRoles } = await supabase
        .from("user_roles")
        .select("user_id")
        .in("role", ["marketing", "marketing_lead", "admin"]);
      const marketingUserIds = new Set((mktRoles ?? []).map((r) => r.user_id));

      const [cardsRes, eventsRes, tasksRes] = await Promise.all([
        supabase
          .from("marketing_cards")
          .select("*, assignee:profiles!marketing_cards_assignee_id_fkey(name)")
          .gte("due_date", start.toISOString())
          .lte("due_date", end.toISOString())
          .not("due_date", "is", null)
          .order("due_date"),
        supabase
          .from("calendar_events")
          .select("*, creator:profiles!calendar_events_created_by_fkey(name), assignee:profiles!calendar_events_assignee_id_fkey(name)")
          .gte("event_date", format(start, "yyyy-MM-dd"))
          .lte("event_date", format(end, "yyyy-MM-dd"))
          .order("event_date"),
        supabase
          .from("marketing_tasks")
          .select("*, assignee:profiles!marketing_tasks_assignee_id_fkey(name), card:marketing_cards!marketing_tasks_card_id_fkey(title)")
          .gte("due_date", format(start, "yyyy-MM-dd"))
          .lte("due_date", format(end, "yyyy-MM-dd"))
          .not("due_date", "is", null)
          .order("due_date"),
      ]);

      if (cardsRes.error) throw cardsRes.error;
      if (eventsRes.error) throw eventsRes.error;
      if (tasksRes.error) throw tasksRes.error;

      const mappedCards = (cardsRes.data ?? []).map((c: any) => {
        const assignee = Array.isArray(c.assignee) ? c.assignee[0] : c.assignee;
        return { ...c, assignee_name: assignee?.name ?? null, _kind: "card" as const };
      });

      // Only include events created by or assigned to marketing/admin users (exclude corretor personal events)
      const mappedEvents = (eventsRes.data ?? [])
        .filter((e: any) => marketingUserIds.has(e.created_by) || (e.assignee_id && marketingUserIds.has(e.assignee_id)))
        .map((e: any) => {
          const creator = Array.isArray(e.creator) ? e.creator[0] : e.creator;
          const assignee = Array.isArray(e.assignee) ? e.assignee[0] : e.assignee;
          return { ...e, created_by_name: creator?.name ?? null, assignee_id: e.assignee_id ?? null, assignee_name: assignee?.name ?? null, _kind: "event" as const };
        });

      const mappedTasks: TaskItem[] = (tasksRes.data ?? []).map((t: any) => {
        const assignee = Array.isArray(t.assignee) ? t.assignee[0] : t.assignee;
        const card = Array.isArray(t.card) ? t.card[0] : t.card;
        return {
          id: t.id,
          title: t.title,
          card_id: t.card_id,
          card_title: card?.title ?? "",
          assignee_id: t.assignee_id ?? null,
          assignee_name: assignee?.name ?? null,
          due_date: t.due_date,
          status: t.status,
          task_type: t.task_type,
          _kind: "task" as const,
        };
      });

      setCards(mappedCards);
      setEvents(mappedEvents);
      setTasks(mappedTasks);

      // Build unique assignee list
      const assigneeMap = new Map<string, string>();
      mappedCards.forEach((c) => { if (c.assignee_id && c.assignee_name) assigneeMap.set(c.assignee_id, c.assignee_name); });
      mappedTasks.forEach((t) => { if (t.assignee_id && t.assignee_name) assigneeMap.set(t.assignee_id, t.assignee_name); });
      mappedEvents.forEach((e) => {
        if (e.assignee_id && e.assignee_name) assigneeMap.set(e.assignee_id, e.assignee_name);
        else if (e.created_by && e.created_by_name) assigneeMap.set(e.created_by, e.created_by_name);
      });
      const list = Array.from(assigneeMap.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
      setAssignees(list);
    } catch (err: any) {
      toast.error("Erro ao carregar calendário: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [currentMonth]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Fetch marketing members for assignee change
  useEffect(() => {
    (async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").in("role", ["marketing", "marketing_lead"]);
      if (!roles?.length) return;
      const ids = roles.map((r) => r.user_id);
      const { data: profiles } = await supabase.from("profiles").select("id, name").in("id", ids).order("name");
      setMarketingMembers(profiles ?? []);
    })();
  }, []);

  // Open card by ID (for tasks that reference a parent card)
  async function openCardById(cardId: string) {
    const localCard = cards.find((c) => c.id === cardId);
    if (localCard) {
      setSelectedCard(localCard);
      setDrawerOpen(true);
      return;
    }
    // Fetch from DB if not in local state
    try {
      const { data, error } = await supabase
        .from("marketing_cards")
        .select("*, assignee:profiles!marketing_cards_assignee_id_fkey(name)")
        .eq("id", cardId)
        .single();
      if (error || !data) { toast.error("Card não encontrado"); return; }
      const assignee = Array.isArray(data.assignee) ? data.assignee[0] : data.assignee;
      const card: Card = { ...data, assignee_name: assignee?.name ?? null, _kind: "card" as const };
      setSelectedCard(card);
      setDrawerOpen(true);
    } catch {
      toast.error("Erro ao abrir card");
    }
  }

  // Open event by ID (fetches full record so detail dialog works from Overdue tab)
  async function openEventById(eventId: string) {
    const local = events.find((e) => e.id === eventId);
    if (local) { openEventDetail(local); return; }
    try {
      const { data, error } = await supabase
        .from("calendar_events")
        .select("*, creator:profiles!calendar_events_created_by_fkey(name), assignee:profiles!calendar_events_assignee_id_fkey(name)")
        .eq("id", eventId)
        .single();
      if (error || !data) { toast.error("Evento não encontrado"); return; }
      const creator = Array.isArray(data.creator) ? data.creator[0] : data.creator;
      const assignee = Array.isArray(data.assignee) ? data.assignee[0] : data.assignee;
      const evt: CalendarEvent = {
        ...(data as any),
        created_by_name: creator?.name ?? undefined,
        assignee_name: assignee?.name ?? undefined,
        _kind: "event" as const,
      };
      openEventDetail(evt);
    } catch {
      toast.error("Erro ao abrir evento");
    }
  }



  // Card actions
  async function handlePublishCard(cardId: string) {
    try {
      const { error } = await supabase.from("marketing_cards").update({ status: "PUBLISHED" }).eq("id", cardId);
      if (error) throw error;
      setCards((prev) => prev.map((c) => c.id === cardId ? { ...c, status: "PUBLISHED" } : c));
      toast.success("Card publicado!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  }

  async function handleDeleteCard(cardId: string) {
    try {
      await deleteCardMut.mutateAsync(cardId);
      setCards((prev) => prev.filter((c) => c.id !== cardId));
    } catch {
      // Mutation hook already surfaces the error toast.
    }
  }

  async function handleChangeAssignee(cardId: string, newAssigneeId: string) {
    try {
      const member = marketingMembers.find((m) => m.id === newAssigneeId);
      const { error } = await supabase.from("marketing_cards").update({ assignee_id: newAssigneeId }).eq("id", cardId);
      if (error) throw error;
      setCards((prev) => prev.map((c) => c.id === cardId ? { ...c, assignee_id: newAssigneeId, assignee_name: member?.name ?? null } : c));
      setAssigneeModalCardId(null);
      toast.success("Responsável alterado!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  }

  // Assignee color map
  const assigneeColorMap = new Map<string, string>();
  assignees.forEach((a, i) => assigneeColorMap.set(a.id, ASSIGNEE_COLORS[i % ASSIGNEE_COLORS.length]));

  // Get responsible id for an item
  const getResponsibleId = (item: DayItem): string | null => {
    if (item._kind === "card") return item.assignee_id ?? null;
    if (item._kind === "task") return item.assignee_id ?? null;
    if (item._kind === "event") return item.assignee_id ?? item.created_by ?? null;
    return null;
  };

  const getResponsibleName = (item: DayItem): string | null => {
    if (item._kind === "card") return item.assignee_name ?? null;
    if (item._kind === "task") return item.assignee_name ?? null;
    if (item._kind === "event") return item.assignee_name ?? item.created_by_name ?? null;
    return null;
  };

  // Filter
  const filterItem = (item: DayItem) => {
    if (filterAssignee === "all") return true;
    return getResponsibleId(item) === filterAssignee;
  };

  // All items
  const allCards = cards.filter(filterItem);
  const allTasks = tasks.filter(filterItem);
  const allEvents = events.filter(filterItem);

  // Today's items
  const todayItems: DayItem[] = [
    ...allCards.filter((c) => c.due_date && isSameDay(parseISO(c.due_date), new Date())),
    ...allTasks.filter((t) => isSameDay(parseISO(t.due_date), new Date())),
    ...allEvents.filter((e) => isSameDay(parseISO(e.event_date), new Date())),
  ];

  // Calendar grid based on view mode
  const getGridDays = (): Date[] => {
    if (viewMode === "month") {
      const monthStart = startOfMonth(currentMonth);
      const monthEnd = endOfMonth(currentMonth);
      const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
      const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
      return eachDayOfInterval({ start: calStart, end: calEnd });
    }
    if (viewMode === "week") {
      const weekStart = startOfWeek(currentMonth, { weekStartsOn: 0 });
      const weekEnd = endOfWeek(currentMonth, { weekStartsOn: 0 });
      return eachDayOfInterval({ start: weekStart, end: weekEnd });
    }
    // day
    return [currentMonth];
  };

  const days = getGridDays();

  const itemsOnDay = (day: Date): DayItem[] => {
    const dayCards = allCards.filter((c) => c.due_date && isSameDay(parseISO(c.due_date), day));
    const dayTasks = allTasks.filter((t) => isSameDay(parseISO(t.due_date), day));
    const dayEvts = allEvents.filter((e) => isSameDay(parseISO(e.event_date), day));
    return [...dayEvts, ...dayCards, ...dayTasks];
  };

  // ---------------------------------------------------------------------------
  // Navigation
  // ---------------------------------------------------------------------------
  function navigateBack() {
    if (viewMode === "month") setCurrentMonth((m) => subMonths(m, 1));
    else if (viewMode === "week") setCurrentMonth((m) => subWeeks(m, 1));
    else setCurrentMonth((m) => subDays(m, 1));
  }

  function navigateForward() {
    if (viewMode === "month") setCurrentMonth((m) => addMonths(m, 1));
    else if (viewMode === "week") setCurrentMonth((m) => addWeeks(m, 1));
    else setCurrentMonth((m) => addDays(m, 1));
  }

  function navigateToday() {
    setCurrentMonth(new Date());
  }

  function getNavLabel(): string {
    if (viewMode === "month") return format(currentMonth, "MMMM yyyy", { locale: ptBR });
    if (viewMode === "week") {
      const ws = startOfWeek(currentMonth, { weekStartsOn: 0 });
      const we = endOfWeek(currentMonth, { weekStartsOn: 0 });
      return `${format(ws, "d MMM", { locale: ptBR })} — ${format(we, "d MMM yyyy", { locale: ptBR })}`;
    }
    return format(currentMonth, "EEEE, d 'de' MMMM yyyy", { locale: ptBR });
  }

  // ---------------------------------------------------------------------------
  // Drag & Drop handlers
  // ---------------------------------------------------------------------------
  async function handleDrop(targetDay: Date) {
    if (!dragItem || !canManage) return;
    setDragOverDay(null);

    const itemDate = dragItem._kind === "event" ? dragItem.event_date : (dragItem._kind === "card" ? dragItem.due_date : dragItem.due_date);
    if (itemDate && isSameDay(parseISO(itemDate), targetDay)) {
      setDragItem(null);
      return;
    }

    const newDate = format(targetDay, "yyyy-MM-dd");
    try {
      if (dragItem._kind === "event") {
        const { error } = await supabase.from("calendar_events").update({ event_date: newDate }).eq("id", dragItem.id);
        if (error) throw error;
        setEvents((prev) => prev.map((e) => e.id === dragItem.id ? { ...e, event_date: newDate } : e));
      } else if (dragItem._kind === "card") {
        const newDateISO = new Date(targetDay).toISOString();
        const { error } = await supabase.from("marketing_cards").update({ due_date: newDateISO }).eq("id", dragItem.id);
        if (error) throw error;
        setCards((prev) => prev.map((c) => c.id === dragItem.id ? { ...c, due_date: newDateISO } : c));
      } else if (dragItem._kind === "task") {
        const newDateISO = new Date(targetDay).toISOString();
        const { error } = await supabase.from("marketing_tasks").update({ due_date: newDateISO }).eq("id", dragItem.id);
        if (error) throw error;
        setTasks((prev) => prev.map((t) => t.id === dragItem.id ? { ...t, due_date: newDateISO } : t));
      }
      toast.success("Reagendado para " + format(targetDay, "dd/MM"));
    } catch (err: any) {
      toast.error("Erro ao reagendar: " + err.message);
    }
    setDragItem(null);
  }

  // ---------------------------------------------------------------------------
  function openNewEvent(day: Date) {
    setNewEvent({ title: "", event_type: "VISIT_RECORDING", description: "", event_date: format(day, "yyyy-MM-dd"), event_time: "", end_time: "", location: "", assignee_id: "", createCard: true, recurrence_type: "none", recurrence_days: [], recurrence_interval: 2, recurrence_end_date: "" });
    setEventStep(1);
    setEventDialogOpen(true);
  }

  async function saveEvent() {
    if (!newEvent.title.trim() || !newEvent.event_date || !user) return;
    const evtType = EVENT_TYPES.find((t) => t.value === newEvent.event_type);
    setSavingEvent(true);
    try {
      const assigneeId = newEvent.assignee_id || user.id;
      const eventColor = evtType?.color ?? "blue";
      const hasRecurrence = newEvent.recurrence_type !== "none";

      // Generate list of dates
      const dates: string[] = [newEvent.event_date];
      if (hasRecurrence && newEvent.recurrence_end_date) {
        const startDate = parseISO(newEvent.event_date);
        const endDate = parseISO(newEvent.recurrence_end_date);
        let current = startDate;

        if (newEvent.recurrence_type === "daily") {
          while (true) {
            current = addDays(current, 1);
            if (current > endDate) break;
            dates.push(format(current, "yyyy-MM-dd"));
          }
        } else if (newEvent.recurrence_type === "weekly") {
          const selectedDays = newEvent.recurrence_days;
          if (selectedDays.length > 0) {
            current = addDays(startDate, 1);
            while (current <= endDate) {
              if (selectedDays.includes(current.getDay())) {
                dates.push(format(current, "yyyy-MM-dd"));
              }
              current = addDays(current, 1);
            }
          } else {
            while (true) {
              current = addDays(current, 7);
              if (current > endDate) break;
              dates.push(format(current, "yyyy-MM-dd"));
            }
          }
        } else if (newEvent.recurrence_type === "monthly") {
          while (true) {
            current = addMonths(current, 1);
            if (current > endDate) break;
            dates.push(format(current, "yyyy-MM-dd"));
          }
        } else if (newEvent.recurrence_type === "custom") {
          const interval = newEvent.recurrence_interval || 2;
          while (true) {
            current = addDays(current, interval);
            if (current > endDate) break;
            dates.push(format(current, "yyyy-MM-dd"));
          }
        }
      }

      // Limit to 365 occurrences max
      const limitedDates = dates.slice(0, 365);
      const groupId = hasRecurrence ? crypto.randomUUID() : null;

      // Insert all events
      const eventsToInsert = limitedDates.map((d) => ({
        title: newEvent.title.trim(),
        event_type: newEvent.event_type,
        description: newEvent.description.trim() || null,
        event_date: d,
        event_time: newEvent.event_time || null,
        end_time: newEvent.end_time || null,
        location: newEvent.location.trim() || null,
        color: eventColor,
        created_by: user.id,
        assignee_id: assigneeId,
        recurrence_type: hasRecurrence ? newEvent.recurrence_type : null,
        recurrence_group_id: groupId,
        recurrence_days: newEvent.recurrence_type === "weekly" && newEvent.recurrence_days.length > 0 ? newEvent.recurrence_days : null,
        recurrence_interval: newEvent.recurrence_type === "custom" ? newEvent.recurrence_interval : null,
        recurrence_end_date: hasRecurrence ? newEvent.recurrence_end_date || null : null,
      }));

      const { error } = await supabase.from("calendar_events").insert(eventsToInsert);
      if (error) throw error;

      // Also create marketing card if toggle is on (only for the first date)
      if (newEvent.createCard) {
        const dueDate = newEvent.event_date + "T12:00:00";
        const descParts = [
          newEvent.description.trim() || null,
          newEvent.location.trim() ? `Local: ${newEvent.location.trim()}` : null,
          newEvent.event_time ? `Horário: ${newEvent.event_time}${newEvent.end_time ? ` – ${newEvent.end_time}` : ""}` : null,
        ].filter(Boolean).join("\n");

        const eventTypeToCardType: Record<string, string> = {
          VISIT_RECORDING: "VIDEO",
          VIDEO_RECORDING: "VIDEO",
          VIDEO_EDITING: "EDIT",
          PHOTO_SESSION: "PHOTO",
          DESIGN_SPRINT: "CREATIVE",
          OTHER: "OTHER",
          TEAM_MEETING: "OTHER",
          DEADLINE: "OTHER",
          EXTERNAL_EVENT: "OTHER",
        };

        await supabase.rpc("create_marketing_request_with_tasks", {
          p_title: newEvent.title.trim(),
          p_description: descParts || null,
          p_type: eventTypeToCardType[newEvent.event_type] ?? "OTHER",
          p_channel: "OTHER",
          p_priority: "MEDIUM",
          p_due_date: dueDate,
          p_tasks: [],
          p_assignee_id: assigneeId,
        });
      }

      const countMsg = limitedDates.length > 1 ? ` (${limitedDates.length} ocorrências)` : "";
      toast.success((newEvent.createCard ? "Evento e card criados!" : "Evento criado!") + countMsg);
      setEventDialogOpen(false);
      fetchAll();
    } catch (err: any) {
      toast.error("Erro ao criar evento: " + err.message);
    } finally {
      setSavingEvent(false);
    }
  }

  async function deleteEvent(id: string, deleteGroup = false) {
    try {
      if (deleteGroup) {
        // Find the group id first
        const evt = events.find((e) => e.id === id);
        if (evt?.recurrence_group_id) {
          await supabase.from("calendar_events").delete().eq("recurrence_group_id", evt.recurrence_group_id);
          setEvents((prev) => prev.filter((e) => e.recurrence_group_id !== evt.recurrence_group_id));
          toast.success("Todos os eventos recorrentes removidos.");
          return;
        }
      }
      await supabase.from("calendar_events").delete().eq("id", id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
      toast.success("Evento removido.");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  }

  async function updateEventStatus(id: string, status: "done" | "postponed") {
    try {
      const { error } = await supabase.from("calendar_events").update({ status }).eq("id", id);
      if (error) throw error;
      setEvents((prev) => prev.map((e) => e.id === id ? { ...e, status } : e));
      toast.success(status === "done" ? "Evento concluído!" : "Evento adiado.");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  }

  function openEventDetail(evt: CalendarEvent) {
    setSelectedEvent(evt);
    setEditingEvent(false);
    setEditEvent({
      title: evt.title,
      event_type: evt.event_type,
      description: evt.description ?? "",
      event_date: evt.event_date,
      event_time: evt.event_time ?? "",
      end_time: evt.end_time ?? "",
      location: evt.location ?? "",
      assignee_id: evt.assignee_id ?? "",
    });
    setEventDetailOpen(true);
  }

  async function saveEditedEvent() {
    if (!selectedEvent || !editEvent.title.trim()) return;
    setSavingEditEvent(true);
    try {
      const evtType = EVENT_TYPES.find((t) => t.value === editEvent.event_type);
      const newAssigneeId = editEvent.assignee_id || null;
      const { error } = await supabase.from("calendar_events").update({
        title: editEvent.title.trim(),
        event_type: editEvent.event_type,
        description: editEvent.description.trim() || null,
        event_date: editEvent.event_date,
        event_time: editEvent.event_time || null,
        end_time: editEvent.end_time || null,
        location: editEvent.location.trim() || null,
        color: evtType?.color ?? selectedEvent.color,
        assignee_id: newAssigneeId,
      }).eq("id", selectedEvent.id);
      if (error) throw error;
      const assigneeMember = marketingMembers.find((m) => m.id === newAssigneeId);
      const updated: CalendarEvent = {
        ...selectedEvent,
        title: editEvent.title.trim(),
        event_type: editEvent.event_type,
        description: editEvent.description.trim() || undefined,
        event_date: editEvent.event_date,
        event_time: editEvent.event_time || undefined,
        end_time: editEvent.end_time || undefined,
        location: editEvent.location.trim() || undefined,
        color: evtType?.color ?? selectedEvent.color,
        assignee_id: newAssigneeId ?? undefined,
        assignee_name: assigneeMember?.name ?? undefined,
      };
      setEvents((prev) => prev.map((e) => e.id === selectedEvent.id ? updated : e));
      setSelectedEvent(updated);
      setEditingEvent(false);
      toast.success("Evento atualizado!");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    } finally {
      setSavingEditEvent(false);
    }
  }

  async function convertEventToCard() {
    if (!selectedEvent || !user) return;
    setConvertingToCard(true);
    try {
      const dueDate = selectedEvent.event_date + "T12:00:00";
      const descParts = [
        selectedEvent.description,
        selectedEvent.location ? `Local: ${selectedEvent.location}` : null,
        selectedEvent.event_time ? `Horário: ${selectedEvent.event_time}${selectedEvent.end_time ? ` – ${selectedEvent.end_time}` : ""}` : null,
      ].filter(Boolean).join("\n");

      const { error } = await supabase.rpc("create_marketing_request_with_tasks", {
        p_title: selectedEvent.title,
        p_description: descParts || null,
        p_type: "OTHER",
        p_channel: "OTHER",
        p_priority: "MEDIUM",
        p_due_date: dueDate,
        p_tasks: [],
      });
      if (error) throw error;

      await supabase.from("calendar_events").delete().eq("id", selectedEvent.id);
      setEvents((prev) => prev.filter((e) => e.id !== selectedEvent.id));
      setEventDetailOpen(false);
      setSelectedEvent(null);
      toast.success("Evento convertido em card no Kanban!");
      fetchAll();
    } catch (err: any) {
      toast.error("Erro ao converter: " + err.message);
    } finally {
      setConvertingToCard(false);
    }
  }

  // ---------------------------------------------------------------------------
  // Render helpers
  // ---------------------------------------------------------------------------
  function renderAssigneeDot(item: DayItem) {
    const rid = getResponsibleId(item);
    const dotColor = rid ? (assigneeColorMap.get(rid) ?? "bg-muted-foreground") : "bg-muted-foreground";
    return <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} />;
  }

  function renderDayItemCompact(item: DayItem) {
    if (item._kind === "event") {
      const colors = COLOR_MAP[item.color] ?? COLOR_MAP.blue;
      return (
        <div
          key={item.id}
          draggable={canManage}
          onDragStart={() => setDragItem(item)}
          onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
          onClick={(e) => { e.stopPropagation(); openEventDetail(item); }}
          className={cn("text-xs rounded px-1.5 py-0.5 font-medium truncate flex items-center gap-1 cursor-pointer hover:opacity-80 transition-opacity", colors.bg, colors.text)}
        >
          {renderAssigneeDot(item)}
          {item.recurrence_type && <Repeat className="h-2.5 w-2.5 shrink-0 opacity-60" />}
          <span className="truncate">{item.title}</span>
        </div>
      );
    }
    if (item._kind === "task") {
      return (
        <div
          key={item.id}
          draggable={canManage}
          onDragStart={() => setDragItem(item)}
          onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
          onClick={(e) => { e.stopPropagation(); openCardById(item.card_id); }}
          className="text-xs rounded px-1.5 py-0.5 font-medium truncate flex items-center gap-1 bg-muted/50 text-foreground cursor-pointer hover:opacity-80 transition-opacity"
        >
          {renderAssigneeDot(item)}
          <span className="truncate">🔧 {item.title}</span>
        </div>
      );
    }
    const sColors = CARD_STATUS_COLORS[item.status] ?? CARD_STATUS_COLORS.BRIEFING;
    const emoji = CHANNEL_CONFIG[item.channel as keyof typeof CHANNEL_CONFIG]?.emoji ?? "📢";
    return (
      <button
        key={item.id}
        draggable={canManage}
        onDragStart={() => setDragItem(item)}
        onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
        onClick={(e) => { e.stopPropagation(); setSelectedCard(item); setDrawerOpen(true); }}
        className={cn(
          "w-full text-left text-xs rounded px-1.5 py-0.5 font-medium truncate flex items-center gap-1 transition-opacity hover:opacity-80 cursor-grab active:cursor-grabbing",
          sColors.bg, sColors.text
        )}
      >
        {renderAssigneeDot(item)}
        {emoji} <span className="truncate flex-1">{item.title}</span>
      </button>
    );
  }

  // Day detail panel items
  const selectedDayItems = selectedDay ? itemsOnDay(selectedDay) : [];
  const totalFiltered = allCards.length + allTasks.length + allEvents.length;

  // ---------------------------------------------------------------------------
  // Render day cell (shared between month and week views)
  // ---------------------------------------------------------------------------
  function renderDayCell(day: Date, isExpanded: boolean) {
    const dayItems = itemsOnDay(day);
    const isCurrentMonth = isSameMonth(day, currentMonth);
    const today = isToday(day);
    const isSelected = selectedDay && isSameDay(day, selectedDay);
    const isDragOver = dragOverDay && isSameDay(day, dragOverDay);
    const maxVisible = isExpanded ? 20 : 4;

    return (
      <div
        key={day.toISOString()}
        onClick={() => setSelectedDay(isSameDay(day, selectedDay ?? new Date(0)) ? null : day)}
        onDragOver={(e) => { e.preventDefault(); setDragOverDay(day); }}
        onDragLeave={() => setDragOverDay(null)}
        onDrop={(e) => { e.preventDefault(); handleDrop(day); }}
        className={cn(
          "group p-2 border-b border-r last:border-r-0 cursor-pointer transition-colors",
          isExpanded ? "min-h-[200px]" : "min-h-[110px]",
          viewMode === "month" && !isCurrentMonth && "bg-muted/20 opacity-50",
          today && "bg-primary/5",
          isSelected && "ring-2 ring-inset ring-primary/40",
          isDragOver && "bg-primary/10 ring-2 ring-inset ring-primary/60",
          "hover:bg-muted/30"
        )}
      >
        <div className="flex items-start justify-between mb-1">
          <div className={cn(
            "w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium",
            today ? "bg-primary text-primary-foreground" : (viewMode === "month" && !isCurrentMonth) ? "text-muted-foreground" : "text-foreground"
          )}>
            {format(day, "d")}
          </div>
          <div className="flex items-center gap-1">
            {dayItems.length > 0 && !isExpanded && (
              <Badge variant="secondary" className="text-[10px] h-4 px-1">
                {dayItems.length}
              </Badge>
            )}
            {canManage && (
              <button
                onClick={(e) => { e.stopPropagation(); openNewEvent(day); }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-muted transition-opacity text-muted-foreground hover:text-foreground"
                title="Novo evento"
              >
                <Plus className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="space-y-1">
          {dayItems.slice(0, maxVisible).map((item) => renderDayItemCompact(item))}
          {dayItems.length > maxVisible && (
            <p className="text-xs text-muted-foreground pl-1">+{dayItems.length - maxVisible} mais</p>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Today panel — grouped by status, below calendar
  // ---------------------------------------------------------------------------
  function renderTodayPanel() {
    const STATUS_ORDER = ["BRIEFING", "PRODUCTION", "APPROVAL", "SCHEDULED", "PUBLISHED", "ARCHIVED"] as const;
    const statusLabels: Record<string, string> = {
      BRIEFING: "Briefing", PRODUCTION: "Produção", APPROVAL: "Aguard. Aprovação",
      SCHEDULED: "Aprovado", PUBLISHED: "Publicado", ARCHIVED: "Arquivado",
    };

    const cards = todayItems.filter((i) => i._kind === "card");
    const events = todayItems.filter((i) => i._kind === "event");
    const tasks = todayItems.filter((i) => i._kind === "task");

    const cardsByStatus: Record<string, typeof cards> = {};
    cards.forEach((c) => {
      const s = (c as any).status ?? "BRIEFING";
      if (!cardsByStatus[s]) cardsByStatus[s] = [];
      cardsByStatus[s].push(c);
    });

    return (
      <div className="mt-6 rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <h3 className="text-sm font-semibold">
              Hoje — {format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })}
            </h3>
          </div>
          <Badge variant="secondary" className="text-xs">{todayItems.length} {todayItems.length === 1 ? "item" : "itens"}</Badge>
        </div>

        <div className="p-4 space-y-3">
          {STATUS_ORDER.map((status) => {
            const group = cardsByStatus[status];
            if (!group || group.length === 0) return null;
            const sc = CARD_STATUS_COLORS[status] ?? CARD_STATUS_COLORS.BRIEFING;
            return (
              <div key={status}>
                <div className="flex items-center gap-2 mb-1.5">
                  <span className={cn("w-2 h-2 rounded-full", sc.bg)} />
                  <span className={cn("text-[11px] font-semibold uppercase tracking-wider", sc.text)}>{statusLabels[status]}</span>
                  <span className="text-[10px] text-muted-foreground">({group.length})</span>
                </div>
                <div className="flex flex-wrap gap-1.5 ml-4">
                  {group.map((item) => {
                    const emoji = CHANNEL_CONFIG[(item as any).channel as keyof typeof CHANNEL_CONFIG]?.emoji ?? "📢";
                    return (
                      <button
                        key={item.id}
                        onClick={() => { setSelectedCard(item as any); setDrawerOpen(true); }}
                        className={cn(
                          "text-xs rounded-lg px-3 py-1.5 font-medium flex items-center gap-1.5 border transition-all hover:shadow-sm hover:scale-[1.02]",
                          sc.bg, sc.text
                        )}
                      >
                        {renderAssigneeDot(item)}
                        {emoji} {item.title}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {events.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-2 h-2 rounded-full bg-muted-foreground/40" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Eventos</span>
                <span className="text-[10px] text-muted-foreground">({events.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5 ml-4">
                {events.map((item) => {
                  const ev = item as any;
                  const colors = COLOR_MAP[ev.color] ?? COLOR_MAP.blue;
                  return (
                    <span key={item.id} className={cn("text-xs rounded-lg px-3 py-1.5 font-medium flex items-center gap-1.5 border", colors.bg, colors.text)}>
                      {renderAssigneeDot(item)}
                      {item.title}
                      {ev.event_time && <span className="opacity-60">· {ev.event_time.slice(0, 5)}</span>}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {tasks.length > 0 && (
            <div>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="w-2 h-2 rounded-full bg-indigo-400" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Tarefas</span>
                <span className="text-[10px] text-muted-foreground">({tasks.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5 ml-4">
                {tasks.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => openCardById((item as any).card_id)}
                    className="text-xs rounded-lg px-3 py-1.5 font-medium flex items-center gap-1.5 border bg-indigo-50 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 border-indigo-200/50 hover:shadow-sm hover:scale-[1.02] transition-all"
                  >
                    {renderAssigneeDot(item)}
                    🔧 {item.title}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Day view: expanded timeline
  // ---------------------------------------------------------------------------
  function renderDayView() {
    const day = currentMonth;
    const dayItems = itemsOnDay(day);
    const today = isToday(day);

    return (
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="p-4 border-b bg-muted/30">
          <div className="flex items-center gap-3">
            <div className={cn(
              "w-12 h-12 flex items-center justify-center rounded-xl text-lg font-bold",
              today ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
            )}>
              {format(day, "d")}
            </div>
            <div>
              <p className="font-semibold capitalize">{format(day, "EEEE", { locale: ptBR })}</p>
              <p className="text-sm text-muted-foreground capitalize">{format(day, "d 'de' MMMM yyyy", { locale: ptBR })}</p>
            </div>
            <Badge variant="secondary" className="ml-auto">{dayItems.length} item{dayItems.length !== 1 ? "s" : ""}</Badge>
          </div>
        </div>
        <div
          className="p-4 min-h-[400px]"
          onDragOver={(e) => { e.preventDefault(); setDragOverDay(day); }}
          onDragLeave={() => setDragOverDay(null)}
          onDrop={(e) => { e.preventDefault(); handleDrop(day); }}
        >
          {dayItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <Calendar className="h-10 w-10 mb-3 opacity-40" />
              <p className="text-sm">Nenhum evento neste dia</p>
              {canManage && (
                <Button variant="outline" size="sm" className="mt-3 gap-1" onClick={() => openNewEvent(day)}>
                  <Plus className="h-3.5 w-3.5" /> Adicionar evento
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {dayItems.map((item) => renderDayItemExpanded(item))}
            </div>
          )}
        </div>
      </div>
    );
  }

  function renderDayItemExpanded(item: DayItem) {
    const rid = getResponsibleId(item);
    const rname = getResponsibleName(item);
    const dotColor = rid ? (assigneeColorMap.get(rid) ?? "bg-muted-foreground") : "bg-muted-foreground";

    if (item._kind === "event") {
      const colors = COLOR_MAP[item.color] ?? COLOR_MAP.blue;
      const evtType = EVENT_TYPES.find((t) => t.value === item.event_type);
      return (
        <div
          key={item.id}
          draggable={canManage}
          onDragStart={() => setDragItem(item)}
          onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
          onClick={() => openEventDetail(item)}
          className={cn("rounded-lg p-3 border cursor-pointer hover:opacity-90 transition-opacity", colors.bg)}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-1.5">
                <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} />
                <p className={cn("text-sm font-semibold truncate", colors.text)}>{item.title}</p>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">{evtType?.label ?? item.event_type}</p>
              {rname && <p className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5"><User className="h-2.5 w-2.5" /> {rname}</p>}
              {item.event_time && (
                <p className="text-xs text-muted-foreground flex items-center gap-0.5 mt-0.5">
                  <Clock className="h-2.5 w-2.5" /> {item.event_time.slice(0, 5)}
                  {item.end_time && ` – ${item.end_time.slice(0, 5)}`}
                </p>
              )}
              {item.location && <p className="text-xs text-muted-foreground flex items-center gap-0.5 mt-0.5"><MapPin className="h-2.5 w-2.5" /> {item.location}</p>}
            </div>
            {canManage && renderEventActions(item)}
          </div>
        </div>
      );
    }
    if (item._kind === "task") {
      return (
        <div
          key={item.id}
          draggable={canManage}
          onDragStart={() => setDragItem(item)}
          onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
          onClick={() => openCardById(item.card_id)}
          className="rounded-lg p-3 border bg-muted/30 cursor-pointer hover:bg-muted/50 transition-colors"
        >
          <div className="flex items-center gap-1.5 mb-1">
            <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} />
            <p className="text-sm font-semibold truncate flex-1">🔧 {item.title}</p>
            <Badge variant="outline" className="text-[10px] h-4 px-1">{item.status === "done" ? "✅" : "⏳"}</Badge>
          </div>
          <div className="ml-4 space-y-0.5">
            <p className="text-xs text-muted-foreground truncate">Card: {item.card_title}</p>
            {rname && <p className="text-xs text-muted-foreground flex items-center gap-1"><User className="h-2.5 w-2.5" /> {rname}</p>}
          </div>
        </div>
      );
    }
    const sColors = CARD_STATUS_COLORS[item.status] ?? CARD_STATUS_COLORS.BRIEFING;
    const emoji = CHANNEL_CONFIG[item.channel as keyof typeof CHANNEL_CONFIG]?.emoji ?? "📢";
    const statusLabel = STATUS_CONFIG[item.status as keyof typeof STATUS_CONFIG]?.label ?? item.status;
    return (
      <div
        key={item.id}
        draggable={canManage}
        onDragStart={() => setDragItem(item)}
        onDragEnd={() => { setDragItem(null); setDragOverDay(null); }}
        onClick={() => { setSelectedCard(item); setDrawerOpen(true); }}
        className={cn("w-full text-left rounded-lg p-3 border cursor-pointer hover:opacity-90 transition-opacity", sColors.bg)}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0 text-left">
            <div className="flex items-center gap-1.5">
              <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} />
              <p className={cn("text-sm font-semibold truncate flex-1", sColors.text)}>{emoji} {item.title}</p>
            </div>
            <div className="flex items-center gap-1.5 mt-1 ml-4">
              <span className={cn("inline-flex items-center gap-1 text-[10px] font-medium rounded-full px-2 py-0.5", sColors.bg, sColors.text)}>
                <span className={cn("w-1.5 h-1.5 rounded-full", sColors.text.replace("text-", "bg-"))} />
                {statusLabel}
              </span>
              {rname && <span className="text-[10px] text-muted-foreground">· {rname}</span>}
              <span className="text-[10px] text-muted-foreground">· {item.type}</span>
            </div>
          </div>
          {canManage && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="text-muted-foreground hover:text-foreground shrink-0 mt-0.5 p-0.5 rounded hover:bg-muted" onClick={(e) => e.stopPropagation()}>
                  <MoreHorizontal className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                {item.status !== "PUBLISHED" && (
                  <DropdownMenuItem onClick={() => handlePublishCard(item.id)} className="text-xs gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Publicar / Concluir
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setAssigneeModalCardId(item.id)} className="text-xs gap-2">
                  <UserCog className="h-3.5 w-3.5 text-primary" /> Alterar Responsável
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleDeleteCard(item.id)} className="text-xs gap-2 text-destructive focus:text-destructive">
                  <Trash2 className="h-3.5 w-3.5" /> Excluir Card
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    );
  }

  function renderEventActions(item: CalendarEvent) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button className="text-muted-foreground hover:text-foreground shrink-0 mt-0.5 p-0.5 rounded hover:bg-muted" onClick={(e) => e.stopPropagation()}>
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {item.status !== "done" && (
            <DropdownMenuItem onClick={() => updateEventStatus(item.id, "done")} className="text-xs gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-success" /> Concluir
            </DropdownMenuItem>
          )}
          {item.status !== "postponed" && (
            <DropdownMenuItem onClick={() => updateEventStatus(item.id, "postponed")} className="text-xs gap-2">
              <CalendarClock className="h-3.5 w-3.5 text-warning" /> Adiar
            </DropdownMenuItem>
          )}
          {item.status !== "pending" && (
            <DropdownMenuItem onClick={() => updateEventStatus(item.id, "pending" as any)} className="text-xs gap-2">
              <Calendar className="h-3.5 w-3.5 text-primary" /> Reabrir
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => deleteEvent(item.id)} className="text-xs gap-2 text-destructive focus:text-destructive">
            <Trash2 className="h-3.5 w-3.5" /> Excluir este
          </DropdownMenuItem>
          {item.recurrence_group_id && (
            <DropdownMenuItem onClick={() => deleteEvent(item.id, true)} className="text-xs gap-2 text-destructive focus:text-destructive">
              <Trash2 className="h-3.5 w-3.5" /> Excluir todos recorrentes
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  // ---------------------------------------------------------------------------
  // Render side panel for selected day (used in month + week views)
  // ---------------------------------------------------------------------------
  function renderSidePanel() {
    if (!selectedDay) return null;
    return (
      <div className="w-80 shrink-0">
        <div className="rounded-xl border bg-card p-4 sticky top-4">
          <div className="flex items-center justify-between mb-3">
            <div>
              <p className="text-sm font-semibold capitalize">{format(selectedDay, "EEEE", { locale: ptBR })}</p>
              <p className="text-2xl font-bold">{format(selectedDay, "d")}</p>
              <p className="text-xs text-muted-foreground capitalize">{format(selectedDay, "MMMM yyyy", { locale: ptBR })}</p>
            </div>
            <button onClick={() => setSelectedDay(null)} className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>

          {canManage && (
            <Button variant="outline" size="sm" className="w-full mb-3 gap-1 text-xs" onClick={() => openNewEvent(selectedDay)}>
              <Plus className="h-3.5 w-3.5" /> Novo Evento
            </Button>
          )}

          {selectedDayItems.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-6">Nenhum evento ou prazo neste dia.</p>
          ) : (
            <div className="space-y-2">
              {selectedDayItems.map((item) => renderDayItemExpanded(item))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Main calendar content
  // ---------------------------------------------------------------------------
  const marketingCalendarContent = () => (
    <>
      {/* Filter bar */}
      <div className="flex items-center gap-3 mb-4 flex-wrap">
        <Select value={filterAssignee} onValueChange={setFilterAssignee}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Todos os responsáveis" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os responsáveis</SelectItem>
            {assignees.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                <span className="flex items-center gap-2">
                  <span className={cn("w-2 h-2 rounded-full", assigneeColorMap.get(a.id) ?? "bg-muted-foreground")} />
                  {a.name}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* View mode selector */}
        <div className="flex items-center border rounded-lg overflow-hidden">
          <button
            onClick={() => setViewMode("month")}
            className={cn("px-3 py-1.5 text-xs font-medium transition-colors", viewMode === "month" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            title="Mês"
          >
            <Grid3X3 className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewMode("week")}
            className={cn("px-3 py-1.5 text-xs font-medium transition-colors border-x", viewMode === "week" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            title="Semana"
          >
            <CalendarRange className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setViewMode("day")}
            className={cn("px-3 py-1.5 text-xs font-medium transition-colors", viewMode === "day" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
            title="Dia"
          >
            <CalendarDays className="h-3.5 w-3.5" />
          </button>
        </div>

        <Button variant="ghost" size="sm" className="text-xs" onClick={navigateToday}>
          Hoje
        </Button>

        <Badge variant="secondary" className="text-xs">
          {totalFiltered} {totalFiltered !== 1 ? "itens" : "item"} no mês
        </Badge>
      </div>

      {/* STATUS LEGEND */}
      <div className="flex flex-wrap items-center gap-3 mb-3 px-1">
        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">Legenda:</span>
        {([
          { key: "BRIEFING",   label: "Briefing" },
          { key: "PRODUCTION", label: "Produção" },
          { key: "APPROVAL",   label: "Aguard. Aprovação" },
          { key: "SCHEDULED",  label: "Aprovado" },
          { key: "PUBLISHED",  label: "Publicado" },
          { key: "ARCHIVED",   label: "Arquivado" },
        ] as const).map(({ key, label }) => {
          const c = CARD_STATUS_COLORS[key];
          return (
            <div key={key} className="flex items-center gap-1.5">
              <span className={cn("w-2.5 h-2.5 rounded-full", c.bg, "border border-border/40")} />
              <span className={cn("text-[10px] font-medium", c.text)}>{label}</span>
            </div>
          );
        })}
        <div className="h-3 w-px bg-border mx-1" />
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-muted-foreground/30 border border-border/40" />
          <span className="text-[10px] font-medium text-muted-foreground">Evento</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-indigo-400/30 border border-indigo-300/50" />
          <span className="text-[10px] font-medium text-muted-foreground">Tarefa</span>
        </div>
      </div>


      {/* Navigation */}
      <div className="flex items-center justify-between mb-4">
        <Button variant="outline" size="icon" onClick={navigateBack}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="text-xl font-semibold capitalize">{getNavLabel()}</h2>
        <Button variant="outline" size="icon" onClick={navigateForward}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : viewMode === "day" ? (
        renderDayView()
      ) : (
        <div className="flex gap-4">
          {/* Calendar grid */}
          <div className="flex-1 rounded-xl border bg-card overflow-hidden">
            {/* Week headers */}
            <div className="grid grid-cols-7 border-b bg-muted/30">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
                <div key={d} className="p-3 text-center text-xs font-medium text-muted-foreground">{d}</div>
              ))}
            </div>

            {/* Days grid */}
            <div className={cn("grid grid-cols-7", viewMode === "week" && "grid-rows-1")}>
              {days.map((day) => renderDayCell(day, viewMode === "week"))}
            </div>
          </div>

          {/* Side panel for selected day */}
          {renderSidePanel()}
        </div>
      )}

      {/* TODAY PANEL — below calendar grid */}
      {viewMode === "month" && todayItems.length > 0 && renderTodayPanel()}
    </>
  );

  return (
    <AppLayout>
      {isAdmin ? (
        <Tabs defaultValue="marketing" className="w-full">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Calendário</h1>
              <p className="text-muted-foreground text-sm">Visualize e gerencie eventos e prazos</p>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <TabsList>
                <TabsTrigger value="marketing">Calendário Marketing</TabsTrigger>
                <TabsTrigger value="atrasados" className="gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Atrasados
                </TabsTrigger>
                <TabsTrigger value="corretores">Agendas Corretores</TabsTrigger>
              </TabsList>
              {canManage && (
                <Button className="gap-2" onClick={() => openNewEvent(new Date())}>
                  <Plus className="h-4 w-4" /> Novo Evento
                </Button>
              )}
            </div>
          </div>
          <TabsContent value="marketing">
            {marketingCalendarContent()}
          </TabsContent>
          <TabsContent value="atrasados">
            <OverdueItemsTab onOpenCard={(cardId) => openCardById(cardId)} onOpenEvent={(eventId) => openEventById(eventId)} />
          </TabsContent>
          <TabsContent value="corretores">
            <CorretoresCalendarTab />
          </TabsContent>
        </Tabs>
      ) : (
        <Tabs defaultValue="marketing" className="w-full">
          <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
            <div>
              <h1 className="text-2xl font-bold tracking-tight">Calendário de Marketing</h1>
              <p className="text-muted-foreground text-sm">Visualize e gerencie eventos e prazos do time</p>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              <TabsList>
                <TabsTrigger value="marketing">Calendário</TabsTrigger>
                <TabsTrigger value="atrasados" className="gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Atrasados
                </TabsTrigger>
              </TabsList>
              {canManage && (
                <Button className="gap-2" onClick={() => openNewEvent(new Date())}>
                  <Plus className="h-4 w-4" /> Novo Evento
                </Button>
              )}
            </div>
          </div>
          <TabsContent value="marketing">
            {marketingCalendarContent()}
          </TabsContent>
          <TabsContent value="atrasados">
            <OverdueItemsTab onOpenCard={(cardId) => openCardById(cardId)} onOpenEvent={(eventId) => openEventById(eventId)} />
          </TabsContent>
        </Tabs>
      )}

      {/* Event creation dialog — 2 steps */}
      <Dialog open={eventDialogOpen} onOpenChange={setEventDialogOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Novo Evento
              {newEvent.event_date && (
                <span className="text-sm font-normal text-muted-foreground ml-1">
                  — {format(parseISO(newEvent.event_date), "dd/MM/yyyy")}
                </span>
              )}
            </DialogTitle>
            {/* Stepper */}
            <div className="flex items-center gap-2 pt-2">
              <div className={cn("flex items-center gap-1.5 text-xs font-medium", eventStep === 1 ? "text-primary" : "text-muted-foreground")}>
                <span className={cn("w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold", eventStep === 1 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>1</span>
                Informações
              </div>
              <div className="h-px flex-1 bg-border" />
              <div className={cn("flex items-center gap-1.5 text-xs font-medium", eventStep === 2 ? "text-primary" : "text-muted-foreground")}>
                <span className={cn("w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold", eventStep === 2 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>2</span>
                Detalhes
              </div>
            </div>
          </DialogHeader>

          {/* Step 1: Type, Title, Date, Time */}
          {eventStep === 1 && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Tipo de Evento</Label>
                <div className="grid grid-cols-2 gap-2 mt-2">
                  {EVENT_TYPES.map((type) => {
                    const Icon = type.icon;
                    const colors = COLOR_MAP[type.color];
                    const selected = newEvent.event_type === type.value;
                    return (
                      <button
                        key={type.value}
                        onClick={() => setNewEvent((p) => ({ ...p, event_type: type.value }))}
                        className={cn(
                          "flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left",
                          selected ? cn(colors.bg, colors.text, "border-current") : "hover:bg-muted border-border"
                        )}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        {type.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Título *</Label>
                <Input
                  className="mt-1"
                  placeholder="Ex: Gravação Empreendimento Porto"
                  value={newEvent.title}
                  onChange={(e) => setNewEvent((p) => ({ ...p, title: e.target.value }))}
                  autoFocus
                />
              </div>

              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Data *</Label>
                <Input
                  type="date"
                  className="mt-1"
                  value={newEvent.event_date}
                  onChange={(e) => setNewEvent((p) => ({ ...p, event_date: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label className="text-xs text-muted-foreground uppercase tracking-wider">Horário início</Label>
                  <Input
                    type="time"
                    className="mt-1"
                    value={newEvent.event_time}
                    onChange={(e) => setNewEvent((p) => ({ ...p, event_time: e.target.value }))}
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground uppercase tracking-wider">Horário fim</Label>
                  <Input
                    type="time"
                    className="mt-1"
                    value={newEvent.end_time}
                    onChange={(e) => setNewEvent((p) => ({ ...p, end_time: e.target.value }))}
                  />
                </div>
              </div>

              <DialogFooter>
                <Button variant="ghost" onClick={() => setEventDialogOpen(false)}>Cancelar</Button>
                <Button onClick={() => {
                  if (!newEvent.title.trim()) { toast.error("Preencha o título."); return; }
                  setEventStep(2);
                }}>
                  Próximo →
                </Button>
              </DialogFooter>
            </div>
          )}

          {/* Step 2: Location, Description, Assignee, Recurrence, Card toggle */}
          {eventStep === 2 && (
            <div className="space-y-4 py-2">
              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Local</Label>
                <Input
                  className="mt-1"
                  placeholder="Endereço ou link"
                  value={newEvent.location}
                  onChange={(e) => setNewEvent((p) => ({ ...p, location: e.target.value }))}
                />
              </div>

              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Descrição</Label>
                <Textarea
                  className="mt-1 min-h-[70px] resize-none"
                  placeholder="Detalhes adicionais..."
                  value={newEvent.description}
                  onChange={(e) => setNewEvent((p) => ({ ...p, description: e.target.value }))}
                />
              </div>

              <div>
                <Label className="text-xs text-muted-foreground uppercase tracking-wider">Responsável</Label>
                <Select value={newEvent.assignee_id} onValueChange={(v) => setNewEvent((p) => ({ ...p, assignee_id: v }))}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Criador do evento (padrão)" />
                  </SelectTrigger>
                  <SelectContent>
                    {marketingMembers.map((m) => (
                      <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Recurrence */}
              <div className="rounded-lg border p-3 bg-muted/30 space-y-3">
                <div className="flex items-center gap-2">
                  <Repeat className="h-4 w-4 text-primary" />
                  <p className="text-sm font-medium">Repetição</p>
                </div>
                <Select value={newEvent.recurrence_type} onValueChange={(v) => setNewEvent((p) => ({ ...p, recurrence_type: v }))}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {RECURRENCE_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {newEvent.recurrence_type === "weekly" && (
                  <div>
                    <Label className="text-xs text-muted-foreground">Dias da semana</Label>
                    <div className="flex gap-1 mt-1">
                      {WEEKDAY_LABELS.map((label, idx) => {
                        const isSelected = newEvent.recurrence_days.includes(idx);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setNewEvent((p) => ({
                              ...p,
                              recurrence_days: isSelected
                                ? p.recurrence_days.filter((d) => d !== idx)
                                : [...p.recurrence_days, idx],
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

                {newEvent.recurrence_type === "custom" && (
                  <div>
                    <Label className="text-xs text-muted-foreground">A cada quantos dias?</Label>
                    <Input
                      type="number"
                      min={2}
                      max={365}
                      className="mt-1 h-8 text-xs w-24"
                      value={newEvent.recurrence_interval}
                      onChange={(e) => setNewEvent((p) => ({ ...p, recurrence_interval: parseInt(e.target.value) || 2 }))}
                    />
                  </div>
                )}

                {newEvent.recurrence_type !== "none" && (
                  <div>
                    <Label className="text-xs text-muted-foreground">Data final da repetição *</Label>
                    <Input
                      type="date"
                      className="mt-1 h-8 text-xs"
                      value={newEvent.recurrence_end_date}
                      min={newEvent.event_date}
                      onChange={(e) => setNewEvent((p) => ({ ...p, recurrence_end_date: e.target.value }))}
                    />
                  </div>
                )}
              </div>

              {/* Toggle: criar card vinculado */}
              <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/30">
                <div className="flex items-center gap-2">
                  <LayoutList className="h-4 w-4 text-primary" />
                  <div>
                    <p className="text-sm font-medium">Criar card no Kanban</p>
                    <p className="text-xs text-muted-foreground">Cria automaticamente um card vinculado</p>
                  </div>
                </div>
                <Switch
                  checked={newEvent.createCard}
                  onCheckedChange={(v) => setNewEvent((p) => ({ ...p, createCard: v }))}
                />
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setEventStep(1)}>← Voltar</Button>
                <Button onClick={saveEvent} disabled={savingEvent || !newEvent.title.trim() || (newEvent.recurrence_type !== "none" && !newEvent.recurrence_end_date)} className="gap-2">
                  {savingEvent ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                  {newEvent.createCard ? "Criar Evento + Card" : "Criar Evento"}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <CardDetailDrawer card={selectedCard} open={drawerOpen} onOpenChange={setDrawerOpen} onUpdate={fetchAll} />
      <MarketingRequestModal open={newCardOpen} onOpenChange={setNewCardOpen} onSuccess={fetchAll} />

      {/* Assignee change dialog */}
      <Dialog open={!!assigneeModalCardId} onOpenChange={(open) => { if (!open) setAssigneeModalCardId(null); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCog className="h-5 w-5 text-primary" />
              Alterar Responsável
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-1 py-2">
            {marketingMembers.map((m) => {
              const currentCard = cards.find((c) => c.id === assigneeModalCardId);
              const isSelected = currentCard?.assignee_id === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => assigneeModalCardId && handleChangeAssignee(assigneeModalCardId, m.id)}
                  className={cn(
                    "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left",
                    isSelected ? "bg-primary/10 text-primary" : "hover:bg-muted"
                  )}
                >
                  <User className="h-4 w-4 shrink-0" />
                  <span className="flex-1">{m.name}</span>
                  {isSelected && <Check className="h-4 w-4 text-primary" />}
                </button>
              );
            })}
            {marketingMembers.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">Nenhum membro encontrado.</p>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Event detail dialog */}
      <Dialog open={eventDetailOpen} onOpenChange={setEventDetailOpen}>
        <DialogContent className={cn(editingEvent ? "sm:max-w-2xl" : "sm:max-w-md", "max-h-[90vh] flex flex-col")}>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              {editingEvent ? "Editar Evento" : "Detalhes do Evento"}
            </DialogTitle>
          </DialogHeader>

          {selectedEvent && !editingEvent && (() => {
            const evtType = EVENT_TYPES.find((t) => t.value === selectedEvent.event_type);
            const colors = COLOR_MAP[selectedEvent.color] ?? COLOR_MAP.blue;
            return (
              <div className="space-y-4 py-2">
                <div className={cn("rounded-lg p-3 border", colors.bg)}>
                  <p className={cn("text-base font-semibold", colors.text)}>{selectedEvent.title}</p>
                  <p className="text-sm text-muted-foreground mt-1">{evtType?.label ?? selectedEvent.event_type}</p>
                </div>

                <div className="space-y-2">
                  <p className="text-sm flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-muted-foreground" />
                    {format(parseISO(selectedEvent.event_date), "dd/MM/yyyy")}
                  </p>
                  {selectedEvent.event_time && (
                    <p className="text-sm flex items-center gap-2">
                      <Clock className="h-4 w-4 text-muted-foreground" />
                      {selectedEvent.event_time.slice(0, 5)}
                      {selectedEvent.end_time && ` – ${selectedEvent.end_time.slice(0, 5)}`}
                    </p>
                  )}
                  {selectedEvent.location && (
                    <p className="text-sm flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      {selectedEvent.location}
                    </p>
                  )}
                  {selectedEvent.created_by_name && (
                    <p className="text-sm flex items-center gap-2">
                      <User className="h-4 w-4 text-muted-foreground" />
                      {selectedEvent.created_by_name}
                    </p>
                  )}
                  {selectedEvent.description && (
                    <div className="mt-3 p-3 rounded-lg bg-muted/50">
                      <p className="text-sm whitespace-pre-wrap">{selectedEvent.description}</p>
                    </div>
                  )}
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <Badge variant={selectedEvent.status === "done" ? "default" : selectedEvent.status === "postponed" ? "secondary" : "outline"} className="text-xs">
                      {selectedEvent.status === "done" ? "✅ Concluído" : selectedEvent.status === "postponed" ? "⏸️ Adiado" : "⏳ Pendente"}
                    </Badge>
                    {selectedEvent.recurrence_type && (
                      <Badge variant="outline" className="text-xs gap-1">
                        <Repeat className="h-3 w-3" />
                        {RECURRENCE_OPTIONS.find((o) => o.value === selectedEvent.recurrence_type)?.label ?? "Recorrente"}
                      </Badge>
                    )}
                  </div>
                </div>

                <DialogFooter className="flex-col sm:flex-row gap-2">
                  <Button variant="outline" size="sm" className="gap-1.5" onClick={() => convertEventToCard()} disabled={convertingToCard}>
                    {convertingToCard ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRightLeft className="h-3.5 w-3.5" />}
                    Converter em Card
                  </Button>
                  {(canManage || selectedEvent.created_by === user?.id || selectedEvent.assignee_id === user?.id) && (
                    <>
                      <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEditingEvent(true)}>
                        <Edit3 className="h-3.5 w-3.5" /> Editar
                      </Button>
                      {selectedEvent.recurrence_group_id && (canManage || selectedEvent.created_by === user?.id) && (
                        <Button variant="outline" size="sm" className="gap-1.5 text-destructive hover:text-destructive" onClick={() => { deleteEvent(selectedEvent.id, true); setEventDetailOpen(false); }}>
                          <Trash2 className="h-3.5 w-3.5" /> Excluir todos
                        </Button>
                      )}
                    </>
                  )}
                </DialogFooter>
              </div>
            );
          })()}

          {selectedEvent && editingEvent && (
            <>
              <div className="flex-1 overflow-y-auto py-2 px-1">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                  {/* Left column */}
                  <div className="space-y-4">
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Tipo de Evento</Label>
                      <div className="grid grid-cols-2 gap-2 mt-2">
                        {EVENT_TYPES.map((type) => {
                          const Icon = type.icon;
                          const clrs = COLOR_MAP[type.color];
                          const selected = editEvent.event_type === type.value;
                          return (
                            <button
                              key={type.value}
                              onClick={() => setEditEvent((p) => ({ ...p, event_type: type.value }))}
                              className={cn(
                                "flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all text-left",
                                selected ? cn(clrs.bg, clrs.text, "border-current") : "hover:bg-muted border-border"
                              )}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                              {type.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Título *</Label>
                      <Input className="mt-1" value={editEvent.title} onChange={(e) => setEditEvent((p) => ({ ...p, title: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Data *</Label>
                      <Input type="date" className="mt-1" value={editEvent.event_date} onChange={(e) => setEditEvent((p) => ({ ...p, event_date: e.target.value }))} />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <Label className="text-xs text-muted-foreground uppercase tracking-wider">Horário início</Label>
                        <Input type="time" className="mt-1" value={editEvent.event_time} onChange={(e) => setEditEvent((p) => ({ ...p, event_time: e.target.value }))} />
                      </div>
                      <div>
                        <Label className="text-xs text-muted-foreground uppercase tracking-wider">Horário fim</Label>
                        <Input type="time" className="mt-1" value={editEvent.end_time} onChange={(e) => setEditEvent((p) => ({ ...p, end_time: e.target.value }))} />
                      </div>
                    </div>
                  </div>

                  {/* Right column */}
                  <div className="space-y-4">
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Responsável</Label>
                      <Select value={editEvent.assignee_id || "none"} onValueChange={(val) => setEditEvent((p) => ({ ...p, assignee_id: val === "none" ? "" : val }))}>
                        <SelectTrigger className="mt-1 h-9 text-sm"><SelectValue placeholder="Sem responsável" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Sem responsável</SelectItem>
                          {marketingMembers.map((m) => (
                            <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Local</Label>
                      <Input className="mt-1" value={editEvent.location} onChange={(e) => setEditEvent((p) => ({ ...p, location: e.target.value }))} />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground uppercase tracking-wider">Descrição</Label>
                      <Textarea className="mt-1 min-h-[140px] resize-none" value={editEvent.description} onChange={(e) => setEditEvent((p) => ({ ...p, description: e.target.value }))} />
                    </div>
                  </div>
                </div>
              </div>
              <DialogFooter className="border-t pt-4 mt-2">
                <Button variant="ghost" onClick={() => setEditingEvent(false)}>Cancelar</Button>
                <Button onClick={saveEditedEvent} disabled={savingEditEvent || !editEvent.title.trim()} className="gap-2">
                  {savingEditEvent ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Salvar
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
