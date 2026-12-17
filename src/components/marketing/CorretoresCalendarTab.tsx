import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  ChevronLeft, ChevronRight, Loader2, MapPin, Clock, X, User,
} from "lucide-react";
import {
  format, startOfMonth, endOfMonth, eachDayOfInterval,
  isSameMonth, isSameDay, isToday, addMonths, subMonths,
  startOfWeek, endOfWeek, parseISO,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

interface VisitEvent {
  id: string;
  lead_name: string;
  agent_name: string;
  agent_id: string;
  event_date: string;
  event_time?: string;
  location?: string;
  property_code?: string;
  status: string;
  source: "calendar_event" | "lead_task";
  title: string;
}

export function CorretoresCalendarTab() {
  const [visits, setVisits] = useState<VisitEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(null);
  const [filterAgent, setFilterAgent] = useState<string>("all");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const start = startOfMonth(currentMonth);
      const end = endOfMonth(currentMonth);

      // Fetch corretor calendar_events (visits, follow-ups, etc)
      const [eventsRes, tasksRes, profilesRes] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("*, profiles!calendar_events_created_by_fkey(name)")
          .gte("event_date", format(start, "yyyy-MM-dd"))
          .lte("event_date", format(end, "yyyy-MM-dd"))
          .order("event_date"),
        supabase
          .from("lead_tasks")
          .select("*, leads!lead_tasks_lead_id_fkey(name), profiles!lead_tasks_user_id_fkey(name)")
          .in("task_type", ["VISIT_SCHEDULED", "visit"])
          .neq("status", "cancelled")
          .gte("created_at", start.toISOString())
          .lte("created_at", end.toISOString()),
        supabase
          .from("profiles")
          .select("id, name")
          .order("name"),
      ]);

      if (eventsRes.error) throw eventsRes.error;
      if (tasksRes.error) throw tasksRes.error;

      // Get corretor user_ids
      const { data: corretorRoles } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "corretor");
      const corretorIds = new Set((corretorRoles ?? []).map((r) => r.user_id));

      const mapped: VisitEvent[] = [];

      // Map calendar events from corretors
      for (const evt of eventsRes.data ?? []) {
        if (!corretorIds.has(evt.created_by)) continue;
        const profile = (evt as any).profiles;
        mapped.push({
          id: evt.id,
          lead_name: "",
          agent_name: profile?.name ?? "Corretor",
          agent_id: evt.created_by,
          event_date: evt.event_date,
          event_time: evt.event_time ?? undefined,
          location: evt.location ?? undefined,
          status: "event",
          source: "calendar_event",
          title: evt.title,
        });
      }

      // Map lead visit tasks
      for (const task of tasksRes.data ?? []) {
        if (!corretorIds.has(task.user_id)) continue;
        const leadName = (task as any).leads?.name ?? "Lead";
        const agentName = (task as any).profiles?.name ?? "Corretor";
        const payload = task.payload as any;
        mapped.push({
          id: task.id,
          lead_name: leadName,
          agent_name: agentName,
          agent_id: task.user_id,
          event_date: payload?.visit_date ?? payload?.date?.slice?.(0, 10) ?? format(parseISO(task.created_at), "yyyy-MM-dd"),
          event_time: payload?.visit_time ?? (payload?.date?.length > 10 ? new Date(payload.date).toTimeString().slice(0, 5) : undefined),
          location: payload?.location ?? undefined,
          property_code: payload?.property_code ?? undefined,
          status: task.status,
          source: "lead_task",
          title: `Visita: ${leadName}`,
        });
      }

      setVisits(mapped);
      setAgents(
        (profilesRes.data ?? []).filter((p) => corretorIds.has(p.id))
      );
    } catch (err: any) {
      toast.error("Erro ao carregar agendas: " + err.message);
    } finally {
      setLoading(false);
    }
  }, [currentMonth]);

  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const filtered = filterAgent === "all" ? visits : visits.filter((v) => v.agent_id === filterAgent);

  // Calendar grid
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);
  const calStart = startOfWeek(monthStart, { weekStartsOn: 0 });
  const calEnd = endOfWeek(monthEnd, { weekStartsOn: 0 });
  const days = eachDayOfInterval({ start: calStart, end: calEnd });

  const itemsOnDay = (day: Date) =>
    filtered.filter((v) => isSameDay(parseISO(v.event_date), day));

  const selectedDayItems = selectedDay ? itemsOnDay(selectedDay) : [];

  // Unique agent colors
  const agentColors = [
    "bg-blue-500", "bg-emerald-500", "bg-violet-500", "bg-amber-500",
    "bg-pink-500", "bg-cyan-500", "bg-red-500", "bg-indigo-500",
  ];
  const agentColorMap = new Map<string, string>();
  agents.forEach((a, i) => agentColorMap.set(a.id, agentColors[i % agentColors.length]));

  return (
    <>
      {/* Filter bar */}
      <div className="flex items-center gap-3 mb-4">
        <Select value={filterAgent} onValueChange={setFilterAgent}>
          <SelectTrigger className="w-[220px]">
            <SelectValue placeholder="Todos os corretores" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os corretores</SelectItem>
            {agents.map((a) => (
              <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Badge variant="secondary" className="text-xs">
          {filtered.length} evento{filtered.length !== 1 ? "s" : ""} no mês
        </Badge>
      </div>

      {/* Month nav */}
      <div className="flex items-center justify-between mb-4">
        <Button variant="outline" size="icon" onClick={() => setCurrentMonth((m) => subMonths(m, 1))}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <h2 className="text-xl font-semibold capitalize">
          {format(currentMonth, "MMMM yyyy", { locale: ptBR })}
        </h2>
        <Button variant="outline" size="icon" onClick={() => setCurrentMonth((m) => addMonths(m, 1))}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center p-12">
          <Loader2 className="h-6 w-6 animate-spin text-primary" />
        </div>
      ) : (
        <div className="flex gap-4">
          {/* Calendar grid */}
          <div className="flex-1 rounded-xl border bg-card overflow-hidden">
            <div className="grid grid-cols-7 border-b bg-muted/30">
              {["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => (
                <div key={d} className="p-3 text-center text-xs font-medium text-muted-foreground">{d}</div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {days.map((day, i) => {
                const dayItems = itemsOnDay(day);
                const isCurrentMonth = isSameMonth(day, currentMonth);
                const today = isToday(day);
                const isSelected = selectedDay && isSameDay(day, selectedDay);

                return (
                  <div
                    key={i}
                    onClick={() => setSelectedDay(isSameDay(day, selectedDay ?? new Date(0)) ? null : day)}
                    className={cn(
                      "group min-h-[110px] p-2 border-b border-r last:border-r-0 cursor-pointer transition-colors",
                      !isCurrentMonth && "bg-muted/20 opacity-50",
                      today && "bg-primary/5",
                      isSelected && "ring-2 ring-inset ring-primary/40",
                      "hover:bg-muted/30"
                    )}
                  >
                    <div className="flex items-start justify-between mb-1">
                      <div className={cn(
                        "w-7 h-7 flex items-center justify-center rounded-full text-sm font-medium",
                        today ? "bg-primary text-primary-foreground" : !isCurrentMonth ? "text-muted-foreground" : "text-foreground"
                      )}>
                        {format(day, "d")}
                      </div>
                      {dayItems.length > 0 && (
                        <Badge variant="secondary" className="text-[10px] h-4 px-1">
                          {dayItems.length}
                        </Badge>
                      )}
                    </div>
                    <div className="space-y-1">
                      {dayItems.slice(0, 3).map((item) => {
                        const dotColor = agentColorMap.get(item.agent_id) ?? "bg-muted-foreground";
                        return (
                          <div
                            key={item.id}
                            className="text-xs rounded px-1.5 py-0.5 font-medium truncate flex items-center gap-1 bg-muted/50 text-foreground"
                          >
                            <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} />
                            <span className="truncate">{item.title}</span>
                          </div>
                        );
                      })}
                      {dayItems.length > 3 && (
                        <p className="text-xs text-muted-foreground pl-1">+{dayItems.length - 3} mais</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Side panel */}
          {selectedDay && (
            <div className="w-80 shrink-0">
              <div className="rounded-xl border bg-card p-4 sticky top-4">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <p className="text-sm font-semibold capitalize">
                      {format(selectedDay, "EEEE", { locale: ptBR })}
                    </p>
                    <p className="text-2xl font-bold">{format(selectedDay, "d")}</p>
                    <p className="text-xs text-muted-foreground capitalize">
                      {format(selectedDay, "MMMM yyyy", { locale: ptBR })}
                    </p>
                  </div>
                  <button onClick={() => setSelectedDay(null)} className="text-muted-foreground hover:text-foreground">
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {selectedDayItems.length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-6">Nenhuma agenda neste dia.</p>
                ) : (
                  <div className="space-y-2">
                    {selectedDayItems.map((item) => {
                      const dotColor = agentColorMap.get(item.agent_id) ?? "bg-muted-foreground";
                      return (
                        <div key={item.id} className="rounded-lg p-3 border bg-muted/30">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={cn("w-2 h-2 rounded-full shrink-0", dotColor)} />
                            <p className="text-xs font-semibold truncate flex-1">{item.title}</p>
                          </div>
                          <div className="space-y-0.5 ml-4">
                            <p className="text-xs text-muted-foreground flex items-center gap-1">
                              <User className="h-2.5 w-2.5" /> {item.agent_name}
                            </p>
                            {item.event_time && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <Clock className="h-2.5 w-2.5" /> {item.event_time.slice(0, 5)}
                              </p>
                            )}
                            {item.property_code && (
                              <p className="text-xs font-medium text-primary flex items-center gap-1">
                                🏠 Imóvel: {item.property_code}
                              </p>
                            )}
                            {item.location && (
                              <p className="text-xs text-muted-foreground flex items-center gap-1">
                                <MapPin className="h-2.5 w-2.5" /> {item.location}
                              </p>
                            )}
                            {item.source === "lead_task" && (
                              <Badge variant="outline" className="text-[10px] mt-1">
                                {item.status === "done" ? "✅ Concluída" : "⏳ Pendente"}
                              </Badge>
                            )}
                            {item.source === "calendar_event" && (
                              <Badge variant="outline" className="text-[10px] mt-1">
                                📅 Evento pessoal
                              </Badge>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
