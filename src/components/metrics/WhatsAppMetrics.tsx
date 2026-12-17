import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { KPICard } from "@/components/dashboard/KPICard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, PieChart, Pie, Cell, Legend,
} from "recharts";
import {
  MessageCircle, Users, Loader2,
  RefreshCw, Phone, UserCheck, Timer,
} from "lucide-react";
import { DateRangeFilter, type DateRangePreset } from "@/components/metrics/DateRangeFilter";
import { subDays, format, differenceInMinutes } from "date-fns";

const tooltipStyle = {
  backgroundColor: "hsl(var(--card))",
  border: "1px solid hsl(var(--border))",
  borderRadius: "8px",
  color: "hsl(var(--foreground))",
  fontSize: "12px",
};

const COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--accent))",
  "hsl(var(--warning))",
  "hsl(var(--destructive))",
  "hsl(var(--success))",
  "hsl(var(--muted-foreground))",
];

interface AgentStat {
  id: string;
  name: string;
  leadsReceived: number;
  avgResponseMin: number | null;
  contacted: number;
  qualified: number;
}

export function WhatsAppMetrics() {
  const [days, setDays] = useState<DateRangePreset>("7");
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    totalWhatsappLeads: 0,
    avgResponseTime: 0,
    contactedPct: 0,
    totalMessages: 0,
  });
  const [dailyData, setDailyData] = useState<{ day: string; leads: number; messages: number }[]>([]);
  const [agentStats, setAgentStats] = useState<AgentStat[]>([]);
  const [tagDistribution, setTagDistribution] = useState<{ name: string; value: number }[]>([]);

  useEffect(() => { fetchAll(); }, [days]);

  async function fetchAll() {
    setLoading(true);
    try {
      const since = subDays(new Date(), Number(days)).toISOString();

      const [leadsRes, msgsRes, assignmentsRes, profilesRes, convsRes] = await Promise.all([
        supabase.from("leads").select("id, source, status, assigned_to, created_at, first_contact_at, source_channel, lead_tags").gte("created_at", since),
        supabase.from("whatsapp_messages").select("id, created_at, from_me, instance_name").gte("created_at", since),
        supabase.from("lead_assignments").select("lead_id, user_id, assigned_at").gte("assigned_at", since),
        supabase.from("profiles").select("id, name"),
        supabase.from("whatsapp_conversations").select("id, tags, created_at").gte("created_at", since),
      ]);

      const leads = leadsRes.data ?? [];
      const msgs = msgsRes.data ?? [];
      const assignments = assignmentsRes.data ?? [];
      const profiles = profilesRes.data ?? [];
      const convs = convsRes.data ?? [];

      // Filter WhatsApp-originated leads (source_channel = 'whatsapp' or source = 'whatsapp' or has whatsapp tags)
      const waLeads = leads.filter(
        (l) => l.source_channel === "whatsapp" || l.source === "whatsapp" || (l.lead_tags && l.lead_tags.length > 0)
      );

      // KPI: Total WhatsApp leads
      const totalWhatsappLeads = waLeads.length;

      // KPI: Average response time (from assignment to first_contact_at)
      const responseTimes: number[] = [];
      waLeads.forEach((l) => {
        if (l.first_contact_at && l.assigned_to) {
          const assignment = assignments.find((a) => a.lead_id === l.id && a.user_id === l.assigned_to);
          if (assignment) {
            const mins = differenceInMinutes(new Date(l.first_contact_at), new Date(assignment.assigned_at));
            if (mins >= 0 && mins < 1440) responseTimes.push(mins);
          }
        }
      });
      const avgResponseTime = responseTimes.length > 0
        ? Math.round(responseTimes.reduce((s, v) => s + v, 0) / responseTimes.length)
        : 0;

      // KPI: % contacted
      const contacted = waLeads.filter((l) => l.first_contact_at).length;
      const contactedPct = totalWhatsappLeads > 0 ? Math.round((contacted / totalWhatsappLeads) * 100) : 0;

      // KPI: Total messages
      const totalMessages = msgs.length;

      setKpis({ totalWhatsappLeads, avgResponseTime, contactedPct, totalMessages });

      // Daily chart
      const dailyMap: Record<string, { leads: number; messages: number }> = {};
      for (let i = Number(days) - 1; i >= 0; i--) {
        const d = format(subDays(new Date(), i), "dd/MM");
        dailyMap[d] = { leads: 0, messages: 0 };
      }
      waLeads.forEach((l) => {
        const d = format(new Date(l.created_at), "dd/MM");
        if (dailyMap[d]) dailyMap[d].leads++;
      });
      msgs.forEach((m) => {
        const d = format(new Date(m.created_at), "dd/MM");
        if (dailyMap[d]) dailyMap[d].messages++;
      });
      setDailyData(Object.entries(dailyMap).map(([day, v]) => ({ day, ...v })));

      // Agent distribution
      const profileMap = new Map(profiles.map((p) => [p.id, p.name]));
      const agentMap: Record<string, AgentStat> = {};

      waLeads.forEach((l) => {
        if (!l.assigned_to) return;
        if (!agentMap[l.assigned_to]) {
          agentMap[l.assigned_to] = {
            id: l.assigned_to,
            name: profileMap.get(l.assigned_to) ?? "Desconhecido",
            leadsReceived: 0,
            avgResponseMin: null,
            contacted: 0,
            qualified: 0,
          };
        }
        agentMap[l.assigned_to].leadsReceived++;
        if (l.first_contact_at) agentMap[l.assigned_to].contacted++;
        if (l.status === "qualificado") agentMap[l.assigned_to].qualified++;
      });

      // Calc avg response per agent
      Object.values(agentMap).forEach((agent) => {
        const agentLeads = waLeads.filter((l) => l.assigned_to === agent.id && l.first_contact_at);
        const times: number[] = [];
        agentLeads.forEach((l) => {
          const assignment = assignments.find((a) => a.lead_id === l.id && a.user_id === agent.id);
          if (assignment) {
            const mins = differenceInMinutes(new Date(l.first_contact_at!), new Date(assignment.assigned_at));
            if (mins >= 0 && mins < 1440) times.push(mins);
          }
        });
        agent.avgResponseMin = times.length > 0 ? Math.round(times.reduce((s, v) => s + v, 0) / times.length) : null;
      });

      setAgentStats(Object.values(agentMap).sort((a, b) => b.leadsReceived - a.leadsReceived));

      // Tag distribution from conversations
      const tagMap: Record<string, number> = {};
      convs.forEach((c) => {
        (c.tags ?? []).forEach((t: string) => {
          tagMap[t] = (tagMap[t] ?? 0) + 1;
        });
      });
      setTagDistribution(
        Object.entries(tagMap)
          .sort(([, a], [, b]) => b - a)
          .slice(0, 6)
          .map(([name, value]) => ({ name, value }))
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-end gap-2 mb-6">
        <DateRangeFilter value={days} onChange={setDays} />
        <Button variant="outline" size="sm" onClick={fetchAll} className="gap-1.5">
          <RefreshCw className="h-3.5 w-3.5" />Atualizar
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <>
          {/* KPIs */}
          <div className="grid gap-4 md:grid-cols-4 mb-8">
            <KPICard
              title="Leads via WhatsApp"
              value={kpis.totalWhatsappLeads}
              icon={MessageCircle}
              variant="primary"
            />
            <KPICard
              title="Tempo Médio de Resposta"
              value={kpis.avgResponseTime > 0 ? `${kpis.avgResponseTime} min` : "—"}
              icon={Timer}
              variant={kpis.avgResponseTime > 10 ? "warning" : "success"}
            />
            <KPICard
              title="Taxa de Contato"
              value={`${kpis.contactedPct}%`}
              icon={UserCheck}
              variant="success"
            />
            <KPICard
              title="Mensagens Totais"
              value={kpis.totalMessages}
              icon={Phone}
              variant="default"
            />
          </div>

          {/* Charts */}
          <div className="grid gap-6 lg:grid-cols-2 mb-8">
            {/* Daily volume */}
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-1">Volume Diário</h3>
              <p className="text-xs text-muted-foreground mb-4">Leads WhatsApp e mensagens por dia</p>
              {dailyData.every((d) => d.leads === 0 && d.messages === 0) ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhum dado no período.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <Tooltip contentStyle={tooltipStyle} />
                      <Legend />
                      <Bar dataKey="leads" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Leads" />
                      <Bar dataKey="messages" fill="hsl(var(--accent))" radius={[4, 4, 0, 0]} name="Mensagens" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Tag distribution */}
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-1">Tags das Conversas</h3>
              <p className="text-xs text-muted-foreground mb-4">Distribuição de tags automáticas aplicadas</p>
              {tagDistribution.length === 0 ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhuma tag registrada no período.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={tagDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={90}
                        paddingAngle={3}
                        dataKey="value"
                        nameKey="name"
                        label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      >
                        {tagDistribution.map((_, i) => (
                          <Cell key={i} fill={COLORS[i % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip contentStyle={tooltipStyle} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Agent ranking */}
          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="p-4 border-b bg-muted/30">
              <h3 className="font-semibold flex items-center gap-2">
                <Users className="h-4 w-4 text-primary" />
                Distribuição por Corretor
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Performance individual de atendimento WhatsApp
              </p>
            </div>
            {agentStats.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">
                Nenhum corretor com leads WhatsApp no período.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/20">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">#</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Corretor</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Leads</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Contatados</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Qualificados</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Tempo Resp.</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Taxa Contato</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {agentStats.map((agent, i) => {
                      const contactRate = agent.leadsReceived > 0
                        ? Math.round((agent.contacted / agent.leadsReceived) * 100)
                        : 0;
                      return (
                        <tr key={agent.id} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 font-bold text-muted-foreground">{i + 1}</td>
                          <td className="px-4 py-3 font-medium">{agent.name}</td>
                          <td className="px-4 py-3 text-center">{agent.leadsReceived}</td>
                          <td className="px-4 py-3 text-center">{agent.contacted}</td>
                          <td className="px-4 py-3 text-center">
                            <Badge variant="outline" className="text-xs">{agent.qualified}</Badge>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {agent.avgResponseMin !== null ? (
                              <span className={agent.avgResponseMin <= 10 ? "text-success" : "text-warning"}>
                                {agent.avgResponseMin} min
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex items-center justify-center gap-2">
                              <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-primary transition-all"
                                  style={{ width: `${contactRate}%` }}
                                />
                              </div>
                              <span className="text-xs font-medium">{contactRate}%</span>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
