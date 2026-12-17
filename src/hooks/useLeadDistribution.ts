import { useState, useEffect } from "react";
import { supabase, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-client";

export interface DailyQuota {
  id: string;
  user_id: string;
  date: string;
  base_limit: number;
  bonus_limit: number;
  released_count: number;
  penalty_applied: boolean;
}

export interface LeadTask {
  id: string;
  lead_id: string;
  user_id: string;
  task_type: "FIRST_MESSAGE_SENT" | "FOLLOWUP_SCHEDULED" | "VISIT_SCHEDULED" | "OBJECTION_LOGGED" | "FOLLOWUP_DONE" | "PROPOSAL_SENT";
  required_day_offset: number;
  status: "pending" | "done";
  payload: Record<string, any> | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export function useLeadDistribution(userId: string | null) {
  const [quota, setQuota] = useState<DailyQuota | null>(null);
  const [pendingTasks, setPendingTasks] = useState<LeadTask[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setLoading(false);
      return;
    }
    fetchData();
  }, [userId]);

  async function fetchData(options?: { silent?: boolean }) {
    if (!userId) return;

    const silent = options?.silent ?? false;
    if (!silent) setLoading(true);

    try {
      const today = new Date().toISOString().split("T")[0];

      // Get or create daily quota via RPC
      const { data: quotaData, error: quotaError } = await supabase.rpc("get_or_create_daily_quota", {
        _user_id: userId,
        _date: today,
      });

      if (quotaError) {
        console.error("[useLeadDistribution] quota RPC error:", quotaError.message);
      } else {
        setQuota(quotaData as unknown as DailyQuota ?? null);
      }

      // Get pending tasks — only fetch lead IDs (lightweight)
      const { data: myLeadIds, error: leadsError } = await supabase
        .from("leads")
        .select("id")
        .eq("assigned_to", userId)
        .in("status", ["novo", "em_atendimento"]);

      if (leadsError) {
        console.error("[useLeadDistribution] leads query error:", leadsError.message);
        setPendingTasks([]);
      } else {
        const leadIds = (myLeadIds ?? []).map((l: any) => l.id);

        let tasks: any[] = [];
        if (leadIds.length > 0) {
          const { data, error: tasksError } = await supabase
            .from("lead_tasks")
            .select("*")
            .eq("user_id", userId)
            .eq("status", "pending")
            .in("lead_id", leadIds)
            .order("created_at", { ascending: true });
          if (tasksError) {
            console.error("[useLeadDistribution] tasks query error:", tasksError.message);
          }
          tasks = data ?? [];
        }

        setPendingTasks((tasks as LeadTask[]) ?? []);
      }
    } catch (err) {
      console.error("[useLeadDistribution] unexpected error:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  async function completeTask(taskId: string, payload: Record<string, any>) {
    // Remove optimistically so it disappears immediately from the UI
    setPendingTasks((prev) => prev.filter((t) => t.id !== taskId));

    const { error } = await supabase
      .from("lead_tasks")
      .update({
        status: "done",
        payload,
        completed_at: new Date().toISOString(),
      })
      .eq("id", taskId);

    if (error) {
      await fetchData({ silent: true }); // Revert on error
      throw error;
    }

    // Sync activity to Imoview (non-blocking, fire-and-forget)
    syncActivityToImoview(taskId, "complete");

    await fetchData({ silent: true }); // Sync server-side changes (quota, bonus, etc.)
  }

  /** Fire-and-forget: sync task activity to Imoview agenda */
  function syncActivityToImoview(taskId: string, action: "create" | "complete") {
    const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/imoview-sync-activities`;
    supabase.auth.getSession().then(({ data }) => {
      const token = data?.session?.access_token;
      if (!token) return;
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`,
          "apikey": SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify({ action, task_id: taskId }),
      }).then(res => {
        if (!res.ok) console.warn(`[imoview-activity-sync] ${action} failed:`, res.status);
        else console.log(`[imoview-activity-sync] ${action} ok for task ${taskId}`);
        return res.text(); // consume body
      }).catch(err => console.warn("[imoview-activity-sync] error:", err));
    });
  }

  async function canReceiveLead(): Promise<boolean> {
    if (!userId) return false;
    const { data } = await supabase.rpc("can_receive_lead", { _user_id: userId });
    return data as boolean ?? false;
  }

  const totalLimit = quota ? quota.base_limit + quota.bonus_limit : 10;
  const quotaProgress = quota ? Math.round((quota.released_count / totalLimit) * 100) : 0;
  const canReceiveMore = quota ? quota.released_count < totalLimit : true;

  return {
    quota,
    pendingTasks,
    loading,
    totalLimit,
    quotaProgress,
    canReceiveMore,
    completeTask,
    canReceiveLead,
    refresh: fetchData,
  };
}
