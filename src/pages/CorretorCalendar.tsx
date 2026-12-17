import { useState, useEffect, useCallback } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Plus, ChevronLeft, ChevronRight, Loader2, Calendar,
  MapPin, Clock, Eye, Phone, MessageSquare, Trash2, X,
  Coffee, Users, CheckCircle, Building2,
  Grid3X3, CalendarRange, CalendarDays,
} from "lucide-react";
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  isSameMonth, isSameDay, isToday, addMonths, subMonths,
  startOfWeek, endOfWeek, parseISO, addWeeks, subWeeks,
  addDays, subDays,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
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
  _kind: "event";
}

interface VisitItem {
  id: string;
  title: string;
  event_date: string;
  event_time?: string;
  lead_name: string;
  lead_id: string;
  task_type: string;
  property_code?: string;
  notes?: string;
  _kind: "visit";
}

type DayItem = CalendarEvent | VisitItem;
type ViewMode = "month" | "week" | "day";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const EVENT_TYPES = [
  { value: "VISIT_CLIENT", label: "Visita a Cliente", icon: Eye, color: "blue" },
  { value: "PHONE_CALL", label: "Ligação", icon: Phone, color: "green" },
  { value: "FOLLOWUP", label: "Follow-up", icon: MessageSquare, color: "purple" },
  { value: "MEETING", label: "Reunião", icon: Users, color: "orange" },
  { value: "PERSONAL", label: "Pessoal", icon: Coffee, color: "gray" },
  { value: "OTHER", label: "Outro", icon: Calendar, color: "indigo" },
];

const COLOR_MAP: Record<string, { bg: string; text: string; dot: string }> = {
  blue:   { bg: "bg-primary/10", text: "text-primary", dot: "bg-primary" },
  green:  { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  purple: { bg: "bg-purple-100 dark:bg-purple-900/40", text: "text-purple-700 dark:text-purple-300", dot: "bg-purple-500" },
  orange: { bg: "bg-warning/10", text: "text-warning", dot: "bg-warning" },
  gray:   { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  indigo: { bg: "bg-indigo-100 dark:bg-indigo-900/40", text: "text-indigo-700 dark:text-indigo-300", dot: "bg-indigo-500" },
  emerald:{ bg: "bg-emerald-100 dark:bg-emerald-900/40", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
};

const VISIT_COLORS = { bg: "bg-emerald-100 dark:bg-emerald-900/40", text: "text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" };
const FOLLOWUP_COLORS = { bg: "bg-purple-100 dark:bg-purple-900/40", text: "text-purple-700 dark:text-purple-300", dot: "bg-purple-500" };

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
export default function CorretorCalendar() {
  const { user } = useAuth();
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [visits, setVisits] = useState<VisitItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentDate, setCurrentDate] = useState(new Date());
  const [viewMode, setViewMode] = useState<ViewMode>("month");

  // Event dialog
  const [eventDialogOpen, setEventDialogOpen] = useState(false);
  const [eventDialogDate, setEventDialogDate] = useState<Date | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);
  const [newEvent, setNewEvent] = useState({
    title: "",
    event_type: "VISIT_CLIENT",
    description: "",
    event_time: "",
    end_time: "",
    location: "",
  });

  // Selected day detail
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);

  // ---------------------------------------------------------------------------
  const fetchAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const start = startOfMonth(currentDate);
      const end = endOfMonth(currentDate);

      const eventsRes = await supabase
        .from("calendar_events")
        .select("*")
        .or(`created_by.eq.${user.id},assignee_id.eq.${user.id}`)
        .gte("event_date", format(start, "yyyy-MM-dd"))
        .lte("event_date", format(end, "yyyy-MM-dd"))
        .order("event_date");

      if (eventsRes.error) throw eventsRes.error;

      setEvents((eventsRes.data ?? []).map((e: any) => ({ ...e, _kind: "event" })));
      setVisits([]);
    } catch (err: any) {
      toast.error("Erro ao carregar calendário: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [currentDate, user]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // All items
  const allItems = [...events, ...visits];

  // Navigation
  function navigateBack() {
    if (viewMode === "month") setCurrentDate((m) => subMonths(m, 1));
    else if (viewMode === "week") setCurrentDate((m) => subWeeks(m, 1));
    else setCurrentDate((m) => subDays(m, 1));
  }

  function navigateForward() {
    if (viewMode === "month") setCurrentDate((m) => addMonths(m, 1));
    else if (viewMode === "week") setCurrentDate((m) => addWeeks(m, 1));
    else setCurrentDate((m) => addDays(m, 1));
  }

  function navigateToday() {
    setCurrentDate(new Date());
  }

  function getNavLabel(): string {
    if (viewMode === "month") return format(currentDate, "MMMM yyyy", { locale: ptBR });
    if (viewMode === "week") {
      const ws = startOfWeek(currentDate, { weekStartsOn: 0 });
      const we = endOfWeek(currentDate, { weekStartsOn: 0 });
      return `${format(ws, "d MMM", { locale: ptBR })} — ${format(we, "d MMM yyyy", { locale: ptBR })}`;
    }
    return format(currentDate, "EEEE, d 'de' MMMM yyyy", { locale: ptBR });
  }

  // Calendar grid
  const getGridDays = (): Date[] => {
    if (viewMode === "month") {
      const monthStart = startOfMonth(currentDate);
      const monthEnd = endOfMonth(currentDate);
      const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
      const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
      return eachDayOfInterval({ start: calStart, end: calEnd });
    }
    if (viewMode === "week") {
      const weekStart = startOfWeek(currentDate, { weekStartsOn: 0 });
      const weekEnd = endOfWeek(currentDate, { weekStartsOn: 0 });
      return eachDayOfInterval({ start: weekStart, end: weekEnd });
    }
    return [currentDate];
  };

  const days = getGridDays();

  const itemsOnDay = (day: Date): DayItem[] => {
    return allItems.filter((item) => isSameDay(parseISO(item.event_date), day));
  };

  // Today's items
  const todayItems = allItems.filter((item) => isSameDay(parseISO(item.event_date), new Date()));

  // Selected day items
  const selectedDayItems = selectedDay ? itemsOnDay(selectedDay) : [];

  // ---------------------------------------------------------------------------
  function openNewEvent(day: Date) {
    setEventDialogDate(day);
    setNewEvent({ title: "", event_type: "VISIT_CLIENT", description: "", event_time: "", end_time: "", location: "" });
    setEventDialogOpen(true);
  }

  async function saveEvent() {
    if (!newEvent.title.trim() || !eventDialogDate || !user) return;
    const evtType = EVENT_TYPES.find((t) => t.value === newEvent.event_type);
    setSavingEvent(true);
    try {
      const { error } = await supabase.from("calendar_events").insert({
        title: newEvent.title.trim(),
        event_type: newEvent.event_type,
        description: newEvent.description.trim() || null,
        event_date: format(eventDialogDate, "yyyy-MM-dd"),
        event_time: newEvent.event_time || null,
        end_time: newEvent.end_time || null,
        location: newEvent.location.trim() || null,
        color: evtType?.color ?? "blue",
        created_by: user.id,
      });
      if (error) throw error;
      toast.success("Evento criado!");
      setEventDialogOpen(false);
      fetchAll();
    } catch (err: any) {
      toast.error("Erro ao criar evento: " + err.message);
    } finally {
      setSavingEvent(false);
    }
  }

  async function deleteEvent(id: string) {
    try {
      await supabase.from("calendar_events").delete().eq("id", id);
      setEvents((prev) => prev.filter((e) => e.id !== id));
      toast.success("Evento removido.");
    } catch (err: any) {
      toast.error("Erro: " + err.message);
    }
  }

  async function completeVisitEvent(item: VisitItem) {
    if (!user) return;
    setCompletingId(item.id);
    try {
      if (item.task_type === "FOLLOWUP_SCHEDULED") {
        const { data: pendingTasks } = await supabase
          .from("lead_tasks")
          .select("id")
          .eq("lead_id", item.lead_id)
          .eq("user_id", user.id)
          .eq("task_type", "FOLLOWUP_DONE")
          .eq("status", "pending")
          .limit(1);

        if (pendingTasks && pendingTasks.length > 0) {
          await supabase.from("lead_tasks").update({
            status: "done",
            completed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
            payload: { result: "Concluído via agenda", next_step: "—" },
          }).eq("id", pendingTasks[0].id);
        }
      }

      await supabase
        .from("calendar_events")
        .delete()
        .eq("created_by", user.id)
        .ilike("title", `%${item.lead_name}%`);

      setVisits((prev) => prev.filter((v) => v.id !== item.id));
      toast.success("✅ Evento concluído! Tarefa marcada como feita.");
    } catch (err: any) {
      toast.error("Erro ao concluir: " + err.message);
    } finally {
      setCompletingId(null);
    }
  }

  // ---------------------------------------------------------------------------
  // Item colors helper
  // ---------------------------------------------------------------------------
  function getItemColors(item: DayItem) {
    if (item._kind === "visit") {
      return item.title.startsWith("Follow-up") ? FOLLOWUP_COLORS : VISIT_COLORS;
    }
    return COLOR_MAP[item.color] ?? COLOR_MAP.blue;
  }

  // ---------------------------------------------------------------------------
  // Render compact item (for grid cells)
  // ---------------------------------------------------------------------------
  function renderItemCompact(item: DayItem) {
    const colors = getItemColors(item);
    const isVisit = item._kind === "visit";
    const isFollowup = isVisit && item.title.startsWith("Follow-up");
    return (
      <div key={item.id} className={cn("text-[9px] sm:text-[10px] leading-tight truncate rounded px-1.5 py-0.5 font-medium flex items-center gap-1", colors.bg, colors.text)}>
        {isVisit ? (isFollowup ? <MessageSquare className="h-2.5 w-2.5 shrink-0" /> : <Eye className="h-2.5 w-2.5 shrink-0" />) : <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", colors.dot)} />}
        <span className="truncate">{isVisit ? item.lead_name : item.title}</span>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Render day cell (month/week grid)
  // ---------------------------------------------------------------------------
  function renderDayCell(day: Date) {
    const dayItems = itemsOnDay(day);
    const isCurrentMonth = isSameMonth(day, currentDate);
    const today = isToday(day);
    const isSelected = selectedDay && isSameDay(day, selectedDay);
    const maxVisible = viewMode === "week" ? 10 : 4;

    return (
      <div
        key={day.toISOString()}
        onClick={() => setSelectedDay(isSameDay(day, selectedDay ?? new Date(0)) ? null : day)}
        className={cn(
          "group p-1.5 sm:p-2 border-b border-r last:border-r-0 cursor-pointer transition-colors",
          viewMode === "week" ? "min-h-[180px]" : "min-h-[80px] sm:min-h-[100px]",
          viewMode === "month" && !isCurrentMonth && "bg-muted/20 opacity-50",
          today && "bg-primary/5",
          isSelected && "ring-2 ring-inset ring-primary/40",
          "hover:bg-muted/30"
        )}
      >
        <div className="flex items-start justify-between mb-1">
          <div className={cn(
            "w-6 h-6 sm:w-7 sm:h-7 flex items-center justify-center rounded-full text-xs sm:text-sm font-medium",
            today ? "bg-primary text-primary-foreground" : (viewMode === "month" && !isCurrentMonth) ? "text-muted-foreground" : "text-foreground"
          )}>
            {format(day, "d")}
          </div>
          <div className="flex items-center gap-1">
            {dayItems.length > 0 && viewMode === "month" && (
              <Badge variant="secondary" className="text-[10px] h-4 px-1">{dayItems.length}</Badge>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); openNewEvent(day); }}
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-muted transition-opacity text-muted-foreground hover:text-foreground"
              title="Novo evento"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        </div>
        <div className="space-y-0.5">
          {dayItems.slice(0, maxVisible).map((item) => renderItemCompact(item))}
          {dayItems.length > maxVisible && (
            <p className="text-[9px] text-muted-foreground pl-1">+{dayItems.length - maxVisible} mais</p>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Render day view (expanded)
  // ---------------------------------------------------------------------------
  function renderDayView() {
    const day = currentDate;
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
        <div className="p-4 min-h-[300px]">
          {dayItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Calendar className="h-10 w-10 mb-3 opacity-40" />
              <p className="text-sm">Nenhum evento neste dia</p>
              <Button variant="outline" size="sm" className="mt-3 gap-1" onClick={() => openNewEvent(day)}>
                <Plus className="h-3.5 w-3.5" /> Adicionar evento
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {dayItems.map((item) => renderItemExpanded(item))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Render expanded item (for day view + side panel)
  // ---------------------------------------------------------------------------
  function renderItemExpanded(item: DayItem) {
    if (item._kind === "visit") {
      const isFollowup = item.title.startsWith("Follow-up");
      const colors = isFollowup ? FOLLOWUP_COLORS : VISIT_COLORS;
      return (
        <div key={item.id} className={cn("rounded-lg p-3 text-sm border", colors.bg)}>
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5">
              {isFollowup ? <MessageSquare className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span className={cn("font-medium text-xs", colors.text)}>{isFollowup ? "Follow-up Agendado" : "Visita Agendada"}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[10px] gap-1 text-success hover:text-success hover:bg-success/10"
              disabled={completingId === item.id}
              onClick={() => completeVisitEvent(item)}
            >
              {completingId === item.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle className="h-3 w-3" />}
              Concluir
            </Button>
          </div>
          <p className="font-semibold text-sm">{item.lead_name}</p>
          {item.property_code && (
            <p className="text-xs font-medium text-primary mt-1 flex items-center gap-1">
              <Building2 className="h-3 w-3" /> Imóvel: {item.property_code}
            </p>
          )}
          {item.event_time && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <Clock className="h-3 w-3" /> {item.event_time}
            </p>
          )}
          {item.notes && <p className="text-xs text-muted-foreground mt-1">{item.notes}</p>}
        </div>
      );
    }

    const colors = COLOR_MAP[item.color] ?? COLOR_MAP.blue;
    const evtType = EVENT_TYPES.find((t) => t.value === item.event_type);
    return (
      <div key={item.id} className={cn("rounded-lg p-3 text-sm border", colors.bg)}>
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-1.5">
            <span className={cn("w-2 h-2 rounded-full", colors.dot)} />
            <span className={cn("font-medium text-xs", colors.text)}>{evtType?.label ?? item.event_type}</span>
          </div>
          {item.created_by === user?.id && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-destructive"
              onClick={() => deleteEvent(item.id)}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          )}
        </div>
        <p className="font-semibold">{item.title}</p>
        {item.event_time && (
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {item.event_time.slice(0, 5)}
            {item.end_time && ` — ${item.end_time.slice(0, 5)}`}
          </p>
        )}
        {item.location && (
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1">
            <MapPin className="h-3 w-3" /> {item.location}
          </p>
        )}
        {item.description && <p className="text-xs text-muted-foreground mt-1">{item.description}</p>}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Side panel
  // ---------------------------------------------------------------------------
  function renderSidePanel() {
    if (!selectedDay) return null;
    return (
      <div className="lg:w-72 xl:w-80 shrink-0">
        <div className="rounded-xl border bg-card p-4 sticky top-20">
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

          <Button variant="outline" size="sm" className="w-full mb-3 gap-1 text-xs" onClick={() => openNewEvent(selectedDay)}>
            <Plus className="h-3.5 w-3.5" /> Novo Evento
          </Button>

          {selectedDayItems.length === 0 ? (
            <div className="text-center py-6">
              <Calendar className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
              <p className="text-xs text-muted-foreground">Nenhum evento neste dia</p>
            </div>
          ) : (
            <div className="space-y-2">
              {selectedDayItems.map((item) => renderItemExpanded(item))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Today panel
  // ---------------------------------------------------------------------------
  function renderTodayPanel() {
    if (todayItems.length === 0) return null;
    return (
      <div className="mt-4 rounded-xl border bg-card shadow-sm overflow-hidden">
        <div className="px-4 py-3 border-b bg-muted/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded-full bg-primary animate-pulse" />
            <h3 className="text-sm font-semibold">
              Hoje — {format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR })}
            </h3>
          </div>
          <Badge variant="secondary" className="text-xs">{todayItems.length} {todayItems.length === 1 ? "item" : "itens"}</Badge>
        </div>
        <div className="p-4">
          <div className="flex flex-wrap gap-2">
            {todayItems.map((item) => {
              const colors = getItemColors(item);
              const isVisit = item._kind === "visit";
              return (
                <span key={item.id} className={cn("text-xs rounded-full px-3 py-1.5 font-medium flex items-center gap-1.5", colors.bg, colors.text)}>
                  {isVisit ? <Eye className="h-3 w-3" /> : <span className={cn("w-2 h-2 rounded-full shrink-0", colors.dot)} />}
                  {isVisit ? item.lead_name : item.title}
                  {item.event_time && <span className="opacity-70">· {item.event_time.slice(0, 5)}</span>}
                </span>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // Mobile day list
  // ---------------------------------------------------------------------------
  function renderMobileDayList() {
    const monthDays = days.filter((day) => viewMode !== "month" || isSameMonth(day, currentDate));
    return (
      <div className="space-y-1">
        {monthDays.map((day) => {
          const dayItms = itemsOnDay(day);
          const today = isToday(day);
          const isSelected = selectedDay && isSameDay(day, selectedDay);
          return (
            <button
              key={day.toISOString()}
              onClick={() => setSelectedDay(day)}
              className={cn(
                "w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors",
                isSelected ? "bg-primary/10 ring-1 ring-primary/30" : "hover:bg-muted/50",
                today && "bg-primary/5"
              )}
            >
              <div className={cn(
                "w-10 h-10 rounded-full flex flex-col items-center justify-center shrink-0 text-xs font-medium",
                today ? "bg-primary text-primary-foreground font-bold" : "bg-muted"
              )}>
                <span className="text-sm leading-none">{format(day, "d")}</span>
                <span className="text-[9px] uppercase leading-none mt-0.5">{format(day, "EEE", { locale: ptBR })}</span>
              </div>
              <div className="flex-1 min-w-0">
                {dayItms.length === 0 ? (
                  <span className="text-xs text-muted-foreground">Sem eventos</span>
                ) : (
                  <div className="flex flex-wrap gap-1">
                    {dayItms.slice(0, 3).map((item) => {
                      const colors = getItemColors(item);
                      return (
                        <span key={item.id} className={cn("text-[10px] rounded-full px-2 py-0.5 font-medium truncate max-w-[140px]", colors.bg, colors.text)}>
                          {item._kind === "visit" ? item.lead_name : item.title}
                        </span>
                      );
                    })}
                    {dayItms.length > 3 && <span className="text-[10px] text-muted-foreground">+{dayItms.length - 3}</span>}
                  </div>
                )}
              </div>
              {dayItms.length > 0 && (
                <Badge variant="secondary" className="text-[10px] shrink-0">{dayItms.length}</Badge>
              )}
            </button>
          );
        })}
      </div>
    );
  }

  // ---------------------------------------------------------------------------
  // RENDER
  // ---------------------------------------------------------------------------
  return (
    <AppLayout>
      <PageHeader
        title="Minha Agenda"
        description="Seus eventos pessoais e visitas agendadas"
        action={
          <Button className="gap-2" onClick={() => openNewEvent(new Date())}>
            <Plus className="h-4 w-4" /> Novo Evento
          </Button>
        }
      />

      {/* Toolbar: View mode + Today + Navigation */}
      <div className="flex items-center gap-2 sm:gap-3 mb-4 flex-wrap">
        {/* View mode toggle */}
        <div className="flex items-center border rounded-lg overflow-hidden">
          <button
            onClick={() => setViewMode("month")}
            className={cn("px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5", viewMode === "month" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            <Grid3X3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mês</span>
          </button>
          <button
            onClick={() => setViewMode("week")}
            className={cn("px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors border-x flex items-center gap-1.5", viewMode === "week" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            <CalendarRange className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Semana</span>
          </button>
          <button
            onClick={() => setViewMode("day")}
            className={cn("px-2.5 sm:px-3 py-1.5 text-xs font-medium transition-colors flex items-center gap-1.5", viewMode === "day" ? "bg-primary text-primary-foreground" : "hover:bg-muted")}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Dia</span>
          </button>
        </div>

        <Button variant="ghost" size="sm" className="text-xs" onClick={navigateToday}>
          Hoje
        </Button>
      </div>

      {/* Navigation */}
      <div className="flex items-center justify-between mb-4">
        <Button variant="outline" size="icon" onClick={navigateBack}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="text-base sm:text-xl font-semibold capitalize">{getNavLabel()}</h2>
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
        <div className="flex flex-col lg:flex-row gap-4">
          <div className="flex-1">
            {/* Mobile: list view */}
            <div className="sm:hidden">
              {renderMobileDayList()}
            </div>

            {/* Desktop: grid view */}
            <div className="hidden sm:block rounded-xl border bg-card overflow-hidden">
              <div className="grid grid-cols-7 border-b bg-muted/30">
                {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
                  <div key={d} className="p-2 sm:p-3 text-center text-xs font-medium text-muted-foreground">{d}</div>
                ))}
              </div>
              <div className={cn("grid grid-cols-7", viewMode === "week" && "grid-rows-1")}>
                {days.map((day) => renderDayCell(day))}
              </div>
            </div>
          </div>

          {/* Side panel */}
          {selectedDay && renderSidePanel()}
        </div>
      )}

      {/* Today panel */}
      {viewMode === "month" && renderTodayPanel()}

      {/* Legend */}
      <div className="mt-4 rounded-xl border bg-card p-3 sm:p-4">
        <p className="text-xs font-medium text-muted-foreground mb-2">Legenda</p>
        <div className="flex flex-wrap gap-3">
          <span className={cn("text-xs flex items-center gap-1.5", VISIT_COLORS.text)}>
            <span className={cn("w-2.5 h-2.5 rounded-full", VISIT_COLORS.dot)} /> Visitas
          </span>
          <span className="text-xs flex items-center gap-1.5 text-purple-700 dark:text-purple-300">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500" /> Follow-up
          </span>
          {EVENT_TYPES.map((et) => {
            const colors = COLOR_MAP[et.color] ?? COLOR_MAP.blue;
            return (
              <span key={et.value} className={cn("text-xs flex items-center gap-1.5", colors.text)}>
                <span className={cn("w-2.5 h-2.5 rounded-full", colors.dot)} /> {et.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* New Event Dialog */}
      <Dialog open={eventDialogOpen} onOpenChange={setEventDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-primary" />
              Novo Evento
              {eventDialogDate && (
                <Badge variant="secondary" className="ml-2 text-xs">
                  {format(eventDialogDate, "d 'de' MMMM", { locale: ptBR })}
                </Badge>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>Título *</Label>
              <Input
                placeholder="Ex: Visita ao imóvel"
                value={newEvent.title}
                onChange={(e) => setNewEvent((p) => ({ ...p, title: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={newEvent.event_type} onValueChange={(v) => setNewEvent((p) => ({ ...p, event_type: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EVENT_TYPES.map((et) => (
                    <SelectItem key={et.value} value={et.value}>
                      <span className="flex items-center gap-2">
                        <et.icon className="h-3.5 w-3.5" /> {et.label}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Horário início</Label>
                <Input
                  type="time"
                  value={newEvent.event_time}
                  onChange={(e) => setNewEvent((p) => ({ ...p, event_time: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Horário fim</Label>
                <Input
                  type="time"
                  value={newEvent.end_time}
                  onChange={(e) => setNewEvent((p) => ({ ...p, end_time: e.target.value }))}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Local</Label>
              <Input
                placeholder="Endereço ou link"
                value={newEvent.location}
                onChange={(e) => setNewEvent((p) => ({ ...p, location: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Descrição</Label>
              <Textarea
                placeholder="Detalhes do evento..."
                value={newEvent.description}
                onChange={(e) => setNewEvent((p) => ({ ...p, description: e.target.value }))}
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEventDialogOpen(false)}>Cancelar</Button>
            <Button onClick={saveEvent} disabled={savingEvent || !newEvent.title.trim()}>
              {savingEvent && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
