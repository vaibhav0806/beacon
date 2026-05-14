import { describe, expect, it } from "vitest";
import { leadsToCsv } from "@/lib/export";
import type { LeadRecord } from "@/lib/types";

describe("leadsToCsv", () => {
  it("exports shortlisted leads with company, founders, safe email, score, draft, status and notes", () => {
    const rows: LeadRecord[] = [
      {
        company: {
          id: 1,
          name: "InfraAI",
          slug: "infraai",
          batch: "Spring 2026",
          website: "https://infraai.dev",
          ycUrl: "https://www.ycombinator.com/companies/infraai",
          oneLiner: "AI infra",
          longDescription: "",
          industry: "B2B",
          subindustry: "Infrastructure",
          tags: ["AI"],
          teamSize: 5,
          location: "Remote",
          status: "Active",
          isHiring: true,
          stage: "Early"
        },
        fit: {
          score: 94,
          tier: "A+",
          reasons: ["AI/automation overlap"],
          proofPoints: [],
          founderSignals: [],
          hiringSignals: []
        },
        status: "shortlisted",
        notes: "Prioritize.",
        followUpAt: "2026-05-18",
        updatedAt: "2026-05-14T10:00:00.000Z",
        enrichment: {
          companySlug: "infraai",
          founders: [{ name: "Ada Founder" }],
          emails: [
            {
              email: "ada@infraai.dev",
              source: "https://infraai.dev/team",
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
          checkedUrls: [],
          errors: [],
          hiringSignals: []
        },
        draft: {
          to: "ada@infraai.dev",
          subject: "Early engineer interest - InfraAI",
          body: "Hi Ada",
          variant: "ai-agents",
          sequence: [],
          gmail: {
            id: "draft-123",
            messageId: "msg-123",
            draftsUrl: "https://mail.google.com/mail/u/0/#drafts",
            createdAt: "2026-05-14T10:00:00.000Z"
          }
        }
      }
    ];

    expect(leadsToCsv(rows)).toContain(
      '"InfraAI","Spring 2026","shortlisted","94","A+","Ada Founder","ada@infraai.dev","2026-05-18","draft-123","","","","","Early engineer interest - InfraAI","Hi Ada","Prioritize."'
    );
  });
});
