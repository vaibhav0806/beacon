import type { Company } from "@/lib/types";

export function sanitizeCompany(input: Company): Company {
  return {
    id: input.id,
    name: input.name,
    slug: input.slug,
    batch: input.batch,
    website: input.website,
    ycUrl: input.ycUrl,
    oneLiner: input.oneLiner,
    longDescription: input.longDescription,
    industry: input.industry,
    subindustry: input.subindustry,
    tags: input.tags,
    teamSize: input.teamSize,
    location: input.location,
    status: input.status,
    isHiring: input.isHiring,
    stage: input.stage,
    logoUrl: input.logoUrl,
    apiUrl: input.apiUrl
  };
}

