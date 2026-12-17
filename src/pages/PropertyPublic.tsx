import { useState, useEffect, useRef } from "react";
import { useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import {
  Building2, BedDouble, Bath, Car, Maximize, MapPin,
  ChevronLeft, ChevronRight, Phone, User,
  CheckCircle2, Loader2, ImageIcon, X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent } from "@/components/ui/dialog";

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

function formatPrice(value: number | null) {
  if (!value) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function getDescription(prop: Property): string | null {
  const d = prop.details;
  if (!d) return null;
  return d.descricao ?? d.Descricao ?? d.observacao ?? d.Observacao ?? d.DescricaoWeb ?? null;
}

function getExtras(prop: Property) {
  const d = prop.details;
  if (!d) return { features: [] as string[], extras: [] as { label: string; value: string }[] };

  const features: string[] = [];
  const featureKeys: Record<string, string> = {
    AceitaFinanciamento: "Aceita Financiamento",
    Piscina: "Piscina",
    Churrasqueira: "Churrasqueira",
    ArCondicionado: "Ar Condicionado",
    Mobiliado: "Mobiliado",
    Elevador: "Elevador",
    Portaria24h: "Portaria 24h",
    Academia: "Academia",
    SalaoFestas: "Salão de Festas",
    Playground: "Playground",
    Varanda: "Varanda",
  };
  for (const [key, label] of Object.entries(featureKeys)) {
    const v = d[key] ?? d[key.toLowerCase()];
    if (v === true || v === "Sim" || v === "sim" || v === "S") {
      features.push(label);
    }
  }

  const extras: { label: string; value: string }[] = [];
  const areaTotal = d.areaTotal ?? d.AreaTotal;
  if (areaTotal) extras.push({ label: "Área Total", value: `${areaTotal}m²` });
  const areaPriv = d.areaPrivativa ?? d.AreaPrivativa ?? d.AreaUtil;
  if (areaPriv) extras.push({ label: "Área Privativa", value: `${areaPriv}m²` });
  const condominio = d.valorCondominio ?? d.ValorCondominio;
  if (condominio && Number(condominio) > 0) extras.push({ label: "Condomínio", value: formatPrice(Number(condominio)) });
  const iptu = d.valorIPTU ?? d.ValorIPTU;
  if (iptu && Number(iptu) > 0) extras.push({ label: "IPTU", value: formatPrice(Number(iptu)) });

  return { features, extras };
}

/* ───────── Photo Gallery ───────── */
function PhotoGallery({ photos, code, onCtaClick }: { photos: string[]; code: string; onCtaClick?: () => void }) {
  const [idx, setIdx] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const thumbRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (thumbRef.current) {
      const el = thumbRef.current.children[idx] as HTMLElement | undefined;
      el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
    }
  }, [idx]);

  if (photos.length === 0) {
    return (
      <div className="flex aspect-[4/3] w-full items-center justify-center rounded-none bg-gray-100 sm:rounded-xl">
        <Building2 className="h-16 w-16 text-gray-300" />
      </div>
    );
  }

  return (
    <>
      <div
        className="group relative w-full cursor-pointer overflow-hidden rounded-none bg-black aspect-[4/3] sm:aspect-[16/9] sm:rounded-xl"
        onClick={() => setLightbox(true)}
      >
        <img
          src={photos[idx]}
          alt={`Imóvel ${code}`}
          className="h-full w-full object-cover"
          loading="eager"
        />
        {photos.length > 1 && (
          <>
            <button
              onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === 0 ? photos.length - 1 : i - 1)); }}
              className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-transform active:scale-95"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={(e) => { e.stopPropagation(); setIdx((i) => (i === photos.length - 1 ? 0 : i + 1)); }}
              className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white transition-transform active:scale-95"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
        <div className="absolute bottom-2 right-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-medium text-white">
            <ImageIcon className="h-3 w-3" /> {idx + 1}/{photos.length}
          </span>
        </div>
      </div>

      {photos.length > 1 && (
        <div ref={thumbRef} className="scrollbar-hide mt-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {photos.slice(0, 15).map((photo, i) => (
            <button
              key={i}
              onClick={() => setIdx(i)}
              className={cn(
                "h-14 w-14 shrink-0 overflow-hidden rounded-md border-2 transition-all sm:h-[72px] sm:w-[72px]",
                i === idx ? "border-red-500 ring-1 ring-red-400/40" : "border-transparent opacity-60 hover:opacity-100"
              )}
            >
              <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
            </button>
          ))}
        </div>
      )}

      <Dialog open={lightbox} onOpenChange={setLightbox}>
        <DialogContent className="max-h-[100vh] max-w-[100vw] rounded-none border-none bg-black p-0 [&>button]:hidden sm:max-h-[95vh] sm:max-w-[95vw] sm:rounded-lg">
          <div className="relative flex h-[100vh] w-full items-center justify-center sm:h-[85vh]">
            <img src={photos[idx]} alt={`Imóvel ${code}`} className="max-h-full max-w-full object-contain" />
            <button
              onClick={() => setLightbox(false)}
              className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/40"
            >
              <X className="h-5 w-5" />
            </button>
            {photos.length > 1 && (
              <>
                <button
                  onClick={() => setIdx((i) => (i === 0 ? photos.length - 1 : i - 1))}
                  className="absolute left-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/40"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  onClick={() => setIdx((i) => (i === photos.length - 1 ? 0 : i + 1))}
                  className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/20 text-white hover:bg-white/40"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
                <span className="absolute left-3 top-3 text-sm font-medium text-white/80">
                  {idx + 1} / {photos.length}
                </span>
              </>
            )}
            {/* CTA inside lightbox */}
            <button
              onClick={() => { setLightbox(false); onCtaClick?.(); }}
              className="group absolute bottom-4 left-4 right-4 flex items-center justify-center gap-2.5 rounded-full bg-gradient-to-r from-green-500 to-green-600 px-5 py-3.5 text-sm font-bold text-white shadow-2xl shadow-green-500/30 transition-all duration-300 hover:from-green-600 hover:to-green-700 hover:scale-[1.02] active:scale-95 sm:bottom-6 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-auto sm:px-9 sm:py-4 sm:text-base overflow-hidden animate-[pulse_2s_ease-in-out_infinite] whitespace-nowrap"
              style={{ animationDuration: "2.5s" }}
            >
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
              <img src="/images/whatsapp-icon-white.png" alt="" className="h-5 w-5 relative shrink-0" />
              <span className="relative">Falar com corretor!</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ───────── Main Component ───────── */
export default function PropertyPublic() {
  const { code } = useParams<{ code: string }>();
  const [loading, setLoading] = useState(true);
  const [property, setProperty] = useState<Property | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showLightboxForm, setShowLightboxForm] = useState(false);

  useEffect(() => {
    if (!code) return;
    (async () => {
      setLoading(true);
      const { data } = await supabase
        .from("imoview_properties")
        .select("*")
        .eq("imoview_code", code)
        .eq("status", "active")
        .maybeSingle();
      setProperty(data as Property | null);
      setLoading(false);
    })();
  }, [code]);

  const scrollToForm = () => {
    // Try to find inline form first, fallback to opening modal
    const el = document.getElementById("contact-form-mobile") || document.getElementById("contact-form");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      setShowLightboxForm(true);
    }
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !code) return;
    setSubmitting(true);
    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
      await fetch(`${supabaseUrl}/functions/v1/lead-intake`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phone: phone.trim(),
          source: "catalogo_meta",
          campaign: "CATALOG META ADS",
          property_code: code,
          lead_tags: ["CATALOG META ADS"],
          notes: `Lead gerado via catálogo Meta - Imóvel ${code}`,
        }),
      });
    } catch (err) {
      console.error("Lead intake error:", err);
    }
    setSubmitting(false);
    setSubmitted(true);
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <Loader2 className="h-8 w-8 animate-spin text-red-600" />
      </div>
    );
  }

  if (!property) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 p-4">
        <Building2 className="mb-4 h-16 w-16 text-gray-300" />
        <h1 className="mb-2 text-xl font-semibold text-gray-900">Imóvel não encontrado</h1>
        <p className="text-sm text-gray-500">Este imóvel pode não estar mais disponível.</p>
      </div>
    );
  }

  const photos = getPhotos(property);
  const description = getDescription(property);
  const { features, extras } = getExtras(property);
  const price = property.price;
  const location = [property.neighborhood, property.city, property.state].filter(Boolean).join(", ");

  if (submitted) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gray-50 px-4 text-center animate-fade-in">
        <div className="mx-auto max-w-md space-y-6">
          <img
            src={BRAND.logo}
            alt={BRAND.name}
            className="mx-auto h-12 w-auto"
          />
          <div className="flex h-20 w-20 mx-auto items-center justify-center rounded-full bg-green-50 ring-4 ring-green-200">
            <CheckCircle2 className="h-10 w-10 text-green-500" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 sm:text-3xl">Obrigado! 🎉</h1>
          <p className="text-base text-gray-600 leading-relaxed">
            Recebemos seu contato com sucesso.<br />
            Em breve, um de nossos <span className="font-semibold text-red-600">corretores</span> entrará em contato com você pelo <span className="font-semibold text-green-600">WhatsApp</span>.
          </p>
          <div className="flex items-center justify-center gap-2 text-sm text-gray-500">
            <span className="h-2.5 w-2.5 rounded-full bg-green-500 animate-pulse" />
            Tempo médio de resposta: poucos minutos
          </div>
          {property && (
            <div className="mt-4 rounded-xl border bg-white p-4 text-left shadow-sm">
              <p className="text-xs text-gray-400 mb-1">Imóvel de interesse</p>
              <p className="text-sm font-medium text-gray-900">Cód. {property.imoview_code}</p>
              {property.neighborhood && (
                <p className="text-xs text-gray-500 mt-0.5">{[property.neighborhood, property.city].filter(Boolean).join(", ")}</p>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <header
        className="sticky top-0 z-50 border-b bg-white/95 backdrop-blur-md shadow-sm"
        style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-3 py-2.5 sm:px-4">
          <div className="flex items-center gap-3">
            <a href="/catalog/imovel" className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-100 transition-colors">
              <ChevronLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ver mais imóveis</span>
              <span className="sm:hidden">Voltar</span>
            </a>
            <img
              src={BRAND.logo}
              alt={BRAND.name}
              className="h-8 w-auto sm:h-9"
            />
          </div>
          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-500">
            Cód. {property.imoview_code}
          </span>
        </div>
      </header>

      {!submitted && (
        <section className="border-b bg-green-50">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 px-3 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-bold text-gray-900">
                🔥 Gostou? Fale agora com um corretor!
              </p>
              <p className="text-xs text-gray-500 sm:text-sm">
                Atendimento rápido pelo WhatsApp sobre o imóvel {property.imoview_code}
              </p>
            </div>
            <button
              type="button"
              onClick={scrollToForm}
              className="group inline-flex items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-green-500 to-green-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-green-500/25 hover:from-green-600 hover:to-green-700 hover:shadow-xl transition-all duration-300 hover:scale-[1.02] active:scale-[0.98] w-full sm:w-auto overflow-hidden relative"
            >
              <img src="/images/whatsapp-icon-white.png" alt="" className="h-5 w-5" />
              <span className="relative">Falar com corretor</span>
            </button>
          </div>
        </section>
      )}

      <main className="mx-auto max-w-5xl pb-6 sm:px-4 sm:pb-8">
        <div className="sm:pt-4">
          <PhotoGallery photos={photos} code={property.imoview_code} onCtaClick={() => setTimeout(() => setShowLightboxForm(true), 350)} />
        </div>

        <div className="mt-4 px-3 sm:px-0">
          {/* Two-column layout: content left, form right on desktop */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* Left column: all property info */}
            <div className="space-y-5 lg:col-span-2">
              {/* Badges + Price + Location */}
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  {property.property_type && (
                    <span className="inline-block rounded-full bg-red-600 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-white">
                      {property.property_type}
                    </span>
                  )}
                  {property.transaction_type && (
                    <span className="inline-block rounded-full border border-gray-200 bg-gray-100 px-3 py-1 text-xs font-medium uppercase tracking-wide text-gray-600">
                      {property.transaction_type}
                    </span>
                  )}
                </div>
                {price && price > 0 && (
                  <h1 className="text-2xl font-bold leading-tight text-red-600 sm:text-3xl">
                    {formatPrice(price)}
                  </h1>
                )}
                {location && (
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-500">
                    <MapPin className="h-4 w-4 shrink-0 text-red-500" /> {location}
                  </p>
                )}
              </div>

              {/* Specs — horizontal scroll on mobile */}
              <div className="scrollbar-hide -mx-3 flex gap-2.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:gap-3 sm:px-0">
                {property.bedrooms != null && (
                  <div className="flex min-w-[100px] shrink-0 items-center gap-2 rounded-xl border bg-white px-3 py-2.5 shadow-sm sm:min-w-[120px] sm:px-4 sm:py-3">
                    <BedDouble className="h-5 w-5 text-red-500" />
                    <div>
                      <p className="text-base font-bold text-gray-900 sm:text-lg">{property.bedrooms}</p>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 sm:text-[11px]">Quartos</p>
                    </div>
                  </div>
                )}
                {property.bathrooms != null && (
                  <div className="flex min-w-[100px] shrink-0 items-center gap-2 rounded-xl border bg-white px-3 py-2.5 shadow-sm sm:min-w-[120px] sm:px-4 sm:py-3">
                    <Bath className="h-5 w-5 text-red-500" />
                    <div>
                      <p className="text-base font-bold text-gray-900 sm:text-lg">{property.bathrooms}</p>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 sm:text-[11px]">Banheiros</p>
                    </div>
                  </div>
                )}
                {property.parking_spots != null && (
                  <div className="flex min-w-[100px] shrink-0 items-center gap-2 rounded-xl border bg-white px-3 py-2.5 shadow-sm sm:min-w-[120px] sm:px-4 sm:py-3">
                    <Car className="h-5 w-5 text-red-500" />
                    <div>
                      <p className="text-base font-bold text-gray-900 sm:text-lg">{property.parking_spots}</p>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 sm:text-[11px]">Vagas</p>
                    </div>
                  </div>
                )}
                {property.area != null && (
                  <div className="flex min-w-[100px] shrink-0 items-center gap-2 rounded-xl border bg-white px-3 py-2.5 shadow-sm sm:min-w-[120px] sm:px-4 sm:py-3">
                    <Maximize className="h-5 w-5 text-red-500" />
                    <div>
                      <p className="text-base font-bold text-gray-900 sm:text-lg">{property.area}m²</p>
                      <p className="text-[10px] uppercase tracking-wide text-gray-400 sm:text-[11px]">Área</p>
                    </div>
                  </div>
                )}
              </div>

              {/* ── Mobile: inline contact form after specs ── */}
              <div className="lg:hidden" id="contact-form-mobile">
                <ContactForm
                  name={name} setName={setName}
                  phone={phone} setPhone={setPhone}
                  submitting={submitting} submitted={submitted}
                  formRef={formRef} onSubmit={handleSubmit}
                />
              </div>

              {description && (
                <div>
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-gray-900">
                    <span className="h-5 w-1 rounded-full bg-red-600" />
                    Descrição
                  </h2>
                  <p className="whitespace-pre-line text-sm leading-relaxed text-gray-600">
                    {description}
                  </p>
                </div>
              )}

              {extras.length > 0 && (
                <div>
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-gray-900">
                    <span className="h-5 w-1 rounded-full bg-red-600" />
                    Detalhes
                  </h2>
                  <div className="grid grid-cols-2 gap-2">
                    {extras.map((e, i) => (
                      <div key={i} className="rounded-lg border border-gray-200 bg-white px-3 py-2 shadow-sm">
                        <p className="text-[11px] uppercase tracking-wide text-gray-400">{e.label}</p>
                        <p className="text-sm font-medium text-gray-900">{e.value}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {features.length > 0 && (
                <div>
                  <h2 className="mb-2 flex items-center gap-2 text-base font-semibold text-gray-900">
                    <span className="h-5 w-1 rounded-full bg-red-600" />
                    Características
                  </h2>
                  <div className="flex flex-wrap gap-2">
                    {features.map((f, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-700 shadow-sm"
                      >
                        {f}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Right column: desktop sidebar form */}
            <div className="hidden lg:col-span-1 lg:block" id="contact-form">
              <div className="lg:sticky lg:top-20">
                <ContactForm
                  name={name} setName={setName}
                  phone={phone} setPhone={setPhone}
                  submitting={submitting} submitted={submitted}
                  formRef={formRef} onSubmit={handleSubmit}
                />
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Lightbox CTA Modal */}
      <Dialog open={showLightboxForm} onOpenChange={setShowLightboxForm}>
        <DialogContent className="mx-auto max-w-md border bg-white p-0 sm:rounded-2xl">
          <div className="p-5">
            <ContactForm
              name={name} setName={setName}
              phone={phone} setPhone={setPhone}
              submitting={submitting} submitted={submitted}
              formRef={formRef} onSubmit={handleSubmit}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ───────── Contact Form Component ───────── */
function ContactForm({
  name, setName, phone, setPhone,
  submitting, submitted, formRef, onSubmit,
}: {
  name: string; setName: (v: string) => void;
  phone: string; setPhone: (v: string) => void;
  submitting: boolean; submitted: boolean;
  formRef: React.RefObject<HTMLFormElement | null>;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <div className="space-y-4 rounded-2xl border bg-white p-4 sm:p-5 relative overflow-hidden shadow-lg">
      {/* Animated glow background */}
      <div className="absolute -top-20 -right-20 h-40 w-40 rounded-full bg-green-500/5 blur-3xl animate-pulse pointer-events-none" />

      <div className="text-center relative">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-green-50 ring-2 ring-green-100 sm:mb-3 sm:h-14 sm:w-14">
          <img src="/images/whatsapp-icon.png" alt="" className="h-7 w-7 sm:h-8 sm:w-8" />
        </div>
        <h3 className="text-lg font-bold text-gray-900 sm:text-xl">
          Fale com um Corretor
        </h3>
        <p className="mt-1 text-xs text-gray-500 sm:text-sm">
          Tire suas dúvidas agora! Resposta rápida pelo WhatsApp 💬
        </p>
      </div>

      {submitted ? (
        <div className="flex flex-col items-center gap-3 py-4 text-center sm:py-6 animate-fade-in">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-50 ring-2 ring-green-200">
            <CheckCircle2 className="h-8 w-8 text-green-500" />
          </div>
          <div>
            <p className="text-lg font-bold text-gray-900">Pronto! 🎉</p>
            <p className="mt-1 text-sm text-gray-500">
              Um corretor vai entrar em contato pelo WhatsApp em instantes.
            </p>
          </div>
        </div>
      ) : (
        <form ref={formRef} onSubmit={onSubmit} className="space-y-3 relative">
          <div className="relative">
            <User className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              placeholder="Seu nome *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-[16px] text-gray-900 placeholder:text-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-red-500 transition-all"
              required
              autoComplete="name"
            />
          </div>
          <div className="relative">
            <Phone className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
            <input
              placeholder="WhatsApp *"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="h-12 w-full rounded-xl border border-gray-200 bg-gray-50 pl-10 pr-4 text-[16px] text-gray-900 placeholder:text-gray-400 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-red-500 transition-all"
              required
              type="tel"
              inputMode="numeric"
              autoComplete="tel"
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="group relative flex h-14 w-full items-center justify-center gap-2.5 rounded-xl bg-gradient-to-r from-green-500 to-green-600 text-base font-bold text-white shadow-lg shadow-green-500/25 transition-all duration-300 hover:from-green-600 hover:to-green-700 hover:scale-[1.02] hover:shadow-xl active:scale-[0.98] disabled:opacity-50 disabled:hover:scale-100 overflow-hidden"
          >
            {submitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <img src="/images/whatsapp-icon-white.png" alt="" className="h-6 w-6" />
            )}
            <span className="relative">Quero falar com um corretor!</span>
          </button>
          <div className="flex items-center justify-center gap-1.5 pt-1">
            <span className="h-2 w-2 rounded-full bg-green-500 animate-pulse" />
            <p className="text-[11px] text-gray-400">
              Corretores online agora
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
