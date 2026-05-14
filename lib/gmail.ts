import type { GmailDraftMetadata, HiringEmailDraft } from "@/lib/types";

type GmailTokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};

type GmailDraftResponse = {
  id?: string;
  message?: {
    id?: string;
  };
};

export type GmailDraftInput = Pick<HiringEmailDraft, "to" | "subject" | "body"> & {
  from?: string;
};

const GMAIL_DRAFTS_URL = "https://mail.google.com/mail/u/0/#drafts";
const GMAIL_COMPOSE_SCOPE = "https://www.googleapis.com/auth/gmail.compose";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(
      `Missing ${name}. Configure Gmail OAuth with scope ${GMAIL_COMPOSE_SCOPE} and set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN.`
    );
  }
  return value;
}

function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function encodeSubject(value: string): string {
  const subject = sanitizeHeader(value);
  if (/^[\x00-\x7F]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function normalizeBody(value: string): string {
  return value.replace(/\r?\n/g, "\r\n");
}

export function base64UrlEncode(value: string): string {
  return Buffer.from(value, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function buildMimeMessage(input: GmailDraftInput): string {
  const headers = [
    input.from ? `From: ${sanitizeHeader(input.from)}` : null,
    `To: ${sanitizeHeader(input.to)}`,
    `Subject: ${encodeSubject(input.subject)}`,
    "MIME-Version: 1.0",
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 8bit"
  ].filter(Boolean);

  return `${headers.join("\r\n")}\r\n\r\n${normalizeBody(input.body)}`;
}

async function getGmailAccessToken(): Promise<string> {
  const clientId = requiredEnv("GOOGLE_CLIENT_ID");
  const clientSecret = requiredEnv("GOOGLE_CLIENT_SECRET");
  const refreshToken = requiredEnv("GMAIL_REFRESH_TOKEN");

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const body = (await response.json()) as GmailTokenResponse;
  if (!response.ok || !body.access_token) {
    throw new Error(body.error_description ?? body.error ?? "Failed to get Gmail access token.");
  }
  return body.access_token;
}

export async function createGmailDraft(input: GmailDraftInput): Promise<GmailDraftMetadata> {
  if (!input.to) throw new Error("Draft must have a safe recipient before creating a Gmail draft.");

  const accessToken = await getGmailAccessToken();
  const raw = base64UrlEncode(buildMimeMessage(input));
  const userId = process.env.GMAIL_USER_ID ?? "me";

  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(userId)}/drafts`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      accept: "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify({ message: { raw } })
  });
  const body = (await response.json()) as GmailDraftResponse & { error?: { message?: string } };
  if (!response.ok || !body.id) {
    throw new Error(body.error?.message ?? "Failed to create Gmail draft.");
  }

  return {
    id: body.id,
    messageId: body.message?.id,
    draftsUrl: GMAIL_DRAFTS_URL,
    createdAt: new Date().toISOString()
  };
}
