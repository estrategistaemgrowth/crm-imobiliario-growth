import { useState, useEffect, useRef, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { format, addDays } from "date-fns";
import { updateAppBadge } from "@/lib/app-badge";

export interface MarketingNotification {
  id: string;
  type: "card_assigned" | "comment" | "task_assigned" | "due_soon" | "card_published";
  title: string;
  description: string;
  createdAt: string;
  read: boolean;
  cardId?: string;
}

export function useMarketingNotifications(userId: string | null) {
  const [notifications, setNotifications] = useState<MarketingNotification[]>([]);
  const initialized = useRef(false);
  const firedDueSoon = useRef<Set<string>>(new Set());

  // Check for cards due tomorrow
  const checkDueSoon = useCallback(async () => {
    if (!userId) return;
    const tomorrow = format(addDays(new Date(), 1), "yyyy-MM-dd");
    const { data: cards } = await supabase
      .from("marketing_cards")
      .select("id, title, due_date, status")
      .eq("assignee_id", userId)
      .not("status", "in", '("PUBLISHED","ARCHIVED")')
      .not("due_date", "is", null);

    if (!cards) return;
    cards.forEach((c: any) => {
      const dueStr = c.due_date?.split("T")[0];
      if (dueStr === tomorrow && !firedDueSoon.current.has(c.id)) {
        firedDueSoon.current.add(c.id);
        const notif: MarketingNotification = {
          id: `due-${c.id}`,
          type: "due_soon",
          title: `⏰ Prazo amanhã`,
          description: c.title,
          createdAt: new Date().toISOString(),
          read: false,
          cardId: c.id,
        };
        setNotifications(prev => [notif, ...prev].slice(0, 50));
      }
    });
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    // Initial check
    checkDueSoon();
    const interval = setInterval(checkDueSoon, 15 * 60_000);

    // Realtime: card assigned to me
    const cardChannel = supabase
      .channel(`mkt-notif-cards-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "marketing_cards" },
        (payload) => {
          if (!initialized.current) return;
          const newCard = payload.new as any;
          const oldCard = payload.old as any;
          // Card assigned to me
          if (newCard.assignee_id === userId && oldCard.assignee_id !== userId) {
            const n: MarketingNotification = {
              id: `assigned-${newCard.id}-${Date.now()}`,
              type: "card_assigned",
              title: "📋 Card atribuído a você",
              description: newCard.title,
              createdAt: new Date().toISOString(),
              read: false,
              cardId: newCard.id,
            };
            setNotifications(prev => [n, ...prev].slice(0, 50));
          }
          // Card published
          if (newCard.status === "PUBLISHED" && oldCard.status !== "PUBLISHED" && newCard.assignee_id === userId) {
            const n: MarketingNotification = {
              id: `published-${newCard.id}-${Date.now()}`,
              type: "card_published",
              title: "🚀 Card publicado!",
              description: newCard.title,
              createdAt: new Date().toISOString(),
              read: false,
              cardId: newCard.id,
            };
            setNotifications(prev => [n, ...prev].slice(0, 50));
          }
        }
      )
      .subscribe();

    // Realtime: new comment on my cards
    const commentChannel = supabase
      .channel(`mkt-notif-comments-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "marketing_comments" },
        async (payload) => {
          if (!initialized.current) return;
          const comment = payload.new as any;
          if (comment.user_id === userId) return; // Skip own comments

          // Check if this card belongs to me (assignee or requester)
          const { data: card } = await supabase
            .from("marketing_cards")
            .select("id, title, assignee_id, requester_id")
            .eq("id", comment.card_id)
            .maybeSingle();

          if (!card) return;
          if (card.assignee_id !== userId && card.requester_id !== userId) return;

          // Get commenter name
          const { data: profile } = await supabase
            .from("profiles")
            .select("name")
            .eq("id", comment.user_id)
            .maybeSingle();

          const n: MarketingNotification = {
            id: `comment-${comment.id}`,
            type: "comment",
            title: `💬 ${profile?.name ?? "Alguém"} comentou`,
            description: comment.message.slice(0, 80),
            createdAt: comment.created_at,
            read: false,
            cardId: comment.card_id,
          };
          setNotifications(prev => [n, ...prev].slice(0, 50));
        }
      )
      .subscribe();

    // Realtime: task assigned to me
    const taskChannel = supabase
      .channel(`mkt-notif-tasks-${userId}`)
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "marketing_tasks" },
        (payload) => {
          if (!initialized.current) return;
          const newTask = payload.new as any;
          const oldTask = payload.old as any;
          if (newTask.assignee_id === userId && oldTask.assignee_id !== userId) {
            const n: MarketingNotification = {
              id: `task-assigned-${newTask.id}-${Date.now()}`,
              type: "task_assigned",
              title: "✅ Tarefa atribuída a você",
              description: newTask.title,
              createdAt: new Date().toISOString(),
              read: false,
              cardId: newTask.card_id,
            };
            setNotifications(prev => [n, ...prev].slice(0, 50));
          }
        }
      )
      .subscribe();

    initialized.current = true;

    return () => {
      clearInterval(interval);
      supabase.removeChannel(cardChannel);
      supabase.removeChannel(commentChannel);
      supabase.removeChannel(taskChannel);
    };
  }, [userId, checkDueSoon]);

  function markAllRead() {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
  }
  function markRead(id: string) {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
  }
  function clearAll() {
    setNotifications([]);
  }

  const unreadCount = notifications.filter(n => !n.read).length;

  // Sync PWA app icon badge with unread count
  useEffect(() => {
    updateAppBadge(unreadCount);
  }, [unreadCount]);

  return { notifications, unreadCount, markAllRead, markRead, clearAll };
}
