import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { HelpCircle } from "lucide-react";

export function HelpGuideButton() {
  const navigate = useNavigate();

  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-8 w-8 text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent"
      onClick={() => navigate("/guia")}
      title="Guia do Sistema"
    >
      <HelpCircle className="h-5 w-5" />
    </Button>
  );
}
