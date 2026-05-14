import { describe, expect, it } from "vitest";
import { scoreCompanyFit } from "@/lib/scoring";
import type { Company, EnrichmentResult } from "@/lib/types";

const baseCompany: Company = {
  id: 1,
  name: "WalletOps",
  slug: "walletops",
  batch: "Spring 2026",
  website: "https://walletops.example",
  ycUrl: "https://www.ycombinator.com/companies/walletops",
  oneLiner: "Blockchain wallet infrastructure for fintech teams",
  longDescription:
    "We build scalable wallet, payment, notification and automation infrastructure for crypto companies.",
  industry: "Fintech",
  subindustry: "Fintech -> Payments",
  tags: ["Crypto", "Developer Tools", "Infrastructure", "API"],
  teamSize: 6,
  location: "San Francisco, CA, USA; Remote",
  status: "Active",
  isHiring: true,
  stage: "Early"
};

describe("scoreCompanyFit", () => {
  it("ranks crypto infra startups as strong matches for Vaibhav", () => {
    const result = scoreCompanyFit(baseCompany);

    expect(result.score).toBeGreaterThanOrEqual(90);
    expect(result.tier).toBe("A+");
    expect(result.reasons).toContain("Blockchain/crypto overlap");
    expect(result.reasons).toContain("Backend/infrastructure overlap");
  });

  it("adds founder-first and role-fit signals after enrichment", () => {
    const enrichment: EnrichmentResult = {
      companySlug: "walletops",
      founders: [
        {
          name: "Ada Founder",
          role: "Founder",
          bio: "Ex-Coinbase infra engineer building crypto developer tooling."
        }
      ],
      emails: [],
      emailCandidates: [],
      rejectedEmails: [],
      socials: {},
      checkedUrls: [],
      errors: [],
      hiringSignals: [
        {
          title: "Founding Backend Engineer",
          source: "https://walletops.example/careers",
          category: "founding-engineer"
        }
      ]
    };

    const result = scoreCompanyFit(
      {
        ...baseCompany,
        oneLiner: "Wallet workflow software",
        longDescription: "We help finance teams manage wallets.",
        tags: [],
        isHiring: false
      },
      enrichment
    );

    expect(result.founderSignals).toContain("Founder background overlaps with crypto/devtools/infra");
    expect(result.hiringSignals).toContain("Founding Backend Engineer");
    expect(result.score).toBeGreaterThanOrEqual(85);
  });

  it("penalizes inactive consumer companies with weak technical overlap", () => {
    const result = scoreCompanyFit({
      ...baseCompany,
      name: "SnackBox",
      oneLiner: "Snack discovery for college students",
      longDescription: "A consumer social app for discovering snacks.",
      industry: "Consumer",
      subindustry: "Consumer -> Social",
      tags: ["Consumer", "Social"],
      teamSize: 80,
      status: "Acquired",
      isHiring: false,
      stage: "Growth"
    });

    expect(result.score).toBeLessThan(55);
    expect(result.tier).toBe("C");
  });
});
