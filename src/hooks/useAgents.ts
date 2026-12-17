import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export interface AgentProfile {
  id: string;
  name: string;
  email: string | null;
  department: string;
}

export function useAgents() {
  return useQuery({
    queryKey: ["agents"],
    queryFn: async () => {
      const { data: roles, error: rolesError } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "corretor");
      if (rolesError) throw new Error(`Erro ao buscar roles: ${rolesError.message}`);
      if (!roles || roles.length === 0) return [];
      const ids = roles.map((r) => r.user_id);
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, name, email, department")
        .in("id", ids)
        .order("name");
      if (profilesError) throw new Error(`Erro ao buscar perfis: ${profilesError.message}`);
      return (profiles ?? []) as AgentProfile[];
    },
    staleTime: 60_000,
  });
}
