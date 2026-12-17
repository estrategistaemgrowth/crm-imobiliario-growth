import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { format, addMinutes, addDays, isBefore, isAfter, parseISO, startOfDay } from "date-fns";
import { updateAppBadge } from "@/lib/app-badge";

export interface Notification {
  id: string;
  type: "new_lead" | "pending_task" | "reminder" | "daily_summary";
  title: string;
  description: string;
  createdAt: string;
  read: boolean;
  leadId?: string;
}

export function useNotifications(userId: string | null) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const seenLeadIds = useRef<Set<string>>(new Set());
  const firedReminders = useRef<Set<string>>(new Set());
  const initialized = useRef(false);

  // Check for upcoming calendar events (15-min reminder)
  const checkReminders = useCallback(async () => {
    if (!userId) return;
    const now = new Date();
    const in15 = addMinutes(now, 15);
    const todayStr = format(now, "yyyy-MM-dd");

    const { data: events } = await supabase
      .from("calendar_events")
      .select("id, title, event_date, event_time, event_type, status")
      .eq("created_by", userId)
      .eq("event_date", todayStr)
      .not("status", "in", '("done","completed","cancelled")');

    if (!events) return;

    events.forEach((evt: any) => {
      if (!evt.event_time || firedReminders.current.has(evt.id)) return;
      const eventDateTime = parseISO(`${evt.event_date}T${evt.event_time}`);
      // Fire if event is within 15 min from now and hasn't passed yet
      if (isAfter(eventDateTime, now) && isBefore(eventDateTime, in15)) {
        firedReminders.current.add(evt.id);
        const minutesLeft = Math.max(1, Math.round((eventDateTime.getTime() - now.getTime()) / 60000));
        const notif: Notification = {
          id: `reminder-${evt.id}`,
          type: "reminder",
          title: `⏰ ${evt.title}`,
          description: `Em ${minutesLeft} min · ${evt.event_time.slice(0, 5)}`,
          createdAt: new Date().toISOString(),
          read: false,
        };
        setNotifications((prev) => [notif, ...prev].slice(0, 50));
      }
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    async function init() {
      const todayStart = startOfDay(new Date()).toISOString();
      const yesterdayStart = startOfDay(addDays(new Date(), -1)).toISOString();

      const [leadsRes, tasksRes, receivedTodayRes, lostTodayRes, receivedYesterdayRes, lostYesterdayRes] = await Promise.all([
        supabase
          .from("leads")
          .select("id, name, created_at, source")
          .eq("assigned_to", userId)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("lead_tasks")
          .select("id, task_type, created_at, lead_id, status")
          .eq("user_id", userId)
          .eq("status", "pending")
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("daily_quota")
          .select("released_count")
          .eq("user_id", userId)
          .eq("date", format(new Date(), "yyyy-MM-dd"))
          .maybeSingle(),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("assigned_to", userId)
          .eq("status", "perdido")
          .gte("updated_at", todayStart),
        // Yesterday's data
        supabase
          .from("daily_quota")
          .select("released_count")
          .eq("user_id", userId)
          .eq("date", format(addDays(new Date(), -1), "yyyy-MM-dd"))
          .maybeSingle(),
        supabase
          .from("leads")
          .select("id", { count: "exact", head: true })
          .eq("assigned_to", userId)
          .eq("status", "perdido")
          .gte("updated_at", yesterdayStart)
          .lt("updated_at", todayStart),
      ]);

      const leads = leadsRes.data ?? [];
      const tasks = tasksRes.data ?? [];
      const receivedToday = receivedTodayRes.data?.released_count ?? 0;
      const lostToday = lostTodayRes.count ?? 0;
      const receivedYesterday = receivedYesterdayRes.data?.released_count ?? 0;
      const lostYesterday = lostYesterdayRes.count ?? 0;

      leads.forEach((l) => seenLeadIds.current.add(l.id));

      const summaryNotifs: Notification[] = [];

      // Yesterday's summary (shown as a morning recap)
      summaryNotifs.push({
        id: `daily-yesterday-${format(addDays(new Date(), -1), "yyyy-MM-dd")}`,
        type: "daily_summary",
        title: `📋 Resumo de ontem: ${receivedYesterday} recebido${receivedYesterday !== 1 ? "s" : ""}, ${lostYesterday} perdido${lostYesterday !== 1 ? "s" : ""}`,
        description: lostYesterday === 0
          ? `Você recebeu ${receivedYesterday} lead${receivedYesterday !== 1 ? "s" : ""} ontem e não perdeu nenhum — excelente!`
          : `Ontem: ${receivedYesterday} lead${receivedYesterday !== 1 ? "s" : ""} recebido${receivedYesterday !== 1 ? "s" : ""} · ${lostYesterday} perdido${lostYesterday !== 1 ? "s" : ""}`,
        createdAt: startOfDay(new Date()).toISOString(),
        read: false,
      });

      // Daily received summary (today)
      summaryNotifs.push({
        id: `daily-received-${format(new Date(), "yyyy-MM-dd")}`,
        type: "daily_summary",
        title: `📊 Leads recebidos hoje: ${receivedToday}`,
        description: receivedToday === 0
          ? "Nenhum lead recebido até agora"
          : `Você recebeu ${receivedToday} lead${receivedToday !== 1 ? "s" : ""} hoje`,
        createdAt: new Date().toISOString(),
        read: false,
      });

      // Daily lost summary (today)
      summaryNotifs.push({
        id: `daily-lost-${format(new Date(), "yyyy-MM-dd")}`,
        type: "daily_summary",
        title: `📉 Leads perdidos hoje: ${lostToday}`,
        description: lostToday === 0
          ? "Nenhum lead perdido hoje — ótimo trabalho!"
          : `${lostToday} lead${lostToday !== 1 ? "s" : ""} marcado${lostToday !== 1 ? "s" : ""} como perdido${lostToday !== 1 ? "s" : ""} hoje`,
        createdAt: new Date().toISOString(),
        read: false,
      });

      const taskNotifs: Notification[] = tasks.map((t) => ({
        id: `task-${t.id}`,
        type: "pending_task",
        title: taskTypeLabel(t.task_type),
        description: "Tarefa pendente não concluída",
        createdAt: t.created_at,
        read: false,
        leadId: t.lead_id,
      }));

      setNotifications([...summaryNotifs, ...taskNotifs]);
      initialized.current = true;

      // Check reminders immediately on load
      checkReminders();
    }

    init();

    // Check reminders every 60 seconds
    const reminderInterval = setInterval(checkReminders, 5 * 60_000);

    // Real-time: new lead assigned to this user
    const leadChannel = supabase
      .channel(`notif-leads-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "leads",
          filter: `assigned_to=eq.${userId}`,
        },
        (payload) => {
          if (!initialized.current) return;
          const lead = payload.new as any;
          if (seenLeadIds.current.has(lead.id)) return;
          seenLeadIds.current.add(lead.id);

          const notif: Notification = {
            id: `lead-${lead.id}`,
            type: "new_lead",
            title: `Novo lead: ${lead.name}`,
            description: `Origem: ${sourceLabel(lead.source)} · ${new Date(lead.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`,
            createdAt: lead.created_at,
            read: false,
            leadId: lead.id,
          };

          setNotifications((prev) => [notif, ...prev].slice(0, 50));
        }
      )
      .subscribe();

    // Real-time: new pending task
    const taskChannel = supabase
      .channel(`notif-tasks-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "lead_tasks",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (!initialized.current) return;
          const task = payload.new as any;

          const notif: Notification = {
            id: `task-${task.id}`,
            type: "pending_task",
            title: taskTypeLabel(task.task_type),
            description: "Nova tarefa atribuída a você",
            createdAt: task.created_at,
            read: false,
            leadId: task.lead_id,
          };

          setNotifications((prev) => [notif, ...prev].slice(0, 50));
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "lead_tasks",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const task = payload.new as any;
          if (task.status === "done") {
            setNotifications((prev) =>
              prev.filter((n) => n.id !== `task-${task.id}`)
            );
          }
        }
      )
      .subscribe();

    return () => {
      clearInterval(reminderInterval);
      supabase.removeChannel(leadChannel);
      supabase.removeChannel(taskChannel);
    };
  }, [userId, checkReminders]);

  function markAllRead() {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
  }

  function markRead(id: string) {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
  }

  function clearAll() {
    setNotifications([]);
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  // Sync PWA app icon badge with unread count
  useEffect(() => {
    updateAppBadge(unreadCount);
  }, [unreadCount]);

  return { notifications, unreadCount, markAllRead, markRead, clearAll };
}

function taskTypeLabel(type: string): string {
  const labels: Record<string, string> = {
    FIRST_MESSAGE_SENT: "1ª Mensagem — Pendente",
    FOLLOWUP_SCHEDULED: "Follow-up a Agendar",
    VISIT_SCHEDULED: "Visita a Agendar",
    OBJECTION_LOGGED: "Objeção a Registrar",
    FOLLOWUP_DONE: "Follow-up a Concluir",
  };
  return labels[type] ?? type;
}

function sourceLabel(source: string): string {
  const labels: Record<string, string> = {
    meta_ads: "Meta Ads",
    google_ads: "Google Ads",
    landing_page: "Landing Page",
    manual: "Manual",
  };
  return labels[source] ?? source;
}
