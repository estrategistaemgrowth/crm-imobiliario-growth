// Dados da imobiliária que aparecem no catálogo público, no rodapé e nas mensagens.
// Troque aqui (ou pelas variáveis VITE_BRAND_* do .env) para usar com a sua marca.
const env = import.meta.env;

export const BRAND = {
  name: env.VITE_BRAND_NAME || "Sua Imobiliária",
  site: (env.VITE_BRAND_SITE || "https://www.suaimobiliaria.com.br").replace(/\/$/, ""),
  logo: "/images/logo.svg",
  creci: env.VITE_BRAND_CRECI || "",
  email: env.VITE_BRAND_EMAIL || "contato@suaimobiliaria.com.br",
  phone: { label: "(00) 0000-0000", tel: "0000000000" },
  whatsapp: [
    { label: "(00) 0000-0000 — Locação", number: "550000000000" },
    { label: "(00) 0 0000-0000 — Vendas", number: "5500000000000" },
  ],
  social: {
    instagram: env.VITE_BRAND_INSTAGRAM || "",
    youtube: env.VITE_BRAND_YOUTUBE || "",
    facebook: env.VITE_BRAND_FACEBOOK || "",
  },
  metaPixelId: env.VITE_META_PIXEL_ID || "",
};
