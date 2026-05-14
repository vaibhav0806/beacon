import { NextRequest, NextResponse } from "next/server";
import { fetchBatchCompanies } from "@/lib/yc";
import { scoreCompanyFit } from "@/lib/scoring";
import { getPipelineStore } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const batch = request.nextUrl.searchParams.get("batch") ?? "P26";

  try {
    const store = getPipelineStore();
    const result = await fetchBatchCompanies(batch);
    const savedLeadsBySlug = new Map(store.getLeads().map((lead) => [lead.company.slug, lead]));
    const companies = result.companies
      .map((company) => {
        const saved = savedLeadsBySlug.get(company.slug);
        const fit = scoreCompanyFit(company, saved?.enrichment);
        return {
          ...company,
          fit,
          lead: saved ?? null
        };
      })
      .sort((a, b) => b.fit.score - a.fit.score);

    return NextResponse.json({
      batch: result.batch,
      companies
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Failed to fetch YC batch."
      },
      { status: 400 }
    );
  }
}
