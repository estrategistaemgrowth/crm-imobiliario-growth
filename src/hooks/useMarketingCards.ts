import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";
import { toast } from "sonner";

export interface MarketingCard {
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
  lead_id?: string;
  description?: string;
  created_at: string;
  updated_at: string;
  requester?: { name: string };
  assignee?: { name: string };
  tasks_done?: number;
  tasks_total?: number;
}

export const marketingKeys = {
  all: ["marketing-cards"] as const,
  list: (filters?: Record<string, any>) => ["marketing-cards", "list", filters] as const,
  detail: (id: string) => ["marketing-cards", "detail", id] as const,
  tasks: (cardId: string) => ["marketing-cards", "tasks", cardId] as const,
  comments: (cardId: string) => ["marketing-cards", "comments", cardId] as const,
};

export function useMarketingCards() {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: marketingKeys.list(),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("marketing_cards")
        .select(`*, requester:profiles!marketing_cards_requester_id_fkey(name), assignee:profiles!marketing_cards_assignee_id_fkey(name)`)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const cardIds = (data ?? []).map((c: any) => c.id);
      const tasksByCard: Record<string, { done: number; total: number }> = {};
      if (cardIds.length > 0) {
        const { data: tasks } = await supabase.from("marketing_tasks").select("card_id, status").in("card_id", cardIds);
        (tasks ?? []).forEach((t: any) => {
          if (!tasksByCard[t.card_id]) tasksByCard[t.card_id] = { done: 0, total: 0 };
          tasksByCard[t.card_id].total++;
          if (t.status === "done") tasksByCard[t.card_id].done++;
        });
      }

      return (data ?? []).map((c: any) => ({
        ...c,
        requester: Array.isArray(c.requester) ? c.requester[0] : c.requester,
        assignee: Array.isArray(c.assignee) ? c.assignee[0] : c.assignee,
        tasks_done: tasksByCard[c.id]?.done ?? 0,
        tasks_total: tasksByCard[c.id]?.total ?? 0,
      })) as MarketingCard[];
    },
    staleTime: 15_000,
  });

  // Realtime — cards, tasks, and comments
  useEffect(() => {
    const channel = supabase
      .channel("marketing-cards-realtime")
      .on("postgres_changes", { event: "*", schema: "public", table: "marketing_cards" }, () => {
        queryClient.invalidateQueries({ queryKey: marketingKeys.all });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "marketing_tasks" }, () => {
        queryClient.invalidateQueries({ queryKey: marketingKeys.all });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "marketing_comments" }, () => {
        queryClient.invalidateQueries({ queryKey: marketingKeys.all });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient]);

  return query;
}

export function useUpdateCardStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ cardId, status, assigneeId }: { cardId: string; status: string; assigneeId?: string }) => {
      const updatePayload: any = { status, updated_at: new Date().toISOString() };
      if (assigneeId) updatePayload.assignee_id = assigneeId;
      const { error, count } = await supabase.from("marketing_cards").update(updatePayload).eq("id", cardId);
      if (error) {
        console.error("[useUpdateCardStatus] DB error:", error.message, error.details, error.hint, { cardId, status });
        throw error;
      }
      console.log("[useUpdateCardStatus] Updated card", cardId, "to", status, "rows affected:", count);

      if (status === "PRODUCTION" && assigneeId) {
        await supabase.from("marketing_tasks").update({ assignee_id: assigneeId }).eq("card_id", cardId).is("assignee_id", null);
      }

      // INTERNAL_ACTION = concluído — marca todas as tarefas pendentes como done
      if (status === "INTERNAL_ACTION") {
        await supabase
          .from("marketing_tasks")
          .update({ status: "done", completed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("card_id", cardId)
          .eq("status", "pending");
      }
    },
    onMutate: async ({ cardId, status, assigneeId }) => {
      await queryClient.cancelQueries({ queryKey: marketingKeys.all });
      const listKey = marketingKeys.list();
      const previous = queryClient.getQueryData<MarketingCard[]>(listKey);
      queryClient.setQueryData<MarketingCard[]>(listKey, (old) =>
        old?.map((c) =>
          c.id === cardId ? { ...c, status, ...(assigneeId ? { assignee_id: assigneeId } : {}) } : c
        )
      );
      return { previous, listKey };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.listKey, context.previous);
      }
      toast.error("Erro ao mover card");
    },
    onSuccess: () => {
      toast.success("Card movido com sucesso!");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: marketingKeys.all });
    },
  });
}

export function useUpdateCard() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ cardId, data }: { cardId: string; data: Record<string, any> }) => {
      const { error } = await supabase.from("marketing_cards").update(data).eq("id", cardId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Card atualizado!");
    },
    onError: () => {
      toast.error("Erro ao atualizar card");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: marketingKeys.all });
    },
  });
}

export function useDeleteCard() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (cardId: string) => {
      await supabase.from("marketing_score_events").delete().eq("card_id", cardId);
      await supabase.from("marketing_assets").delete().eq("card_id", cardId);
      await supabase.from("marketing_comments").delete().eq("card_id", cardId);
      await supabase.from("marketing_tasks").delete().eq("card_id", cardId);
      const { error } = await supabase.from("marketing_cards").delete().eq("id", cardId);
      if (error) throw error;
    },
    onMutate: async (cardId) => {
      await queryClient.cancelQueries({ queryKey: marketingKeys.all });
      const listKey = marketingKeys.list();
      const previous = queryClient.getQueryData<MarketingCard[]>(listKey);
      queryClient.setQueryData<MarketingCard[]>(listKey, (old) =>
        old?.filter((c) => c.id !== cardId)
      );
      return { previous, listKey };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(context.listKey, context.previous);
      }
      toast.error("Erro ao excluir card");
    },
    onSuccess: () => {
      toast.success("Card excluído!");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: marketingKeys.all });
    },
  });
}
