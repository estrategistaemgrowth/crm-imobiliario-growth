import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { 
  DollarSign, 
  TrendingUp, 
  Users, 
  Plus, 
  Search,
  UserPlus,
  X,
  Pencil
} from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { sourceLabels } from "@/components/leads/LeadConstants";
import { useAuth } from "@/hooks/useAuth";
import { SaleDetailSheet } from "@/components/sales/SaleDetailSheet";

const SOURCE_OPTIONS = [
  { value: "meta_ads", label: "Meta Ads" },
  { value: "google_ads", label: "Google Ads" },
  { value: "landing_page", label: "Landing Page" },
  { value: "indicacao", label: "Indicação" },
  { value: "plantao", label: "Plantão" },
  { value: "manual", label: "Manual / Outros" },
];

export default function Sales() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSale, setEditingSale] = useState<any>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSale, setSelectedSale] = useState<any>(null);
  const queryClient = useQueryClient();
  const { user, isAdmin } = useAuth();

  // Lead selection state
  const [leadMode, setLeadMode] = useState<"search" | "new">("search");
  const [leadSearchTerm, setLeadSearchTerm] = useState("");
  const [selectedLead, setSelectedLead] = useState<{ id: string; name: string; source: string } | null>(null);
  const [newLeadData, setNewLeadData] = useState({ name: "", phone: "", email: "", source: "manual" });

  // Form State
  const [formData, setFormData] = useState({
    property_code: "",
    sale_value: "",
    sale_date: format(new Date(), "yyyy-MM-dd"),
    primary_agent_id: "",
    secondary_agent_id: "",
    commission_pct: "6.0",
    commission_mode: "percentage" as "percentage" | "fixed",
    commission_value: "",
    agency_split_mode: "percentage" as "percentage" | "fixed",
    agency_split_pct: "60.0",
    agency_split_value: "",
    agent_split_mode: "percentage" as "percentage" | "fixed",
    agent_split_pct: "40.0",
    agent_split_value: "",
    secondary_split_mode: "percentage" as "percentage" | "fixed",
    secondary_split_pct: "0",
    secondary_split_value: "",
    is_joint_sale: false,
    has_partner: false,
    partner_name: "",
    partner_split_mode: "percentage" as "percentage" | "fixed",
    partner_split_pct: "0",
    partner_split_value: "",
    notes: ""
  });

  // Fetch Sales
  const { data: sales, isLoading } = useQuery({
    queryKey: ["sales"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sales")
        .select(`
          *,
          primary_agent:profiles!sales_primary_agent_id_fkey(name),
          secondary_agent:profiles!sales_secondary_agent_id_fkey(name),
          lead:leads!sales_lead_id_fkey(name, source)
        `)
        .order("sale_date", { ascending: false });
      
      if (error) throw error;
      return data;
    },
  });

  // Fetch Agents
  const { data: agents } = useQuery({
    queryKey: ["agents-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, name")
        .order("name");
      
      if (error) throw error;
      return data;
    },
  });

  // Fetch Properties (Active)
  const { data: properties } = useQuery({
    queryKey: ["properties-list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("imoview_properties")
        .select("imoview_code, address, price")
        .eq("status", "active")
        .order("imoview_code");
      
      if (error) throw error;
      return data;
    },
  });

  // Search leads
  const { data: leadsResults } = useQuery({
    queryKey: ["leads-search", leadSearchTerm],
    queryFn: async () => {
      if (!leadSearchTerm || leadSearchTerm.length < 2) return [];
      const { data, error } = await supabase
        .from("leads")
        .select("id, name, phone, source")
        .or(`name.ilike.%${leadSearchTerm}%,phone.ilike.%${leadSearchTerm}%`)
        .limit(10);
      if (error) throw error;
      return data;
    },
    enabled: leadSearchTerm.length >= 2 && leadMode === "search",
  });

  // Send Meta CAPI Purchase event (non-blocking)
  const sendPurchaseEvent = async (leadId: string | null, saleValue: number) => {
    if (!leadId) return;
    try {
      const { data: leadData } = await supabase
        .from("leads")
        .select("email, phone, name")
        .eq("id", leadId)
        .single();
      if (leadData) {
        await supabase.functions.invoke("meta-send-conversion", {
          body: {
            event_name: "Purchase",
            lead_id: leadId,
            email: leadData.email,
            phone: leadData.phone,
            name: leadData.name,
            value: saleValue,
            currency: "BRL",
          },
        });
        console.log("[CAPI] Purchase event sent for lead:", leadId);
      }
    } catch (err) {
      console.warn("[CAPI] Failed to send Purchase event:", err);
    }
  };

  // Create Sale Mutation (atomic via RPC)
  const createSaleMutation = useMutation({
    mutationFn: async (newSale: any) => {
      const { _newLead, ...saleData } = newSale;
      const { data, error } = await supabase.rpc("create_sale_with_lead", {
        p_sale_data: saleData,
        p_new_lead: _newLead || null,
      });
      if (error) throw error;
      const result = data as any;
      if (result && !result.success) {
        throw new Error(result.error || "Falha ao criar venda");
      }
      return result;
    },
    onSuccess: (result, variables) => {
      queryClient.invalidateQueries({ queryKey: ["sales"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
      setIsModalOpen(false);
      toast.success("Venda registrada com sucesso!");
      // Send Purchase event to Meta CAPI (non-blocking)
      const leadId = result?.lead_id || variables?.lead_id;
      const saleValue = parseFloat(variables?.sale_value) || 0;
      if (leadId) sendPurchaseEvent(leadId, saleValue);
      resetForm();
    },
    onError: (error) => {
      toast.error("Erro ao registrar venda: " + error.message);
    },
  });

  // Update Sale Mutation
  const updateSaleMutation = useMutation({
    mutationFn: async (updatedSale: any) => {
      const { id, ...fields } = updatedSale;
      const { error } = await supabase
        .from("sales")
        .update({
          ...fields,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sales"] });
      setIsModalOpen(false);
      setEditingSale(null);
      toast.success("Venda atualizada com sucesso!");
      resetForm();
    },
    onError: (error) => {
      toast.error("Erro ao atualizar venda: " + error.message);
    },
  });

  const resetForm = () => {
    setFormData({
      property_code: "",
      sale_value: "",
      sale_date: format(new Date(), "yyyy-MM-dd"),
      primary_agent_id: "",
      secondary_agent_id: "",
      commission_pct: "6.0",
      commission_mode: "percentage",
      commission_value: "",
      agency_split_mode: "percentage",
      agency_split_pct: "60.0",
      agency_split_value: "",
      agent_split_mode: "percentage",
      agent_split_pct: "40.0",
      agent_split_value: "",
      secondary_split_mode: "percentage",
      secondary_split_pct: "0",
      secondary_split_value: "",
      is_joint_sale: false,
      has_partner: false,
      partner_name: "",
      partner_split_mode: "percentage",
      partner_split_pct: "0",
      partner_split_value: "",
      notes: ""
    });
    setSelectedLead(null);
    setLeadSearchTerm("");
    setLeadMode("search");
    setNewLeadData({ name: "", phone: "", email: "", source: "manual" });
    setEditingSale(null);
  };

  const openEditModal = (sale: any) => {
    setEditingSale(sale);
    setFormData({
      property_code: sale.property_code,
      sale_value: String(sale.sale_value),
      sale_date: sale.sale_date,
      primary_agent_id: sale.primary_agent_id,
      secondary_agent_id: sale.secondary_agent_id || "",
      commission_pct: String(sale.commission_pct),
      commission_mode: sale.commission_mode || "percentage",
      commission_value: String(sale.commission_value || ""),
      agency_split_mode: sale.agency_split_mode || "percentage",
      agency_split_pct: String(sale.agency_split_pct),
      agency_split_value: String(sale.agency_split_value || ""),
      agent_split_mode: sale.agent_split_mode || "percentage",
      agent_split_pct: String(sale.agent_split_pct),
      agent_split_value: String(sale.agent_split_value || ""),
      secondary_split_mode: sale.secondary_split_mode || "percentage",
      secondary_split_pct: String(sale.secondary_split_pct || "0"),
      secondary_split_value: String(sale.secondary_split_value || ""),
      is_joint_sale: !!sale.secondary_agent_id,
      has_partner: !!sale.partner_name,
      partner_name: sale.partner_name || "",
      partner_split_mode: sale.partner_split_mode || "percentage",
      partner_split_pct: String(sale.partner_split_pct || "0"),
      partner_split_value: String(sale.partner_split_value || ""),
      notes: sale.notes || "",
    });
    if (sale.lead) {
      setSelectedLead({ id: sale.lead_id, name: sale.lead.name, source: sale.lead.source });
      setLeadMode("search");
    }
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin && user?.id) {
      formData.primary_agent_id = user.id;
    }
    if (!formData.primary_agent_id) {
      toast.error("Selecione o corretor principal");
      return;
    }
    if (leadMode === "new" && !newLeadData.name.trim()) {
      toast.error("Informe o nome do cliente");
      return;
    }
    
    const payload: any = {
      property_code: formData.property_code,
      sale_value: parseFloat(formData.sale_value),
      sale_date: formData.sale_date,
      primary_agent_id: formData.primary_agent_id,
      secondary_agent_id: formData.is_joint_sale ? formData.secondary_agent_id : null,
      commission_mode: formData.commission_mode,
      commission_pct: formData.commission_mode === "percentage" ? parseFloat(formData.commission_pct) : 0,
      commission_value: formData.commission_mode === "fixed" ? parseFloat(formData.commission_value) : 0,
      agency_split_mode: formData.agency_split_mode,
      agency_split_pct: formData.agency_split_mode === "percentage" ? parseFloat(formData.agency_split_pct) : 0,
      agency_split_value: formData.agency_split_mode === "fixed" ? parseFloat(formData.agency_split_value) : 0,
      agent_split_mode: formData.agent_split_mode,
      agent_split_pct: formData.agent_split_mode === "percentage" ? parseFloat(formData.agent_split_pct) : 0,
      agent_split_value: formData.agent_split_mode === "fixed" ? parseFloat(formData.agent_split_value) : 0,
      secondary_split_mode: formData.is_joint_sale ? formData.secondary_split_mode : "percentage",
      secondary_split_pct: formData.is_joint_sale && formData.secondary_split_mode === "percentage" ? parseFloat(formData.secondary_split_pct) : 0,
      secondary_split_value: formData.is_joint_sale && formData.secondary_split_mode === "fixed" ? parseFloat(formData.secondary_split_value) : 0,
      partner_name: formData.has_partner ? formData.partner_name : null,
      partner_split_mode: formData.has_partner ? formData.partner_split_mode : "percentage",
      partner_split_pct: formData.has_partner && formData.partner_split_mode === "percentage" ? parseFloat(formData.partner_split_pct) : 0,
      partner_split_value: formData.has_partner && formData.partner_split_mode === "fixed" ? parseFloat(formData.partner_split_value) : 0,
      notes: formData.notes,
      lead_id: selectedLead?.id || null,
    };

    if (leadMode === "new" && newLeadData.name.trim()) {
      payload._newLead = { ...newLeadData };
    }

    if (editingSale) {
      updateSaleMutation.mutate({ id: editingSale.id, ...payload });
    } else {
      createSaleMutation.mutate(payload);
    }
  };

  // Calculations for Preview
  const calculations = useMemo(() => {
    const value = parseFloat(formData.sale_value) || 0;
    const commPct = parseFloat(formData.commission_pct) || 0;
    const commFixed = parseFloat(formData.commission_value) || 0;
    const totalComm = formData.commission_mode === "fixed" ? commFixed : value * (commPct / 100);
    
    let partnerComm = 0;
    if (formData.has_partner) {
      if (formData.partner_split_mode === "fixed") {
        partnerComm = parseFloat(formData.partner_split_value) || 0;
      } else {
        const partnerSplitPct = parseFloat(formData.partner_split_pct) || 0;
        partnerComm = totalComm * (partnerSplitPct / 100);
      }
    }
    const commAfterPartner = totalComm - partnerComm;
    
    let agencyComm = 0;
    if (formData.agency_split_mode === "fixed") {
      agencyComm = parseFloat(formData.agency_split_value) || 0;
    } else {
      const agencySplit = parseFloat(formData.agency_split_pct) || 0;
      agencyComm = commAfterPartner * (agencySplit / 100);
    }

    let agentsCommTotal = 0;
    if (formData.agent_split_mode === "fixed") {
      agentsCommTotal = parseFloat(formData.agent_split_value) || 0;
    } else {
      const agentSplit = parseFloat(formData.agent_split_pct) || 0;
      agentsCommTotal = commAfterPartner * (agentSplit / 100);
    }
    
    let primaryComm = agentsCommTotal;
    let secondaryComm = 0;
    
    if (formData.is_joint_sale) {
      if (formData.secondary_split_mode === "fixed") {
        secondaryComm = parseFloat(formData.secondary_split_value) || 0;
      } else {
        const secSplit = parseFloat(formData.secondary_split_pct) || 0;
        secondaryComm = agentsCommTotal * (secSplit / 100);
      }
      primaryComm = agentsCommTotal - secondaryComm;
    }

    return {
      totalComm,
      partnerComm,
      agencyComm,
      primaryComm,
      secondaryComm
    };
  }, [formData]);

  // KPIs
  const kpis = useMemo(() => {
    if (!sales) return { total: 0, count: 0, avg: 0, comm: 0 };
    
    const total = sales.reduce((acc, curr) => acc + Number(curr.sale_value), 0);
    const comm = sales.reduce((acc, curr) => {
      const val = Number(curr.sale_value);
      const pct = Number(curr.commission_pct);
      return acc + (val * (pct / 100));
    }, 0);
    
    return {
      total,
      count: sales.length,
      avg: sales.length > 0 ? total / sales.length : 0,
      comm
    };
  }, [sales]);

  const filteredSales = sales?.filter(s => {
    const term = searchTerm.toLowerCase();
    return s.property_code.toLowerCase().includes(term) ||
      s.primary_agent?.name?.toLowerCase().includes(term) ||
      (s as any).lead?.name?.toLowerCase().includes(term);
  });

  const formatCurrency = (val: number) => 
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);

  return (
    <AppLayout>
    <div className="space-y-6 animate-in fade-in duration-500">
      <PageHeader
        title="Gestão de Vendas"
        description="Acompanhe vendas, comissões e performance comercial"
        action={
          <Dialog open={isModalOpen} onOpenChange={(open) => { setIsModalOpen(open); if (!open) { resetForm(); } }}>
            <DialogTrigger asChild>
              <Button className="bg-green-600 hover:bg-green-700 gap-2">
                <Plus className="h-4 w-4" /> Nova Venda
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editingSale ? "Editar Venda" : "Registrar Nova Venda"}</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleSubmit} className="space-y-4 py-4">
              {/* Cliente / Lead Section */}
              <div className="space-y-3 rounded-lg border p-3 bg-muted/20">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-semibold">Cliente (Lead)</Label>
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant={leadMode === "search" ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => { setLeadMode("search"); setSelectedLead(null); }}
                    >
                      <Search className="h-3 w-3 mr-1" /> Buscar
                    </Button>
                    <Button
                      type="button"
                      variant={leadMode === "new" ? "default" : "outline"}
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => { setLeadMode("new"); setSelectedLead(null); }}
                    >
                      <UserPlus className="h-3 w-3 mr-1" /> Novo
                    </Button>
                  </div>
                </div>

                {leadMode === "search" && !selectedLead && (
                  <div className="space-y-2">
                    <Input
                      placeholder="Buscar por nome ou telefone..."
                      value={leadSearchTerm}
                      onChange={e => setLeadSearchTerm(e.target.value)}
                    />
                    {leadsResults && leadsResults.length > 0 && (
                      <div className="max-h-32 overflow-y-auto rounded border bg-card divide-y">
                        {leadsResults.map(l => (
                          <button
                            key={l.id}
                            type="button"
                            className="w-full text-left px-3 py-2 hover:bg-accent text-sm flex justify-between items-center"
                            onClick={() => {
                              setSelectedLead({ id: l.id, name: l.name, source: l.source });
                              setLeadSearchTerm("");
                            }}
                          >
                            <span className="font-medium">{l.name}</span>
                            <span className="text-xs text-muted-foreground">
                              {l.phone || ""} · {sourceLabels[l.source] || l.source}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                    {leadSearchTerm.length >= 2 && leadsResults?.length === 0 && (
                      <p className="text-xs text-muted-foreground">Nenhum lead encontrado. Use "Novo" para cadastrar.</p>
                    )}
                  </div>
                )}

                {leadMode === "search" && selectedLead && (
                  <div className="flex items-center gap-2 bg-card rounded-md border px-3 py-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{selectedLead.name}</p>
                      <p className="text-xs text-muted-foreground">{sourceLabels[selectedLead.source] || selectedLead.source}</p>
                    </div>
                    <Button type="button" variant="ghost" size="icon" className="h-6 w-6" onClick={() => setSelectedLead(null)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                )}

                {leadMode === "new" && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Nome *</Label>
                      <Input
                        placeholder="Nome do cliente"
                        value={newLeadData.name}
                        onChange={e => setNewLeadData({ ...newLeadData, name: e.target.value })}
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Telefone</Label>
                      <Input
                        placeholder="(00) 00000-0000"
                        value={newLeadData.phone}
                        onChange={e => setNewLeadData({ ...newLeadData, phone: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">E-mail</Label>
                      <Input
                        placeholder="email@exemplo.com"
                        type="email"
                        value={newLeadData.email}
                        onChange={e => setNewLeadData({ ...newLeadData, email: e.target.value })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Origem</Label>
                      <Select value={newLeadData.source} onValueChange={val => setNewLeadData({ ...newLeadData, source: val })}>
                        <SelectTrigger className="h-9">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {SOURCE_OPTIONS.map(s => (
                            <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Imóvel</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="Digite o código do imóvel"
                      value={formData.property_code}
                      onChange={e => setFormData(prev => ({ ...prev, property_code: e.target.value }))}
                      required
                    />
                    <Select
                      value=""
                      onValueChange={(val) => {
                        const prop = properties?.find(p => p.imoview_code === val);
                        setFormData(prev => ({
                          ...prev,
                          property_code: val,
                          sale_value: prop?.price ? prop.price.toString() : prev.sale_value
                        }));
                      }}
                    >
                      <SelectTrigger className="w-auto shrink-0">
                        <Search className="h-4 w-4" />
                      </SelectTrigger>
                      <SelectContent>
                        {properties?.map(p => (
                          <SelectItem key={p.imoview_code} value={p.imoview_code}>
                            {p.imoview_code} - {p.address?.substring(0, 30)}...
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <p className="text-[11px] text-muted-foreground">Digite manualmente ou selecione do catálogo</p>
                </div>
                <div className="space-y-2">
                  <Label>Valor da Venda (R$)</Label>
                  <Input 
                    type="number" 
                    step="0.01" 
                    value={formData.sale_value} 
                    onChange={e => setFormData({...formData, sale_value: e.target.value})}
                    required 
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Data da Venda</Label>
                  <Input 
                    type="date" 
                    value={formData.sale_date} 
                    onChange={e => setFormData({...formData, sale_date: e.target.value})}
                    required 
                  />
                </div>
                <div className="space-y-2">
                  <Label>Tipo de Comissão</Label>
                  <Select 
                    value={formData.commission_mode} 
                    onValueChange={(val: "percentage" | "fixed") => setFormData({...formData, commission_mode: val})}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="percentage">Percentual (%)</SelectItem>
                      <SelectItem value="fixed">Valor Fixo (R$)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {formData.commission_mode === "percentage" ? (
                  <div className="space-y-2">
                    <Label>Comissão Total (%)</Label>
                    <Input 
                      type="number" 
                      step="0.1" 
                      value={formData.commission_pct} 
                      onChange={e => setFormData({...formData, commission_pct: e.target.value})}
                      required 
                    />
                  </div>
                ) : (
                  <div className="space-y-2">
                    <Label>Comissão Total (R$)</Label>
                    <Input 
                      type="number" 
                      step="0.01" 
                      placeholder="Ex: 30000"
                      value={formData.commission_value} 
                      onChange={e => setFormData({...formData, commission_value: e.target.value})}
                      required 
                    />
                  </div>
                )}
              </div>

              {isAdmin && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Split Imobiliária</Label>
                  <div className="flex gap-2">
                    <Select
                      value={formData.agency_split_mode}
                      onValueChange={(val: "percentage" | "fixed") => setFormData({...formData, agency_split_mode: val})}
                    >
                      <SelectTrigger className="w-[100px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percentage">%</SelectItem>
                        <SelectItem value="fixed">R$</SelectItem>
                      </SelectContent>
                    </Select>
                    {formData.agency_split_mode === "percentage" ? (
                      <Input
                        type="number" step="0.1"
                        value={formData.agency_split_pct}
                        onChange={e => setFormData({...formData, agency_split_pct: e.target.value})}
                        required
                      />
                    ) : (
                      <Input
                        type="number" step="0.01" placeholder="Valor em R$"
                        value={formData.agency_split_value}
                        onChange={e => setFormData({...formData, agency_split_value: e.target.value})}
                        required
                      />
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Split Corretores</Label>
                  <div className="flex gap-2">
                    <Select
                      value={formData.agent_split_mode}
                      onValueChange={(val: "percentage" | "fixed") => setFormData({...formData, agent_split_mode: val})}
                    >
                      <SelectTrigger className="w-[100px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percentage">%</SelectItem>
                        <SelectItem value="fixed">R$</SelectItem>
                      </SelectContent>
                    </Select>
                    {formData.agent_split_mode === "percentage" ? (
                      <Input
                        type="number" step="0.1"
                        value={formData.agent_split_pct}
                        onChange={e => setFormData({...formData, agent_split_pct: e.target.value})}
                        required
                      />
                    ) : (
                      <Input
                        type="number" step="0.01" placeholder="Valor em R$"
                        value={formData.agent_split_value}
                        onChange={e => setFormData({...formData, agent_split_value: e.target.value})}
                        required
                      />
                    )}
                  </div>
                </div>
              </div>
              )}

              <div className="space-y-2">
                <Label>Corretor Principal</Label>
                {isAdmin ? (
                  <Select 
                    value={formData.primary_agent_id} 
                    onValueChange={(val) => setFormData({...formData, primary_agent_id: val})}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o corretor" />
                    </SelectTrigger>
                    <SelectContent>
                      {agents?.map(a => (
                        <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input 
                    value={agents?.find(a => a.id === user?.id)?.name || "Você"} 
                    disabled 
                    className="bg-muted"
                  />
                )}
              </div>

              <div className="flex items-center space-x-2 py-2">
                <Switch 
                  checked={formData.is_joint_sale}
                  onCheckedChange={(checked) => setFormData({...formData, is_joint_sale: checked})}
                />
                <Label>Venda Conjunta (2º Corretor)</Label>
              </div>

              {formData.is_joint_sale && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/30 p-3 rounded-lg border border-dashed">
                  <div className="space-y-2">
                    <Label>2º Corretor</Label>
                    <Select 
                      value={formData.secondary_agent_id} 
                      onValueChange={(val) => setFormData({...formData, secondary_agent_id: val})}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione o 2º corretor" />
                      </SelectTrigger>
                      <SelectContent>
                        {agents?.map(a => (
                          <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Split do 2º Corretor</Label>
                    <div className="flex gap-2">
                      <Select
                        value={formData.secondary_split_mode}
                        onValueChange={(val: "percentage" | "fixed") => setFormData({...formData, secondary_split_mode: val})}
                      >
                        <SelectTrigger className="w-[100px]">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="percentage">%</SelectItem>
                          <SelectItem value="fixed">R$</SelectItem>
                        </SelectContent>
                      </Select>
                      {formData.secondary_split_mode === "percentage" ? (
                        <Input
                          type="number" placeholder="Ex: 50"
                          value={formData.secondary_split_pct}
                          onChange={e => setFormData({...formData, secondary_split_pct: e.target.value})}
                        />
                      ) : (
                        <Input
                          type="number" step="0.01" placeholder="Valor em R$"
                          value={formData.secondary_split_value}
                          onChange={e => setFormData({...formData, secondary_split_value: e.target.value})}
                        />
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formData.secondary_split_mode === "percentage" 
                        ? "Quanto % da parte dos corretores vai para este?" 
                        : "Valor fixo em R$ para o 2º corretor"}
                    </p>
                  </div>
                </div>
              )}

              {/* Parceiro Imobiliário */}
              <div className="flex items-center space-x-2 py-2">
                <Switch 
                  checked={formData.has_partner}
                  onCheckedChange={(checked) => setFormData({...formData, has_partner: checked})}
                />
                <Label>Parceiro Imobiliário (outra imobiliária)</Label>
              </div>

              {formData.has_partner && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/30 p-3 rounded-lg border border-dashed">
                  <div className="space-y-2">
                    <Label>Nome do Parceiro</Label>
                    <Input 
                      placeholder="Nome da imobiliária parceira"
                      value={formData.partner_name} 
                      onChange={e => setFormData({...formData, partner_name: e.target.value})}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Tipo de Split do Parceiro</Label>
                    <Select
                      value={formData.partner_split_mode}
                      onValueChange={(val: "percentage" | "fixed") => setFormData({...formData, partner_split_mode: val})}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="percentage">Percentual (%)</SelectItem>
                        <SelectItem value="fixed">Valor Fixo (R$)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {formData.partner_split_mode === "percentage" ? (
                    <div className="space-y-2 sm:col-span-2">
                      <Label>% da Comissão para o Parceiro</Label>
                      <Input 
                        type="number" 
                        step="0.1"
                        placeholder="Ex: 50"
                        value={formData.partner_split_pct} 
                        onChange={e => setFormData({...formData, partner_split_pct: e.target.value})}
                      />
                      <p className="text-xs text-muted-foreground">Quanto % da comissão total vai para o parceiro</p>
                    </div>
                  ) : (
                    <div className="space-y-2 sm:col-span-2">
                      <Label>Valor Fixo para o Parceiro (R$)</Label>
                      <Input 
                        type="number" 
                        step="0.01"
                        placeholder="Ex: 15000"
                        value={formData.partner_split_value} 
                        onChange={e => setFormData({...formData, partner_split_value: e.target.value})}
                      />
                      <p className="text-xs text-muted-foreground">Valor fixo em reais deduzido da comissão total</p>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <Label>Observações</Label>
                <Input 
                  value={formData.notes} 
                  onChange={e => setFormData({...formData, notes: e.target.value})}
                />
              </div>

              {/* Preview Card */}
              <div className="bg-muted p-4 rounded-lg space-y-2 text-sm">
                <h4 className="font-semibold text-muted-foreground mb-2">Simulação de Valores</h4>
                <div className="flex justify-between">
                  <span>Comissão Total:</span>
                  <span className="font-bold">{formatCurrency(calculations.totalComm)}</span>
                </div>
                {isAdmin && formData.has_partner && (
                  <div className="flex justify-between text-orange-600">
                    <span>Parceiro ({formData.partner_name || "Imobiliária"}):</span>
                    <span>{formatCurrency(calculations.partnerComm)}</span>
                  </div>
                )}
                {isAdmin && (
                <div className="flex justify-between text-blue-600">
                  <span>Imobiliária:</span>
                  <span>{formatCurrency(calculations.agencyComm)}</span>
                </div>
                )}
                <div className="flex justify-between text-green-600">
                  <span>{agents?.find(a => a.id === formData.primary_agent_id)?.name || "Corretor 1"}:</span>
                  <span>{formatCurrency(calculations.primaryComm)}</span>
                </div>
                {formData.is_joint_sale && (
                  <div className="flex justify-between text-green-600">
                    <span>{agents?.find(a => a.id === formData.secondary_agent_id)?.name || "Corretor 2"}:</span>
                    <span>{formatCurrency(calculations.secondaryComm)}</span>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-4">
                <Button type="submit" className="w-full bg-green-600 hover:bg-green-700" disabled={createSaleMutation.isPending || updateSaleMutation.isPending}>
                  {editingSale ? "Salvar Alterações" : "Registrar Venda"}
                </Button>
              </div>
            </form>
          </DialogContent>
          </Dialog>
        }
      />

      {/* KPIs */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vendas Totais</CardTitle>
            <DollarSign className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(kpis.total)}</div>
            <p className="text-xs text-muted-foreground">Volume total transacionado</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Nº Vendas</CardTitle>
            <TrendingUp className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpis.count}</div>
            <p className="text-xs text-muted-foreground">Imóveis vendidos</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Ticket Médio</CardTitle>
            <Users className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(kpis.avg)}</div>
            <p className="text-xs text-muted-foreground">Por venda realizada</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Comissão Gerada</CardTitle>
            <DollarSign className="h-4 w-4 text-amber-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(kpis.comm)}</div>
            <p className="text-xs text-muted-foreground">Receita bruta de comissões</p>
          </CardContent>
        </Card>
      </div>

      {/* Search & Filter */}
      <div className="flex items-center gap-2 max-w-sm">
        <div className="relative flex-1">
          <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input 
            placeholder="Buscar por imóvel ou corretor..." 
            className="pl-8"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
      </div>

      {/* Table */}
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Data</TableHead>
              <TableHead>Cliente</TableHead>
              <TableHead>Origem</TableHead>
              <TableHead>Imóvel</TableHead>
              <TableHead>Valor Venda</TableHead>
              <TableHead>Corretor Principal</TableHead>
              {isAdmin && <TableHead>2º Corretor</TableHead>}
              {isAdmin && <TableHead>Parceiro</TableHead>}
              {isAdmin && <TableHead>Comissão Imob.</TableHead>}
              <TableHead>Comissão Corretor</TableHead>
              <TableHead className="w-10"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {isLoading ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 11 : 8} className="text-center h-24">Carregando...</TableCell>
              </TableRow>
            ) : filteredSales?.length === 0 ? (
              <TableRow>
                <TableCell colSpan={isAdmin ? 11 : 8} className="text-center h-24">Nenhuma venda registrada.</TableCell>
              </TableRow>
            ) : (
              filteredSales?.map((sale) => {
                const val = Number(sale.sale_value);
                const commPct = Number(sale.commission_pct);
                const commFixed = Number((sale as any).commission_value || 0);
                const mode = (sale as any).commission_mode || 'percentage';
                const totalComm = mode === 'fixed' ? commFixed : val * (commPct / 100);
                const partnerMode = (sale as any).partner_split_mode || 'percentage';
                const partnerPct = Number((sale as any).partner_split_pct || 0);
                const partnerFixed = Number((sale as any).partner_split_value || 0);
                const partnerComm = partnerMode === 'fixed' ? partnerFixed : totalComm * (partnerPct / 100);
                const commAfterPartner = totalComm - partnerComm;
                const agencySplitMode = (sale as any).agency_split_mode || 'percentage';
                const agencyComm = agencySplitMode === 'fixed' 
                  ? Number((sale as any).agency_split_value || 0)
                  : commAfterPartner * (Number(sale.agency_split_pct) / 100);
                const agentSplitMode = (sale as any).agent_split_mode || 'percentage';
                const agentsCommTotal = agentSplitMode === 'fixed'
                  ? Number((sale as any).agent_split_value || 0)
                  : commAfterPartner * (Number(sale.agent_split_pct) / 100);

                return (
                  <TableRow key={sale.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedSale(sale)}>
                    <TableCell>{format(new Date(sale.sale_date), "dd/MM/yyyy")}</TableCell>
                    <TableCell className="font-medium">{(sale as any).lead?.name || "-"}</TableCell>
                    <TableCell>
                      {(sale as any).lead?.source ? (
                        <Badge variant="secondary" className="text-xs">{sourceLabels[(sale as any).lead.source] || (sale as any).lead.source}</Badge>
                      ) : "-"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{sale.property_code}</Badge>
                    </TableCell>
                    <TableCell>{formatCurrency(val)}</TableCell>
                    <TableCell>{sale.primary_agent?.name}</TableCell>
                    {isAdmin && <TableCell>{sale.secondary_agent?.name || "-"}</TableCell>}
                    {isAdmin && <TableCell>{(sale as any).partner_name || "-"}</TableCell>}
                    {isAdmin && <TableCell className="text-blue-600 font-medium">{formatCurrency(agencyComm)}</TableCell>}
                    <TableCell className="text-green-600 font-medium">{formatCurrency(agentsCommTotal)}</TableCell>
                    <TableCell>
                      {(isAdmin || sale.primary_agent_id === user?.id) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={(e) => { e.stopPropagation(); openEditModal(sale); }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
      <SaleDetailSheet
        sale={selectedSale}
        open={!!selectedSale}
        onOpenChange={(open) => { if (!open) setSelectedSale(null); }}
        isAdmin={isAdmin}
      />
    </div>
    </AppLayout>
  );
}
