import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { format } from "date-fns";
import { sourceLabels } from "@/components/leads/LeadConstants";
import { Building2, Calendar, User, DollarSign, Users, Handshake, FileText } from "lucide-react";

interface SaleDetailSheetProps {
  sale: any;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
}

const formatCurrency = (val: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val);

function InfoRow({ icon: Icon, label, children }: { icon: any; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2">
      <Icon className="h-4 w-4 mt-0.5 text-muted-foreground shrink-0" />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className="text-sm font-medium">{children}</div>
      </div>
    </div>
  );
}

export function SaleDetailSheet({ sale, open, onOpenChange, isAdmin }: SaleDetailSheetProps) {
  if (!sale) return null;

  const val = Number(sale.sale_value);
  const commPct = Number(sale.commission_pct);
  const commFixed = Number(sale.commission_value || 0);
  const mode = sale.commission_mode || "percentage";
  const totalComm = mode === "fixed" ? commFixed : val * (commPct / 100);

  const partnerMode = sale.partner_split_mode || "percentage";
  const partnerPct = Number(sale.partner_split_pct || 0);
  const partnerFixed = Number(sale.partner_split_value || 0);
  const partnerComm = partnerMode === "fixed" ? partnerFixed : totalComm * (partnerPct / 100);
  const commAfterPartner = totalComm - partnerComm;

  const agencySplitMode = sale.agency_split_mode || "percentage";
  const agencyComm = agencySplitMode === "fixed"
    ? Number(sale.agency_split_value || 0)
    : commAfterPartner * (Number(sale.agency_split_pct) / 100);

  const agentSplitMode = sale.agent_split_mode || "percentage";
  const agentsCommTotal = agentSplitMode === "fixed"
    ? Number(sale.agent_split_value || 0)
    : commAfterPartner * (Number(sale.agent_split_pct) / 100);

  const secondarySplitMode = sale.secondary_split_mode || "percentage";
  const secondaryComm = sale.secondary_agent_id
    ? secondarySplitMode === "fixed"
      ? Number(sale.secondary_split_value || 0)
      : agentsCommTotal * (Number(sale.secondary_split_pct || 0) / 100)
    : 0;
  const primaryComm = agentsCommTotal - secondaryComm;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="sm:max-w-md overflow-y-auto">
        <SheetHeader className="pb-4">
          <SheetTitle className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" />
            Detalhes da Venda
          </SheetTitle>
        </SheetHeader>

        <div className="space-y-5">
          {/* Dados gerais */}
          <div className="space-y-1">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Informações Gerais</h4>
            <Separator />
            <InfoRow icon={Calendar} label="Data da Venda">
              {format(new Date(sale.sale_date), "dd/MM/yyyy")}
            </InfoRow>
            <InfoRow icon={Building2} label="Código do Imóvel">
              <Badge variant="outline">{sale.property_code}</Badge>
            </InfoRow>
            <InfoRow icon={DollarSign} label="Valor da Venda">
              <span className="text-base font-bold">{formatCurrency(val)}</span>
            </InfoRow>
          </div>

          {/* Cliente */}
          <div className="space-y-1">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Cliente</h4>
            <Separator />
            <InfoRow icon={User} label="Nome">
              {sale.lead?.name || "—"}
            </InfoRow>
            <InfoRow icon={User} label="Origem">
              {sale.lead?.source ? (
                <Badge variant="secondary" className="text-xs">
                  {sourceLabels[sale.lead.source] || sale.lead.source}
                </Badge>
              ) : "—"}
            </InfoRow>
          </div>

          {/* Corretores */}
          <div className="space-y-1">
            <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Corretores</h4>
            <Separator />
            <InfoRow icon={User} label="Corretor Principal">
              <div className="flex items-center justify-between gap-2">
                <span>{sale.primary_agent?.name}</span>
                <span className="text-green-600 font-semibold">{formatCurrency(primaryComm)}</span>
              </div>
            </InfoRow>
            {sale.secondary_agent_id && (
              <InfoRow icon={Users} label="2º Corretor">
                <div className="flex items-center justify-between gap-2">
                  <span>{sale.secondary_agent?.name || "—"}</span>
                  <span className="text-green-600 font-semibold">{formatCurrency(secondaryComm)}</span>
                </div>
              </InfoRow>
            )}
          </div>

          {/* Comissões (admin) */}
          {isAdmin && (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Comissões</h4>
              <Separator />
              <div className="rounded-lg bg-muted/40 p-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Comissão Total</span>
                  <span className="font-semibold">
                    {formatCurrency(totalComm)}
                    {mode === "percentage" && <span className="text-xs text-muted-foreground ml-1">({commPct}%)</span>}
                  </span>
                </div>
                {sale.partner_name && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Parceiro ({sale.partner_name})</span>
                    <span className="font-semibold text-orange-600">{formatCurrency(partnerComm)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Imobiliária</span>
                  <span className="font-semibold text-blue-600">{formatCurrency(agencyComm)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Corretores</span>
                  <span className="font-semibold text-green-600">{formatCurrency(agentsCommTotal)}</span>
                </div>
              </div>
            </div>
          )}

          {/* Parceiro */}
          {sale.partner_name && (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Parceiro</h4>
              <Separator />
              <InfoRow icon={Handshake} label="Nome do Parceiro">
                <div className="flex items-center justify-between gap-2">
                  <span>{sale.partner_name}</span>
                  <span className="text-orange-600 font-semibold">{formatCurrency(partnerComm)}</span>
                </div>
              </InfoRow>
            </div>
          )}

          {/* Notas */}
          {sale.notes && (
            <div className="space-y-1">
              <h4 className="text-xs font-semibold uppercase text-muted-foreground tracking-wider">Observações</h4>
              <Separator />
              <InfoRow icon={FileText} label="Notas">
                {sale.notes}
              </InfoRow>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
