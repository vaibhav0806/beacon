import { normalizeBatchInput } from "@/lib/batch";
import type { BatchInfo, Company, YcRawCompany } from "@/lib/types";

const YC_OSS_BASE = "https://yc-oss.github.io/api";

export function normalizeYcCompany(raw: YcRawCompany): Company {
  const slug = raw.slug ?? raw.name?.toLowerCase().replace(/[^a-z0-9]+/g, "-") ?? "unknown";
  return {
    id: raw.id ?? 0,
    name: raw.name ?? "Unknown",
    slug,
    batch: raw.batch_name ?? raw.batch ?? "Unspecified",
    website: raw.website ?? null,
    ycUrl: raw.ycdc_url ?? raw.url ?? `https://www.ycombinator.com/companies/${slug}`,
    oneLiner: raw.one_liner ?? "",
    longDescription: raw.long_description ?? "",
    industry: raw.industry ?? "",
    subindustry: raw.subindustry ?? "",
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    teamSize: typeof raw.team_size === "number" ? raw.team_size : null,
    location: raw.all_locations ?? raw.location ?? "",
    status: raw.ycdc_status ?? raw.status ?? "",
    isHiring: raw.isHiring ?? false,
    stage: raw.stage ?? null,
    logoUrl: raw.logo_url ?? raw.small_logo_url ?? raw.small_logo_thumb_url ?? null,
    apiUrl: raw.api
  };
}

export async function fetchBatchCompanies(batchInput: string): Promise<{
  batch: BatchInfo;
  companies: Company[];
}> {
  const batch = normalizeBatchInput(batchInput);
  const response = await fetch(`${YC_OSS_BASE}/batches/${batch.slug}.json`, {
    headers: { accept: "application/json" }
  });

  if (!response.ok) {
    throw new Error(`Could not fetch ${batch.fullName} from YC OSS API (${response.status}).`);
  }

  const rawCompanies = (await response.json()) as YcRawCompany[];
  return {
    batch,
    companies: rawCompanies.map(normalizeYcCompany)
  };
}
