import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { KPICard } from "@/components/dashboard/KPICard";
import { SalesFunnel } from "@/components/dashboard/SalesFunnel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, PieChart, Pie, Cell,
} from "recharts";
import {
  DollarSign, TrendingUp, Banknote, BarChart3, Loader2,
  Filter, RefreshCw, Trophy,
} from "lucide-react";
import { DateRangeFilter, type DateRangePreset } from "@/components/metrics/DateRangeFilter";
import { subDays, format } from "date-fns";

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

const formatCurrency = (val: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val);

interface AgentSale {
  name: string;
  count: number;
  volume: number;
  commission: number;
}

export function SalesMetrics() {
  const [days, setDays] = useState<DateRangePreset>("30");
  const [customRange, setCustomRange] = useState<{ from: Date; to: Date }>({ from: subDays(new Date(), 30), to: new Date() });
  const [loading, setLoading] = useState(true);
  const [kpis, setKpis] = useState({
    totalVolume: 0,
    salesCount: 0,
    avgTicket: 0,
    totalCommission: 0,
  });
  const [dailyData, setDailyData] = useState<{ day: string; volume: number; count: number }[]>([]);
  const [agentStats, setAgentStats] = useState<AgentSale[]>([]);
  const [topProperties, setTopProperties] = useState<{ name: string; value: number }[]>([]);

  // Compute dateFrom/dateTo based on preset or custom range
  const { dateFrom, dateTo } = (() => {
    if (days === "custom") {
      const from = new Date(customRange.from);
      from.setHours(0, 0, 0, 0);
      const to = new Date(customRange.to);
      to.setHours(23, 59, 59, 999);
      return { dateFrom: from.toISOString(), dateTo: to.toISOString() };
    }
    return { dateFrom: subDays(new Date(), Number(days)).toISOString(), dateTo: new Date().toISOString() };
  })();

  useEffect(() => { fetchAll(); }, [days, customRange]);

  async function fetchAll() {
    setLoading(true);
    try {
      const since = dateFrom;

      let salesQ = supabase
          .from("sales")
          .select("id, sale_value, commission_pct, agent_split_pct, agency_split_pct, primary_agent_id, secondary_agent_id, property_code, sale_date, created_at")
          .gte("created_at", since);
      if (dateTo) salesQ = salesQ.lte("created_at", dateTo);

      const [salesRes, profilesRes] = await Promise.all([
        salesQ,
        supabase.from("profiles").select("id, name"),
      ]);

      const sales = salesRes.data ?? [];
      const profiles = profilesRes.data ?? [];
      const profileMap = new Map(profiles.map((p) => [p.id, p.name]));

      // KPIs
      const totalVolume = sales.reduce((acc, s) => acc + Number(s.sale_value), 0);
      const salesCount = sales.length;
      const avgTicket = salesCount > 0 ? totalVolume / salesCount : 0;
      const totalCommission = sales.reduce(
        (acc, s) => acc + (Number(s.sale_value) * Number(s.commission_pct) / 100),
        0
      );
      setKpis({ totalVolume, salesCount, avgTicket, totalCommission });

      // Daily chart
      const dailyMap: Record<string, { volume: number; count: number }> = {};
      for (let i = Number(days) - 1; i >= 0; i--) {
        const d = format(subDays(new Date(), i), "dd/MM");
        dailyMap[d] = { volume: 0, count: 0 };
      }
      sales.forEach((s) => {
        const d = format(new Date(s.created_at), "dd/MM");
        if (dailyMap[d]) {
          dailyMap[d].volume += Number(s.sale_value);
          dailyMap[d].count++;
        }
      });
      setDailyData(Object.entries(dailyMap).map(([day, v]) => ({ day, ...v })));

      // Agent ranking
      const agentMap: Record<string, AgentSale> = {};
      sales.forEach((s) => {
        const agentId = s.primary_agent_id;
        if (!agentMap[agentId]) {
          agentMap[agentId] = {
            name: profileMap.get(agentId) ?? "Desconhecido",
            count: 0,
            volume: 0,
            commission: 0,
          };
        }
        agentMap[agentId].count++;
        agentMap[agentId].volume += Number(s.sale_value);
        agentMap[agentId].commission +=
          (Number(s.sale_value) * Number(s.commission_pct) / 100) *
          (Number(s.agent_split_pct) / 100);
      });
      setAgentStats(Object.values(agentMap).sort((a, b) => b.volume - a.volume));

      // Top properties
      const propMap: Record<string, number> = {};
      sales.forEach((s) => {
        if (s.property_code) {
          propMap[s.property_code] = (propMap[s.property_code] ?? 0) + 1;
        }
      });
      setTopProperties(
        Object.entries(propMap)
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
        <DateRangeFilter value={days} onChange={setDays} customRange={customRange} onCustomRangeChange={setCustomRange} />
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
            <KPICard title="Volume de Vendas" value={formatCurrency(kpis.totalVolume)} icon={DollarSign} variant="success" />
            <KPICard title="Nº de Vendas" value={kpis.salesCount} icon={TrendingUp} variant="primary" />
            <KPICard title="Ticket Médio" value={formatCurrency(kpis.avgTicket)} icon={BarChart3} variant="primary" />
            <KPICard title="Comissão Total" value={formatCurrency(kpis.totalCommission)} icon={Banknote} variant="warning" />
          </div>

          {/* Funnel + Charts */}
          <div className="grid gap-6 lg:grid-cols-2 mb-8">
            {/* Sales Funnel */}
            <Card className="border-2">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <div className="rounded-md bg-primary/10 p-1.5">
                    <Filter className="h-4 w-4 text-primary" />
                  </div>
                  Funil de Vendas
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <SalesFunnel dateFrom={dateFrom} dateTo={dateTo} />
              </CardContent>
            </Card>

            {/* Daily volume */}
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-1">Volume de Vendas por Dia</h3>
              <p className="text-xs text-muted-foreground mb-4">Valor total vendido e quantidade por dia</p>
              {dailyData.every((d) => d.count === 0) ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhuma venda no período.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailyData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                      <XAxis dataKey="day" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
                      <YAxis
                        tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                        tickFormatter={(v) => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)}
                      />
                      <Tooltip
                        contentStyle={tooltipStyle}
                        formatter={(v: number, name: string) => [
                          name === "volume" ? formatCurrency(v) : v,
                          name === "volume" ? "Volume" : "Vendas",
                        ]}
                      />
                      <Legend />
                      <Bar dataKey="volume" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} name="Volume" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

          {/* Charts row 2 */}
          <div className="grid gap-6 lg:grid-cols-2 mb-8">
            <div className="rounded-xl border bg-card p-6">
              <h3 className="font-semibold mb-1">Imóveis Mais Vendidos</h3>
              <p className="text-xs text-muted-foreground mb-4">Distribuição de vendas por imóvel</p>
              {topProperties.length === 0 ? (
                <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">Nenhum imóvel vendido no período.</div>
              ) : (
                <div className="h-[260px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={topProperties}
                        cx="50%"
                        cy="50%"
                        innerRadius={50}
                        outerRadius={90}
                        paddingAngle={3}
                        dataKey="value"
                        nameKey="name"
                        label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                      >
                        {topProperties.map((_, i) => (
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

          {/* Agent ranking table */}
          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="p-4 border-b bg-muted/30">
              <h3 className="font-semibold flex items-center gap-2">
                <Trophy className="h-4 w-4 text-primary" />
                Ranking de Vendas por Corretor
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Performance individual de vendas no período
              </p>
            </div>
            {agentStats.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground text-sm">
                Nenhuma venda registrada no período.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/20">
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">#</th>
                      <th className="text-left px-4 py-3 font-medium text-muted-foreground">Corretor</th>
                      <th className="text-center px-4 py-3 font-medium text-muted-foreground">Vendas</th>
                      <th className="text-right px-4 py-3 font-medium text-muted-foreground">Volume</th>
                      <th className="text-right px-4 py-3 font-medium text-muted-foreground">Ticket Médio</th>
                      <th className="text-right px-4 py-3 font-medium text-muted-foreground">Comissão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {agentStats.map((agent, i) => {
                      const avg = agent.count > 0 ? agent.volume / agent.count : 0;
                      return (
                        <tr key={agent.name + i} className="hover:bg-muted/30 transition-colors">
                          <td className="px-4 py-3 font-bold text-muted-foreground">{i + 1}</td>
                          <td className="px-4 py-3 font-medium">{agent.name}</td>
                          <td className="px-4 py-3 text-center">
                            <Badge variant="outline" className="text-xs">{agent.count}</Badge>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold">{formatCurrency(agent.volume)}</td>
                          <td className="px-4 py-3 text-right text-muted-foreground">{formatCurrency(avg)}</td>
                          <td className="px-4 py-3 text-right">
                            <span className="text-success font-medium">{formatCurrency(agent.commission)}</span>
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
