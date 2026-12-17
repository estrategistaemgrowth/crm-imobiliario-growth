import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Repeat, Users, CheckCircle } from "lucide-react";
import { cn } from "@/lib/utils";

interface RotatedLead {
  lead_id: string;
  lead_name: string;
  rotations: number;
}

interface BrokerLeadCount {
  user_id: string;
  name: string;
  count: number;
}

interface BrokerTaskCount {
  user_id: string;
  name: string;
  done: number;
}

interface AdminInsightsCardsProps {
  dateFrom?: string;
  dateTo?: string;
}

export function AdminInsightsCards({ dateFrom, dateTo }: AdminInsightsCardsProps) {
  const [rotatedLeads, setRotatedLeads] = useState<RotatedLead[]>([]);
  const [topBrokerLeads, setTopBrokerLeads] = useState<BrokerLeadCount[]>([]);
  const [topBrokerTasks, setTopBrokerTasks] = useState<BrokerTaskCount[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchAll();
  }, [dateFrom, dateTo]);

  async function fetchAll() {
    setLoading(true);
    try {
      let assignmentsQuery = supabase.from("lead_assignments").select("lead_id, user_id, assigned_at");
      let leadsQuery = supabase.from("leads").select("id, name, assigned_to, created_at");
      let tasksQuery = supabase.from("lead_tasks").select("user_id, created_at").eq("status", "done");

      if (dateFrom) {
        assignmentsQuery = assignmentsQuery.gte("assigned_at", dateFrom);
        leadsQuery = leadsQuery.gte("created_at", dateFrom);
        tasksQuery = tasksQuery.gte("created_at", dateFrom);
      }
      if (dateTo) {
        assignmentsQuery = assignmentsQuery.lte("assigned_at", dateTo);
        leadsQuery = leadsQuery.lte("created_at", dateTo);
        tasksQuery = tasksQuery.lte("created_at", dateTo);
      }

      const [assignmentsRes, leadsRes, tasksRes, profilesRes] = await Promise.all([
        assignmentsQuery,
        leadsQuery,
        tasksQuery,
        supabase.from("profiles").select("id, name, receives_leads"),
      ]);

      const profiles = profilesRes.data ?? [];
      const profileMap: Record<string, string> = {};
      const hiddenIds = new Set<string>();
      profiles.forEach((p: any) => {
        profileMap[p.id] = p.name;
        if (p.receives_leads === false) hiddenIds.add(p.id);
      });

      // 1. Leads that rotated (multiple assignments)
      const assignments = assignmentsRes.data ?? [];
      const leadAssignCount: Record<string, number> = {};
      assignments.forEach((a) => {
        leadAssignCount[a.lead_id] = (leadAssignCount[a.lead_id] ?? 0) + 1;
      });

      const leads = leadsRes.data ?? [];
      const leadNameMap: Record<string, string> = {};
      leads.forEach((l) => { leadNameMap[l.id] = l.name; });

      const rotated = Object.entries(leadAssignCount)
        .filter(([, count]) => count > 1)
        .map(([lead_id, rotations]) => ({
          lead_id,
          lead_name: leadNameMap[lead_id] ?? "Lead",
          rotations,
        }))
        .sort((a, b) => b.rotations - a.rotations)
        .slice(0, 5);

      setRotatedLeads(rotated);

      // 2. Brokers with most leads
      const brokerLeadCount: Record<string, number> = {};
      leads.forEach((l) => {
        if (l.assigned_to && !hiddenIds.has(l.assigned_to)) {
          brokerLeadCount[l.assigned_to] = (brokerLeadCount[l.assigned_to] ?? 0) + 1;
        }
      });

      const topLeads = Object.entries(brokerLeadCount)
        .map(([user_id, count]) => ({ user_id, name: profileMap[user_id] ?? "Corretor", count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5);

      setTopBrokerLeads(topLeads);

      // 3. Brokers with most completed tasks
      const tasks = tasksRes.data ?? [];
      const brokerTaskCount: Record<string, number> = {};
      tasks.forEach((t) => {
        if (!hiddenIds.has(t.user_id)) {
          brokerTaskCount[t.user_id] = (brokerTaskCount[t.user_id] ?? 0) + 1;
        }
      });

      const topTasks = Object.entries(brokerTaskCount)
        .map(([user_id, done]) => ({ user_id, name: profileMap[user_id] ?? "Corretor", done }))
        .sort((a, b) => b.done - a.done)
        .slice(0, 5);

      setTopBrokerTasks(topTasks);
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-32">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {/* Leads que rodaram */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <div className="rounded-md bg-warning/10 p-1.5">
              <Repeat className="h-4 w-4 text-warning" />
            </div>
            Leads Redistribuídos
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {rotatedLeads.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">Nenhum lead redistribuído</p>
          ) : (
            <div className="space-y-2">
              {rotatedLeads.map((l) => (
                <div key={l.lead_id} className="flex items-center justify-between text-sm">
                  <span className="truncate flex-1 mr-2">{l.lead_name}</span>
                  <span className="shrink-0 text-xs font-semibold px-2 py-0.5 rounded-full bg-warning/10 text-warning">
                    {l.rotations}x
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Corretores com mais leads */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <div className="rounded-md bg-primary/10 p-1.5">
              <Users className="h-4 w-4 text-primary" />
            </div>
            Corretores com Mais Leads
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {topBrokerLeads.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">Nenhum dado</p>
          ) : (
            <div className="space-y-2">
              {topBrokerLeads.map((b, idx) => (
                <div key={b.user_id} className="flex items-center gap-2 text-sm">
                  <span className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0",
                    idx === 0 ? "bg-yellow-100 text-yellow-700" :
                    idx === 1 ? "bg-slate-100 text-slate-600" :
                    idx === 2 ? "bg-amber-100 text-amber-700" :
                    "bg-muted text-muted-foreground"
                  )}>
                    {idx + 1}
                  </span>
                  <span className="truncate flex-1">{b.name}</span>
                  <span className="shrink-0 font-semibold text-primary">{b.count}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Corretores com mais tarefas concluídas */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold flex items-center gap-2">
            <div className="rounded-md bg-success/10 p-1.5">
              <CheckCircle className="h-4 w-4 text-success" />
            </div>
            Mais Tarefas Concluídas
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-0">
          {topBrokerTasks.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-4">Nenhum dado</p>
          ) : (
            <div className="space-y-2">
              {topBrokerTasks.map((b, idx) => (
                <div key={b.user_id} className="flex items-center gap-2 text-sm">
                  <span className={cn(
                    "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0",
                    idx === 0 ? "bg-yellow-100 text-yellow-700" :
                    idx === 1 ? "bg-slate-100 text-slate-600" :
                    idx === 2 ? "bg-amber-100 text-amber-700" :
                    "bg-muted text-muted-foreground"
                  )}>
                    {idx + 1}
                  </span>
                  <span className="truncate flex-1">{b.name}</span>
                  <span className="shrink-0 font-semibold text-success">{b.done}</span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
