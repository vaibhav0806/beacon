import { CANDIDATE_PROFILE } from "@/lib/profile";
import type {
  CandidateProfile,
  Company,
  DraftVariant,
  EmailTouch,
  EnrichmentResult,
  FitScore,
  HiringEmailDraft
} from "@/lib/types";

function pickRecipient(enrichment?: EnrichmentResult): string {
  if (!enrichment?.emails.length) return "";
  const jobsEmail = enrichment.emails.find((email) => email.type === "jobs");
  return (jobsEmail ?? enrichment.emails[0]).email;
}

function companyHook(company: Company, fit: FitScore): string {
  const reason = fit.reasons[0]?.toLowerCase();
  const reasonLine = reason ? ` The overlap I noticed was ${reason}.` : "";
  return `${company.name} stood out because ${sentenceFragment(
    company.oneLiner || "the product seems technically deep"
  )} feels like a space where reliable backend systems, clean workflows, and fast product iteration matter a lot.${reasonLine}`;
}

function sentenceFragment(value: string): string {
  const trimmed = value.trim().replace(/[.?!]+$/g, "");
  if (!trimmed) return trimmed;
  return `${trimmed[0].toLowerCase()}${trimmed.slice(1)}`;
}

function experienceBullets(variant: DraftVariant): string[] {
  const walletScale =
    "At CoinDCX/Okto, I worked on Wallet Experience infra: cross-chain wallet systems, OMS/portfolio readiness for swaps and perps, and microservices operating at millions-user scale.";
  const valaSwap =
    "At VALA, I built Solana swap tech from scratch around Titan Exchange, including a websocket gateway between Titan and the mobile app.";
  const generalBackend = "My default stack is Go/Node.js/Python for backend and Solidity/Rust for Web3.";

  switch (variant) {
    case "crypto-fintech":
      return [walletScale, valaSwap];
    case "infra-devtools":
      return [walletScale, generalBackend];
    case "ai-agents":
      return [
        "I’ve built agent/orchestration-style systems in Go and product-facing backend infra across Web3 teams.",
        walletScale
      ];
    case "actively-hiring":
      return [walletScale, valaSwap];
    case "strong-fit-no-role":
      return [walletScale, generalBackend];
  }
}

function formatBullets(items: readonly string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

export function buildHiringEmail(
  company: Company,
  fit: FitScore,
  enrichment?: EnrichmentResult,
  profile: CandidateProfile = CANDIDATE_PROFILE,
  variant: DraftVariant = chooseDraftVariant(company, fit, enrichment)
): HiringEmailDraft {
  const bullets = formatBullets(experienceBullets(variant));

  const body = `Hi,

I’m Vaibhav, a backend/Web3 engineer. I’ve spent ~3 years building backend and blockchain infra across ${profile.companies.join(", ")}.

${companyHook(company, fit)}

A few relevant bits from my background:
${bullets}

I’m looking for full-time early engineer, or founding engineer roles. If there’s a fit, I’d love to chat or send over the most relevant project/repo.

Calendly: ${profile.calendlyUrl}
GitHub: ${profile.githubUrl}
LinkedIn: ${profile.linkedinUrl}

Best,
Vaibhav`;

  return {
    to: pickRecipient(enrichment),
    subject: `Early engineer interest - ${company.name}`,
    body,
    variant,
    sequence: []
  };
}

function textForVariant(company: Company, fit: FitScore, enrichment?: EnrichmentResult): string {
  return [
    company.oneLiner,
    company.longDescription,
    company.industry,
    company.subindustry,
    company.tags.join(" "),
    fit.reasons.join(" "),
    enrichment?.hiringSignals.map((signal) => signal.title).join(" ") ?? ""
  ]
    .join(" ")
    .toLowerCase();
}

export function chooseDraftVariant(
  company: Company,
  fit: FitScore,
  enrichment?: EnrichmentResult
): DraftVariant {
  if (enrichment?.hiringSignals.length || company.isHiring) return "actively-hiring";
  const text = textForVariant(company, fit, enrichment);
  if (/(crypto|blockchain|web3|wallet|defi|fintech|payment|stablecoin)/i.test(text)) {
    return "crypto-fintech";
  }
  if (/(ai|agent|automation|assistant|llm|workflow)/i.test(text)) {
    return "ai-agents";
  }
  if (/(infra|infrastructure|developer tools|devtools|api|backend|platform|security)/i.test(text)) {
    return "infra-devtools";
  }
  return "strong-fit-no-role";
}

function variantSpecificLine(variant: DraftVariant, company: Company): string {
  switch (variant) {
    case "ai-agents":
      return "I can be useful on the agent/backend side: integrations, queues, workflow infra, and product systems that need to be reliable without becoming slow to ship.";
    case "crypto-fintech":
      return "My strongest overlap is crypto/fintech infra: wallets, chain-facing services, swaps, smart contracts, and reliability around user-facing money flows.";
    case "infra-devtools":
      return "I’m especially interested in infra/devtools teams where fast product iteration still needs clean APIs, reliable backend systems, and developer-grade ergonomics.";
    case "actively-hiring":
      return `I noticed ${company.name} has engineering hiring signals, so I wanted to reach out directly with the parts of my background that seem most relevant.`;
    case "strong-fit-no-role":
      return "Even if there is no open new-grad role listed, I’d be happy to start with a focused trial project or contract-to-full-time path if that is easier to evaluate.";
  }
}

function addDays(date: Date, days: number): string {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy.toISOString().slice(0, 10);
}

export function buildFollowUpSequence(
  company: Company,
  draft: HiringEmailDraft,
  startDate = new Date()
): EmailTouch[] {
  return [
    {
      dayOffset: 0,
      dueAt: addDays(startDate, 0),
      subject: draft.subject,
      body: draft.body
    },
    {
      dayOffset: 4,
      dueAt: addDays(startDate, 4),
      subject: `Re: ${draft.subject}`,
      body: `Hi again,\n\nQuick follow-up on this. Happy to send the most relevant repo or walk through one system I built around wallet/backend infra. If it is easier, here is my calendar too:\n\n${CANDIDATE_PROFILE.calendlyUrl}\n\nBest,\nVaibhav`
    },
    {
      dayOffset: 10,
      dueAt: addDays(startDate, 10),
      subject: "Final bump - early engineer interest",
      body: `Hi,\n\nLast bump from me. I’m still interested in ${company.name}; if there is no fit right now, no worries. I’ll keep following what you build.\n\nBest,\nVaibhav`
    }
  ];
}
