import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Badge } from "@/components/ui/badge";
import { Building, Bed, Bath, Car, Ruler, MapPin, Loader2, ImageOff } from "lucide-react";
import { cn } from "@/lib/utils";

interface PropertyData {
  imoview_code: string;
  property_type: string | null;
  transaction_type: string | null;
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  parking_spots: number | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  address: string | null;
  status: string;
  photos: any[] | null;
}

interface PropertyPopoverProps {
  propertyCode: string;
  children: React.ReactNode;
  className?: string;
  portalZIndex?: boolean;
}

export function PropertyPopover({ propertyCode, children, className, portalZIndex }: PropertyPopoverProps) {
  const [property, setProperty] = useState<PropertyData | null>(null);
  const [loading, setLoading] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [open, setOpen] = useState(false);

  async function fetchProperty() {
    if (property || notFound) return;
    setLoading(true);
    const { data } = await supabase
      .from("imoview_properties")
      .select("imoview_code, property_type, transaction_type, price, bedrooms, bathrooms, area, parking_spots, neighborhood, city, state, address, status, photos")
      .eq("imoview_code", propertyCode)
      .maybeSingle();

    if (data) {
      setProperty(data as PropertyData);
    } else {
      setNotFound(true);
    }
    setLoading(false);
  }

  function handleOpenChange(isOpen: boolean) {
    setOpen(isOpen);
    if (isOpen) fetchProperty();
  }

  const photo = property?.photos && Array.isArray(property.photos) && property.photos.length > 0
    ? (property.photos[0] as any)?.url
    : null;

  const formatPrice = (val: number) =>
    new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(val);

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild onClick={(e) => e.stopPropagation()}>
        <button className={cn("cursor-pointer", className)}>
          {children}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className={cn("w-72 p-0 overflow-hidden", portalZIndex && "z-[9999]")}
        align="start"
        side="bottom"
        onClick={(e) => e.stopPropagation()}
      >
        {loading ? (
          <div className="flex items-center justify-center p-6">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
          </div>
        ) : notFound ? (
          <div className="p-4 text-center text-sm text-muted-foreground">
            <ImageOff className="h-8 w-8 mx-auto mb-2 text-muted-foreground/50" />
            <p>Imóvel <strong>{propertyCode}</strong> não encontrado no catálogo.</p>
          </div>
        ) : property ? (
          <div>
            {/* Photo */}
            {photo ? (
              <div className="h-32 w-full overflow-hidden bg-muted">
                <img src={photo} alt={`Imóvel ${property.imoview_code}`} className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="h-20 w-full bg-muted flex items-center justify-center">
                <Building className="h-8 w-8 text-muted-foreground/30" />
              </div>
            )}

            <div className="p-3 space-y-2">
              {/* Title */}
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-sm">Cód. {property.imoview_code}</span>
                <div className="flex gap-1">
                  {property.property_type && (
                    <Badge variant="outline" className="text-[10px] py-0">{property.property_type}</Badge>
                  )}
                  {property.transaction_type && (
                    <Badge variant="secondary" className="text-[10px] py-0">{property.transaction_type}</Badge>
                  )}
                </div>
              </div>

              {/* Price */}
              {property.price && property.price > 0 && (
                <p className="text-primary font-bold text-base">{formatPrice(property.price)}</p>
              )}

              {/* Location */}
              {(property.neighborhood || property.city) && (
                <p className="text-xs text-muted-foreground flex items-center gap-1">
                  <MapPin className="h-3 w-3 shrink-0" />
                  {[property.neighborhood, property.city, property.state].filter(Boolean).join(", ")}
                </p>
              )}

              {/* Features */}
              <div className="flex items-center gap-3 text-xs text-muted-foreground pt-1">
                {property.area && property.area > 0 && (
                  <span className="flex items-center gap-1">
                    <Ruler className="h-3 w-3" />
                    {property.area}m²
                  </span>
                )}
                {property.bedrooms && property.bedrooms > 0 && (
                  <span className="flex items-center gap-1">
                    <Bed className="h-3 w-3" />
                    {property.bedrooms}
                  </span>
                )}
                {property.bathrooms && property.bathrooms > 0 && (
                  <span className="flex items-center gap-1">
                    <Bath className="h-3 w-3" />
                    {property.bathrooms}
                  </span>
                )}
                {property.parking_spots && property.parking_spots > 0 && (
                  <span className="flex items-center gap-1">
                    <Car className="h-3 w-3" />
                    {property.parking_spots}
                  </span>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
