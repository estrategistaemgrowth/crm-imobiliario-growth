// WhatsApp Provider Abstraction Layer
// Supports Z-API today, prepared for Evolution API

export interface WhatsAppMessage {
  id: string;
  remoteJid: string;
  phone: string;
  pushName: string | null;
  text: string | null;
  type: string;
  fromMe: boolean;
  timestamp: string;
  instanceName: string;
  raw: Record<string, any>;
}

export interface WhatsAppSendTextParams {
  phone: string;
  message: string;
}

export interface WhatsAppSendTextResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface WhatsAppProviderConfig {
  instanceId: string;
  token: string;
  clientToken?: string;
  baseUrl?: string;
}

export interface WhatsAppProvider {
  name: string;
  parseInboundMessage(rawPayload: Record<string, any>): WhatsAppMessage | null;
  buildSendTextRequest(config: WhatsAppProviderConfig, params: WhatsAppSendTextParams): {
    url: string;
    headers: Record<string, string>;
    body: Record<string, any>;
  };
  parseSendTextResponse(response: Record<string, any>): WhatsAppSendTextResult;
  extractJid(rawPayload: Record<string, any>): string | null;
  extractPhone(jid: string): string;
}
