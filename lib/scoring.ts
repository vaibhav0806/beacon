import type { Company, EnrichmentResult, FitScore, FitTier } from "@/lib/types";

const MATCH_GROUPS = [
  {
    reason: "Blockchain/crypto overlap",
    points: 25,
    proof: "Built blockchain-facing Go services at CoinDCX/Okto and Web3 integrations at PushChain/Instadapp.",
    keywords: [
      "crypto",
      "blockchain",
      "web3",
      "wallet",
      "defi",
      "ethereum",
      "solana",
      "payments",
      "fintech",
      "stablecoin",
      "trading",
      "onchain"
    ]
  },
  {
    reason: "Backend/infrastructure overlap",
    points: 20,
    proof: "Shipped Go microservices, backend-for-frontend services, and scalable product infrastructure.",
    keywords: [
      "infrastructure",
      "developer tools",
      "devtools",
      "api",
      "backend",
      "database",
      "distributed",
      "cloud",
      "platform",
      "observability",
      "security"
    ]
  },
  {
    reason: "AI/automation overlap",
    points: 14,
    proof: "Built agent/orchestration and automation projects across Go, TypeScript, and Python.",
    keywords: ["ai", "agent", "automation", "workflow", "assistant", "llm", "data", "scraper"]
  },
  {
    reason: "Product/full-stack overlap",
    points: 10,
    proof: "Has shipped TypeScript, Next.js, React, Node.js, and product-facing Web3 systems.",
    keywords: ["saas", "productivity", "collaboration", "dashboard", "workflow", "b2b", "operations"]
  }
];

function companyText(company: Company, enrichment?: EnrichmentResult): string {
  return [
    company.name,
    company.oneLiner,
    company.longDescription,
    company.industry,
    company.subindustry,
    company.tags.join(" "),
    company.location,
    company.stage ?? "",
    enrichment?.founders.map((founder) => founder.bio ?? "").join(" ") ?? "",
    enrichment?.hiringSignals.map((signal) => signal.title).join(" ") ?? ""
  ]
    .join(" ")
    .toLowerCase();
}

function hasAny(text: string, keywords: string[]) {
  return keywords.some((keyword) => text.includes(keyword));
}

function tierForScore(score: number): FitTier {
  if (score >= 90) return "A+";
  if (score >= 78) return "A";
  if (score >= 60) return "B";
  return "C";
}

function founderSignalsFor(enrichment?: EnrichmentResult): string[] {
  if (!enrichment) return [];
  const founderText = enrichment.founders
    .map((founder) => [founder.name, founder.role, founder.bio].filter(Boolean).join(" "))
    .join(" ")
    .toLowerCase();
  if (!founderText) return [];

  const signals: string[] = [];
  if (
    hasAny(founderText, [
      "coinbase",
      "crypto",
      "blockchain",
      "web3",
      "devtools",
      "developer tooling",
      "infra",
      "infrastructure",
      "backend",
      "platform"
    ])
  ) {
    signals.push("Founder background overlaps with crypto/devtools/infra");
  }
  if (hasAny(founderText, ["founder", "yc", "startup", "built", "engineer"])) {
    signals.push("Founder profile suggests technical startup execution");
  }
  return signals;
}

function hiringSignalsFor(enrichment?: EnrichmentResult): string[] {
  if (!enrichment) return [];
  return enrichment.hiringSignals.map((signal) => signal.title);
}

export function scoreCompanyFit(company: Company, enrichment?: EnrichmentResult): FitScore {
  const text = companyText(company, enrichment);
  const reasons: string[] = [];
  const proofPoints: string[] = [];
  const founderSignals = founderSignalsFor(enrichment);
  const hiringSignals = hiringSignalsFor(enrichment);
  let score = 35;

  for (const group of MATCH_GROUPS) {
    if (hasAny(text, group.keywords)) {
      score += group.points;
      reasons.push(group.reason);
      proofPoints.push(group.proof);
    }
  }

  if (company.isHiring) {
    score += 8;
    reasons.push("Currently marked hiring");
  }

  if (company.status.toLowerCase() === "active") {
    score += 5;
  } else if (["acquired", "inactive", "public"].includes(company.status.toLowerCase())) {
    score -= 22;
  }

  if (company.stage?.toLowerCase() === "early") {
    score += 5;
  }

  if (company.teamSize !== null && company.teamSize <= 12) {
    score += 8;
    reasons.push("Early-team ownership fit");
  } else if (company.teamSize !== null && company.teamSize > 50) {
    score -= 10;
  }

  if (company.location.toLowerCase().includes("remote")) {
    score += 3;
  }

  if (founderSignals.length) {
    score += Math.min(14, founderSignals.length * 7);
    reasons.push("Founder-first relevance");
    proofPoints.push("Founder background has overlap with Vaibhav's crypto, backend, or infra work.");
  }

  if (hiringSignals.length) {
    score += Math.min(14, hiringSignals.length * 7);
    reasons.push("Relevant engineering role detected");
    proofPoints.push(`Detected relevant role: ${hiringSignals[0]}.`);
  }

  if (!company.isHiring) {
    score -= 3;
  }

  if (reasons.length === 0) {
    reasons.push("Weak explicit overlap");
  }

  const normalizedScore = Math.max(0, Math.min(100, score));

  return {
    score: normalizedScore,
    tier: tierForScore(normalizedScore),
    reasons: [...new Set(reasons)].slice(0, 5),
    proofPoints: [...new Set(proofPoints)].slice(0, 4),
    founderSignals: [...new Set(founderSignals)],
    hiringSignals: [...new Set(hiringSignals)]
  };
}
