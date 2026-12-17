import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase, SUPABASE_PUBLISHABLE_KEY } from "@/lib/supabase-client";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Building2, BedDouble, Bath, Car, Maximize, MapPin,
  Search, SlidersHorizontal, X, ImageIcon, Loader2,
  User, Phone, Send,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { BRAND } from "@/config/brand";

const META_PIXEL_ID = BRAND.metaPixelId;

// Initialize Meta Pixel
function initMetaPixel() {
  if (!META_PIXEL_ID || typeof window === "undefined" || (window as any).fbq) return;
  const f = window as any;
  const n: any = function (...args: any[]) {
    if (n.callMethod) {
      n.callMethod(...args);
    } else {
      n.queue.push(args);
    }
  };
  f.fbq = n;
  if (!f._fbq) f._fbq = n;
  n.push = n;
  n.loaded = true;
  n.version = "2.0";
  n.queue = [] as any[];
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://connect.facebook.net/en_US/fbevents.js";
  document.head.appendChild(script);
  f.fbq("init", META_PIXEL_ID);
  f.fbq("track", "PageView");
}

function trackPixelEvent(event: string, data?: Record<string, any>) {
  if ((window as any).fbq) (window as any).fbq("track", event, data);
}

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <img src="/images/whatsapp-icon-white.png" alt="" className={className} />
);

interface CatalogProperty {
  id: string;
  imoview_code: string;
  property_type: string | null;
  transaction_type: string | null;
  neighborhood: string | null;
  city: string | null;
  price: number | null;
  area: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  parking_spots: number | null;
  photos: any;
  details: any;
}

function getFirstPhoto(prop: CatalogProperty): string | null {
  if (!prop.photos) return null;
  if (Array.isArray(prop.photos)) {
    const first = prop.photos[0];
    if (!first) return null;
    if (typeof first === "string") return first;
    return first.url ?? first.Url ?? first.URLArquivo ?? null;
  }
  return null;
}

function formatPrice(value: number | null) {
  if (!value) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(value);
}

const PAGE_SIZE = 24;

export default function PropertyCatalog() {
  const navigate = useNavigate();
  const [properties, setProperties] = useState<CatalogProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterCities, setFilterCities] = useState<string[]>([]);
  const [filterNeighborhoods, setFilterNeighborhoods] = useState<string[]>([]);
  const [filterPriceMin, setFilterPriceMin] = useState("");
  const [filterPriceMax, setFilterPriceMax] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  // Contact form state
  const [formName, setFormName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formSubmitting, setFormSubmitting] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  // Card-level popup form
  const [popupProperty, setPopupProperty] = useState<CatalogProperty | null>(null);
  const [popupName, setPopupName] = useState("");
  const [popupPhone, setPopupPhone] = useState("");
  const [popupSubmitting, setPopupSubmitting] = useState(false);

  // Init Meta Pixel
  useEffect(() => { initMetaPixel(); }, []);

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase
        .from("imoview_properties")
        .select("id,imoview_code,property_type,transaction_type,neighborhood,city,price,area,bedrooms,bathrooms,parking_spots,photos,details")
        .eq("status", "active")
        .neq("transaction_type", "Aluguel")
        .gt("price", 0)
        .order("price", { ascending: true });

      if (!error && data) setProperties(data as CatalogProperty[]);
      setLoading(false);
    }
    load();
  }, []);

  const types = useMemo(() => [...new Set(properties.map(p => p.property_type).filter(Boolean))].sort() as string[], [properties]);
  const cities = useMemo(() => [...new Set(properties.map(p => p.city).filter(Boolean))].sort() as string[], [properties]);
  const neighborhoods = useMemo(() => {
    const filtered = filterCities.length > 0 ? properties.filter(p => filterCities.includes(p.city || "")) : properties;
    return [...new Set(filtered.map(p => p.neighborhood).filter(Boolean))].sort() as string[];
  }, [properties, filterCities]);

  const filtered = useMemo(() => {
    const minVal = filterPriceMin ? Number(filterPriceMin.replace(/\D/g, "")) : 0;
    const maxVal = filterPriceMax ? Number(filterPriceMax.replace(/\D/g, "")) : Infinity;
    return properties.filter(p => {
      if (filterType !== "all" && p.property_type !== filterType) return false;
      if (filterCities.length > 0 && !filterCities.includes(p.city || "")) return false;
      if (filterNeighborhoods.length > 0 && !filterNeighborhoods.includes(p.neighborhood || "")) return false;
      if (p.price && (p.price < minVal || p.price > maxVal)) return false;
      if (search) {
        const q = search.toLowerCase();
        const haystack = [p.imoview_code, p.property_type, p.neighborhood, p.city].filter(Boolean).join(" ").toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [properties, filterType, filterCities, filterNeighborhoods, filterPriceMin, filterPriceMax, search]);

  const visible = filtered.slice(0, visibleCount);
  const activeFilters = [filterType !== "all" ? filterType : "", ...filterCities, ...filterNeighborhoods, filterPriceMin, filterPriceMax, search].filter(Boolean).length;

  function clearFilters() {
    setSearch("");
    setFilterType("all");
    setFilterCities([]);
    setFilterNeighborhoods([]);
    setFilterPriceMin("");
    setFilterPriceMax("");
  }

  function scrollToForm() {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = formName.trim();
    const phone = formPhone.replace(/\D/g, "");

    if (!name || phone.length < 10) {
      toast.error("Preencha seu nome e WhatsApp corretamente.");
      return;
    }

    setFormSubmitting(true);
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lead-intake`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            name,
            phone,
            source: "catalogo_site",
            lead_tags: ["CATALOGO PULSE"],
            notes: "Lead captado pelo catálogo público de imóveis",
          }),
        }
      );
      if (!res.ok) throw new Error("Erro ao enviar");
      trackPixelEvent("Lead", { content_name: "Catálogo Geral" });
      navigate("/catalog/obrigado");
    } catch {
      toast.error("Erro ao enviar. Tente novamente.");
    } finally {
      setFormSubmitting(false);
    }
  }

  async function handlePopupSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = popupName.trim();
    const phone = popupPhone.replace(/\D/g, "");

    if (!name || phone.length < 10) {
      toast.error("Preencha seu nome e WhatsApp corretamente.");
      return;
    }

    setPopupSubmitting(true);
    try {
      const res = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/lead-intake`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            name,
            phone,
            source: "catalogo_site",
            property_code: popupProperty?.imoview_code,
            lead_tags: ["CATALOGO PULSE"],
            notes: `Lead captado pelo catálogo - Imóvel ${popupProperty?.imoview_code}`,
          }),
        }
      );
      if (!res.ok) throw new Error("Erro ao enviar");
      trackPixelEvent("Lead", { content_name: `Imóvel ${popupProperty?.imoview_code}` });
      navigate("/catalog/obrigado");
    } catch {
      toast.error("Erro ao enviar. Tente novamente.");
    } finally {
      setPopupSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b shadow-sm sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img src={BRAND.logo} alt={BRAND.name} className="h-10 md:h-12" />
            <div className="hidden sm:block">
              <p className="text-sm text-gray-500">{filtered.length} imóveis disponíveis</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={scrollToForm}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-green-500 to-green-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-green-500/25 hover:from-green-600 hover:to-green-700 hover:shadow-lg transition-all duration-300 hover:scale-[1.02] active:scale-[0.98]"
            >
              <WhatsAppIcon className="h-5 w-5" />
              Falar com corretor
            </button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowFilters(!showFilters)}
              className="md:hidden"
            >
              <SlidersHorizontal className="h-4 w-4 mr-1" />
              {activeFilters > 0 && `(${activeFilters})`}
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-6">
        {/* Filters */}
        <div className={cn(
          "mb-6 space-y-3 md:space-y-0 md:flex md:flex-wrap md:gap-3 md:items-center",
          !showFilters && "hidden md:flex"
        )}>
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <Input
              placeholder="Buscar por código, tipo, bairro..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={filterType} onValueChange={setFilterType}>
            <SelectTrigger className="w-full md:w-[160px]">
              <SelectValue placeholder="Tipo" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              {types.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
          {/* Multi-select City */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full md:w-[180px] justify-between text-sm font-normal">
                {filterCities.length === 0 ? "Todas as cidades" : `${filterCities.length} cidade(s)`}
                <SlidersHorizontal className="h-3 w-3 ml-1 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[220px] p-2 max-h-64 overflow-y-auto" align="start">
              {cities.map(c => (
                <label key={c} className="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer text-sm">
                  <input
                    type="checkbox"
                    checked={filterCities.includes(c)}
                    onChange={e => {
                      if (e.target.checked) {
                        setFilterCities(prev => [...prev, c]);
                      } else {
                        setFilterCities(prev => prev.filter(x => x !== c));
                        setFilterNeighborhoods(prev => {
                          const remainingCities = filterCities.filter(x => x !== c);
                          if (remainingCities.length === 0) return [];
                          const validNeighborhoods = properties.filter(p => remainingCities.includes(p.city || "")).map(p => p.neighborhood);
                          return prev.filter(n => validNeighborhoods.includes(n));
                        });
                      }
                    }}
                    className="rounded border-gray-300"
                  />
                  {c}
                </label>
              ))}
            </PopoverContent>
          </Popover>
          {/* Multi-select Neighborhood */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-full md:w-[200px] justify-between text-sm font-normal">
                {filterNeighborhoods.length === 0 ? "Todos os bairros" : `${filterNeighborhoods.length} bairro(s)`}
                <SlidersHorizontal className="h-3 w-3 ml-1 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[240px] p-2 max-h-64 overflow-y-auto" align="start">
              {neighborhoods.map(n => (
                <label key={n} className="flex items-center gap-2 px-2 py-1.5 hover:bg-gray-50 rounded cursor-pointer text-sm">
                  <input
                    type="checkbox"
                    checked={filterNeighborhoods.includes(n)}
                    onChange={e => {
                      if (e.target.checked) {
                        setFilterNeighborhoods(prev => [...prev, n]);
                      } else {
                        setFilterNeighborhoods(prev => prev.filter(x => x !== n));
                      }
                    }}
                    className="rounded border-gray-300"
                  />
                  {n}
                </label>
              ))}
            </PopoverContent>
          </Popover>
          {/* Price inputs */}
          <Input
            type="text"
            inputMode="numeric"
            placeholder="Valor mínimo"
            value={filterPriceMin}
            onChange={e => setFilterPriceMin(e.target.value.replace(/[^\d]/g, ""))}
            className="w-full md:w-[140px]"
          />
          <Input
            type="text"
            inputMode="numeric"
            placeholder="Valor máximo"
            value={filterPriceMax}
            onChange={e => setFilterPriceMax(e.target.value.replace(/[^\d]/g, ""))}
            className="w-full md:w-[140px]"
          />
          {activeFilters > 0 && (
            <Button variant="ghost" size="sm" onClick={clearFilters}>
              <X className="h-4 w-4 mr-1" /> Limpar
            </Button>
          )}
        </div>

        {/* Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl overflow-hidden shadow-sm">
                <Skeleton className="h-48 w-full" />
                <div className="p-4 space-y-2">
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-4 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-20 text-gray-400">
            <Building2 className="h-12 w-12 mx-auto mb-3 opacity-40" />
            <p className="text-lg font-medium">Nenhum imóvel encontrado</p>
            <p className="text-sm">Tente ajustar os filtros</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {visible.map(prop => {
                const photo = getFirstPhoto(prop);
                return (
                  <div
                    key={prop.id}
                    className="bg-white rounded-xl overflow-hidden shadow-sm hover:shadow-md transition-shadow group"
                  >
                    <Link to={`/catalog/imovel/${prop.imoview_code}`}>
                      <div className="relative h-48 bg-gray-100">
                        {photo ? (
                          <img
                            src={photo}
                            alt={prop.property_type || "Imóvel"}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <ImageIcon className="h-10 w-10 text-gray-300" />
                          </div>
                        )}
                        {prop.property_type && (
                          <Badge className="absolute top-2 left-2 bg-white/90 text-gray-800 text-xs font-medium shadow-sm hover:bg-white/90">
                            {prop.property_type}
                          </Badge>
                        )}
                        <span className="absolute top-2 right-2 bg-black/60 text-white text-[10px] px-2 py-0.5 rounded-full font-mono">
                          #{prop.imoview_code}
                        </span>
                      </div>
                      <div className="p-4 pb-2">
                        {prop.price && (
                          <p className="text-lg font-bold text-red-600 mb-1">
                            {formatPrice(prop.price)}
                          </p>
                        )}
                        {(prop.neighborhood || prop.city) && (
                          <p className="text-sm text-gray-600 flex items-center gap-1 mb-2">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            {[prop.neighborhood, prop.city].filter(Boolean).join(", ")}
                          </p>
                        )}
                        <div className="flex items-center gap-4 border-t border-gray-100 pt-3 mt-1 flex-wrap">
                          {prop.area && prop.area > 0 && (
                            <div className="flex flex-col items-center text-center gap-0.5">
                              <span className="text-gray-400"><Maximize className="h-4 w-4" /></span>
                              <span className="text-sm font-semibold text-gray-800">{Number(prop.area).toLocaleString("pt-BR")} m²</span>
                              <span className="text-[10px] text-gray-400 leading-tight">Área principal</span>
                            </div>
                          )}
                          {Number(prop.details?.numerosuites ?? prop.bathrooms ?? 0) > 0 && (
                            <div className="flex flex-col items-center text-center gap-0.5">
                              <span className="text-gray-400"><Bath className="h-4 w-4" /></span>
                              <span className="text-sm font-semibold text-gray-800">{prop.details?.numerosuites ?? prop.bathrooms}</span>
                              <span className="text-[10px] text-gray-400 leading-tight">Suíte(s)</span>
                            </div>
                          )}
                          {Number(prop.bedrooms ?? prop.details?.numeroquartos ?? 0) > 0 && (
                            <div className="flex flex-col items-center text-center gap-0.5">
                              <span className="text-gray-400"><BedDouble className="h-4 w-4" /></span>
                              <span className="text-sm font-semibold text-gray-800">{prop.bedrooms ?? prop.details?.numeroquartos}</span>
                              <span className="text-[10px] text-gray-400 leading-tight">Quarto(s)</span>
                            </div>
                          )}
                          {Number(prop.parking_spots ?? prop.details?.numerovagas ?? 0) > 0 && (
                            <div className="flex flex-col items-center text-center gap-0.5">
                              <span className="text-gray-400"><Car className="h-4 w-4" /></span>
                              <span className="text-sm font-semibold text-gray-800">{prop.parking_spots ?? prop.details?.numerovagas}</span>
                              <span className="text-[10px] text-gray-400 leading-tight">Vaga(s)</span>
                            </div>
                          )}
                        </div>
                      </div>
                    </Link>
                    <div className="px-4 pb-4 pt-2 flex gap-2">
                      <Link
                        to={`/catalog/imovel/${prop.imoview_code}`}
                        className="flex-1 text-center text-sm font-medium text-red-600 hover:underline py-1"
                      >
                        Ver mais informações →
                      </Link>
                      <button
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setPopupProperty(prop);
                          setPopupName("");
                          setPopupPhone("");
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-green-500 to-green-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-green-500/20 hover:from-green-600 hover:to-green-700 transition-all duration-200 hover:scale-[1.03] active:scale-[0.97]"
                      >
                        <WhatsAppIcon className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {visibleCount < filtered.length && (
              <div className="text-center mt-8">
                <Button
                  variant="outline"
                  onClick={() => setVisibleCount(prev => prev + PAGE_SIZE)}
                >
                  Carregar mais ({filtered.length - visibleCount} restantes)
                </Button>
              </div>
            )}
          </>
        )}

        {/* WhatsApp Contact Form */}
        <div ref={formRef} className="mt-12 mb-8 max-w-lg mx-auto">
          <div className="bg-white rounded-2xl shadow-lg border p-6 md:p-8">
            <div className="text-center mb-6">
              <div className="w-14 h-14 rounded-full bg-green-50 flex items-center justify-center mx-auto mb-3 ring-2 ring-green-100">
                <WhatsAppIcon className="h-8 w-8" />
              </div>
              <h2 className="text-xl font-bold text-gray-900">Fale com um corretor</h2>
              <p className="text-sm text-gray-500 mt-1">Preencha seus dados e entraremos em contato pelo WhatsApp</p>
            </div>
            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Seu nome</label>
                <Input
                  placeholder="Digite seu nome completo"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  maxLength={100}
                  required
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 mb-1 block">Seu WhatsApp</label>
                <Input
                  placeholder="(00) 00000-0000"
                  value={formPhone}
                  onChange={e => setFormPhone(e.target.value)}
                  maxLength={20}
                  type="tel"
                  required
                />
              </div>
              <button
                type="submit"
                disabled={formSubmitting}
                className="w-full flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-green-500 to-green-600 h-14 text-base font-bold text-white shadow-lg shadow-green-500/25 hover:from-green-600 hover:to-green-700 hover:shadow-xl transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100"
              >
                {formSubmitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <WhatsAppIcon className="h-6 w-6" />
                    Quero falar com um corretor!
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Property WhatsApp Popup */}
      <Dialog open={!!popupProperty} onOpenChange={(open) => !open && setPopupProperty(null)}>
        <DialogContent className="mx-auto max-w-md border bg-white p-0 sm:rounded-2xl">
          <div className="p-5 space-y-4">
            <div className="text-center">
              <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-green-50 ring-2 ring-green-100">
                <WhatsAppIcon className="h-7 w-7" />
              </div>
              <h3 className="text-lg font-bold text-gray-900">Falar com corretor</h3>
              {popupProperty && (
                <p className="text-xs text-gray-500 mt-1">
                  Sobre o imóvel <span className="font-semibold">#{popupProperty.imoview_code}</span>
                  {popupProperty.neighborhood && ` — ${popupProperty.neighborhood}`}
                </p>
              )}
            </div>
            <form onSubmit={handlePopupSubmit} className="space-y-3">
              <div className="relative">
                <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  placeholder="Seu nome *"
                  value={popupName}
                  onChange={e => setPopupName(e.target.value)}
                  className="h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-[16px] text-gray-900 placeholder:text-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
                  required
                  autoComplete="name"
                />
              </div>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                <input
                  placeholder="WhatsApp *"
                  value={popupPhone}
                  onChange={e => setPopupPhone(e.target.value)}
                  className="h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-[16px] text-gray-900 placeholder:text-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-green-500 transition-all"
                  required
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                />
              </div>
              <button
                type="submit"
                disabled={popupSubmitting}
                className="group relative flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-green-500 to-green-600 text-base font-bold text-white shadow-lg shadow-green-500/25 transition-all duration-300 hover:from-green-600 hover:to-green-700 hover:scale-[1.02] hover:shadow-xl active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100"
              >
                {popupSubmitting ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <>
                    <WhatsAppIcon className="h-6 w-6" />
                    <span>Quero falar com um corretor!</span>
                  </>
                )}
              </button>
              <div className="flex items-center justify-center gap-1.5 pt-1">
                <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
                <p className="text-[11px] text-gray-400">Corretores online agora</p>
              </div>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* Footer */}
      <footer className="bg-gray-900 text-gray-300 mt-12">
        <div className="max-w-7xl mx-auto px-4 py-12">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {/* Imóveis */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-wider mb-4">Imóveis</h4>
              <ul className="space-y-2 text-sm">
                {[["Imóveis à Venda", "/venda"], ["Imóveis para Alugar", "/aluguel"], ["Condomínios", "/condominios"], ["Anunciar seu imóvel", "/anuncie-seu-imovel"]].map(([label, path]) => (
                  <li key={path}><a href={`${BRAND.site}${path}`} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">{label}</a></li>
                ))}
              </ul>
            </div>

            {/* Institucional */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-wider mb-4">Institucional</h4>
              <ul className="space-y-2 text-sm">
                {[["Sobre", "/sobre"], ["Fale Conosco", "/contato"], ["Política de Privacidade", "/politica-privacidade"]].map(([label, path]) => (
                  <li key={path}><a href={`${BRAND.site}${path}`} target="_blank" rel="noopener noreferrer" className="hover:text-white transition-colors">{label}</a></li>
                ))}
              </ul>
            </div>

            {/* Contatos */}
            <div>
              <h4 className="text-white font-bold text-sm uppercase tracking-wider mb-4">Contatos</h4>
              <ul className="space-y-3 text-sm">
                <li>
                  <a href={`tel:${BRAND.phone.tel}`} className="flex items-center gap-2 hover:text-white transition-colors">
                    <Phone className="h-4 w-4 text-gray-400" />
                    {BRAND.phone.label}
                  </a>
                </li>
                {BRAND.whatsapp.map((w) => (
                  <li key={w.number}>
                    <a href={`https://api.whatsapp.com/send?phone=${w.number}&text=Ol%C3%A1.`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 hover:text-white transition-colors">
                      <img src="/images/whatsapp-icon-green.png" alt="" className="h-4 w-4" />
                      {w.label}
                    </a>
                  </li>
                ))}
                <li>
                  <a href={`mailto:${BRAND.email}`} className="flex items-center gap-2 hover:text-white transition-colors">
                    <Send className="h-4 w-4 text-gray-400" />
                    {BRAND.email}
                  </a>
                </li>
              </ul>
            </div>

            {/* Logo & Redes Sociais */}
            <div className="flex flex-col items-start sm:items-end gap-4">
              <img src={BRAND.logo} alt={BRAND.name} className="h-10 brightness-0 invert" />
              {BRAND.creci && <p className="text-xs text-gray-500">{BRAND.creci}</p>}
              <div className="flex items-center gap-3 mt-2 text-sm">
                {Object.entries(BRAND.social).filter(([, url]) => url).map(([name, url]) => (
                  <a key={name} href={url} target="_blank" rel="noopener noreferrer" className="capitalize hover:text-white transition-colors">{name}</a>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-gray-800 mt-8 pt-6 text-center">
            <p className="text-xs text-gray-500">© {new Date().getFullYear()} {BRAND.name}. Todos os direitos reservados.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
