import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";

export interface ExportColumn {
  key: string;
  label: string;
  defaultOn: boolean;
}

export const ALL_COLUMNS: ExportColumn[] = [
  { key: "name", label: "Lead", defaultOn: true },
  { key: "phone", label: "Telefone", defaultOn: true },
  { key: "email", label: "Email", defaultOn: true },
  { key: "source", label: "Origem", defaultOn: true },
  { key: "campaign", label: "Campanha", defaultOn: true },
  { key: "ad_set", label: "Conjunto de Anúncios", defaultOn: false },
  { key: "status", label: "Status", defaultOn: true },
  { key: "corretor_name", label: "Corretor", defaultOn: true },
  { key: "created_at", label: "Criado em", defaultOn: true },
  { key: "first_contact_at", label: "1º Contato", defaultOn: true },
  { key: "qualified_at", label: "Data Qualificação", defaultOn: false },
  { key: "property_code", label: "Imóvel", defaultOn: true },
  { key: "lead_category", label: "Categoria", defaultOn: true },
  { key: "source_channel", label: "Canal de Origem", defaultOn: false },
  { key: "region", label: "Região", defaultOn: false },
  { key: "price_range", label: "Faixa de Preço", defaultOn: false },
  { key: "objection", label: "Objeção", defaultOn: false },
  { key: "cpl", label: "CPL (R$)", defaultOn: false },
  { key: "lead_tags", label: "Tags", defaultOn: false },
  { key: "notes", label: "Notas", defaultOn: false },
  { key: "first_message", label: "Primeira Mensagem", defaultOn: false },
];

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onExport: (selectedKeys: string[], format: "csv" | "xlsx") => void;
  exporting: boolean;
}

export function ExportColumnSelector({ open, onOpenChange, onExport, exporting }: Props) {
  const [selected, setSelected] = useState<Set<string>>(
    new Set(ALL_COLUMNS.filter(c => c.defaultOn).map(c => c.key))
  );
  const [format, setFormat] = useState<"csv" | "xlsx">("xlsx");

  const toggle = (key: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const selectAll = () => setSelected(new Set(ALL_COLUMNS.map(c => c.key)));
  const selectNone = () => setSelected(new Set());

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Exportar Relatório</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Format selector */}
          <div className="flex gap-2">
            <Button
              size="sm"
              variant={format === "xlsx" ? "default" : "outline"}
              onClick={() => setFormat("xlsx")}
              className="gap-1.5"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Excel (.xlsx)
            </Button>
            <Button
              size="sm"
              variant={format === "csv" ? "default" : "outline"}
              onClick={() => setFormat("csv")}
              className="gap-1.5"
            >
              <Download className="h-3.5 w-3.5" /> CSV
            </Button>
          </div>

          {/* Column checkboxes */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">Colunas</span>
              <div className="flex gap-2">
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={selectAll}>Todas</Button>
                <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={selectNone}>Nenhuma</Button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 max-h-64 overflow-y-auto pr-1">
              {ALL_COLUMNS.map(col => (
                <label key={col.key} className="flex items-center gap-2 text-sm cursor-pointer py-0.5">
                  <Checkbox
                    checked={selected.has(col.key)}
                    onCheckedChange={() => toggle(col.key)}
                  />
                  {col.label}
                </label>
              ))}
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            onClick={() => onExport(Array.from(selected), format)}
            disabled={exporting || selected.size === 0}
            className="gap-2"
          >
            {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            Exportar {format.toUpperCase()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
