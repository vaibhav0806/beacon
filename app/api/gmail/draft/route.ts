import { NextRequest, NextResponse } from "next/server";
import { sanitizeCompany } from "@/lib/company";
import { createGmailDraft } from "@/lib/gmail";
import { getPipelineStore } from "@/lib/store";
import type { Company, FitScore, HiringEmailDraft } from "@/lib/types";

export const runtime = "nodejs";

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

function isDraft(value: unknown): value is HiringEmailDraft {
  if (!value || typeof value !== "object") return false;
  const draft = value as Partial<HiringEmailDraft>;
  return typeof draft.to === "string" && typeof draft.subject === "string" && typeof draft.body === "string";
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      company?: unknown;
      fit?: unknown;
      draft?: unknown;
      followUpAt?: string | null;
    };

    if (!isCompany(body.company) || !isFit(body.fit) || !isDraft(body.draft)) {
      return NextResponse.json({ error: "Request body must include company, fit, and draft." }, { status: 400 });
    }

    if (!body.draft.to) {
      return NextResponse.json({ error: "No safe recipient is available for this draft." }, { status: 400 });
    }

    const store = getPipelineStore();
    const profile = store.getProfile();
    const gmail = await createGmailDraft({
      from: profile.email,
      to: body.draft.to,
      subject: body.draft.subject,
      body: body.draft.body
    });
    const company = sanitizeCompany(body.company);
    const saved = store.upsertLead({
      company,
      fit: body.fit,
      draft: { ...body.draft, gmail },
      status: "drafted",
      followUpAt: body.followUpAt
    });

    return NextResponse.json(saved);
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to create Gmail draft." },
      { status: 500 }
    );
  }
}
