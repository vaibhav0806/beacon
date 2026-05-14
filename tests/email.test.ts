import { describe, expect, it } from "vitest";
import { buildFollowUpSequence, buildHiringEmail, chooseDraftVariant } from "@/lib/email";
import type { Company, EnrichmentResult, FitScore } from "@/lib/types";

const company: Company = {
  id: 29155,
  name: "jo",
  slug: "jo",
  batch: "Spring 2026",
  website: "https://askjo.ai",
  ycUrl: "https://www.ycombinator.com/companies/jo",
  oneLiner: "A new personal AI that actually knows you.",
  longDescription: "A personal AI that runs on your Mac and private cloud.",
  industry: "Consumer",
  subindustry: "Consumer -> AI",
  tags: ["AI", "AI Assistant", "Consumer"],
  teamSize: 2,
  location: "Menlo Park, CA",
  status: "Active",
  isHiring: false,
  stage: "Early"
};

const fit: FitScore = {
  score: 86,
  tier: "A",
  reasons: ["AI/automation overlap", "Early-team ownership fit"],
  proofPoints: ["Built agent/orchestration systems in Go", "Backend infra at CoinDCX/Okto"],
  founderSignals: [],
  hiringSignals: []
};

const enrichment: EnrichmentResult = {
  companySlug: "jo",
  founders: [{ name: "Pradeep Elankumaran", role: "Founder" }],
  emails: [
    {
      email: "founders@askjo.ai",
      source: "https://askjo.ai",
      type: "founder",
      confidence: "high",
      sourceKind: "official-site",
      mx: "verified",
      reason: "personal/work email on official site with MX",
      safeToUse: true
    }
  ],
  emailCandidates: [],
  rejectedEmails: [],
  socials: {},
  checkedUrls: ["https://askjo.ai"],
  errors: [],
  hiringSignals: []
};

describe("buildHiringEmail", () => {
  it("creates a concise founder-specific hiring email with Vaibhav's proof links", () => {
    const draft = buildHiringEmail(company, fit, enrichment);

    expect(draft.subject).toBe("Early engineer interest - jo");
    expect(draft.to).toBe("founders@askjo.ai");
    expect(draft.body).toContain("Hi,");
    expect(draft.body).not.toContain("Hi Pradeep,");
    expect(draft.body).toContain("CoinDCX/Okto, VALA, Instadapp, Push Chain");
    expect(draft.body).toContain("Wallet Experience infra");
    expect(draft.body).toContain("https://calendly.com/vaibhav-pandey0806/30min");
    expect(draft.body).toContain("https://github.com/vaibhav0806");
    expect(draft.body).toContain("I’m looking for full-time early engineer, or founding engineer roles.");
    expect(draft.body.length).toBeLessThan(1500);
  });

  it("chooses segmented draft variants from company and hiring signals", () => {
    expect(chooseDraftVariant(company, fit, enrichment)).toBe("ai-agents");
    expect(
      chooseDraftVariant(
        { ...company, tags: ["Crypto"], industry: "Fintech", oneLiner: "Wallet API" },
        fit,
        enrichment
      )
    ).toBe("crypto-fintech");
    expect(
      chooseDraftVariant(company, fit, {
        ...enrichment,
        hiringSignals: [
          {
            title: "Founding Backend Engineer",
            source: "https://askjo.ai/jobs",
            category: "founding-engineer"
          }
        ]
      })
    ).toBe("actively-hiring");
  });

  it("builds a day 0, day 4, day 10 follow-up sequence", () => {
    const draft = buildHiringEmail(company, fit, enrichment, undefined, "ai-agents");
    const sequence = buildFollowUpSequence(company, draft, new Date("2026-05-14T00:00:00Z"));

    expect(sequence.map((touch) => [touch.dayOffset, touch.dueAt, touch.subject])).toEqual([
      [0, "2026-05-14", "Early engineer interest - jo"],
      [4, "2026-05-18", "Re: Early engineer interest - jo"],
      [10, "2026-05-24", "Final bump - early engineer interest"]
    ]);
  });
});
