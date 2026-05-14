import type { ContactEmail, LeadRecord } from "@/lib/types";

export const MAX_BULK_SEND = 25;

const RESEND_EMAILS_ENDPOINT = "https://api.resend.com/emails";
const USER_AGENT = "beacon/0.1";

export type ResendConfig = {
  apiKey: string;
  from: string;
  replyTo?: string;
};

export type ResendEmailPayload = {
  from: string;
  to: string[];
  subject: string;
  text: string;
  reply_to?: string[];
  tags: Array<{ name: string; value: string }>;
};

export type ResendSendResult = {
  id: string;
};

export type SendabilityResult =
  | { ok: true; contact: ContactEmail }
  | { ok: false; reason: string };

export function getResendConfig(): ResendConfig {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  const replyTo = process.env.RESEND_REPLY_TO_EMAIL?.trim();
  if (!apiKey || !from) {
    throw new Error("Set RESEND_API_KEY and RESEND_FROM_EMAIL before sending.");
  }
  return { apiKey, from, replyTo: replyTo || undefined };
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function tagValue(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 256) || "unknown";
}

export function safeDraftContact(lead: LeadRecord): ContactEmail | null {
  const draftTo = lead.draft?.to ? normalizeEmail(lead.draft.to) : "";
  if (!draftTo) return null;
  return (
    verifiedLeadContacts(lead).find((email) => normalizeEmail(email.email) === draftTo) ?? null
  );
}

export function verifiedLeadContacts(lead: LeadRecord): ContactEmail[] {
  return (
    lead.enrichment?.emails.filter(
      (email) => email.safeToUse && email.confidence === "high" && email.mx === "verified"
    ) ?? []
  );
}

export function bestVerifiedLeadContact(lead: LeadRecord): ContactEmail | null {
  return verifiedLeadContacts(lead)[0] ?? null;
}

export function checkLeadSendability(lead: LeadRecord): SendabilityResult {
  if (lead.status === "do_not_contact") {
    return { ok: false, reason: "Lead is marked do not contact." };
  }
  if (lead.status === "sent" || lead.send?.sentAt) {
    return { ok: false, reason: "Lead has already been sent." };
  }
  if (lead.status !== "approved") {
    return { ok: false, reason: "Lead must be approved before sending." };
  }
  if (!lead.draft?.to || !lead.draft.subject || !lead.draft.body) {
    return { ok: false, reason: "Lead needs a complete email draft." };
  }

  const contact = safeDraftContact(lead);
  if (!contact) {
    return { ok: false, reason: "Recipient is not a high-confidence MX-verified safe email." };
  }

  return { ok: true, contact };
}

export function buildResendEmailPayload(lead: LeadRecord, config: Pick<ResendConfig, "from" | "replyTo">): ResendEmailPayload {
  if (!lead.draft) throw new Error("Lead needs an email draft.");
  return {
    from: config.from,
    to: [lead.draft.to],
    subject: lead.draft.subject,
    text: lead.draft.body,
    ...(config.replyTo ? { reply_to: [config.replyTo] } : {}),
    tags: [
      { name: "source", value: "beacon" },
      { name: "company", value: tagValue(lead.company.slug) },
      { name: "batch", value: tagValue(lead.company.batch) }
    ]
  };
}

function idempotencyKeyFor(lead: LeadRecord) {
  const approvalToken = lead.send?.approvedAt ?? lead.updatedAt;
  return tagValue(`beacon-${lead.company.slug}-${approvalToken}`).slice(0, 256);
}

async function readResendError(response: Response) {
  const text = await response.text();
  if (!text) return `${response.status} ${response.statusText}`;
  try {
    const body = JSON.parse(text) as { message?: string; error?: string; name?: string };
    return body.message ?? body.error ?? body.name ?? text;
  } catch {
    return text;
  }
}

export async function sendLeadWithResend(
  lead: LeadRecord,
  config: ResendConfig = getResendConfig()
): Promise<ResendSendResult> {
  const sendability = checkLeadSendability(lead);
  if (!sendability.ok) throw new Error(sendability.reason);

  const response = await fetch(RESEND_EMAILS_ENDPOINT, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKeyFor(lead),
      "user-agent": USER_AGENT
    },
    body: JSON.stringify(buildResendEmailPayload(lead, config))
  });

  if (!response.ok) {
    throw new Error(await readResendError(response));
  }

  const body = (await response.json()) as Partial<ResendSendResult>;
  if (!body.id) throw new Error("Resend did not return an email id.");
  return { id: body.id };
}
