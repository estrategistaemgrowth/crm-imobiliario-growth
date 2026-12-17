import "./lib/pre-boot-auth-cleanup"; // Must be FIRST — cleans stale tokens before SDK loads
import { createRoot } from "react-dom/client";
import "./lib/toast-error-interceptor"; // Must be before App to intercept all toast.error calls
import App from "./App.tsx";
import "./index.css";

createRoot(document.getElementById("root")!).render(<App />);
