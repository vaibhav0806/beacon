import { NextRequest, NextResponse } from "next/server";
import { buildFollowUpSequence, buildHiringEmail, chooseDraftVariant } from "@/lib/email";
import { sanitizeCompany } from "@/lib/company";
import { enrichCompany } from "@/lib/enrichment";
import { scoreCompanyFit } from "@/lib/scoring";
import { getPipelineStore } from "@/lib/store";
import type { Company } from "@/lib/types";

export const runtime = "nodejs";

function isCompany(value: unknown): value is Company {
  if (!value || typeof value !== "object") return false;
  const maybeCompany = value as Partial<Company>;
  return typeof maybeCompany.slug === "string" && typeof maybeCompany.name === "string";
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { company?: unknown };
    if (!isCompany(body.company)) {
      return NextResponse.json({ error: "Request body must include a company." }, { status: 400 });
    }

    const company = sanitizeCompany(body.company);
    const enrichment = await enrichCompany(company);
    const store = getPipelineStore();
    const profile = store.getProfile();
    const fit = scoreCompanyFit(company, enrichment);
    const variant = chooseDraftVariant(company, fit, enrichment);
    const draft = buildHiringEmail(company, fit, enrichment, profile, variant);
    draft.sequence = buildFollowUpSequence(company, draft);
    const savedLead = store.upsertLead({
      company,
      fit,
      enrichment,
      draft,
      status: "drafted",
      followUpAt: draft.sequence[0]?.dueAt ?? null
    });
    return NextResponse.json(savedLead);
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to enrich company."
      },
      { status: 500 }
    );
  }
}
