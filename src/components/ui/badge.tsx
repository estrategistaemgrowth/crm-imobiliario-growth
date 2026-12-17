import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        secondary: "border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80",
        destructive: "border-transparent bg-destructive text-destructive-foreground hover:bg-destructive/80",
        outline: "text-foreground",
        success: "border-transparent bg-success text-success-foreground",
        warning: "border-transparent bg-warning text-warning-foreground",
        // Lead status variants
        novo: "border-transparent bg-primary/10 text-primary border-primary/20",
        em_atendimento: "border-transparent bg-warning/10 text-warning border-warning/20",
        qualificado: "border-transparent bg-success/10 text-success border-success/20",
        perdido: "border-transparent bg-muted text-muted-foreground",
        duplicado: "border-transparent bg-destructive/10 text-destructive border-destructive/20",
        // Source variants
        meta_ads: "border-transparent bg-blue-500/10 text-blue-600 border-blue-500/20",
        google_ads: "border-transparent bg-red-500/10 text-red-600 border-red-500/20",
        landing_page: "border-transparent bg-purple-500/10 text-purple-600 border-purple-500/20",
        manual: "border-transparent bg-slate-500/10 text-slate-600 border-slate-500/20",
        // Level badges
        bronze: "border-transparent bg-gradient-to-r from-amber-600 to-amber-500 text-white",
        silver: "border-transparent bg-gradient-to-r from-slate-400 to-slate-300 text-slate-800",
        gold: "border-transparent bg-gradient-to-r from-yellow-500 to-amber-400 text-amber-900",
        platinum: "border-transparent bg-gradient-to-r from-slate-300 to-slate-200 text-slate-700",
        diamond: "border-transparent bg-gradient-to-r from-cyan-400 to-blue-400 text-white",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
