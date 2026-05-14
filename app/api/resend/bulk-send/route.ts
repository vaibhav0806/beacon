import { NextRequest, NextResponse } from "next/server";
import { checkLeadSendability, getResendConfig, MAX_BULK_SEND, sendLeadWithResend } from "@/lib/resend";
import { getPipelineStore } from "@/lib/store";
import type { LeadRecord } from "@/lib/types";

export const runtime = "nodejs";

type BulkSendItem = {
  slug: string;
  company?: string;
  email?: string;
  id?: string;
  reason?: string;
  lead?: LeadRecord;
};

function nowIso() {
  return new Date().toISOString();
}

function clampLimit(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return MAX_BULK_SEND;
  return Math.max(1, Math.min(MAX_BULK_SEND, Math.floor(value)));
}

function dayFourFollowUp(lead: LeadRecord) {
  return lead.draft?.sequence.find((touch) => touch.dayOffset === 4)?.dueAt ?? lead.followUpAt;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { slugs?: unknown; limit?: unknown };
    const slugFilter =
      Array.isArray(body.slugs) && body.slugs.every((slug) => typeof slug === "string")
        ? new Set(body.slugs)
        : null;
    const limit = clampLimit(body.limit);

    const config = getResendConfig();
    const store = getPipelineStore();
    const candidates = store
      .getLeads()
      .filter((lead) => (slugFilter ? slugFilter.has(lead.company.slug) : lead.status === "approved"))
      .slice(0, limit);

    const sent: BulkSendItem[] = [];
    const failed: BulkSendItem[] = [];
    const skipped: BulkSendItem[] = [];

    for (const lead of candidates) {
      const sendability = checkLeadSendability(lead);
      if (!sendability.ok) {
        skipped.push({
          slug: lead.company.slug,
          company: lead.company.name,
          email: lead.draft?.to,
          reason: sendability.reason
        });
        continue;
      }

      try {
        const result = await sendLeadWithResend(lead, config);
        const timestamp = nowIso();
        const saved = store.upsertLead({
          company: lead.company,
          fit: lead.fit,
          enrichment: lead.enrichment,
          draft: lead.draft,
          status: "sent",
          notes: lead.notes,
          followUpAt: dayFourFollowUp(lead),
          send: {
            ...lead.send,
            provider: "resend",
            providerMessageId: result.id,
            sentAt: timestamp,
            failedAt: undefined,
            lastError: undefined
          }
        });
        sent.push({
          slug: saved.company.slug,
          company: saved.company.name,
          email: saved.draft?.to,
          id: result.id,
          lead: saved
        });
      } catch (error) {
        const timestamp = nowIso();
        const reason = error instanceof Error ? error.message : "Resend send failed.";
        const saved = store.upsertLead({
          company: lead.company,
          fit: lead.fit,
          enrichment: lead.enrichment,
          draft: lead.draft,
          status: "send_failed",
          notes: lead.notes,
          followUpAt: lead.followUpAt,
          send: {
            ...lead.send,
            provider: "resend",
            failedAt: timestamp,
            lastError: reason
          }
        });
        failed.push({
          slug: saved.company.slug,
          company: saved.company.name,
          email: saved.draft?.to,
          reason,
          lead: saved
        });
      }
    }

    return NextResponse.json({
      requested: slugFilter?.size ?? candidates.length,
      attempted: candidates.length,
      limit,
      sent,
      failed,
      skipped
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to bulk send with Resend." },
      { status: 500 }
    );
  }
}
