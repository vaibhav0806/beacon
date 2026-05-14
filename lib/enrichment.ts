import { resolveMx } from "node:dns/promises";
import type {
  Company,
  CompanySocials,
  ContactEmail,
  EmailCandidate,
  EmailConfidence,
  EmailSourceKind,
  EmailType,
  EnrichmentResult,
  Founder,
  HiringSignal,
  MxStatus,
  RejectedEmail
} from "@/lib/types";

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const ASSET_EXTENSIONS = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".css", ".js", ".ico"];
const PLACEHOLDER_DOMAINS = new Set([
  "example.com",
  "example.org",
  "example.net",
  "yourdomain.com",
  "yourcompany.com",
  "domain.com"
]);
const DEFAULT_PATHS = [
  "/",
  "/contact",
  "/contact-us",
  "/about",
  "/about-us",
  "/team",
  "/people",
  "/company",
  "/careers",
  "/jobs",
  "/join",
  "/join-us",
  "/hiring",
  "/work-with-us",
  "/sitemap.xml"
];
const DISCOVERY_KEYWORDS = [
  "contact",
  "about",
  "team",
  "people",
  "career",
  "jobs",
  "join",
  "hiring",
  "work-with-us"
];
const MULTI_PART_PUBLIC_SUFFIXES = new Set([
  "co.in",
  "com.au",
  "co.uk",
  "com.br",
  "com.sg",
  "com.mx",
  "co.jp"
]);
const BLOCKED_LOCAL_PARTS = [
  "abuse",
  "admin",
  "billing",
  "compliance",
  "donotreply",
  "legal",
  "marketing",
  "media",
  "newsletter",
  "no-reply",
  "noreply",
  "partners",
  "partnerships",
  "press",
  "privacy",
  "sales",
  "security",
  "support"
];
const MAX_OFFICIAL_PAGES = 24;

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function normalizeEmail(email: string): string {
  return email.replace(/[),.;:"']+$/g, "").toLowerCase();
}

function classifyEmail(email: string): EmailType {
  const local = email.split("@")[0] ?? "";
  if (/(^|[._-])(co)?founders?([._-]|$)/i.test(local)) return "founder";
  if (/(job|career|hiring|talent|recruit|people)/i.test(local)) return "jobs";
  if (/(hello|contact|info)/i.test(local)) return "generic";
  return "public";
}

function isLikelyEmail(email: string): boolean {
  const lower = email.toLowerCase();
  const domain = lower.split("@")[1] ?? "";
  if (ASSET_EXTENSIONS.some((extension) => lower.endsWith(extension))) return false;
  if (PLACEHOLDER_DOMAINS.has(domain)) return false;
  return /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email);
}

function firstString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function normalizeFounder(raw: Record<string, unknown>): Founder | null {
  const name = firstString(raw.full_name, raw.name);
  if (!name) return null;
  return {
    name,
    role: firstString(raw.title, raw.role),
    bio: firstString(raw.founder_bio, raw.bio, raw.description),
    linkedinUrl: firstString(raw.linkedin_url, raw.linkedinUrl),
    twitterUrl: firstString(raw.twitter_url, raw.x_url, raw.twitterUrl)
  };
}

function fallbackFoundersFromMeta(html: string): Founder[] {
  const meta = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const description = meta ? decodeHtmlEntities(meta[1]) : "";
  const founderMatch = description.match(/Founded in \d{4} by ([^.]+?)(?:, [^.]*)?\./i);
  if (!founderMatch) return [];

  return founderMatch[1]
    .split(/\s+and\s+|,\s*/)
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => ({ name, role: "Founder" }));
}

function hostnameFor(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function baseDomain(hostname: string | null): string | null {
  if (!hostname) return null;
  const labels = hostname.toLowerCase().replace(/^www\./, "").split(".").filter(Boolean);
  if (labels.length < 2) return hostname;
  const publicSuffix = labels.slice(-2).join(".");
  if (MULTI_PART_PUBLIC_SUFFIXES.has(publicSuffix) && labels.length >= 3) {
    return labels.slice(-3).join(".");
  }
  return labels.slice(-2).join(".");
}

function emailDomain(email: string): string {
  return (email.split("@")[1] ?? "").toLowerCase();
}

function emailMatchesCompanyDomain(email: string, companyWebsite: string | null): boolean {
  const companyBaseDomain = baseDomain(hostnameFor(companyWebsite));
  const mailBaseDomain = baseDomain(emailDomain(email));
  return Boolean(companyBaseDomain && mailBaseDomain && companyBaseDomain === mailBaseDomain);
}

function sourceIsOfficial(source: string, companyWebsite: string | null): boolean {
  const companyBaseDomain = baseDomain(hostnameFor(companyWebsite));
  const sourceBaseDomain = baseDomain(hostnameFor(source));
  return Boolean(companyBaseDomain && sourceBaseDomain && companyBaseDomain === sourceBaseDomain);
}

function sourceIsPublicContactPage(source: string): boolean {
  try {
    const path = new URL(source).pathname.toLowerCase();
    if (path === "/" || path === "") return true;
    return DISCOVERY_KEYWORDS.some((keyword) => path.includes(keyword));
  } catch {
    return false;
  }
}

function isBlockedForHiring(email: string): boolean {
  const local = (email.split("@")[0] ?? "").toLowerCase();
  return BLOCKED_LOCAL_PARTS.some((blocked) => local === blocked || local.includes(blocked));
}

function sourceKindFor(source: string, companyWebsite: string | null): EmailSourceKind {
  if (!sourceIsOfficial(source, companyWebsite)) return source.includes("ycombinator.com") ? "yc-page" : "third-party";
  try {
    const path = new URL(source).pathname.toLowerCase();
    if (/(career|jobs|join|hiring|work-with-us)/i.test(path)) return "official-careers";
  } catch {
    return "unknown";
  }
  return "official-site";
}

function mxStatusFor(domain: string, mxByDomain: Record<string, boolean>): MxStatus {
  if (!(domain in mxByDomain)) return "unchecked";
  return mxByDomain[domain] ? "verified" : "missing";
}

function confidenceFor(type: EmailType): { confidence: EmailConfidence; safeToUse: boolean; reason: string } {
  if (type === "public") {
    return {
      confidence: "high",
      safeToUse: true,
      reason: "personal/work email on official site with MX"
    };
  }
  if (type === "founder" || type === "jobs") {
    return {
      confidence: "medium",
      safeToUse: false,
      reason: "role email on official site with MX"
    };
  }
  return {
    confidence: "low",
    safeToUse: false,
    reason: "generic email on official site with MX"
  };
}

function withClassifiedType(candidate: EmailCandidate): EmailCandidate {
  return {
    ...candidate,
    email: normalizeEmail(candidate.email),
    type: classifyEmail(candidate.email)
  };
}

export function extractEmailsFromHtml(source: string, html: string): EmailCandidate[] {
  const found = html.match(EMAIL_PATTERN) ?? [];
  const seen = new Set<string>();
  const emails: EmailCandidate[] = [];

  for (const candidate of found) {
    const email = normalizeEmail(candidate);
    if (!isLikelyEmail(email) || seen.has(email)) continue;
    seen.add(email);
    emails.push({
      email,
      source,
      type: classifyEmail(email)
    });
  }

  return emails;
}

function dedupeCandidates(candidates: EmailCandidate[]): EmailCandidate[] {
  const seen = new Set<string>();
  return candidates.filter((candidate) => {
    const key = `${candidate.email}|${candidate.source}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function applyEmailTrust(
  candidates: EmailCandidate[],
  companyWebsite: string | null,
  mxByDomain: Record<string, boolean>
): { trusted: ContactEmail[]; candidates: ContactEmail[]; rejected: RejectedEmail[] } {
  const trustedByEmail = new Map<string, ContactEmail>();
  const rejectedByEmail = new Map<string, RejectedEmail>();
  const candidateByEmail = new Map<string, ContactEmail>();

  for (const rawCandidate of dedupeCandidates(candidates)) {
    const candidate = withClassifiedType(rawCandidate);
    const domain = emailDomain(candidate.email);
    const sourceKind = sourceKindFor(candidate.source, companyWebsite);
    const mx = mxStatusFor(domain, mxByDomain);
    let rejectedReason: string | null = null;

    if (!companyWebsite) {
      rejectedReason = "company website is unavailable";
    } else if (!emailMatchesCompanyDomain(candidate.email, companyWebsite)) {
      rejectedReason = "email domain does not match company website";
    } else if (isBlockedForHiring(candidate.email)) {
      rejectedReason = "address is not useful for hiring/founder outreach";
    } else if (!sourceIsOfficial(candidate.source, companyWebsite)) {
      rejectedReason = "source is not an official company page";
    } else if (!sourceIsPublicContactPage(candidate.source)) {
      rejectedReason = "source page is not a contact/team/careers/about/home page";
    } else if (!mxByDomain[domain]) {
      rejectedReason = "email domain has no MX records";
    }

    if (rejectedReason) {
      if (!trustedByEmail.has(candidate.email) && !rejectedByEmail.has(candidate.email)) {
        const rejected: RejectedEmail = {
          ...candidate,
          confidence: "rejected",
          sourceKind,
          mx,
          safeToUse: false,
          reason: rejectedReason
        };
        rejectedByEmail.set(candidate.email, rejected);
        candidateByEmail.set(candidate.email, rejected);
      }
      continue;
    }

    const confidence = confidenceFor(candidate.type);
    const contact: ContactEmail = {
      ...candidate,
      sourceKind,
      mx,
      ...confidence
    };

    candidateByEmail.set(candidate.email, contact);
    if (contact.safeToUse) {
      trustedByEmail.set(candidate.email, contact);
      rejectedByEmail.delete(candidate.email);
    }
  }

  return {
    trusted: [...trustedByEmail.values()],
    candidates: [...candidateByEmail.values()],
    rejected: [...rejectedByEmail.values()]
  };
}

function compactWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function uniqueSignals(signals: HiringSignal[]): HiringSignal[] {
  const seen = new Set<string>();
  return signals.filter((signal) => {
    const key = `${signal.title}|${signal.source}|${signal.category}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function categorizeRole(title: string): HiringSignal["category"] | null {
  const lower = title.toLowerCase();
  if (/founding|founder/.test(lower) && /engineer/.test(lower)) return "founding-engineer";
  if (/infra|infrastructure|platform|systems|backend/.test(lower)) return lower.includes("backend") ? "backend" : "infra";
  if (/full[-\s]?stack|fullstack/.test(lower)) return "full-stack";
  return null;
}

export function detectHiringSignals(source: string, html: string): HiringSignal[] {
  const decoded = decodeHtmlEntities(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ");
  const text = compactWhitespace(decoded);
  const rolePattern =
    /\b((?:Founding|Founder|Senior|Staff|Principal|Lead|Junior)?\s*(?:(?:Backend|Back-end|Full-stack|Fullstack|Infrastructure|Infra|Platform|Systems)\s+){0,2}Engineer)\b/gi;
  const signals: HiringSignal[] = [];

  for (const match of text.matchAll(rolePattern)) {
    const title = compactWhitespace(match[1]);
    const category = categorizeRole(title);
    if (!category) continue;
    signals.push({ title, source, category });
  }

  return uniqueSignals(signals);
}

export function extractSocialsFromHtml(html: string): CompanySocials {
  const decoded = decodeHtmlEntities(html);
  const urls = [...decoded.matchAll(/https?:\/\/[^"'<>\s)]+/gi)].map((match) => match[0]);
  const socials: CompanySocials = {};

  for (const url of urls) {
    const cleanUrl = url.replace(/[),.;]+$/g, "");
    if (!socials.linkedinUrl && /linkedin\.com\/(company|in)\//i.test(cleanUrl)) {
      socials.linkedinUrl = cleanUrl;
    }
    if (!socials.twitterUrl && /(twitter\.com|x\.com)\//i.test(cleanUrl)) {
      socials.twitterUrl = cleanUrl;
    }
    if (!socials.githubUrl && /github\.com\//i.test(cleanUrl)) {
      socials.githubUrl = cleanUrl;
    }
  }

  return socials;
}

export function parseYcCompanyPage(html: string): Pick<
  EnrichmentResult,
  "founders" | "socials"
> & { batchCode?: string } {
  const dataPageMatch = html.match(/data-page="([^"]+)"/);
  if (!dataPageMatch) {
    return {
      founders: fallbackFoundersFromMeta(html),
      socials: extractSocialsFromHtml(html)
    };
  }

  try {
    const parsed = JSON.parse(decodeHtmlEntities(dataPageMatch[1])) as {
      props?: {
        company?: Record<string, unknown> & {
          founders?: Record<string, unknown>[];
        };
      };
    };
    const company = parsed.props?.company ?? {};
    const rawFounders = Array.isArray(company.founders) ? company.founders : [];
    const founders = rawFounders
      .map((founder) => normalizeFounder(founder))
      .filter((founder): founder is Founder => Boolean(founder));

    return {
      batchCode: firstString(company.batch),
      founders,
      socials: {
        linkedinUrl: firstString(company.linkedin_url),
        twitterUrl: firstString(company.twitter_url),
        githubUrl: firstString(company.github_url)
      }
    };
  } catch {
    return {
      founders: fallbackFoundersFromMeta(html),
      socials: extractSocialsFromHtml(html)
    };
  }
}

function uniqueUrls(urls: string[]): string[] {
  return [...new Set(urls.filter(Boolean))];
}

function isOfficialUrl(candidate: string, website: string): boolean {
  const candidateBaseDomain = baseDomain(hostnameFor(candidate));
  const companyBaseDomain = baseDomain(hostnameFor(website));
  return Boolean(candidateBaseDomain && companyBaseDomain && candidateBaseDomain === companyBaseDomain);
}

function normalizeDiscoveredUrl(website: string, rawUrl: string): string | null {
  const decoded = decodeHtmlEntities(rawUrl.trim());
  if (!decoded || decoded.startsWith("mailto:") || decoded.startsWith("tel:")) return null;
  try {
    const url = new URL(decoded, website);
    if (!["http:", "https:"].includes(url.protocol)) return null;
    url.hash = "";
    return url.toString().replace(/\/$/, url.pathname === "/" ? "/" : "");
  } catch {
    return null;
  }
}

function shouldTryUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const path = parsed.pathname.toLowerCase();
    if (path === "/" || path.endsWith("/sitemap.xml")) return true;
    return DISCOVERY_KEYWORDS.some((keyword) => path.includes(keyword));
  } catch {
    return false;
  }
}

function discoverOfficialUrls(website: string, html: string): string[] {
  const decoded = decodeHtmlEntities(html);
  const hrefs = [...decoded.matchAll(/\bhref=["']([^"']+)["']/gi)].map((match) => match[1]);
  const sitemapUrls = [...decoded.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((match) => match[1]);

  return uniqueUrls([...hrefs, ...sitemapUrls])
    .map((url) => normalizeDiscoveredUrl(website, url))
    .filter((url): url is string => Boolean(url))
    .filter((url) => isOfficialUrl(url, website))
    .filter(shouldTryUrl);
}

export function buildOfficialSourceUrls(website: string | null, discoveredHtml: string[] = []): string[] {
  if (!website) return [];
  try {
    const origin = new URL(website).origin;
    const defaultUrls = DEFAULT_PATHS.map((path) => new URL(path, origin).toString());
    const discoveredUrls = discoveredHtml.flatMap((html) => discoverOfficialUrls(website, html));
    return uniqueUrls([...defaultUrls, ...discoveredUrls]).slice(0, MAX_OFFICIAL_PAGES);
  } catch {
    return [];
  }
}

async function fetchText(url: string): Promise<string> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "text/html,application/xhtml+xml",
        "user-agent": "beacon/0.1 hiring-research"
      }
    });
    if (!response.ok) throw new Error(`${response.status}`);
    const contentType = response.headers.get("content-type") ?? "";
    if (
      !contentType.includes("text/html") &&
      !contentType.includes("text/plain") &&
      !contentType.includes("xml")
    ) {
      return "";
    }
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
}

function mergeSocials(base: CompanySocials, next: CompanySocials): CompanySocials {
  return {
    linkedinUrl: base.linkedinUrl ?? next.linkedinUrl,
    twitterUrl: base.twitterUrl ?? next.twitterUrl,
    githubUrl: base.githubUrl ?? next.githubUrl
  };
}

async function resolveMxMap(candidates: EmailCandidate[]): Promise<Record<string, boolean>> {
  const domains = [...new Set(candidates.map((candidate) => emailDomain(candidate.email)).filter(Boolean))];
  const results = await Promise.all(
    domains.map(async (domain) => {
      try {
        const records = await resolveMx(domain);
        return [domain, records.length > 0] as const;
      } catch {
        return [domain, false] as const;
      }
    })
  );
  return Object.fromEntries(results);
}

export async function enrichCompany(company: Company): Promise<EnrichmentResult> {
  const errors: string[] = [];
  const checkedUrls: string[] = [];
  let founders: Founder[] = [];
  let socials: CompanySocials = {};
  let emailCandidates: EmailCandidate[] = [];
  let hiringSignals: HiringSignal[] = [];

  try {
    checkedUrls.push(company.ycUrl);
    const ycHtml = await fetchText(company.ycUrl);
    const ycDetails = parseYcCompanyPage(ycHtml);
    founders = ycDetails.founders;
    socials = mergeSocials(socials, ycDetails.socials);
  } catch (error) {
    errors.push(`YC page: ${error instanceof Error ? error.message : "failed"}`);
  }

  const queue = buildOfficialSourceUrls(company.website);
  const queuedUrls = new Set(queue);

  while (queue.length > 0 && checkedUrls.length < MAX_OFFICIAL_PAGES + 1) {
    const url = queue.shift();
    if (!url) continue;
    try {
      checkedUrls.push(url);
      const html = await fetchText(url);
      emailCandidates = emailCandidates.concat(extractEmailsFromHtml(url, html));
      hiringSignals = hiringSignals.concat(detectHiringSignals(url, html));
      socials = mergeSocials(socials, extractSocialsFromHtml(html));
      for (const discoveredUrl of buildOfficialSourceUrls(company.website, [html])) {
        if (queuedUrls.has(discoveredUrl) || checkedUrls.includes(discoveredUrl)) continue;
        queuedUrls.add(discoveredUrl);
        queue.push(discoveredUrl);
      }
    } catch (error) {
      errors.push(`${url}: ${error instanceof Error ? error.message : "failed"}`);
    }
  }

  const mxByDomain = await resolveMxMap(emailCandidates);
  const { trusted, candidates, rejected } = applyEmailTrust(emailCandidates, company.website, mxByDomain);

  return {
    companySlug: company.slug,
    founders,
    emails: trusted,
    emailCandidates: candidates,
    rejectedEmails: rejected,
    socials,
    checkedUrls: uniqueUrls(checkedUrls),
    errors,
    hiringSignals: uniqueSignals(hiringSignals)
  };
}
