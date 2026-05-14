import { describe, expect, it } from "vitest";
import {
  applyEmailTrust,
  buildOfficialSourceUrls,
  detectHiringSignals,
  extractEmailsFromHtml,
  parseYcCompanyPage
} from "@/lib/enrichment";

describe("extractEmailsFromHtml", () => {
  it("returns unique human-facing emails with source metadata", () => {
    const emails = extractEmailsFromHtml(
      "https://startup.ai/contact",
      "Talk to us at founders@startup.ai or jobs@startup.ai. Ignore image@2x.png and founders@startup.ai again."
    );

    expect(emails).toEqual([
      {
        email: "founders@startup.ai",
        source: "https://startup.ai/contact",
        type: "founder"
      },
      {
        email: "jobs@startup.ai",
        source: "https://startup.ai/contact",
        type: "jobs"
      }
    ]);
  });

  it("filters placeholder emails from docs and templates", () => {
    const emails = extractEmailsFromHtml(
      "https://startup.ai",
      "Demo form copy: you@example.com, hello@yourdomain.com, and support@startup.ai"
    );

    expect(emails).toEqual([
      {
        email: "support@startup.ai",
        source: "https://startup.ai",
        type: "public"
      }
    ]);
  });
});

describe("applyEmailTrust", () => {
  it("only trusts official-domain emails from official public pages with MX records", () => {
    const candidates = [
      {
        email: "founders@startup.ai",
        source: "https://startup.ai/contact",
        type: "public" as const
      },
      {
        email: "jobs@careers.startup.ai",
        source: "https://careers.startup.ai/jobs",
        type: "public" as const
      },
      {
        email: "ceo@gmail.com",
        source: "https://startup.ai/team",
        type: "public" as const
      },
      {
        email: "support@startup.ai",
        source: "https://startup.ai/contact",
        type: "public" as const
      },
      {
        email: "hello@startup.ai",
        source: "https://random-blog.example/post",
        type: "public" as const
      },
      {
        email: "ada@startup.ai",
        source: "https://startup.ai/about",
        type: "public" as const
      }
    ];

    const result = applyEmailTrust(candidates, "https://www.startup.ai", {
      "startup.ai": true,
      "careers.startup.ai": true,
      "gmail.com": true
    });

    expect(result.trusted.map((email) => email.email)).toEqual(["ada@startup.ai"]);
    expect(result.trusted[0]).toMatchObject({
      confidence: "high",
      sourceKind: "official-site",
      mx: "verified",
      safeToUse: true,
      reason: "personal/work email on official site with MX"
    });
    expect(result.candidates.map((email) => [email.email, email.confidence, email.safeToUse])).toEqual([
      ["founders@startup.ai", "medium", false],
      ["jobs@careers.startup.ai", "medium", false],
      ["ceo@gmail.com", "rejected", false],
      ["support@startup.ai", "rejected", false],
      ["hello@startup.ai", "rejected", false],
      ["ada@startup.ai", "high", true]
    ]);
    expect(result.rejected.map((email) => email.reason)).toEqual([
      "email domain does not match company website",
      "address is not useful for hiring/founder outreach",
      "source is not an official company page"
    ]);
  });

  it("rejects same-domain emails when MX records are missing", () => {
    const result = applyEmailTrust(
      [{ email: "founders@startup.ai", source: "https://startup.ai/contact", type: "public" }],
      "https://startup.ai",
      { "startup.ai": false }
    );

    expect(result.trusted).toEqual([]);
    expect(result.rejected).toEqual([
      {
        email: "founders@startup.ai",
        source: "https://startup.ai/contact",
        type: "founder",
        confidence: "rejected",
        sourceKind: "official-site",
        mx: "missing",
        safeToUse: false,
        reason: "email domain has no MX records"
      }
    ]);
  });
});

describe("detectHiringSignals", () => {
  it("detects early engineering role signals from jobs and careers pages", () => {
    const signals = detectHiringSignals(
      "https://startup.ai/careers",
      "Open roles: Founding Backend Engineer, Full-stack Infrastructure Engineer, Designer"
    );

    expect(signals).toEqual([
      {
        title: "Founding Backend Engineer",
        source: "https://startup.ai/careers",
        category: "founding-engineer"
      },
      {
        title: "Full-stack Infrastructure Engineer",
        source: "https://startup.ai/careers",
        category: "infra"
      }
    ]);
  });
});

describe("buildOfficialSourceUrls", () => {
  it("expands fixed paths with official links discovered from website HTML and sitemap XML", () => {
    const urls = buildOfficialSourceUrls("https://www.startup.ai", [
      `<a href="/company/contact-us">Contact</a>
       <a href="https://careers.startup.ai/jobs">Jobs</a>
       <a href="https://linkedin.com/company/startup">LinkedIn</a>`,
      `<url><loc>https://startup.ai/team</loc></url><url><loc>https://blog.example.com/jobs</loc></url>`
    ]);

    expect(urls).toContain("https://www.startup.ai/contact");
    expect(urls).toContain("https://www.startup.ai/contact-us");
    expect(urls).toContain("https://www.startup.ai/company/contact-us");
    expect(urls).toContain("https://careers.startup.ai/jobs");
    expect(urls).toContain("https://startup.ai/team");
    expect(urls).not.toContain("https://linkedin.com/company/startup");
    expect(urls).not.toContain("https://blog.example.com/jobs");
  });
});

describe("parseYcCompanyPage", () => {
  it("extracts founder names, socials, company socials and batch code from YC page data", () => {
    const pageData = {
      component: "ycdc_new/pages/Companies/ShowPage",
      props: {
        company: {
          name: "jo",
          batch: "P26",
          batch_name: "Spring 2026",
          linkedin_url: "https://www.linkedin.com/company/askjoai",
          twitter_url: "https://www.x.com/askjoai",
          github_url: "https://github.com/jo-inc",
          founders: [
            {
              full_name: "Pradeep Elankumaran",
              title: "Founder",
              linkedin_url: "https://linkedin.com/in/pradeepelankumaran",
              twitter_url: "https://twitter.com/pelankumaran",
              founder_bio: "Founder and product builder."
            }
          ]
        }
      }
    };
    const html = `<div data-page="${JSON.stringify(pageData).replaceAll('"', "&quot;")}"></div>`;

    expect(parseYcCompanyPage(html)).toEqual({
      batchCode: "P26",
      founders: [
        {
          name: "Pradeep Elankumaran",
          role: "Founder",
          bio: "Founder and product builder.",
          linkedinUrl: "https://linkedin.com/in/pradeepelankumaran",
          twitterUrl: "https://twitter.com/pelankumaran"
        }
      ],
      socials: {
        githubUrl: "https://github.com/jo-inc",
        linkedinUrl: "https://www.linkedin.com/company/askjoai",
        twitterUrl: "https://www.x.com/askjoai"
      }
    });
  });
});
