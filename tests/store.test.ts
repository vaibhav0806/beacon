import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CANDIDATE_PROFILE } from "@/lib/profile";
import { createPipelineStore } from "@/lib/store";
import type { Company, FitScore, HiringEmailDraft } from "@/lib/types";

const company: Company = {
  id: 101,
  name: "InfraAI",
  slug: "infraai",
  batch: "Spring 2026",
  website: "https://infraai.dev",
  ycUrl: "https://www.ycombinator.com/companies/infraai",
  oneLiner: "AI agents for infra teams",
  longDescription: "Backend automation for cloud infrastructure.",
  industry: "B2B",
  subindustry: "B2B -> Infrastructure",
  tags: ["AI", "Infrastructure", "Developer Tools"],
  teamSize: 5,
  location: "Remote",
  status: "Active",
  isHiring: true,
  stage: "Early"
};

const fit: FitScore = {
  score: 96,
  tier: "A+",
  reasons: ["AI/automation overlap"],
  proofPoints: ["Built agent/orchestration systems in Go"],
  founderSignals: [],
  hiringSignals: []
};

const draft: HiringEmailDraft = {
  to: "founder@infraai.dev",
  subject: "Early engineer interest - InfraAI",
  body: "Hello",
  variant: "ai-agents",
  sequence: []
};

let tempDir: string | null = null;

afterEach(() => {
  if (tempDir) {
    rmSync(tempDir, { force: true, recursive: true });
    tempDir = null;
  }
});

function tempDbPath() {
  tempDir = mkdtempSync(join(tmpdir(), "yc-flow-"));
  return join(tempDir, "test.sqlite");
}

describe("PipelineStore", () => {
  it("persists lead status, notes, drafts, enrichment and follow-up dates in SQLite", () => {
    const dbPath = tempDbPath();
    const store = createPipelineStore(dbPath);

    store.upsertLead({
      company,
      fit,
      status: "shortlisted",
      notes: "Send crypto infra angle.",
      followUpAt: "2026-05-18",
      draft,
      send: {
        provider: "resend",
        queuedAt: "2026-05-14T10:00:00.000Z",
        approvedAt: "2026-05-14T10:05:00.000Z"
      },
      enrichment: {
        companySlug: "infraai",
        founders: [{ name: "Ada Founder", role: "Founder" }],
        emails: [],
        emailCandidates: [],
        rejectedEmails: [],
        socials: {},
        checkedUrls: [],
        errors: [],
        hiringSignals: []
      }
    });

    store.close();
    const reopened = createPipelineStore(dbPath);
    const saved = reopened.getLead("infraai");

    expect(saved).toMatchObject({
      company: { slug: "infraai", name: "InfraAI" },
      status: "shortlisted",
      notes: "Send crypto infra angle.",
      followUpAt: "2026-05-18",
      draft: { variant: "ai-agents" },
      send: {
        provider: "resend",
        queuedAt: "2026-05-14T10:00:00.000Z",
        approvedAt: "2026-05-14T10:05:00.000Z"
      },
      enrichment: { founders: [{ name: "Ada Founder", role: "Founder" }] }
    });
  });

  it("persists an editable candidate profile over the default profile", () => {
    const store = createPipelineStore(tempDbPath());

    store.saveProfile({
      ...CANDIDATE_PROFILE,
      headline: "Backend engineer focused on YC infra startups.",
      targetRoles: ["founding engineer"]
    });

    expect(store.getProfile()).toMatchObject({
      headline: "Backend engineer focused on YC infra startups.",
      targetRoles: ["founding engineer"]
    });
  });
});
