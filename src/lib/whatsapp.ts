import "server-only";

const GRAPH_URL = "https://graph.facebook.com";

/** Normalisasi nomor Indonesia ke format WhatsApp Cloud API (628…). */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string | null {
  const digits = String(raw || "").replace(/[^\d]/g, "");
  if (!digits) return null;
  let number = digits;
  if (number.startsWith("0")) number = `62${number.slice(1)}`;
  else if (number.startsWith("8")) number = `62${number}`;
  else if (!number.startsWith("62")) return null;
  if (number.length < 10 || number.length > 15) return null;
  return number;
}

export function whatsAppConfigured() {
  return Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);
}

export type WhatsAppSendResult =
  | { ok: true; providerMessageId: string | null }
  | { ok: false; skipped: boolean; error: string };

/**
 * Kirim pesan via WhatsApp Cloud API (Meta).
 * Bila WHATSAPP_TEMPLATE_NAME diatur, pesan dikirim sebagai template dengan body
 * parameter pertama (wajib untuk pesan inisiatif bisnis di luar jendela 24 jam).
 */
export async function sendWhatsApp(input: { to: string; body: string }): Promise<WhatsAppSendResult> {
  const token = process.env.WHATSAPP_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const version = process.env.WHATSAPP_API_VERSION || "v20.0";
  if (!token || !phoneNumberId) {
    return { ok: false, skipped: true, error: "WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID belum diatur." };
  }
  const to = normalizeWhatsAppNumber(input.to);
  if (!to) {
    return { ok: false, skipped: false, error: "Nomor WhatsApp tidak valid (gunakan 08xx atau 628xx)." };
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_NAME;
  const payload = templateName
    ? {
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: templateName,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || "id" },
          components: [{ type: "body", parameters: [{ type: "text", text: input.body }] }],
        },
      }
    : {
        messaging_product: "whatsapp",
        to,
        type: "text",
        text: { body: input.body },
      };

  try {
    const response = await fetch(`${GRAPH_URL}/${version}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await response.json().catch(() => null)) as
      | { messages?: Array<{ id?: string }>; error?: { message?: string } }
      | null;
    if (!response.ok) {
      return { ok: false, skipped: false, error: json?.error?.message ?? `HTTP ${response.status}` };
    }
    return { ok: true, providerMessageId: json?.messages?.[0]?.id ?? null };
  } catch (error) {
    return { ok: false, skipped: false, error: String(error).slice(0, 300) };
  }
}
