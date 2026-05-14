import { NextRequest, NextResponse } from "next/server";
import { buildFollowUpSequence, buildHiringEmail, chooseDraftVariant } from "@/lib/email";
import { bestVerifiedLeadContact } from "@/lib/resend";
import { getPipelineStore } from "@/lib/store";
import type { LeadRecord } from "@/lib/types";

export const runtime = "nodejs";

const MAX_PREPARE = 100;

type PrepareItem = {
  slug: string;
  company?: string;
  email?: string;
  reason?: string;
  lead?: LeadRecord;
};

function nowIso() {
  return new Date().toISOString();
}

function clampLimit(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return MAX_PREPARE;
  return Math.max(1, Math.min(MAX_PREPARE, Math.floor(value)));
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { slugs?: unknown; limit?: unknown };
    const slugFilter =
      Array.isArray(body.slugs) && body.slugs.every((slug) => typeof slug === "string")
        ? new Set(body.slugs)
        : null;
    const limit = clampLimit(body.limit);

    const store = getPipelineStore();
    const profile = store.getProfile();
    const candidates = store
      .getLeads()
      .filter((lead) => (slugFilter ? slugFilter.has(lead.company.slug) : true))
      .slice(0, limit);

    const prepared: PrepareItem[] = [];
    const skipped: PrepareItem[] = [];
    const timestamp = nowIso();

    for (const lead of candidates) {
      if (lead.status === "do_not_contact") {
        skipped.push({ slug: lead.company.slug, company: lead.company.name, reason: "Lead is marked do not contact." });
        continue;
      }
      if (lead.status === "sent" || lead.send?.sentAt) {
        skipped.push({ slug: lead.company.slug, company: lead.company.name, reason: "Lead has already been sent." });
        continue;
      }

      const contact = bestVerifiedLeadContact(lead);
      if (!contact || !lead.enrichment) {
        skipped.push({
          slug: lead.company.slug,
          company: lead.company.name,
          reason: "No high-confidence MX-verified email is saved for this lead."
        });
        continue;
      }

      const variant = chooseDraftVariant(lead.company, lead.fit, lead.enrichment);
      const draft = buildHiringEmail(lead.company, lead.fit, lead.enrichment, profile, variant);
      draft.to = contact.email;
      draft.sequence = buildFollowUpSequence(lead.company, draft);

      const saved = store.upsertLead({
        company: lead.company,
        fit: lead.fit,
        enrichment: lead.enrichment,
        draft,
        status: "queued",
        notes: lead.notes,
        followUpAt: draft.sequence[0]?.dueAt ?? lead.followUpAt,
        send: {
          ...lead.send,
          provider: "resend",
          queuedAt: lead.send?.queuedAt ?? timestamp,
          failedAt: undefined,
          lastError: undefined
        }
      });

      prepared.push({
        slug: saved.company.slug,
        company: saved.company.name,
        email: saved.draft?.to,
        lead: saved
      });
    }

    return NextResponse.json({ prepared, skipped, limit });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to prepare verified leads." },
      { status: 500 }
    );
  }
}
