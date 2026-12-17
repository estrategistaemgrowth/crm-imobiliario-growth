import { useEffect } from "react";
import { CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

import { BRAND } from "@/config/brand";
export default function CatalogThankYou() {
  // Fire Meta Pixel conversion on thank-you page
  useEffect(() => {
    if ((window as any).fbq) {
      (window as any).fbq("track", "CompleteRegistration");
    }
  }, []);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="mx-auto w-20 h-20 rounded-full bg-emerald-100 flex items-center justify-center mb-6">
          <CheckCircle2 className="h-10 w-10 text-emerald-600" />
        </div>
        <img src={BRAND.logo} alt={BRAND.name} className="h-12 mx-auto mb-6" />
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Obrigado pelo seu interesse!</h1>
        <p className="text-gray-600 mb-6">
          Um dos nossos corretores entrará em contato com você em breve pelo WhatsApp.
        </p>
        <Link to="/catalog/imovel">
          <Button variant="outline">← Voltar ao catálogo</Button>
        </Link>
      </div>
    </div>
  );
}
