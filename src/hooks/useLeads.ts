import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useEffect } from "react";
import { toast } from "sonner";
import { syncLeadToImoview } from "@/lib/imoview-sync";

export interface DbLead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  source: string;
  campaign: string | null;
  status: string;
  property_code: string | null;
  cpl: number | null;
  assigned_to: string | null;
  price_range: string | null;
  region: string | null;
  objection: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  ad_set: string | null;
  first_contact_at: string | null;
  first_message: string | null;
  lead_tags: string[] | null;
  whatsapp_remote_jid: string | null;
  ai_suggested_properties: any[] | null;
}

export const leadKeys = {
  all: ["leads"] as const,
  list: (filters?: Record<string, any>) => ["leads", "list", filters] as const,
  detail: (id: string) => ["leads", "detail", id] as const,
  tasks: (leadId: string) => ["leads", "tasks", leadId] as const,
  tasksByLeads: (leadIds: string[]) => ["leads", "tasks-bulk", leadIds] as const,
  audit: (leadId: string) => ["leads", "audit", leadId] as const,
};

export function useLeads() {
  const { user, isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const LEADS_PAGE_SIZE = 1000;
  const LEAD_SELECT_FIELDS = "id, name, email, phone, source, campaign, status, property_code, cpl, assigned_to, price_range, region, objection, notes, created_at, updated_at, ad_set, first_contact_at, lead_tags, first_message, whatsapp_remote_jid, ai_suggested_properties";

  const listKey = leadKeys.list({ isAdmin, userId: user?.id });

  const query = useQuery({
    queryKey: listKey,
    queryFn: async () => {
      const allLeads: DbLead[] = [];
      let from = 0;

      while (true) {
        let q = supabase
          .from("leads")
          .select(LEAD_SELECT_FIELDS)
          .order("created_at", { ascending: false })
          .range(from, from + LEADS_PAGE_SIZE - 1);

        if (!isAdmin) {
          q = q.eq("assigned_to", user!.id);
        }

        const { data, error } = await q;
        if (error) throw error;

        const page = (data ?? []) as DbLead[];
        allLeads.push(...page);

        if (page.length < LEADS_PAGE_SIZE) break;
        from += LEADS_PAGE_SIZE;
      }

      return allLeads;
    },
    enabled: !!user,
    staleTime: 15_000,
  });

  // Realtime for leads AND lead_tasks (unique channel per user to avoid duplicates)
  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`leads-realtime-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "leads" }, () => {
        queryClient.invalidateQueries({ queryKey: leadKeys.all });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "lead_tasks" }, () => {
        queryClient.invalidateQueries({ queryKey: leadKeys.all });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user, queryClient]);

  return query;
}

export function useLeadTasksBulk(leadIds: string[]) {
  // Limit to 50 lead IDs to avoid overfetching
  const cappedIds = leadIds.slice(0, 50);
  return useQuery({
    queryKey: leadKeys.tasksByLeads(cappedIds),
    queryFn: async () => {
      if (cappedIds.length === 0) return {};
      const { data, error } = await supabase
        .from("lead_tasks")
        .select("id, lead_id, user_id, task_type, required_day_offset, status, payload, created_at, completed_at")
        .in("lead_id", cappedIds)
        .neq("status", "cancelled");
      if (error) throw error;
      const grouped: Record<string, any[]> = {};
      (data ?? []).forEach((t: any) => {
        if (!grouped[t.lead_id]) grouped[t.lead_id] = [];
        grouped[t.lead_id].push(t);
      });
      return grouped;
    },
    enabled: cappedIds.length > 0,
    staleTime: 15_000,
  });
}

export function useLeadTasks(leadId: string | null) {
  return useQuery({
    queryKey: leadKeys.tasks(leadId ?? ""),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("lead_tasks")
        .select("*")
        .eq("lead_id", leadId!)
        .neq("status", "cancelled")
        .order("required_day_offset", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!leadId,
  });
}

export function useLeadAudit(leadId: string | null) {
  return useQuery({
    queryKey: leadKeys.audit(leadId ?? ""),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_events")
        .select("id, action, metadata, created_at, user_id")
        .eq("lead_id", leadId!)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!leadId,
  });
}

export function useUpdateLeadStatus() {
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();

  const listKey = leadKeys.list({ isAdmin, userId: user?.id });

  return useMutation({
    mutationFn: async ({ leadId, status, extra }: { leadId: string; status: string; extra?: Record<string, any> }) => {
      // Block em_atendimento without FIRST_MESSAGE_SENT done
      if (status === "em_atendimento") {
        const { data: firstMsg } = await supabase
          .from("lead_tasks")
          .select("id")
          .eq("lead_id", leadId)
          .eq("task_type", "FIRST_MESSAGE_SENT")
          .eq("status", "done")
          .limit(1);
        if (!firstMsg || firstMsg.length === 0) {
          throw new Error("Registre a 1ª Mensagem Enviada antes de mover para Em Atendimento.");
        }
      }

      const { error } = await supabase
        .from("leads")
        .update({ status, ...extra, updated_at: new Date().toISOString() })
        .eq("id", leadId);
      if (error) throw error;
      // Sync status change to Imoview (non-blocking)
      syncLeadToImoview(leadId, "update_status");
      // Ao entrar em "Em Atendimento", criar atendimento no Imoview
      if (status === "em_atendimento") {
        syncLeadToImoview(leadId, "incluir_atendimento");
      }

      // Auto-send Meta CAPI conversion event (non-blocking)
      const capiEventMap: Record<string, string> = {
        em_atendimento: "Lead",
        qualificado: "CompleteRegistration",
      };
      const metaEvent = capiEventMap[status];
      if (metaEvent) {
        // Fetch lead data for CAPI payload
        supabase
          .from("leads")
          .select("email, phone, name")
          .eq("id", leadId)
          .single()
          .then(({ data: leadData }) => {
            if (leadData) {
              supabase.functions.invoke("meta-send-conversion", {
                body: {
                  event_name: metaEvent,
                  lead_id: leadId,
                  email: leadData.email,
                  phone: leadData.phone,
                  name: leadData.name,
                },
              }).then(({ error: fnErr }) => {
                if (fnErr) console.warn("[CAPI] Erro ao enviar conversão:", fnErr.message);
                else console.log("[CAPI] Evento enviado:", metaEvent, leadId);
              });
            }
          });
      }
    },
    onMutate: async ({ leadId, status }) => {
      await queryClient.cancelQueries({ queryKey: leadKeys.all });
      const previousLeads = queryClient.getQueryData<DbLead[]>(listKey);
      queryClient.setQueryData<DbLead[]>(listKey, (old) =>
        old?.map((l) => (l.id === leadId ? { ...l, status } : l))
      );
      return { previousLeads, listKey };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousLeads) {
        queryClient.setQueryData(context.listKey, context.previousLeads);
      }
      toast.error("Erro ao atualizar status do lead");
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: leadKeys.all });
    },
  });
}

export function useTransferLead() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ leadId, agentId, agentName }: { leadId: string; agentId: string; agentName: string }) => {
      const { data, error } = await supabase.rpc("transfer_lead", {
        p_lead_id: leadId,
        p_to_user_id: agentId,
        p_by_user_id: user!.id,
        p_to_name: agentName,
      });
      if (error) throw error;
      const result = data as any;
      if (result && !result.success) {
        throw new Error(result.error || "Falha na transferência");
      }
      // Sync new agent to Imoview (non-blocking)
      syncLeadToImoview(leadId, "update_agent", { new_agent_id: agentId });
    },
    onSuccess: () => {
      toast.success(`Lead transferido com sucesso!`);
      queryClient.invalidateQueries({ queryKey: leadKeys.all });
    },
    onError: (err: any) => {
      toast.error("Erro ao transferir: " + err.message);
    },
  });
}
