import type { WhatsAppProvider, WhatsAppMessage, WhatsAppProviderConfig, WhatsAppSendTextParams, WhatsAppSendTextResult } from "./types";

export const ZApiProvider: WhatsAppProvider = {
  name: "z-api",

  parseInboundMessage(raw: Record<string, any>): WhatsAppMessage | null {
    // Z-API sends different event types; we only care about messages
    const isMsg = raw.isStatusReply === false || raw.text || raw.type;
    if (!isMsg) return null;

    const phone = raw.phone ?? this.extractPhone(raw.from ?? "");
    const jid = raw.from ?? raw.chatId ?? "";

    return {
      id: raw.id?.id ?? raw.messageId ?? raw.id ?? "",
      remoteJid: jid,
      phone,
      pushName: raw.senderName ?? raw.pushName ?? null,
      text: raw.text?.message ?? raw.body ?? raw.text ?? null,
      type: raw.type ?? "text",
      fromMe: raw.fromMe ?? false,
      timestamp: raw.momment ? new Date(raw.momment * 1000).toISOString() : new Date().toISOString(),
      instanceName: "", // filled by caller
      raw,
    };
  },

  buildSendTextRequest(config: WhatsAppProviderConfig, params: WhatsAppSendTextParams) {
    return {
      url: `https://api.z-api.io/instances/${config.instanceId}/token/${config.token}/send-text`,
      headers: {
        "Content-Type": "application/json",
        ...(config.clientToken ? { "Client-Token": config.clientToken } : {}),
      },
      body: {
        phone: params.phone,
        message: params.message,
      },
    };
  },

  parseSendTextResponse(response: Record<string, any>): WhatsAppSendTextResult {
    if (response.zapiMessageId || response.messageId) {
      return { success: true, messageId: response.zapiMessageId ?? response.messageId };
    }
    return { success: false, error: response.error ?? "Unknown error" };
  },

  extractJid(raw: Record<string, any>): string | null {
    return raw.from ?? raw.chatId ?? null;
  },

  extractPhone(jid: string): string {
    // Z-API JIDs: 5547999990000@c.us or 5547999990000@lid
    return jid.replace(/@.*$/, "").replace(/[^0-9]/g, "");
  },
};
