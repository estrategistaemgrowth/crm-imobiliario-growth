import { toast as sonnerToast } from "sonner";

let errorCounter = 0;

function generateErrorCode(): string {
  errorCounter++;
  const timestamp = Date.now().toString(36).toUpperCase().slice(-4);
  const seq = errorCounter.toString().padStart(3, "0");
  return `ERR-${timestamp}-${seq}`;
}

// Wrap sonner's toast.error to auto-append error codes
const originalError = sonnerToast.error.bind(sonnerToast);

// API key / auth infrastructure errors that the fetch interceptor already
// handles via auto-reload — showing these as toasts only confuses users.
const SUPPRESSED_PATTERNS = [
  'unregistered api key',
  'invalid api key',
  'legacy api key',
  'missing sub claim',
  'invalid claim',
];

function isSuppressedError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return SUPPRESSED_PATTERNS.some((p) => lower.includes(p));
}

sonnerToast.error = ((message: string | React.ReactNode, data?: any) => {
  const code = generateErrorCode();

  // Only add code for string messages (not React nodes)
  if (typeof message === "string") {
    // Suppress infrastructure errors handled by auto-recovery
    if (isSuppressedError(message)) {
      console.warn(`[${code}] Suprimido (auto-recovery): ${message}`);
      return;
    }

    const desc = data?.description
      ? `${data.description} · Ref: ${code}`
      : `Ref: ${code}`;

    console.error(`[${code}] ${message}`, data?.description || "");

    return originalError(message, {
      ...data,
      description: desc,
      duration: data?.duration ?? 8000,
    });
  }

  return originalError(message, data);
}) as typeof sonnerToast.error;

export {};
