import { NextRequest, NextResponse } from "next/server";
import { sanitizeCompany } from "@/lib/company";
import { getPipelineStore } from "@/lib/store";
import type { Company, EnrichmentResult, FitScore, HiringEmailDraft, LeadSendState, LeadStatus } from "@/lib/types";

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

function isCompany(value: unknown): value is Company {
  if (!value || typeof value !== "object") return false;
  const company = value as Partial<Company>;
  return typeof company.slug === "string" && typeof company.name === "string";
}

function isFit(value: unknown): value is FitScore {
  if (!value || typeof value !== "object") return false;
  const fit = value as Partial<FitScore>;
  return typeof fit.score === "number" && typeof fit.tier === "string";
}

export function GET() {
  return NextResponse.json({ leads: getPipelineStore().getLeads() });
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      company?: unknown;
      fit?: unknown;
      status?: LeadStatus;
      notes?: string;
      followUpAt?: string | null;
      enrichment?: EnrichmentResult;
      draft?: HiringEmailDraft;
      send?: LeadSendState;
    };
    if (!isCompany(body.company) || !isFit(body.fit)) {
      return NextResponse.json({ error: "Request body must include company and fit." }, { status: 400 });
    }
    if (body.status && !STATUSES.has(body.status)) {
      return NextResponse.json({ error: "Invalid lead status." }, { status: 400 });
    }

    const company = sanitizeCompany(body.company);
    const saved = getPipelineStore().upsertLead({
      company,
      fit: body.fit,
      enrichment: body.enrichment,
      draft: body.draft,
      status: body.status,
      notes: body.notes,
      followUpAt: body.followUpAt,
      send: body.send
    });

    return NextResponse.json(saved);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save lead." },
      { status: 500 }
    );
  }
}
