import { useState, useEffect, useCallback } from "react";
import { AppLayout, PageHeader } from "@/components/layout/AppLayout";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Building2, Search, RefreshCw, Loader2, BedDouble, Bath,
  Car, Maximize, MapPin, DollarSign, Image as ImageIcon, MessageCircle,
  ChevronLeft, ChevronRight, Landmark, Shield, Flame,
  Sofa, PawPrint, Video, Star, Waves, Dumbbell,
  TreePine, Sparkles, Home, Calendar, ExternalLink,
  SlidersHorizontal, X, ChevronDown, ChevronUp, ListPlus, Link2, Check,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { CreateListModal } from "@/components/properties/CreateListModal";
import { MyListsDrawer } from "@/components/properties/MyListsDrawer";

const PROJECT_ID = import.meta.env.VITE_SUPABASE_PROJECT_ID;
const EDGE_BASE = `https://${PROJECT_ID}.supabase.co/functions/v1`;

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
  synced_at: string;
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

function getPhotos(prop: Property): string[] {
  if (!prop.photos) return [];
  if (Array.isArray(prop.photos)) {
    return prop.photos
      .map((p: any) => (typeof p === "string" ? p : (p.url ?? p.Url ?? p.URLArquivo ?? "")))
      .filter(Boolean);
  }
  return [];
}

const parseNum = (v: any) => {
  if (v == null) return null;
  if (typeof v === "number") return v;
  const s = String(v).replace(/\./g, "").replace(",", ".");
  const n = parseFloat(s);
  return isNaN(n) || n === 0 ? null : n;
};

const getDetail = (details: any, ...keys: string[]) => {
  if (!details) return null;
  for (const k of keys) {
    if (details[k] != null && details[k] !== "" && details[k] !== "0" && details[k] !== false) return details[k];
  }
  return null;
};

const isTruthy = (details: any, ...keys: string[]) => {
  if (!details) return false;
  for (const k of keys) {
    if (details[k] === true || details[k] === "true" || details[k] === "Sim") return true;
  }
  return false;
};

/* ─── Lazy Image with fade-in ─── */
function LazyImage({ src, alt, className }: { src: string; alt: string; className?: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <>
      {!loaded && <div className="absolute inset-0 bg-muted animate-pulse" />}
      <img
        src={src}
        alt={alt}
        className={cn(className, "transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
      />
    </>
  );
}

/* ─── Card Photo Carousel ─── */
function CardPhotoCarousel({ photos, code }: { photos: string[]; code: string }) {
  const [idx, setIdx] = useState(0);

  if (photos.length === 0) {
    return (
      <div className="w-full h-full flex items-center justify-center">
        <Building2 className="h-12 w-12 text-muted-foreground/30" />
      </div>
    );
  }

  return (
    <>
      <LazyImage src={photos[idx]} alt={`Imóvel ${code}`} className="w-full h-full object-cover" />
      {photos.length > 1 && (
        <>
          <button onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === 0 ? photos.length - 1 : i - 1)); }}
            className="absolute left-1 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === photos.length - 1 ? 0 : i + 1)); }}
            className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <ChevronRight className="h-4 w-4" />
          </button>
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 flex gap-1">
            {photos.slice(0, 8).map((_, i) => (
              <span key={i} className={cn("w-1.5 h-1.5 rounded-full", i === idx ? "bg-white" : "bg-white/50")} />
            ))}
            {photos.length > 8 && <span className="text-[9px] text-white/70">+{photos.length - 8}</span>}
          </div>
        </>
      )}
    </>
  );
}

/* ─── Skeleton Card ─── */
function PropertyCardSkeleton() {
  return (
    <div className="rounded-xl border bg-card overflow-hidden animate-pulse">
      <div className="aspect-[4/3] bg-muted" />
      <div className="p-3 space-y-2">
        <div className="h-3 bg-muted rounded w-16" />
        <div className="h-4 bg-muted rounded w-3/4" />
        <div className="h-3 bg-muted rounded w-1/2" />
        <div className="flex gap-3 pt-1">
          <div className="h-3 bg-muted rounded w-8" />
          <div className="h-3 bg-muted rounded w-8" />
          <div className="h-3 bg-muted rounded w-12" />
        </div>
      </div>
    </div>
  );
}

/* ─── Card Badges ─── */
function CardFeatureBadges({ details }: { details: any }) {
  if (!details) return null;
  const badges: { label: string; color: string }[] = [];
  if (isTruthy(details, "aceitafinanciamento")) badges.push({ label: "Financia", color: "bg-green-500/90" });
  if (isTruthy(details, "exclusivo")) badges.push({ label: "Exclusivo", color: "bg-amber-500/90" });
  if (isTruthy(details, "naplanta")) badges.push({ label: "Na Planta", color: "bg-blue-500/90" });
  if (isTruthy(details, "mobiliado")) badges.push({ label: "Mobiliado", color: "bg-purple-500/90" });
  if (isTruthy(details, "destaque")) badges.push({ label: "Destaque", color: "bg-red-500/90" });
  if (isTruthy(details, "aceitapermuta")) badges.push({ label: "Permuta", color: "bg-teal-500/90" });
  if (badges.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {badges.slice(0, 3).map((b) => (
        <span key={b.label} className={cn("text-[9px] text-white px-1.5 py-0.5 rounded font-medium", b.color)}>
          {b.label}
        </span>
      ))}
    </div>
  );
}

/* ─── Amenity Item ─── */
function AmenityItem({ icon: Icon, label }: { icon: any; label: string }) {
  return (
    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <Icon className="h-3.5 w-3.5 text-primary shrink-0" />
      <span>{label}</span>
    </div>
  );
}

/* ─── Detail Modal ─── */
function PropertyDetailContent({ property }: { property: Property }) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const photos = getPhotos(property);
  const d = property.details || {};

  const suites = getDetail(d, "numerosuites", "suites", "Suites");
  const salas = getDetail(d, "numerosalas");
  const andar = getDetail(d, "numeroandar");
  const andares = getDetail(d, "numeroandares");
  const anoconstrucao = getDetail(d, "anoconstrucao");
  const condominio = parseNum(getDetail(d, "valorcondominio", "ValorCondominio"));
  const iptu = parseNum(getDetail(d, "valoriptu", "ValorIPTU"));
  const iptuAnual = parseNum(getDetail(d, "valoriptuanual"));
  const valorm2 = parseNum(getDetail(d, "valorm2"));
  const descricao = getDetail(d, "descricao", "Descricao");
  const anotacoes = getDetail(d, "anotacoes");
  const titulo = getDetail(d, "titulo");
  const edificio = getDetail(d, "edificio", "nomecondominio", "nomeempreendimento");
  const construtora = getDetail(d, "construtora");
  const cep = getDetail(d, "cep");
  const lat = parseNum(getDetail(d, "latitude"));
  const lng = parseNum(getDetail(d, "longitude"));
  const urlVideo = getDetail(d, "urlvideo");
  const urlPublica = getDetail(d, "urlpublica");
  const posicao = getDetail(d, "posicao");

  // Amenities
  const amenities: { icon: any; label: string }[] = [];
  if (isTruthy(d, "academia")) amenities.push({ icon: Dumbbell, label: "Academia" });
  if (isTruthy(d, "piscina")) amenities.push({ icon: Waves, label: "Piscina" });
  if (isTruthy(d, "churrasqueira")) amenities.push({ icon: Flame, label: "Churrasqueira" });
  if (isTruthy(d, "espacogourmet")) amenities.push({ icon: Sparkles, label: "Espaço Gourmet" });
  if (isTruthy(d, "salaofestas")) amenities.push({ icon: Star, label: "Salão de Festas" });
  if (isTruthy(d, "salaojogos")) amenities.push({ icon: Star, label: "Salão de Jogos" });
  if (isTruthy(d, "sauna")) amenities.push({ icon: Flame, label: "Sauna" });
  if (isTruthy(d, "hidromassagem")) amenities.push({ icon: Waves, label: "Hidromassagem" });
  if (isTruthy(d, "playground")) amenities.push({ icon: TreePine, label: "Playground" });
  if (isTruthy(d, "jardim")) amenities.push({ icon: TreePine, label: "Jardim" });
  if (isTruthy(d, "quadraesportiva")) amenities.push({ icon: Dumbbell, label: "Quadra Esportiva" });
  if (isTruthy(d, "homecinema")) amenities.push({ icon: Video, label: "Home Cinema" });
  if (isTruthy(d, "lareira")) amenities.push({ icon: Flame, label: "Lareira" });
  if (isTruthy(d, "salamassagem")) amenities.push({ icon: Sparkles, label: "Sala de Massagem" });

  // Internal features
  const internalFeatures: string[] = [];
  if (isTruthy(d, "arcondicionado")) internalFeatures.push("Ar Condicionado");
  if (isTruthy(d, "closet")) internalFeatures.push("Closet");
  if (isTruthy(d, "lavabo")) internalFeatures.push("Lavabo");
  if (isTruthy(d, "despensa")) internalFeatures.push("Despensa");
  if (isTruthy(d, "lavanderia")) internalFeatures.push("Lavanderia");
  if (isTruthy(d, "areaservico")) internalFeatures.push("Área de Serviço");
  if (isTruthy(d, "armarioquarto")) internalFeatures.push("Armários nos Quartos");
  if (isTruthy(d, "armariocozinha")) internalFeatures.push("Armários na Cozinha");
  if (isTruthy(d, "armariobanheiro")) internalFeatures.push("Armários no Banheiro");
  if (isTruthy(d, "mobiliado")) internalFeatures.push("Mobiliado");
  if (isTruthy(d, "aquecedorsolar")) internalFeatures.push("Aquecedor Solar");
  if (isTruthy(d, "aquecedorgas")) internalFeatures.push("Aquecedor a Gás");
  if (isTruthy(d, "gascanalizado")) internalFeatures.push("Gás Canalizado");
  if (isTruthy(d, "quintal")) internalFeatures.push("Quintal");

  // Security
  const security: string[] = [];
  if (isTruthy(d, "portaria24horas")) security.push("Portaria 24h");
  if (isTruthy(d, "seguranca24horas")) security.push("Segurança 24h");
  if (isTruthy(d, "cercaeletrica")) security.push("Cerca Elétrica");
  if (isTruthy(d, "alarme")) security.push("Alarme");
  if (isTruthy(d, "portaoeletronico")) security.push("Portão Eletrônico");
  if (isTruthy(d, "interfone")) security.push("Interfone");
  if (isTruthy(d, "circuitotv")) security.push("Circuito TV");

  // Commercial
  const commercial: { label: string; value: string }[] = [];
  if (isTruthy(d, "aceitafinanciamento")) commercial.push({ label: "Aceita Financiamento", value: "Sim" });
  if (isTruthy(d, "aceitapermuta")) commercial.push({ label: "Aceita Permuta", value: "Sim" });
  if (isTruthy(d, "exclusivo")) commercial.push({ label: "Exclusivo", value: "Sim" });
  if (isTruthy(d, "naplanta")) commercial.push({ label: "Na Planta", value: "Sim" });
  if (isTruthy(d, "permiteanimais")) commercial.push({ label: "Permite Animais", value: "Sim" });
  if (isTruthy(d, "imovelocupado")) commercial.push({ label: "Imóvel Ocupado", value: "Sim" });
  if (posicao) commercial.push({ label: "Posição Solar", value: String(posicao) });

  return (
    <>
      <DialogHeader className="pb-2">
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Building2 className="h-5 w-5 text-primary" />
          {titulo || `Imóvel ${property.imoview_code}`}
        </DialogTitle>
      </DialogHeader>

      {/* Photo Gallery */}
      {photos.length > 0 && (
        <div className="relative rounded-lg overflow-hidden aspect-video bg-muted">
          <img src={photos[photoIndex]} alt={`Foto ${photoIndex + 1}`} className="w-full h-full object-cover" />
          {photos.length > 1 && (
            <>
              <button onClick={() => setPhotoIndex((i) => (i === 0 ? photos.length - 1 : i - 1))}
                className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70">
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button onClick={() => setPhotoIndex((i) => (i === photos.length - 1 ? 0 : i + 1))}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70">
                <ChevronRight className="h-5 w-5" />
              </button>
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 flex gap-1">
                {photos.slice(0, 12).map((_, i) => (
                  <button key={i} onClick={() => setPhotoIndex(i)}
                    className={cn("w-2 h-2 rounded-full transition-colors", i === photoIndex ? "bg-primary" : "bg-white/60")} />
                ))}
              </div>
              <span className="absolute top-2 right-2 text-xs bg-black/50 text-white px-2 py-0.5 rounded">
                {photoIndex + 1}/{photos.length}
              </span>
            </>
          )}
        </div>
      )}

      <div className="space-y-5">
        {/* Badges */}
        <div className="flex flex-wrap gap-2">
          {property.property_type && <Badge>{property.property_type}</Badge>}
          {property.transaction_type && <Badge variant="secondary">{property.transaction_type}</Badge>}
          {isTruthy(d, "aceitafinanciamento") && <Badge className="bg-green-600 text-white">Aceita Financiamento</Badge>}
          {isTruthy(d, "exclusivo") && <Badge className="bg-amber-500 text-white">Exclusivo</Badge>}
          {isTruthy(d, "naplanta") && <Badge className="bg-blue-500 text-white">Na Planta</Badge>}
          {isTruthy(d, "mobiliado") && <Badge className="bg-purple-500 text-white">Mobiliado</Badge>}
          {isTruthy(d, "permiteanimais") && <Badge variant="outline" className="gap-1"><PawPrint className="h-3 w-3" /> Pet Friendly</Badge>}
        </div>

        {/* Prices */}
        <div className="rounded-lg bg-muted/50 p-4 space-y-2">
          {(() => {
            const detailPrice = getPropertyPrice(property);
            return detailPrice ? <p className="text-2xl font-bold">{formatPrice(detailPrice)}</p> : null;
          })()}
          <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {condominio && <span className="text-muted-foreground">Condomínio: <strong className="text-foreground">{formatPrice(condominio)}</strong></span>}
            {iptu && <span className="text-muted-foreground">IPTU mensal: <strong className="text-foreground">{formatPrice(iptu)}</strong></span>}
            {iptuAnual && <span className="text-muted-foreground">IPTU anual: <strong className="text-foreground">{formatPrice(iptuAnual)}</strong></span>}
            {valorm2 && <span className="text-muted-foreground">R$/m²: <strong className="text-foreground">{formatPrice(valorm2)}</strong></span>}
          </div>
        </div>

        {/* Location */}
        <div className="space-y-1">
          {property.address && (
            <p className="text-sm flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-primary" />
              {[property.address, property.details?.numero, property.details?.complemento].filter(Boolean).join(", ")}
            </p>
          )}
          <p className="text-sm text-muted-foreground ml-6">
            {[property.neighborhood, property.city, property.state, cep].filter(Boolean).join(" · ")}
          </p>
          {edificio && (
            <p className="text-sm text-muted-foreground ml-6 flex items-center gap-1">
              <Landmark className="h-3.5 w-3.5" /> {edificio}
              {construtora && <span>· {construtora}</span>}
            </p>
          )}
        </div>

        {/* Map embed */}
        {lat && lng && lat !== 0 && lng !== 0 && (
          <div className="rounded-lg overflow-hidden border">
            <iframe
              title="Mapa"
              width="100%"
              height="200"
              loading="lazy"
              src={`https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.005},${lat - 0.003},${lng + 0.005},${lat + 0.003}&layer=mapnik&marker=${lat},${lng}`}
              className="border-0"
            />
          </div>
        )}

        {/* Room details */}
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
          {property.bedrooms != null && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <BedDouble className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{property.bedrooms}</p>
              <p className="text-[10px] text-muted-foreground">Quartos</p>
            </div>
          )}
          {suites != null && Number(suites) > 0 && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <BedDouble className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{suites}</p>
              <p className="text-[10px] text-muted-foreground">Suítes</p>
            </div>
          )}
          {property.bathrooms != null && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <Bath className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{property.bathrooms}</p>
              <p className="text-[10px] text-muted-foreground">Banheiros</p>
            </div>
          )}
          {property.parking_spots != null && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <Car className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{property.parking_spots}</p>
              <p className="text-[10px] text-muted-foreground">Vagas</p>
            </div>
          )}
          {property.area != null && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <Maximize className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{property.area}</p>
              <p className="text-[10px] text-muted-foreground">m²</p>
            </div>
          )}
          {salas && Number(salas) > 0 && (
            <div className="rounded-lg bg-muted/50 p-2.5 text-center">
              <Sofa className="h-4 w-4 mx-auto mb-0.5 text-primary" />
              <p className="text-base font-bold">{salas}</p>
              <p className="text-[10px] text-muted-foreground">Salas</p>
            </div>
          )}
        </div>

        {/* Extra info row */}
        {(andar || andares || anoconstrucao) && (
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
            {andar && <span>Andar: <strong className="text-foreground">{andar}º</strong></span>}
            {andares && Number(andares) > 0 && <span>Total andares: <strong className="text-foreground">{andares}</strong></span>}
            {anoconstrucao && Number(anoconstrucao) > 0 && (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" /> Ano construção: <strong className="text-foreground">{anoconstrucao}</strong>
              </span>
            )}
          </div>
        )}

        {/* Commercial info */}
        {commercial.length > 0 && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-semibold mb-2">Informações Comerciais</h4>
              <div className="grid grid-cols-2 gap-2">
                {commercial.map((c) => (
                  <div key={c.label} className="flex items-center justify-between rounded bg-muted/30 px-3 py-1.5 text-xs">
                    <span className="text-muted-foreground">{c.label}</span>
                    <span className="font-medium">{c.value}</span>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Amenities */}
        {amenities.length > 0 && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-semibold mb-2">Lazer e Comodidades</h4>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {amenities.map((a) => <AmenityItem key={a.label} icon={a.icon} label={a.label} />)}
              </div>
            </div>
          </>
        )}

        {/* Internal features */}
        {internalFeatures.length > 0 && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-semibold mb-2">Características Internas</h4>
              <div className="flex flex-wrap gap-1.5">
                {internalFeatures.map((f) => (
                  <Badge key={f} variant="outline" className="text-xs font-normal">{f}</Badge>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Security */}
        {security.length > 0 && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-1"><Shield className="h-4 w-4 text-primary" /> Segurança</h4>
              <div className="flex flex-wrap gap-1.5">
                {security.map((s) => (
                  <Badge key={s} variant="outline" className="text-xs font-normal">{s}</Badge>
                ))}
              </div>
            </div>
          </>
        )}

        {/* Description */}
        {descricao && (
          <>
            <Separator />
            <div>
              <h4 className="text-sm font-semibold mb-1">Descrição</h4>
              <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{String(descricao)}</p>
            </div>
          </>
        )}

        {/* Notes */}
        {anotacoes && (
          <div>
            <h4 className="text-sm font-semibold mb-1">Observações</h4>
            <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{String(anotacoes)}</p>
          </div>
        )}

        {/* Links */}
        <div className="flex flex-wrap gap-2">
          {urlVideo && (
            <a href={String(urlVideo)} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" className="gap-1.5">
                <Video className="h-3.5 w-3.5" /> Vídeo
              </Button>
            </a>
          )}
          {urlPublica && (
            <a href={String(urlPublica)} target="_blank" rel="noopener noreferrer">
              <Button variant="outline" size="sm" className="gap-1.5">
                <ExternalLink className="h-3.5 w-3.5" /> Ver no Site
              </Button>
            </a>
          )}
          {urlPublica && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-green-600 border-green-600/30 hover:bg-green-500/10"
              onClick={() => {
                const tipo = property.property_type || "Imóvel";
                const bairro = property.neighborhood || "";
                const cidade = property.city || "";
                const preco = getPropertyPrice(property);
                const precoStr = preco ? formatPrice(preco) : "";
                const quartos = property.bedrooms ? `${property.bedrooms}Q` : "";
                const area = property.area ? `${property.area}m²` : "";

                const detalhes = [tipo, quartos, area, bairro, cidade].filter(Boolean).join(" • ");
                const msg = `🏠 *${detalhes}*${precoStr ? `\n💰 ${precoStr}` : ""}\n\n👉 ${String(urlPublica)}`;

                const encoded = encodeURIComponent(msg);
                window.open(`https://wa.me/?text=${encoded}`, "_blank");
              }}
            >
              <MessageCircle className="h-3.5 w-3.5" /> Enviar via WhatsApp
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

/* ─── Main Page ─── */
export default function Properties() {
  const { isAdmin } = useAuth();
  const [properties, setProperties] = useState<Property[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [transactionFilter, setTransactionFilter] = useState("all");
  const [selectedProperty, setSelectedProperty] = useState<Property | null>(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Selection mode for creating lists
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [showCreateList, setShowCreateList] = useState(false);
  const [showMyLists, setShowMyLists] = useState(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Advanced filters
  const [neighborhoodFilter, setNeighborhoodFilter] = useState("all");
  const [cityFilter, setCityFilter] = useState("all");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [minBedrooms, setMinBedrooms] = useState("all");
  const [minBathrooms, setMinBathrooms] = useState("all");
  const [minParking, setMinParking] = useState("all");
  const [minArea, setMinArea] = useState("");
  const [maxArea, setMaxArea] = useState("");
  const [featureFilters, setFeatureFilters] = useState<string[]>([]);

  const toggleFeature = (f: string) => setFeatureFilters(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f]);

  const toggleSelectCode = (code: string) => {
    setSelectedCodes(prev => prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]);
  };

  const clearAdvanced = () => {
    setNeighborhoodFilter("all");
    setCityFilter("all");
    setMinPrice("");
    setMaxPrice("");
    setMinBedrooms("all");
    setMinBathrooms("all");
    setMinParking("all");
    setMinArea("");
    setMaxArea("");
    setFeatureFilters([]);
  };

  const hasAdvancedFilters = neighborhoodFilter !== "all" || cityFilter !== "all" || minPrice || maxPrice || minBedrooms !== "all" || minBathrooms !== "all" || minParking !== "all" || minArea || maxArea || featureFilters.length > 0;

  const PAGE_SIZE = 24;
  const [page, setPage] = useState(1);

  const LIGHT_COLUMNS = "id, imoview_code, property_type, transaction_type, address, neighborhood, city, state, price, area, bedrooms, bathrooms, parking_spots, synced_at";

  const fetchProperties = useCallback(async () => {
    setLoading(true);
    try {
      // Fetch without photos to reduce payload size (1400+ records)
      const { data, error } = await supabase
        .from("imoview_properties")
        .select(LIGHT_COLUMNS)
        .eq("status", "active")
        .order("synced_at", { ascending: false });
      if (error) console.error("Error fetching properties:", error);
      setProperties((data as Property[]) ?? []);
    } catch (err) {
      console.error("Error fetching properties:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchProperties(); }, [fetchProperties]);

  useEffect(() => {
    // Debounce realtime to avoid cascading refetches
    let timer: ReturnType<typeof setTimeout>;
    const channel = supabase
      .channel("imoview_properties_changes")
      .on("postgres_changes", { event: "*", schema: "public", table: "imoview_properties" }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => fetchProperties(), 5000);
      })
      .subscribe();
    return () => { clearTimeout(timer); supabase.removeChannel(channel); };
  }, [fetchProperties]);

  // Lazy-load photos for the currently visible page of filtered results
  const [photosMap, setPhotosMap] = useState<Record<string, any>>({});

  function getPhotosForProp(prop: Property): string[] {
    const photos = photosMap[prop.id];
    if (!photos) return [];
    return getPhotos({ ...prop, photos });
  }

  // Fetch full details + photos on demand for modal
  async function openPropertyDetail(prop: Property) {
    setSelectedProperty(prop);
    // Always fetch full details + photos for modal
    const { data } = await supabase
      .from("imoview_properties")
      .select("details, photos")
      .eq("id", prop.id)
      .maybeSingle();
    if (data) {
      const updated = { ...prop, details: data.details, photos: data.photos };
      setSelectedProperty(updated);
      setPhotosMap(prev => ({ ...prev, [prop.id]: data.photos }));
    }
  }

  async function handleSync() {
    setSyncing(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(`${EDGE_BASE}/imoview-sync-properties`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session?.access_token}` },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Erro na sincronização");
      toast.success(`Sincronização concluída: ${data.created ?? 0} novos, ${data.updated ?? 0} atualizados`);
      fetchProperties();
    } catch (err: any) { toast.error(err.message); }
    finally { setSyncing(false); }
  }

  const propertyTypes = [...new Set(properties.map(p => p.property_type).filter(Boolean))].sort();
  const transactionTypes = [...new Set(properties.map(p => p.transaction_type).filter(Boolean))].sort();
  const neighborhoods = [...new Set(properties.map(p => p.neighborhood).filter(Boolean))].sort();
  const cities = [...new Set(properties.map(p => p.city).filter(Boolean))].sort();

  const featureOptions = [
    { key: "aceitafinanciamento", label: "Aceita Financiamento" },
    { key: "aceitapermuta", label: "Aceita Permuta" },
    { key: "exclusivo", label: "Exclusivo" },
    { key: "naplanta", label: "Na Planta" },
    { key: "mobiliado", label: "Mobiliado" },
    { key: "permiteanimais", label: "Pet Friendly" },
    { key: "piscina", label: "Piscina" },
    { key: "churrasqueira", label: "Churrasqueira" },
    { key: "academia", label: "Academia" },
    { key: "portaria24horas", label: "Portaria 24h" },
    { key: "elevador", label: "Elevador" },
    { key: "sacada", label: "Sacada/Varanda" },
  ];

  // Reset pagination when filters change
  useEffect(() => { setPage(1); }, [search, typeFilter, transactionFilter, neighborhoodFilter, cityFilter, minPrice, maxPrice, minBedrooms, minBathrooms, minParking, minArea, maxArea, featureFilters]);

  const filtered = properties.filter((p) => {
    const s = search.toLowerCase();
    const matchSearch = !search ||
      p.imoview_code.toLowerCase().includes(s) ||
      (p.address ?? "").toLowerCase().includes(s) ||
      (p.neighborhood ?? "").toLowerCase().includes(s) ||
      (p.city ?? "").toLowerCase().includes(s);
    if (!matchSearch) return false;
    if (typeFilter !== "all" && p.property_type !== typeFilter) return false;
    if (transactionFilter !== "all" && p.transaction_type !== transactionFilter) return false;
    if (neighborhoodFilter !== "all" && p.neighborhood !== neighborhoodFilter) return false;
    if (cityFilter !== "all" && p.city !== cityFilter) return false;

    const price = getPropertyPrice(p);
    if (minPrice && (price == null || price < Number(minPrice))) return false;
    if (maxPrice && (price == null || price > Number(maxPrice))) return false;

    if (minBedrooms !== "all" && (p.bedrooms == null || p.bedrooms < Number(minBedrooms))) return false;
    if (minBathrooms !== "all" && (p.bathrooms == null || p.bathrooms < Number(minBathrooms))) return false;
    if (minParking !== "all" && (p.parking_spots == null || p.parking_spots < Number(minParking))) return false;

    if (minArea && (p.area == null || p.area < Number(minArea))) return false;
    if (maxArea && (p.area == null || p.area > Number(maxArea))) return false;

    for (const feat of featureFilters) {
      if (!isTruthy(p.details, feat)) return false;
    }

    return true;
  });

  // Fetch photos for visible items after filtering
  useEffect(() => {
    const visibleItems = filtered.slice(0, page * PAGE_SIZE);
    const missingIds = visibleItems.filter(p => !(p.id in photosMap)).map(p => p.id);
    if (missingIds.length === 0) return;
    let cancelled = false;
    (async () => {
      for (let i = 0; i < missingIds.length; i += 50) {
        if (cancelled) break;
        const batch = missingIds.slice(i, i + 50);
        const { data } = await supabase
          .from("imoview_properties")
          .select("id, photos")
          .in("id", batch);
        if (cancelled || !data) break;
        setPhotosMap(prev => {
          const next = { ...prev };
          data.forEach((d: any) => { next[d.id] = d.photos; });
          return next;
        });
      }
    })();
    return () => { cancelled = true; };
  }, [filtered.length, page]);

  return (
    <AppLayout>
      <PageHeader title="Imóveis" description="Carteira de imóveis sincronizada com o CRM"
        action={
          <div className="flex items-center gap-2">
            <Button variant={selectionMode ? "default" : "outline"} className="gap-2" onClick={() => {
              setSelectionMode(!selectionMode);
              if (selectionMode) setSelectedCodes([]);
            }}>
              <ListPlus className="h-4 w-4" />
              {selectionMode ? "Cancelar Seleção" : "Criar Lista"}
            </Button>
            <Button variant="outline" className="gap-2" onClick={() => setShowMyLists(true)}>
              <Link2 className="h-4 w-4" />
              Minhas Listas
            </Button>
            {isAdmin && (
              <Button onClick={handleSync} disabled={syncing} className="gap-2">
                {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                Sincronizar Imoview
              </Button>
            )}
          </div>
        }
      />

      {/* Summary */}
      <div className="grid gap-4 md:grid-cols-4 mb-6">
        {[
          { icon: Building2, color: "bg-primary/10 text-primary", value: properties.length, label: "Total de Imóveis" },
          { icon: DollarSign, color: "bg-success/10 text-success", value: properties.filter(p => p.transaction_type?.toLowerCase().includes("venda")).length, label: "Venda" },
          { icon: Home, color: "bg-accent/10 text-accent", value: properties.filter(p => p.transaction_type?.toLowerCase().includes("locação") || p.transaction_type?.toLowerCase().includes("aluguel")).length, label: "Locação" },
          { icon: ImageIcon, color: "bg-warning/10 text-warning", value: filtered.length, label: "Filtrados" },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border bg-card p-4">
            <div className="flex items-center gap-3">
              <div className={cn("w-10 h-10 rounded-lg flex items-center justify-center", kpi.color)}>
                <kpi.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">{kpi.value}</p>
                <p className="text-sm text-muted-foreground">{kpi.label}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="space-y-3 mb-6">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por código, endereço, bairro..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-[160px]"><SelectValue placeholder="Tipo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {propertyTypes.map((t) => <SelectItem key={t!} value={t!}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={transactionFilter} onValueChange={setTransactionFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue placeholder="Transação" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas transações</SelectItem>
              {transactionTypes.map((t) => <SelectItem key={t!} value={t!}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant={showAdvanced ? "default" : "outline"} size="default" className="gap-2" onClick={() => setShowAdvanced(!showAdvanced)}>
            <SlidersHorizontal className="h-4 w-4" />
            Filtros Avançados
            {hasAdvancedFilters && <Badge className="ml-1 h-5 w-5 p-0 flex items-center justify-center text-[10px] rounded-full">{featureFilters.length + (neighborhoodFilter !== "all" ? 1 : 0) + (cityFilter !== "all" ? 1 : 0) + (minPrice ? 1 : 0) + (maxPrice ? 1 : 0) + (minBedrooms !== "all" ? 1 : 0) + (minBathrooms !== "all" ? 1 : 0) + (minParking !== "all" ? 1 : 0) + (minArea ? 1 : 0) + (maxArea ? 1 : 0)}</Badge>}
            {showAdvanced ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </Button>
        </div>

        {/* Advanced Filters Panel */}
        {showAdvanced && (
          <div className="rounded-xl border bg-card p-4 space-y-4 animate-in slide-in-from-top-2 duration-200">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-primary" />
                Filtros Avançados
              </h3>
              {hasAdvancedFilters && (
                <Button variant="ghost" size="sm" onClick={clearAdvanced} className="gap-1 text-xs h-7">
                  <X className="h-3 w-3" /> Limpar filtros
                </Button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {/* City */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Cidade</label>
                <Select value={cityFilter} onValueChange={setCityFilter}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Todas" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas cidades</SelectItem>
                    {cities.map((c) => <SelectItem key={c!} value={c!}>{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Neighborhood */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground">Bairro</label>
                <Select value={neighborhoodFilter} onValueChange={setNeighborhoodFilter}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue placeholder="Todos" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos bairros</SelectItem>
                    {(cityFilter !== "all" ? neighborhoods.filter(n => properties.some(p => p.neighborhood === n && p.city === cityFilter)) : neighborhoods).map((n) => <SelectItem key={n!} value={n!}>{n}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Bedrooms */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><BedDouble className="h-3 w-3" /> Quartos (mín)</label>
                <Select value={minBedrooms} onValueChange={setMinBedrooms}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Qualquer</SelectItem>
                    {[1,2,3,4,5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Bathrooms */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Bath className="h-3 w-3" /> Banheiros (mín)</label>
                <Select value={minBathrooms} onValueChange={setMinBathrooms}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Qualquer</SelectItem>
                    {[1,2,3,4,5].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Parking */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Car className="h-3 w-3" /> Vagas (mín)</label>
                <Select value={minParking} onValueChange={setMinParking}>
                  <SelectTrigger className="h-9 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Qualquer</SelectItem>
                    {[1,2,3,4].map(n => <SelectItem key={n} value={String(n)}>{n}+</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              {/* Area placeholder for alignment */}
              <div />
            </div>

            {/* Price & Area Range */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><DollarSign className="h-3 w-3" /> Valor mínimo</label>
                <Input type="number" placeholder="Ex: 200000" value={minPrice} onChange={(e) => setMinPrice(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><DollarSign className="h-3 w-3" /> Valor máximo</label>
                <Input type="number" placeholder="Ex: 1000000" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Maximize className="h-3 w-3" /> Área mín (m²)</label>
                <Input type="number" placeholder="Ex: 50" value={minArea} onChange={(e) => setMinArea(e.target.value)} className="h-9 text-xs" />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1"><Maximize className="h-3 w-3" /> Área máx (m²)</label>
                <Input type="number" placeholder="Ex: 300" value={maxArea} onChange={(e) => setMaxArea(e.target.value)} className="h-9 text-xs" />
              </div>
            </div>

            {/* Feature Toggles */}
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground">Características</label>
              <div className="flex flex-wrap gap-2">
                {featureOptions.map((f) => (
                  <button key={f.key} onClick={() => toggleFeature(f.key)}
                    className={cn(
                      "text-xs px-3 py-1.5 rounded-full border transition-colors",
                      featureFilters.includes(f.key)
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-background text-muted-foreground border-input hover:border-primary/50"
                    )}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Result count */}
            <div className="text-xs text-muted-foreground pt-1">
              {filtered.length} imóvel(is) encontrado(s) de {properties.length}
            </div>
          </div>
        )}
      </div>

      {/* Grid */}
      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => <PropertyCardSkeleton key={i} />)}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border bg-card p-12 text-center">
          <Building2 className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="font-semibold mb-2">{properties.length === 0 ? "Nenhum imóvel sincronizado" : "Nenhum imóvel encontrado"}</h3>
          <p className="text-sm text-muted-foreground mb-4">{properties.length === 0 ? "Clique em 'Sincronizar Imoview' para importar." : "Ajuste os filtros."}</p>
          {properties.length === 0 && isAdmin && (
            <Button onClick={handleSync} disabled={syncing} className="gap-2"><RefreshCw className="h-4 w-4" /> Sincronizar agora</Button>
          )}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filtered.slice(0, page * PAGE_SIZE).map((prop) => {
              const photos = getPhotosForProp(prop);
              return (
                <div key={prop.id} className={cn(
                  "rounded-xl border bg-card overflow-hidden hover:shadow-lg transition-shadow cursor-pointer group relative",
                  selectionMode && selectedCodes.includes(prop.imoview_code) && "ring-2 ring-primary"
                )}
                  onClick={() => selectionMode ? toggleSelectCode(prop.imoview_code) : openPropertyDetail(prop)}>
                  {selectionMode && (
                    <div className="absolute top-2 right-2 z-10" onClick={(e) => e.stopPropagation()}>
                      <Checkbox
                        checked={selectedCodes.includes(prop.imoview_code)}
                        onCheckedChange={() => toggleSelectCode(prop.imoview_code)}
                        className="h-5 w-5 bg-background/80 backdrop-blur"
                      />
                    </div>
                  )}
                  <div className="aspect-[4/3] bg-muted relative overflow-hidden">
                    <CardPhotoCarousel photos={photos} code={prop.imoview_code} />
                    {/* Top-left: code + transaction */}
                    <div className="absolute top-2 left-2 flex gap-1">
                      <Badge className="text-[10px] px-1.5 py-0.5">{prop.imoview_code}</Badge>
                      {prop.transaction_type && <Badge variant="secondary" className="text-[10px] px-1.5 py-0.5">{prop.transaction_type}</Badge>}
                    </div>
                    {/* Top-right: photo count */}
                    {photos.length > 1 && (
                      <div className="absolute top-2 right-2">
                        <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0.5"><ImageIcon className="h-3 w-3" /> {photos.length}</Badge>
                      </div>
                    )}
                    {/* Bottom gradient overlay with price */}
                    {(() => {
                      const cardPrice = getPropertyPrice(prop);
                      return cardPrice ? (
                        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3 pt-8">
                          <p className="text-lg font-bold text-white drop-shadow-md">{formatPrice(cardPrice)}</p>
                        </div>
                      ) : null;
                    })()}
                  </div>
                  <div className="p-3 space-y-1.5">
                    {prop.property_type && <p className="text-xs font-medium text-primary truncate">{prop.property_type}</p>}
                    {(prop.neighborhood || prop.city) && (
                      <p className="text-sm text-muted-foreground truncate flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0" /> {[prop.neighborhood, prop.city].filter(Boolean).join(", ")}
                      </p>
                    )}
                    {prop.area != null && (
                      <p className="text-xs text-muted-foreground flex items-center gap-1"><Maximize className="h-3 w-3" /> {prop.area}m²</p>
                    )}
                    <CardFeatureBadges details={prop.details} />
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-3 text-xs text-muted-foreground">
                        {prop.bedrooms != null && <span className="flex items-center gap-1"><BedDouble className="h-3.5 w-3.5" /> {prop.bedrooms}</span>}
                        {prop.bathrooms != null && <span className="flex items-center gap-1"><Bath className="h-3.5 w-3.5" /> {prop.bathrooms}</span>}
                        {prop.parking_spots != null && <span className="flex items-center gap-1"><Car className="h-3.5 w-3.5" /> {prop.parking_spots}</span>}
                        {prop.area != null && <span className="flex items-center gap-1"><Maximize className="h-3.5 w-3.5" /> {prop.area}m²</span>}
                      </div>
                      <button
                        title="Criar lista com este imóvel"
                        className="p-1.5 rounded-full text-primary hover:bg-primary/10 transition-colors"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedCodes([prop.imoview_code]);
                          setSelectionMode(true);
                          setShowCreateList(true);
                        }}
                      >
                        <ListPlus className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {/* Load more */}
          {filtered.length > page * PAGE_SIZE && (
            <div className="flex justify-center mt-6">
              <Button variant="outline" onClick={() => setPage((p) => p + 1)} className="gap-2">
                <ChevronDown className="h-4 w-4" />
                Carregar mais ({filtered.length - page * PAGE_SIZE} restantes)
              </Button>
            </div>
          )}
        </>
      )}

      <Dialog open={!!selectedProperty} onOpenChange={(open) => !open && setSelectedProperty(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {selectedProperty && <PropertyDetailContent property={selectedProperty} />}
        </DialogContent>
      </Dialog>

      {/* Floating selection bar */}
      {selectionMode && selectedCodes.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-primary text-primary-foreground rounded-full px-6 py-3 shadow-xl flex items-center gap-4 animate-in slide-in-from-bottom-4">
          <span className="text-sm font-medium">{selectedCodes.length} imóvel(is) selecionado(s)</span>
          {editingListId ? (
            <Button size="sm" variant="secondary" className="gap-2 rounded-full" disabled={savingEdit} onClick={async () => {
              setSavingEdit(true);
              const { error } = await supabase.from("property_lists").update({ property_codes: selectedCodes }).eq("id", editingListId);
              setSavingEdit(false);
              if (error) { toast.error("Erro ao atualizar lista"); return; }
              toast.success("Lista atualizada com sucesso!");
              setSelectedCodes([]); setSelectionMode(false); setEditingListId(null);
            }}>
              {savingEdit ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Salvar Lista
            </Button>
          ) : (
            <Button size="sm" variant="secondary" className="gap-2 rounded-full" onClick={() => setShowCreateList(true)}>
              <Link2 className="h-4 w-4" />
              Gerar Lista
            </Button>
          )}
          <Button size="sm" variant="ghost" className="text-primary-foreground hover:text-primary-foreground/80 rounded-full" onClick={() => { setSelectedCodes([]); setSelectionMode(false); setEditingListId(null); }}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      <CreateListModal
        open={showCreateList}
        onOpenChange={setShowCreateList}
        selectedCodes={selectedCodes}
        onCreated={() => { setSelectedCodes([]); setSelectionMode(false); }}
      />

      <MyListsDrawer open={showMyLists} onOpenChange={setShowMyLists} onEditList={(listId, codes) => {
        setEditingListId(listId);
        setSelectedCodes(codes);
        setSelectionMode(true);
      }} />
    </AppLayout>
  );
}
