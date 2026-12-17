import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Compass, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface CampaignItem {
  name: string;
  total: number;
  converted: number;
  rate: number;
}

interface SubCategory {
  key: string;
  label: string;
  total: number;
  converted: number;
  rate: number;
  campaigns: CampaignItem[];
}

interface OriginGroup {
  key: string;
  label: string;
  total: number;
  converted: number;
  rate: number;
  colorClass: string;
  children: SubCategory[];
}

const PLATFORM_COLORS: Record<string, string> = {
  meta_ads: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  google_ads: "bg-red-500/10 text-red-600 dark:text-red-400",
  whatsapp: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  whatsapp_organic: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  whatsapp_paid: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  landing_page: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  website_form: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  manual: "bg-muted text-muted-foreground",
};

const RANK_COLORS = [
  "bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300",
  "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
];

function calcRate(converted: number, total: number) {
  return total > 0 ? Math.round((converted / total) * 100) : 0;
}

function classifyLead(lead: { source: string; source_channel: string | null; campaign: string | null }) {
  const { source, source_channel, campaign } = lead;
  const srcLower = source.toLowerCase();

  // Explicit meta/google sources
  if (source === "meta_ads" || source_channel === "meta_ads") return { group: "meta_ads", sub: null };
  if (source === "google_ads" || source_channel === "google_ads" || srcLower.includes("google.com")) return { group: "google_ads", sub: null };

  // WhatsApp → paid only if has actual campaign name
  if (source === "whatsapp") {
    if (campaign) return { group: "whatsapp", sub: "whatsapp_paid" };
    return { group: "whatsapp", sub: "whatsapp_organic" };
  }

  return { group: source, sub: null };
}

const GROUP_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  meta_ads: "Meta Ads",
  google_ads: "Google Ads",
  landing_page: "Landing Page",
  website_form: "Website Form",
  manual: "Manual",
};

const SUB_LABELS: Record<string, string> = {
  whatsapp_organic: "Orgânico",
  whatsapp_paid: "Pago (Tráfego)",
};

export function OriginBreakdown() {
  const [loading, setLoading] = useState(true);
  const [origins, setOrigins] = useState<OriginGroup[]>([]);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [expandedSubs, setExpandedSubs] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("leads")
        .select("source, source_channel, campaign, ad_set, status");

      if (!data) return;

      // Build nested structure: group → sub → campaigns
      const groupMap: Record<string, {
        total: number; converted: number;
        subs: Record<string, {
          total: number; converted: number;
          campaigns: Record<string, { total: number; converted: number }>;
        }>;
        campaigns: Record<string, { total: number; converted: number }>;
      }> = {};

      for (const lead of data) {
        const { group, sub } = classifyLead(lead);
        const isConverted = lead.status === "qualificado" || lead.status === "ganho";
        const campaignName = lead.campaign || lead.ad_set || "(sem campanha)";

        if (!groupMap[group]) {
          groupMap[group] = { total: 0, converted: 0, subs: {}, campaigns: {} };
        }
        groupMap[group].total++;
        if (isConverted) groupMap[group].converted++;

        if (sub) {
          // Has sub-categories (WhatsApp)
          if (!groupMap[group].subs[sub]) {
            groupMap[group].subs[sub] = { total: 0, converted: 0, campaigns: {} };
          }
          groupMap[group].subs[sub].total++;
          if (isConverted) groupMap[group].subs[sub].converted++;

          if (!groupMap[group].subs[sub].campaigns[campaignName]) {
            groupMap[group].subs[sub].campaigns[campaignName] = { total: 0, converted: 0 };
          }
          groupMap[group].subs[sub].campaigns[campaignName].total++;
          if (isConverted) groupMap[group].subs[sub].campaigns[campaignName].converted++;
        } else {
          // No sub → campaigns directly under group
          if (!groupMap[group].campaigns[campaignName]) {
            groupMap[group].campaigns[campaignName] = { total: 0, converted: 0 };
          }
          groupMap[group].campaigns[campaignName].total++;
          if (isConverted) groupMap[group].campaigns[campaignName].converted++;
        }
      }

      const result: OriginGroup[] = Object.entries(groupMap)
        .map(([key, g]) => {
          const hasSubs = Object.keys(g.subs).length > 0;
          const children: SubCategory[] = hasSubs
            ? Object.entries(g.subs).map(([sk, s]) => ({
                key: sk,
                label: SUB_LABELS[sk] || sk,
                total: s.total,
                converted: s.converted,
                rate: calcRate(s.converted, s.total),
                campaigns: Object.entries(s.campaigns)
                  .map(([n, c]) => ({ name: n, total: c.total, converted: c.converted, rate: calcRate(c.converted, c.total) }))
                  .sort((a, b) => b.total - a.total),
              })).sort((a, b) => b.total - a.total)
            : [];

          // For groups without subs but with campaigns, store campaigns as a single "sub"
          if (!hasSubs && Object.keys(g.campaigns).length > 0) {
            const campList = Object.entries(g.campaigns)
              .map(([n, c]) => ({ name: n, total: c.total, converted: c.converted, rate: calcRate(c.converted, c.total) }))
              .sort((a, b) => b.total - a.total);
            const hasMeaningfulCampaigns = campList.length > 1 || (campList.length === 1 && campList[0].name !== "(sem campanha)");
            if (hasMeaningfulCampaigns) {
              children.push({
                key: `${key}_campaigns`,
                label: "Campanhas",
                total: g.total,
                converted: g.converted,
                rate: calcRate(g.converted, g.total),
                campaigns: campList,
              });
            }
          }

          return {
            key,
            label: GROUP_LABELS[key] || key,
            total: g.total,
            converted: g.converted,
            rate: calcRate(g.converted, g.total),
            colorClass: PLATFORM_COLORS[key] || "bg-muted text-muted-foreground",
            children,
          };
        })
        .sort((a, b) => b.total - a.total);

      setOrigins(result);
    } finally {
      setLoading(false);
    }
  }

  function toggle(set: Set<string>, key: string) {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  }

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-32">
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold flex items-center gap-2">
          <div className="rounded-md bg-primary/10 p-1.5">
            <Compass className="h-4 w-4 text-primary" />
          </div>
          Melhores Origens
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {origins.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-4">Nenhum dado de origem</p>
        ) : (
          <div className="space-y-1">
            {origins.map((g, idx) => {
              const isGroupOpen = expandedGroups.has(g.key);
              const hasChildren = g.children.length > 0;

              return (
                <div key={g.key}>
                  {/* Group row */}
                  <button
                    onClick={() => hasChildren && setExpandedGroups(prev => toggle(prev, g.key))}
                    className={cn(
                      "w-full flex items-center gap-2 text-sm py-2 px-2 rounded-lg transition-colors",
                      hasChildren ? "hover:bg-muted/50 cursor-pointer" : "cursor-default"
                    )}
                  >
                    <span className={cn(
                      "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0",
                      RANK_COLORS[idx] || "bg-muted text-muted-foreground"
                    )}>
                      {idx + 1}
                    </span>

                    {hasChildren ? (
                      isGroupOpen ? <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" /> :
                      <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    ) : <span className="w-3.5 shrink-0" />}

                    <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0", g.colorClass)}>
                      {g.label}
                    </span>

                    <span className="flex-1" />
                    <span className="text-xs font-semibold text-primary shrink-0">{g.total}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-success/10 text-success font-medium shrink-0">
                      {g.rate}% conv.
                    </span>
                  </button>

                  {/* Children (sub-categories or direct campaigns) */}
                  {isGroupOpen && (
                    <div className="ml-8 mb-1 border-l-2 border-muted pl-3 space-y-0.5">
                      {g.children.map((sub) => {
                        // If it's a "campaigns" pseudo-sub, show campaigns directly
                        if (sub.key.endsWith("_campaigns")) {
                          return sub.campaigns.map((c) => (
                            <div key={c.name} className="flex items-center gap-2 text-xs py-1 px-2">
                              <span className="truncate flex-1 text-muted-foreground">{c.name}</span>
                              <span className="text-xs font-semibold text-foreground shrink-0">{c.total}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-success/10 text-success font-medium shrink-0">
                                {c.rate}% conv.
                              </span>
                            </div>
                          ));
                        }

                        const isSubOpen = expandedSubs.has(sub.key);
                        const subHasCampaigns = sub.campaigns.length > 1 || (sub.campaigns.length === 1 && sub.campaigns[0].name !== "(sem campanha)");
                        const subColor = PLATFORM_COLORS[sub.key] || "bg-muted text-muted-foreground";

                        return (
                          <div key={sub.key}>
                            <button
                              onClick={() => subHasCampaigns && setExpandedSubs(prev => toggle(prev, sub.key))}
                              className={cn(
                                "w-full flex items-center gap-2 text-xs py-1.5 px-2 rounded-md transition-colors",
                                subHasCampaigns ? "hover:bg-muted/50 cursor-pointer" : "cursor-default"
                              )}
                            >
                              {subHasCampaigns ? (
                                isSubOpen ? <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" /> :
                                <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                              ) : <span className="w-3 shrink-0" />}

                              <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-medium shrink-0", subColor)}>
                                {sub.label}
                              </span>

                              <span className="flex-1" />
                              <span className="text-xs font-semibold text-foreground shrink-0">{sub.total}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-success/10 text-success font-medium shrink-0">
                                {sub.rate}% conv.
                              </span>
                            </button>

                            {/* Campaign codes */}
                            {isSubOpen && (
                              <div className="ml-6 mb-1 border-l-2 border-muted pl-3 space-y-0.5">
                                {sub.campaigns.map((c) => (
                                  <div key={c.name} className="flex items-center gap-2 text-xs py-1">
                                    <span className="truncate flex-1 text-muted-foreground">{c.name}</span>
                                    <span className="text-xs font-semibold text-foreground shrink-0">{c.total}</span>
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-success/10 text-success font-medium shrink-0">
                                      {c.rate}% conv.
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
