import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

/**
 * Listens for SLA_TIMEOUT audit events targeting the current user
 * and shows a prominent toast alert when a lead is redistributed.
 */
export function useSlaTimeoutAlert(userId: string | null) {
  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`sla-timeout-alert-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "audit_events",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          const evt = payload.new as any;
          if (evt.action !== "SLA_TIMEOUT") return;

          const leadName = evt.metadata?.lead_name ?? "Lead";

          toast.error(`⚠️ ${leadName} foi redistribuído por inatividade!`, {
            description: "Você não entrou em contato dentro do SLA de 10 minutos.",
            duration: 15000,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);
}
