import { describe, expect, it } from "vitest";
import { buildResendEmailPayload, checkLeadSendability } from "@/lib/resend";
import type { Company, EnrichmentResult, FitScore, HiringEmailDraft, LeadRecord } from "@/lib/types";

const company: Company = {
  id: 202,
  name: "DeepInfra",
  slug: "deep-infra",
  batch: "Spring 2026",
  website: "https://deepinfra.dev",
  ycUrl: "https://www.ycombinator.com/companies/deepinfra",
  oneLiner: "Infra for AI teams",
  longDescription: "Developer infrastructure for AI agents.",
  industry: "B2B",
  subindustry: "B2B -> Infrastructure",
  tags: ["AI", "Developer Tools"],
  teamSize: 4,
  location: "San Francisco",
  status: "Active",
  isHiring: true,
  stage: "Seed"
};

const fit: FitScore = {
  score: 92,
  tier: "A+",
  reasons: ["Infra/devtools overlap"],
  proofPoints: ["Built backend systems at scale"],
  founderSignals: [],
  hiringSignals: []
};

const draft: HiringEmailDraft = {
  to: "ada@deepinfra.dev",
  subject: "Early engineer interest - DeepInfra",
  body: "Hi Ada,\n\nI can help build backend infra.",
  variant: "infra-devtools",
  sequence: []
};

const enrichment: EnrichmentResult = {
  companySlug: "deep-infra",
  founders: [{ name: "Ada Founder" }],
  emails: [
    {
      email: "ada@deepinfra.dev",
      source: "https://deepinfra.dev/about",
      type: "public",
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
  checkedUrls: ["https://deepinfra.dev/about"],
  errors: [],
  hiringSignals: []
};

function lead(overrides: Partial<LeadRecord> = {}): LeadRecord {
  return {
    company,
    fit,
    enrichment,
    draft,
    status: "approved",
    notes: "",
    followUpAt: null,
    updatedAt: "2026-05-14T10:00:00.000Z",
    send: {
      provider: "resend",
      approvedAt: "2026-05-14T10:00:00.000Z"
    },
    ...overrides
  };
}

describe("Resend bulk sending helpers", () => {
  it("allows only approved leads with a high-confidence safe draft recipient", () => {
    expect(checkLeadSendability(lead())).toMatchObject({ ok: true });

    expect(checkLeadSendability(lead({ status: "drafted" }))).toEqual({
      ok: false,
      reason: "Lead must be approved before sending."
    });

    expect(
      checkLeadSendability(
        lead({
          enrichment: {
            ...enrichment,
            emails: [
              {
                ...enrichment.emails[0],
                email: "hello@deepinfra.dev",
                type: "generic",
                confidence: "low",
                safeToUse: false
              }
            ]
          },
          draft: { ...draft, to: "hello@deepinfra.dev" }
        })
      )
    ).toEqual({
      ok: false,
      reason: "Recipient is not a high-confidence MX-verified safe email."
    });

    expect(
      checkLeadSendability(
        lead({
          enrichment: {
            ...enrichment,
            emails: [{ ...enrichment.emails[0], mx: "unchecked" }]
          }
        })
      )
    ).toEqual({
      ok: false,
      reason: "Recipient is not a high-confidence MX-verified safe email."
    });
  });

  it("builds a plain-text Resend payload with safe tags", () => {
    const payload = buildResendEmailPayload(lead(), {
      from: "Vaibhav Pandey <outreach@example.com>",
      replyTo: "vaibhav@example.com"
    });

    expect(payload).toMatchObject({
      from: "Vaibhav Pandey <outreach@example.com>",
      to: ["ada@deepinfra.dev"],
      subject: "Early engineer interest - DeepInfra",
      text: draft.body,
      reply_to: ["vaibhav@example.com"]
    });
    expect(payload.tags).toContainEqual({ name: "company", value: "deep-infra" });
    expect(payload.tags).toContainEqual({ name: "batch", value: "spring-2026" });
  });
});
