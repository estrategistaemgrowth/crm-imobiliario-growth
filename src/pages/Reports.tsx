import { useState, useEffect, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Download, Loader2, Filter } from "lucide-react";
import { format } from "date-fns";
import { ExportColumnSelector, ALL_COLUMNS } from "@/components/reports/ExportColumnSelector";
import * as XLSX from "xlsx";

interface LeadRow {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  campaign: string | null;
  ad_set: string | null;
  status: string;
  created_at: string;
  first_contact_at: string | null;
  qualified_at: string | null;
  property_code: string | null;
  lead_category: string | null;
  source_channel: string | null;
  region: string | null;
  price_range: string | null;
  objection: string | null;
  cpl: number | null;
  lead_tags: string[] | null;
  notes: string | null;
  first_message: string | null;
  corretor_name: string | null;
  assigned_to: string | null;
}

const SOURCE_LABELS: Record<string, string> = {
  whatsapp: "WhatsApp",
  meta_ads: "Meta Ads",
  website_form: "Site",
  landing_page: "Landing Page",
  manual: "Manual",
  imoview: "Imoview",
  meta_leadgen: "Meta Lead Gen",
  catalogo_site: "Catálogo Pulse",
};

const STATUS_LABELS: Record<string, string> = {
  novo: "Novo",
  em_atendimento: "Em Atendimento",
  qualificado: "Qualificado",
  perdido: "Perdido",
};

const STATUS_COLORS: Record<string, string> = {
  novo: "bg-blue-100 text-blue-700",
  em_atendimento: "bg-emerald-100 text-emerald-700",
  qualificado: "bg-violet-100 text-violet-700",
  perdido: "bg-red-100 text-red-700",
};

function formatCell(key: string, row: LeadRow): string {
  const val = (row as any)[key];
  if (val == null) return "";
  if (key === "source") return SOURCE_LABELS[val] || val;
  if (key === "status") return STATUS_LABELS[val] || val;
  if (key === "corretor_name") return val || "Pool";
  if (key === "lead_tags") return Array.isArray(val) ? val.join(", ") : "";
  if (key === "cpl") return val != null ? Number(val).toFixed(2) : "";
  if (["created_at", "first_contact_at", "qualified_at"].includes(key) && val) {
    return format(new Date(val), "dd/MM/yyyy HH:mm");
  }
  return String(val);
}

export default function Reports() {
  const [leads, setLeads] = useState<LeadRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [corretorFilter, setCorretorFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [searchText, setSearchText] = useState("");
  const [exporting, setExporting] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);

  useEffect(() => { fetchLeads(); }, []);

  async function fetchLeads() {
    setLoading(true);
    const { data, error } = await supabase
      .from("leads")
      .select("id, name, phone, email, source, campaign, ad_set, status, created_at, first_contact_at, qualified_at, property_code, lead_category, source_channel, region, price_range, objection, cpl, lead_tags, notes, first_message, assigned_to")
      .order("created_at", { ascending: false })
      .limit(1000);

    if (error) { console.error("Error fetching leads:", error); setLoading(false); return; }

    const { data: profiles } = await supabase.from("profiles").select("id, name");
    const profileMap: Record<string, string> = {};
    (profiles ?? []).forEach((p: any) => { profileMap[p.id] = p.name; });

    setLeads((data ?? []).map((l: any) => ({
      ...l,
      corretor_name: l.assigned_to ? profileMap[l.assigned_to] ?? null : null,
    })));
    setLoading(false);
  }

  const corretores = useMemo(() => {
    const names = new Set<string>();
    leads.forEach(l => { if (l.corretor_name) names.add(l.corretor_name); });
    return Array.from(names).sort();
  }, [leads]);

  const sources = useMemo(() => {
    const s = new Set<string>();
    leads.forEach(l => s.add(l.source));
    return Array.from(s).sort();
  }, [leads]);

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return leads.filter(l => {
      if (corretorFilter !== "all" && l.corretor_name !== corretorFilter) return false;
      if (sourceFilter !== "all" && l.source !== sourceFilter) return false;
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (dateFrom && l.created_at < dateFrom) return false;
      if (dateTo && l.created_at > dateTo + "T23:59:59") return false;
      if (q) {
        const hay = [
          l.name, l.phone, l.email, l.campaign, l.ad_set, l.property_code,
          l.region, l.notes, l.first_message, l.lead_category, l.source_channel,
          ...(l.lead_tags ?? []),
        ].filter(Boolean).join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [leads, corretorFilter, sourceFilter, statusFilter, dateFrom, dateTo, searchText]);

  // Reset page when filters change
  useEffect(() => { setPage(1); }, [corretorFilter, sourceFilter, statusFilter, dateFrom, dateTo, searchText]);

  const summary = useMemo(() => {
    const byCorretor: Record<string, Record<string, number>> = {};
    const bySource: Record<string, Record<string, number>> = {};
    filtered.forEach(l => {
      const c = l.corretor_name || "Pool";
      const s = SOURCE_LABELS[l.source] || l.source;
      if (!byCorretor[c]) byCorretor[c] = {};
      byCorretor[c][l.status] = (byCorretor[c][l.status] ?? 0) + 1;
      byCorretor[c]._total = (byCorretor[c]._total ?? 0) + 1;
      if (!bySource[s]) bySource[s] = {};
      bySource[s][l.status] = (bySource[s][l.status] ?? 0) + 1;
      bySource[s]._total = (bySource[s]._total ?? 0) + 1;
    });
    return { byCorretor, bySource };
  }, [filtered]);

  async function handleExport(selectedKeys: string[], fmt: "csv" | "xlsx") {
    setExporting(true);
    try {
      const cols = ALL_COLUMNS.filter(c => selectedKeys.includes(c.key));
      const header = cols.map(c => c.label);
      const rows = filtered.map(l => cols.map(c => formatCell(c.key, l)));

      if (fmt === "csv") {
        const csv = [header, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
        const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
        downloadBlob(blob, `relatorio-leads-${format(new Date(), "yyyy-MM-dd")}.csv`);
      } else {
        const wb = XLSX.utils.book_new();
        // Leads sheet
        const ws = XLSX.utils.aoa_to_sheet([header, ...rows]);
        // Auto-width
        ws["!cols"] = header.map((h, i) => {
          const maxLen = Math.max(h.length, ...rows.map(r => (r[i] || "").length));
          return { wch: Math.min(maxLen + 2, 50) };
        });
        XLSX.utils.book_append_sheet(wb, ws, "Leads");

        // Summary by corretor
        const corrRows = Object.entries(summary.byCorretor)
          .sort(([, a], [, b]) => (b._total ?? 0) - (a._total ?? 0))
          .map(([name, counts]) => [name, counts._total ?? 0, counts.novo ?? 0, counts.em_atendimento ?? 0, counts.qualificado ?? 0, counts.perdido ?? 0]);
        const wsCorr = XLSX.utils.aoa_to_sheet([["Corretor", "Total", "Novo", "Em Atendimento", "Qualificado", "Perdido"], ...corrRows]);
        wsCorr["!cols"] = [{ wch: 25 }, { wch: 8 }, { wch: 8 }, { wch: 16 }, { wch: 12 }, { wch: 10 }];
        XLSX.utils.book_append_sheet(wb, wsCorr, "Por Corretor");

        // Summary by source
        const srcRows = Object.entries(summary.bySource)
          .sort(([, a], [, b]) => (b._total ?? 0) - (a._total ?? 0))
          .map(([name, counts]) => [name, counts._total ?? 0, counts.novo ?? 0, counts.em_atendimento ?? 0, counts.qualificado ?? 0, counts.perdido ?? 0]);
        const wsSrc = XLSX.utils.aoa_to_sheet([["Origem", "Total", "Novo", "Em Atendimento", "Qualificado", "Perdido"], ...srcRows]);
        wsSrc["!cols"] = [{ wch: 20 }, { wch: 8 }, { wch: 8 }, { wch: 16 }, { wch: 12 }, { wch: 10 }];
        XLSX.utils.book_append_sheet(wb, wsSrc, "Por Origem");

        const buf = XLSX.write(wb, { bookType: "xlsx", type: "array" });
        downloadBlob(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `relatorio-leads-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
      }
      setExportOpen(false);
    } finally {
      setExporting(false);
    }
  }

  function downloadBlob(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Relatório de Leads</h1>
            <p className="text-sm text-muted-foreground">{filtered.length} leads encontrados</p>
          </div>
          <Button onClick={() => setExportOpen(true)} className="gap-2">
            <Download className="h-4 w-4" /> Exportar
          </Button>
        </div>

        <ExportColumnSelector
          open={exportOpen}
          onOpenChange={setExportOpen}
          onExport={handleExport}
          exporting={exporting}
        />

        {/* Filters */}
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-2 mb-3 text-sm font-medium text-muted-foreground">
              <Filter className="h-4 w-4" /> Filtros
            </div>
            <div className="mb-3">
              <Input
                placeholder="Buscar por campanha, imóvel, nome, tag, telefone..."
                value={searchText}
                onChange={e => setSearchText(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <Select value={corretorFilter} onValueChange={setCorretorFilter}>
                <SelectTrigger><SelectValue placeholder="Corretor" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos Corretores</SelectItem>
                  {corretores.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={sourceFilter} onValueChange={setSourceFilter}>
                <SelectTrigger><SelectValue placeholder="Origem" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas Origens</SelectItem>
                  {sources.map(s => <SelectItem key={s} value={s}>{SOURCE_LABELS[s] || s}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger><SelectValue placeholder="Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos Status</SelectItem>
                  <SelectItem value="novo">Novo</SelectItem>
                  <SelectItem value="em_atendimento">Em Atendimento</SelectItem>
                  <SelectItem value="qualificado">Qualificado</SelectItem>
                  <SelectItem value="perdido">Perdido</SelectItem>
                </SelectContent>
              </Select>
              <Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} placeholder="De" />
              <Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} placeholder="Até" />
            </div>
          </CardContent>
        </Card>

        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">Por Corretor</CardTitle></CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {Object.entries(summary.byCorretor).sort(([, a], [, b]) => (b._total ?? 0) - (a._total ?? 0)).map(([name, counts]) => (
                  <div key={name} className="flex items-center justify-between text-sm py-1 border-b border-border/50 last:border-0">
                    <span className="truncate flex-1 mr-2">{name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="outline" className="text-[10px] px-1.5">{counts._total}</Badge>
                      {counts.novo ? <Badge className="bg-blue-100 text-blue-700 text-[10px] px-1.5 hover:bg-blue-100">{counts.novo} N</Badge> : null}
                      {counts.em_atendimento ? <Badge className="bg-emerald-100 text-emerald-700 text-[10px] px-1.5 hover:bg-emerald-100">{counts.em_atendimento} A</Badge> : null}
                      {counts.perdido ? <Badge className="bg-red-100 text-red-700 text-[10px] px-1.5 hover:bg-red-100">{counts.perdido} P</Badge> : null}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-3"><CardTitle className="text-sm font-semibold">Por Origem</CardTitle></CardHeader>
            <CardContent className="pt-0">
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {Object.entries(summary.bySource).sort(([, a], [, b]) => (b._total ?? 0) - (a._total ?? 0)).map(([name, counts]) => (
                  <div key={name} className="flex items-center justify-between text-sm py-1 border-b border-border/50 last:border-0">
                    <span className="truncate flex-1 mr-2">{name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge variant="outline" className="text-[10px] px-1.5">{counts._total}</Badge>
                      {counts.novo ? <Badge className="bg-blue-100 text-blue-700 text-[10px] px-1.5 hover:bg-blue-100">{counts.novo} N</Badge> : null}
                      {counts.em_atendimento ? <Badge className="bg-emerald-100 text-emerald-700 text-[10px] px-1.5 hover:bg-emerald-100">{counts.em_atendimento} A</Badge> : null}
                      {counts.perdido ? <Badge className="bg-red-100 text-red-700 text-[10px] px-1.5 hover:bg-red-100">{counts.perdido} P</Badge> : null}
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Table */}
        <Card>
          <CardContent className="pt-4 overflow-x-auto">
            {loading ? (
              <div className="flex items-center justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
            ) : (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Lead</TableHead>
                      <TableHead>Telefone</TableHead>
                      <TableHead>Origem</TableHead>
                      <TableHead>Campanha</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Corretor</TableHead>
                      <TableHead>Criado em</TableHead>
                      <TableHead>1º Contato</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.slice((page - 1) * perPage, page * perPage).map(l => (
                      <TableRow key={l.id}>
                        <TableCell className="font-medium">{l.name}</TableCell>
                        <TableCell className="text-xs">{l.phone}</TableCell>
                        <TableCell><Badge variant="outline" className="text-[10px]">{SOURCE_LABELS[l.source] || l.source}</Badge></TableCell>
                        <TableCell className="text-xs max-w-[150px] truncate">{l.campaign}</TableCell>
                        <TableCell><Badge className={`text-[10px] ${STATUS_COLORS[l.status] || ""}`}>{STATUS_LABELS[l.status] || l.status}</Badge></TableCell>
                        <TableCell className="text-xs">{l.corretor_name || "Pool"}</TableCell>
                        <TableCell className="text-xs">{format(new Date(l.created_at), "dd/MM HH:mm")}</TableCell>
                        <TableCell className="text-xs">{l.first_contact_at ? format(new Date(l.first_contact_at), "dd/MM HH:mm") : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>

                {/* Pagination */}
                {filtered.length > 0 && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mt-4 pt-3 border-t border-border/50">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>Exibir</span>
                      <Select value={String(perPage)} onValueChange={v => { setPerPage(Number(v)); setPage(1); }}>
                        <SelectTrigger className="w-[70px] h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="25">25</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                        </SelectContent>
                      </Select>
                      <span>por página</span>
                      <span className="ml-2">— {Math.min((page - 1) * perPage + 1, filtered.length)}–{Math.min(page * perPage, filtered.length)} de {filtered.length}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Anterior</Button>
                      {Array.from({ length: Math.min(Math.ceil(filtered.length / perPage), 7) }, (_, i) => {
                        const totalPages = Math.ceil(filtered.length / perPage);
                        let pageNum: number;
                        if (totalPages <= 7) {
                          pageNum = i + 1;
                        } else if (page <= 4) {
                          pageNum = i + 1;
                        } else if (page >= totalPages - 3) {
                          pageNum = totalPages - 6 + i;
                        } else {
                          pageNum = page - 3 + i;
                        }
                        return (
                          <Button key={pageNum} variant={page === pageNum ? "default" : "outline"} size="sm" className="w-8 h-8 p-0" onClick={() => setPage(pageNum)}>
                            {pageNum}
                          </Button>
                        );
                      })}
                      <Button variant="outline" size="sm" disabled={page >= Math.ceil(filtered.length / perPage)} onClick={() => setPage(p => p + 1)}>Próximo</Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
