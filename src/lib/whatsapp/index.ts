import type { WhatsAppProvider } from "./types";
import { ZApiProvider } from "./zapi-provider";

export type { WhatsAppProvider, WhatsAppMessage, WhatsAppProviderConfig, WhatsAppSendTextParams, WhatsAppSendTextResult } from "./types";

const providers: Record<string, WhatsAppProvider> = {
  "z-api": ZApiProvider,
};

/**
 * Factory to get the correct WhatsApp provider.
 * Default is "z-api".
 */
export function getWhatsAppProvider(name: string = "z-api"): WhatsAppProvider {
  const provider = providers[name];
  if (!provider) {
    throw new Error(`Unknown WhatsApp provider: ${name}. Available: ${Object.keys(providers).join(", ")}`);
  }
  return provider;
}

export { ZApiProvider } from "./zapi-provider";
