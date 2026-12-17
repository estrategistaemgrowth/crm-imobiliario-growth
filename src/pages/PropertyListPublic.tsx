import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Building2, BedDouble, Bath, Car, Maximize, MapPin,
  ChevronLeft, ChevronRight, Calendar, Phone, User,
  CheckCircle2, Loader2, ImageIcon, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import pulseLogo from "@/assets/pulse-logo.png";

import { BRAND } from "@/config/brand";
interface Property {
  id: string;
  imoview_code: string;
  property_type: string | null;
  transaction_type: string | null;
  address: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  price: number | null;
  area: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spots: number | null;
  photos: any;
  details: any;
}

function getPhotos(prop: Property): string[] {
  if (!prop.photos) return [];
  if (Array.isArray(prop.photos)) {
    return prop.photos
      .map((p: any) => (typeof p === "string" ? p : (p.url ?? p.Url ?? p.URLArquivo ?? "")))
      .filter(Boolean);
  }
  return [];
}

function parsePriceBR(v: any): number | null {
  if (v == null) return null;
  if (typeof v === "number") return v > 0 ? v : null;
  const s = String(v).replace(/R\$\s*/gi, "").replace(/\./g, "").replace(",", ".").trim();
  const n = parseFloat(s);
  return isNaN(n) || n === 0 ? null : n;
}

function getPropertyPrice(prop: Property): number | null {
  if (prop.price != null && prop.price > 0) return prop.price;
  const d = prop.details;
  if (!d) return null;
  return parsePriceBR(d.valor ?? d.Valor ?? d.valorvenda ?? d.ValorVenda ?? d.valorlocacao ?? d.ValorLocacao);
}

function formatPrice(value: number | null) {
  if (!value) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function getPropertyExtras(prop: Property) {
  const d = prop.details;
  if (!d) return { description: null, features: [] as string[], extras: [] as { label: string; value: string }[] };

  const description = d.descricao ?? d.Descricao ?? d.observacao ?? d.Observacao ?? d.DescricaoWeb ?? null;

  const features: string[] = [];
  const featureKeys = [
    "AceitaFinanciamento", "aceitafinanciamento",
    "Piscina", "piscina",
    "Churrasqueira", "churrasqueira",
    "ArCondicionado", "arcondicionado",
    "Mobiliado", "mobiliado",
    "Elevador", "elevador",
    "Portaria24h", "portaria24h",
    "Academia", "academia",
    "SalaoFestas", "salaofestas",
    "Playground", "playground",
    "Varanda", "varanda",
    "QuartoServico", "quartoservico",
  ];
  for (const key of featureKeys) {
    if (d[key] === true || d[key] === "Sim" || d[key] === "sim" || d[key] === "S") {
      const label = key
        .replace(/([A-Z])/g, " $1")
        .replace(/^\s/, "")
        .replace(/24h/, " 24h");
      if (!features.includes(label)) features.push(label);
    }
  }

  const extras: { label: string; value: string }[] = [];
  const areaTotal = d.areaTotal ?? d.AreaTotal ?? d.areatotal;
  if (areaTotal) extras.push({ label: "Área Total", value: `${areaTotal}m²` });
  const areaPriv = d.areaPrivativa ?? d.AreaPrivativa ?? d.areaprivativa ?? d.AreaUtil ?? d.areautil;
  if (areaPriv) extras.push({ label: "Área Privativa", value: `${areaPriv}m²` });
  const areaTerreno = d.areaTerreno ?? d.AreaTerreno ?? d.areaterreno;
  if (areaTerreno) extras.push({ label: "Terreno", value: `${areaTerreno}m²` });
  const condominio = parsePriceBR(d.valorCondominio ?? d.ValorCondominio ?? d.valorcondominio);
  if (condominio) extras.push({ label: "Condomínio", value: formatPrice(condominio) });
  const iptu = parsePriceBR(d.valorIPTU ?? d.ValorIPTU ?? d.valoriptu);
  if (iptu) extras.push({ label: "IPTU", value: formatPrice(iptu) });
  const andares = d.andar ?? d.Andar;
  if (andares) extras.push({ label: "Andar", value: String(andares) });

  return { description: typeof description === "string" ? description : null, features, extras };
}

function PhotoCarousel({ photos, code }: { photos: string[]; code: string }) {
  const [idx, setIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);

  if (photos.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-muted">
        <Building2 className="h-12 w-12 text-muted-foreground/30" />
      </div>
    );
  }
  return (
    <>
      <div className="relative w-full h-full group cursor-pointer" onClick={() => setLightbox(true)}>
        <img src={photos[idx]} alt={`Imóvel ${code}`} className="w-full h-full object-cover" loading="lazy" />
        {photos.length > 1 && (
          <>
            <button onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === 0 ? photos.length - 1 : i - 1)); }}
              className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === photos.length - 1 ? 0 : i + 1)); }}
              className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/50 text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
              {photos.slice(0, 8).map((_, i) => (
                <span key={i} className={cn("w-2 h-2 rounded-full", i === idx ? "bg-white" : "bg-white/50")} />
              ))}
            </div>
          </>
        )}
      </div>

      {/* Lightbox */}
      <Dialog open={lightbox} onOpenChange={setLightbox}>
        <DialogContent className="max-w-[95vw] max-h-[95vh] p-0 bg-black border-none [&>button]:hidden rounded-none sm:rounded-lg">
          <div className="relative flex items-center justify-center w-full h-[80vh] sm:h-[85vh]">
            <img src={photos[idx]} alt={`Imóvel ${code}`} className="max-w-full max-h-full object-contain" />
            
            <button onClick={() => setLightbox(false)}
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors">
              <X className="h-5 w-5" />
            </button>

            {photos.length > 1 && (
              <>
                <button onClick={() => setIdx((i) => (i === 0 ? photos.length - 1 : i - 1))}
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors">
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button onClick={() => setIdx((i) => (i === photos.length - 1 ? 0 : i + 1))}
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/20 hover:bg-white/40 text-white flex items-center justify-center transition-colors">
                  <ChevronRight className="h-6 w-6" />
                </button>
                <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
                  {photos.map((_, i) => (
                    <button key={i} onClick={() => setIdx(i)}
                      className={cn("w-2.5 h-2.5 rounded-full transition-colors", i === idx ? "bg-white" : "bg-white/40 hover:bg-white/60")} />
                  ))}
                </div>
                <span className="absolute top-3 left-3 text-white/70 text-sm font-medium">{idx + 1} / {photos.length}</span>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default function PropertyListPublic() {
  const { slug } = useParams<{ slug: string }>();
  const [loading, setLoading] = useState(true);
  const [listTitle, setListTitle] = useState("");
  const [properties, setProperties] = useState<Property[]>([]);
  const [notFound, setNotFound] = useState(false);
  

  // Visit form state
  const [formProperty, setFormProperty] = useState<string | null>(null);
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [preferredDate, setPreferredDate] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<string | null>(null);

  useEffect(() => {
    if (!slug) return;
    (async () => {
      setLoading(true);
      const { data: list, error } = await supabase
        .from("property_lists")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();

      if (error || !list) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      setListTitle(list.title);
      setListId(list.id);
      const codes = list.property_codes as string[];
      if (codes.length === 0) {
        setProperties([]);
        setLoading(false);
        return;
      }

      const { data: props } = await supabase
        .from("imoview_properties")
        .select("id, imoview_code, property_type, transaction_type, address, neighborhood, city, state, price, area, bedrooms, bathrooms, parking_spots, photos, details")
        .in("imoview_code", codes)
        .eq("status", "active");

      setProperties((props as Property[]) ?? []);
      setLoading(false);
    })();
  }, [slug]);

  const [listId, setListId] = useState<string | null>(null);

  async function handleSubmitVisit(e: React.FormEvent) {
    e.preventDefault();
    if (!formProperty || !clientName.trim() || !clientPhone.trim() || !listId) return;
    setSubmitting(true);

    const { error } = await supabase.from("property_list_visits").insert({
      list_id: listId,
      property_code: formProperty,
      client_name: clientName.trim(),
      client_phone: clientPhone.trim(),
      preferred_date: preferredDate || null,
      message: message.trim() || null,
    });

    if (error) {
      console.error("Error submitting visit:", error);
    }

    setSubmitting(false);
    setSubmitted(formProperty);
    setFormProperty(null);
    setClientName("");
    setClientPhone("");
    setPreferredDate("");
    setMessage("");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-4">
        <Building2 className="h-16 w-16 text-muted-foreground/30 mb-4" />
        <h1 className="text-xl font-semibold text-foreground mb-2">Lista não encontrada</h1>
        <p className="text-muted-foreground">Este link pode ter expirado ou não existe mais.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-muted/50 to-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background/90 backdrop-blur border-b border-border" style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}>
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center gap-3">
          <img src={pulseLogo} alt="Pulse" className="h-8 w-8 rounded-lg shrink-0" />
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-foreground truncate">{listTitle}</h1>
            <p className="text-xs text-muted-foreground">{properties.length} imóvel(is) selecionado(s)</p>
          </div>
        </div>
      </header>

      {/* Properties Grid */}
      <main className="max-w-6xl mx-auto px-4 py-6">
        {properties.length === 0 ? (
          <div className="text-center py-16">
            <Building2 className="h-12 w-12 mx-auto text-muted-foreground/30 mb-4" />
            <p className="text-muted-foreground">Nenhum imóvel nesta lista</p>
          </div>
        ) : (
          <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
            {properties.map((prop) => {
              const photos = getPhotos(prop);
              const price = getPropertyPrice(prop);
              const isSubmitted = submitted === prop.imoview_code;
              const { description } = getPropertyExtras(prop);

              return (
                <Card key={prop.id} className="overflow-hidden hover:shadow-lg transition-shadow">
                  {/* Photo */}
                  <div className="aspect-[4/3] relative overflow-hidden">
                    <PhotoCarousel photos={photos} code={prop.imoview_code} />
                    <div className="absolute top-2 left-2 flex gap-1">
                      <Badge className="text-[10px] px-1.5 py-0.5 bg-primary text-primary-foreground">{prop.imoview_code}</Badge>
                      {prop.transaction_type && (
                        <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5">{prop.transaction_type}</Badge>
                      )}
                    </div>
                    {photos.length > 1 && (
                      <div className="absolute top-2 right-2">
                        <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0.5">
                          <ImageIcon className="h-3 w-3" /> {photos.length}
                        </Badge>
                      </div>
                    )}
                    {price && (
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3 pt-8">
                        <p className="text-lg font-bold text-white drop-shadow-md">{formatPrice(price)}</p>
                      </div>
                    )}
                  </div>

                  <CardContent className="p-4 space-y-3">
                    {prop.property_type && (
                      <p className="text-xs font-semibold text-primary">{prop.property_type}</p>
                    )}
                    {(prop.neighborhood || prop.city) && (
                      <p className="text-sm text-muted-foreground flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 shrink-0" />
                        {[prop.neighborhood, prop.city].filter(Boolean).join(", ")}
                      </p>
                    )}

                    <div className="flex items-center gap-3 text-xs text-muted-foreground">
                      {prop.bedrooms != null && <span className="flex items-center gap-1"><BedDouble className="h-3.5 w-3.5" /> {prop.bedrooms}</span>}
                      {prop.bathrooms != null && <span className="flex items-center gap-1"><Bath className="h-3.5 w-3.5" /> {prop.bathrooms}</span>}
                      {prop.parking_spots != null && <span className="flex items-center gap-1"><Car className="h-3.5 w-3.5" /> {prop.parking_spots}</span>}
                      {prop.area != null && <span className="flex items-center gap-1"><Maximize className="h-3.5 w-3.5" /> {prop.area}m²</span>}
                    </div>

                    {/* Description */}
                    {description && (
                      <p className="text-xs text-foreground/80 leading-relaxed line-clamp-4">{description}</p>
                    )}

                    {/* Visit Request */}
                    {isSubmitted ? (
                      <div className="flex items-center gap-2 p-3 rounded-lg bg-green-50 text-green-700 text-sm font-medium">
                        <CheckCircle2 className="h-5 w-5" />
                        Solicitação enviada! O corretor entrará em contato.
                      </div>
                    ) : formProperty === prop.imoview_code ? (
                      <form onSubmit={handleSubmitVisit} className="space-y-2 pt-2 border-t">
                        <p className="text-xs font-medium text-foreground">Agendar visita</p>
                        <div className="relative">
                          <User className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input placeholder="Seu nome *" value={clientName} onChange={(e) => setClientName(e.target.value)} className="pl-8 h-10 text-[16px] sm:text-sm" required />
                        </div>
                        <div className="relative">
                          <Phone className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input placeholder="WhatsApp *" value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="pl-8 h-10 text-[16px] sm:text-sm" required />
                        </div>
                        <div className="relative">
                          <Calendar className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                          <Input type="date" placeholder="Data preferida" value={preferredDate} onChange={(e) => setPreferredDate(e.target.value)} className="pl-8 h-10 text-[16px] sm:text-sm" />
                        </div>
                        <Input placeholder="Mensagem (opcional)" value={message} onChange={(e) => setMessage(e.target.value)} className="h-10 text-[16px] sm:text-sm" />
                        <div className="flex gap-2">
                          <Button type="submit" size="sm" className="flex-1 gap-1" disabled={submitting}>
                            {submitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calendar className="h-3.5 w-3.5" />}
                            Solicitar Visita
                          </Button>
                          <Button type="button" variant="ghost" size="sm" onClick={() => setFormProperty(null)}>
                            Cancelar
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <Button
                        variant="outline"
                        className="w-full gap-2"
                        onClick={() => setFormProperty(prop.imoview_code)}
                      >
                        <Calendar className="h-4 w-4" />
                        Quero Visitar
                      </Button>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        Powered by Pulse · {BRAND.name}
      </footer>
    </div>
  );
}
