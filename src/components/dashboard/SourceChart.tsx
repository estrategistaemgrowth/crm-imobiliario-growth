import { PieChart, Pie, Cell, ResponsiveContainer, Legend, Tooltip } from "recharts";

interface SourceChartProps {
  data: Record<string, number>;
}

const COLORS: Record<string, string> = {
  "Meta Ads": "hsl(217, 91%, 60%)",
  "Google Ads": "hsl(0, 84%, 60%)",
  "Landing Page": "hsl(270, 70%, 60%)",
  "Manual": "hsl(220, 10%, 60%)",
  "WhatsApp Orgânico": "hsl(145, 63%, 49%)",
  "Formulário Site": "hsl(38, 92%, 50%)",
};

function getColor(key: string, index: number) {
  if (COLORS[key]) return COLORS[key];
  // Color by keyword
  if (key.toLowerCase().includes('google')) return "hsl(0, 84%, 60%)";
  if (key.toLowerCase().includes('mavi') || key.toLowerCase().includes('meta')) return "hsl(217, 91%, 60%)";
  const fallbacks = [
    "hsl(38, 92%, 50%)",
    "hsl(199, 89%, 48%)",
    "hsl(316, 70%, 55%)",
    "hsl(145, 63%, 49%)",
    "hsl(270, 70%, 60%)",
    "hsl(30, 80%, 55%)",
  ];
  return fallbacks[index % fallbacks.length];
}

export function SourceChart({ data }: SourceChartProps) {
  const chartData = Object.entries(data).map(([key, value], i) => ({
    name: key,
    value,
    color: getColor(key, i),
  }));

  const total = chartData.reduce((acc, item) => acc + item.value, 0);

  return (
    <div className="rounded-xl border bg-card p-4 sm:p-6 flex flex-col overflow-hidden">
      <h3 className="font-semibold mb-2 text-sm sm:text-base">Leads por Origem</h3>
      <div className="h-[220px] sm:h-[260px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
            <Pie
              data={chartData}
              cx="50%"
              cy="45%"
              innerRadius={45}
              outerRadius={70}
              paddingAngle={4}
              dataKey="value"
            >
              {chartData.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip
              formatter={(value: number) => [
                `${value} leads (${Math.round((value / total) * 100)}%)`,
                "Quantidade",
              ]}
              contentStyle={{
                backgroundColor: "hsl(var(--card))",
                border: "1px solid hsl(var(--border))",
                borderRadius: "8px",
                fontSize: "13px",
              }}
            />
            <Legend
              layout="horizontal"
              verticalAlign="bottom"
              align="center"
              iconType="circle"
              iconSize={8}
              formatter={(value) => (
                <span className="text-[10px] sm:text-xs break-all">{
                  value.length > 25 ? value.slice(0, 25) + "…" : value
                }</span>
              )}
              wrapperStyle={{ fontSize: '10px', lineHeight: '1.4', paddingTop: '4px' }}
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 text-center">
        <p className="text-2xl sm:text-3xl font-bold">{total}</p>
        <p className="text-xs sm:text-sm text-muted-foreground">leads esta semana</p>
      </div>
    </div>
  );
}
