import { NextRequest, NextResponse } from "next/server";
import { getPipelineStore } from "@/lib/store";
import type { LeadRecord, LeadSendState, LeadStatus } from "@/lib/types";

export const runtime = "nodejs";

const STATUSES = new Set<LeadStatus>([
  "new",
  "shortlisted",
  "drafted",
  "queued",
  "approved",
  "sent",
  "send_failed",
  "opened",
  "follow_up_due",
  "followed_up",
  "replied",
  "interviewing",
  "do_not_contact",
  "rejected"
]);

type BulkStatusItem = {
  slug: string;
  company?: string;
  reason?: string;
  lead?: LeadRecord;
};

function nowIso() {
  return new Date().toISOString();
}

function nextSendState(lead: LeadRecord, status: LeadStatus, timestamp: string): LeadSendState | undefined {
  if (status === "queued") {
    return {
      ...lead.send,
      provider: "resend",
      queuedAt: lead.send?.queuedAt ?? timestamp,
      lastError: undefined
    };
  }
  if (status === "approved") {
    return {
      ...lead.send,
      provider: "resend",
      queuedAt: lead.send?.queuedAt ?? timestamp,
      approvedAt: timestamp,
      failedAt: undefined,
      lastError: undefined
    };
  }
  return lead.send;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { slugs?: unknown; status?: LeadStatus };
    if (!Array.isArray(body.slugs) || !body.slugs.every((slug) => typeof slug === "string")) {
      return NextResponse.json({ error: "Request body must include slugs." }, { status: 400 });
    }
    if (!body.status || !STATUSES.has(body.status)) {
      return NextResponse.json({ error: "Request body must include a valid status." }, { status: 400 });
    }

    const timestamp = nowIso();
    const store = getPipelineStore();
    const updated: BulkStatusItem[] = [];
    const skipped: BulkStatusItem[] = [];

    for (const slug of [...new Set(body.slugs)].slice(0, 50)) {
      const lead = store.getLead(slug);
      if (!lead) {
        skipped.push({ slug, reason: "Lead is not saved yet." });
        continue;
      }

      const saved = store.upsertLead({
        company: lead.company,
        fit: lead.fit,
        enrichment: lead.enrichment,
        draft: lead.draft,
        status: body.status,
        notes: lead.notes,
        followUpAt: lead.followUpAt,
        send: nextSendState(lead, body.status, timestamp)
      });
      updated.push({ slug, company: saved.company.name, lead: saved });
    }

    return NextResponse.json({ updated, skipped });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to update lead statuses." },
      { status: 500 }
    );
  }
}
