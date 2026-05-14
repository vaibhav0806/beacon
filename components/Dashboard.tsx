"use client";

import {
  ArrowUpDown,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  Clipboard,
  Code2,
  Contact,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  ListChecks,
  Loader2,
  Mail,
  RefreshCcw,
  Save,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  X
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildFollowUpSequence, buildHiringEmail, chooseDraftVariant } from "@/lib/email";
import { CANDIDATE_PROFILE } from "@/lib/profile";
import type {
  BatchInfo,
  CandidateProfile,
  Company,
  DraftVariant,
  EmailConfidence,
  EmailSourceKind,
  EnrichmentResult,
  FitScore,
  HiringEmailDraft,
  LeadSendState,
  LeadRecord,
  LeadStatus
} from "@/lib/types";

type ScoredCompany = Company & { fit: FitScore; lead: LeadRecord | null };

type BatchResponse = {
  batch: BatchInfo;
  companies: ScoredCompany[];
};

type BulkResultItem = {
  slug: string;
  company?: string;
  email?: string;
  id?: string;
  reason?: string;
  lead?: LeadRecord;
};

type BulkActionResult = {
  title: string;
  updated?: BulkResultItem[];
  sent?: BulkResultItem[];
  failed?: BulkResultItem[];
  skipped?: BulkResultItem[];
};

type BulkAction = "prepare" | "queue" | "approve" | "send";

const STATUS_OPTIONS: LeadStatus[] = [
  "new",
  "shortlisted",
  "drafted",
  "queued",
  "approved",
  "sent",
  "send_failed",
  "opened",
  "follow_up_due",
  "followed_up",
  "replied",
  "interviewing",
  "do_not_contact",
  "rejected"
];

const STATUS_LABELS: Record<LeadStatus, string> = {
  new: "New",
  shortlisted: "Shortlisted",
  drafted: "Drafted",
  queued: "Queued",
  approved: "Approved",
  sent: "Sent",
  send_failed: "Send failed",
  opened: "Opened?",
  follow_up_due: "Follow-up due",
  followed_up: "Followed up",
  replied: "Replied",
  interviewing: "Interviewing",
  do_not_contact: "Do not contact",
  rejected: "Rejected"
};

const VARIANT_LABELS: Record<DraftVariant, string> = {
  "ai-agents": "AI/agents",
  "crypto-fintech": "Crypto/fintech",
  "infra-devtools": "Infra/devtools",
  "strong-fit-no-role": "Strong fit, no role",
  "actively-hiring": "Actively hiring"
};

const CLOSED_STATUSES = new Set<LeadStatus>(["replied", "interviewing", "rejected", "do_not_contact"]);

function scoreClass(score: number) {
  if (score >= 90) return "score score-strong";
  if (score >= 78) return "score score-good";
  if (score >= 60) return "score score-mid";
  return "score score-low";
}

function roleText(status: LeadStatus) {
  return STATUS_LABELS[status];
}

function statusClass(status: LeadStatus) {
  return `status-chip status-${status.replaceAll("_", "-")}`;
}

function trustClass(confidence: EmailConfidence) {
  return `trust-chip trust-${confidence}`;
}

function sourceKindLabel(sourceKind: EmailSourceKind) {
  switch (sourceKind) {
    case "official-site":
      return "Official site";
    case "official-careers":
      return "Official careers";
    case "yc-page":
      return "YC page";
    case "third-party":
      return "Third-party";
    default:
      return "Unknown source";
  }
}

function mxLabel(mx: string) {
  if (mx === "verified") return "MX verified";
  if (mx === "missing") return "MX missing";
  return "MX unchecked";
}

function todayLocalIso(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isFollowUpDue(lead: LeadRecord, todayIso: string) {
  return Boolean(lead.followUpAt && lead.followUpAt <= todayIso && !CLOSED_STATUSES.has(lead.status));
}

function isTodaySendLead(lead: LeadRecord, todayIso: string) {
  if (CLOSED_STATUSES.has(lead.status)) return false;
  return isFollowUpDue(lead, todayIso) || lead.status === "follow_up_due";
}

function followUpLabel(lead: LeadRecord, todayIso: string) {
  if (!lead.followUpAt) return "No follow-up date";
  if (lead.followUpAt < todayIso) return `Overdue · ${lead.followUpAt}`;
  if (lead.followUpAt === todayIso) return "Due today";
  return `Due ${lead.followUpAt}`;
}

function summarizeText(value: string, limit = 180) {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit).trim()}...`;
}

function formatEmailDraft(draft: HiringEmailDraft) {
  return [`To: ${draft.to || "[add recipient]"}`, `Subject: ${draft.subject}`, "", draft.body].join("\n");
}

function gmailComposeUrl(draft: HiringEmailDraft) {
  const params = new URLSearchParams({
    view: "cm",
    fs: "1",
    to: draft.to,
    su: draft.subject,
    body: draft.body
  });
  return `https://mail.google.com/mail/?${params.toString()}`;
}

function safeDraftEmail(lead?: LeadRecord | null) {
  const draftTo = lead?.draft?.to.trim().toLowerCase();
  if (!draftTo) return null;
  const verifiedEmail = verifiedLeadEmail(lead);
  return verifiedEmail?.email.toLowerCase() === draftTo ? verifiedEmail : null;
}

function verifiedLeadEmail(lead?: LeadRecord | null) {
  return (
    lead?.enrichment?.emails.find(
      (email) =>
        email.safeToUse &&
        email.confidence === "high" &&
        email.mx === "verified"
    ) ?? null
  );
}

function canStageForBulkSend(lead?: LeadRecord | null) {
  if (!lead?.draft || !safeDraftEmail(lead)) return false;
  if (lead.status === "sent" || lead.status === "do_not_contact" || lead.send?.sentAt) return false;
  return true;
}

function textareaLines(values: string[]) {
  return values.join("\n");
}

function linesFromTextarea(value: string) {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

async function readError(response: Response) {
  try {
    const body = (await response.json()) as { error?: string };
    return body.error ?? response.statusText;
  } catch {
    return response.statusText;
  }
}

export function Dashboard() {
  const [batchInput, setBatchInput] = useState("P26");
  const [batch, setBatch] = useState<BatchInfo | null>(null);
  const [companies, setCompanies] = useState<ScoredCompany[]>([]);
  const [leads, setLeads] = useState<Record<string, LeadRecord>>({});
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [minScore, setMinScore] = useState(70);
  const [onlyHiring, setOnlyHiring] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingLead, setSavingLead] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enrichingSlug, setEnrichingSlug] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedReadyList, setCopiedReadyList] = useState(false);
  const [bulkAction, setBulkAction] = useState<BulkAction | null>(null);
  const [bulkResult, setBulkResult] = useState<BulkActionResult | null>(null);
  const [profile, setProfile] = useState<CandidateProfile>(CANDIDATE_PROFILE);
  const [profileDraft, setProfileDraft] = useState<CandidateProfile>(CANDIDATE_PROFILE);
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const didLoadInitialBatch = useRef(false);

  const loadProfile = useCallback(async () => {
    try {
      const response = await fetch("/api/profile");
      if (!response.ok) throw new Error(await readError(response));
      const nextProfile = (await response.json()) as CandidateProfile;
      setProfile(nextProfile);
      setProfileDraft(nextProfile);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load profile.");
    }
  }, []);

  const loadLeads = useCallback(async () => {
    try {
      const response = await fetch("/api/leads");
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { leads: LeadRecord[] };
      setLeads(
        data.leads.reduce<Record<string, LeadRecord>>((acc, lead) => {
          acc[lead.company.slug] = lead;
          return acc;
        }, {})
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load saved leads.");
    }
  }, []);

  const loadBatch = useCallback(async () => {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const response = await fetch(`/api/yc?batch=${encodeURIComponent(batchInput)}`);
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as BatchResponse;
      const nextLeads = data.companies.reduce<Record<string, LeadRecord>>((acc, company) => {
        if (company.lead) acc[company.slug] = company.lead;
        return acc;
      }, {});
      setBatch(data.batch);
      setCompanies(data.companies);
      setLeads((current) => ({ ...current, ...nextLeads }));
      setSelectedSlug(data.companies[0]?.slug ?? null);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to load batch.");
    } finally {
      setLoading(false);
    }
  }, [batchInput]);

  useEffect(() => {
    void loadProfile();
    void loadLeads();
  }, [loadLeads, loadProfile]);

  useEffect(() => {
    if (didLoadInitialBatch.current) return;
    didLoadInitialBatch.current = true;
    void loadBatch();
  }, [loadBatch]);

  const selectedCompany = useMemo(
    () => companies.find((company) => company.slug === selectedSlug) ?? companies[0] ?? null,
    [companies, selectedSlug]
  );

  const leadForSelected = selectedCompany ? leads[selectedCompany.slug] : undefined;
  const selectedEnrichment = leadForSelected?.enrichment;
  const selectedDraft = leadForSelected?.draft;
  const selectedStatus = leadForSelected?.status ?? "new";
  const selectedNotes = leadForSelected?.notes ?? "";
  const selectedFollowUp = leadForSelected?.followUpAt ?? "";
  const selectedIsDue = leadForSelected ? isFollowUpDue(leadForSelected, todayLocalIso()) : false;

  const filteredCompanies = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    return companies.filter((company) => {
      if (company.fit.score < minScore) return false;
      if (onlyHiring && !company.isHiring) return false;
      if (!normalizedQuery) return true;
      return [
        company.name,
        company.oneLiner,
        company.longDescription,
        company.industry,
        company.subindustry,
        company.tags.join(" ")
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalizedQuery);
    });
  }, [companies, minScore, onlyHiring, query]);

  const todayIso = useMemo(() => todayLocalIso(), []);
  const savedLeads = useMemo(() => Object.values(leads), [leads]);
  const todayQueue = useMemo(
    () =>
      savedLeads
        .filter((lead) => isTodaySendLead(lead, todayIso))
        .sort((a, b) => (a.followUpAt ?? todayIso).localeCompare(b.followUpAt ?? todayIso)),
    [savedLeads, todayIso]
  );
  const visibleSafeDraftLeads = useMemo(
    () =>
      filteredCompanies
        .map((company) => leads[company.slug])
        .filter(
          (lead): lead is LeadRecord =>
            canStageForBulkSend(lead) && lead.status !== "queued" && lead.status !== "approved"
        )
        .slice(0, 25),
    [filteredCompanies, leads]
  );
  const queuedLeads = useMemo(
    () => savedLeads.filter((lead) => lead.status === "queued" && canStageForBulkSend(lead)),
    [savedLeads]
  );
  const approvedLeads = useMemo(
    () => savedLeads.filter((lead) => lead.status === "approved" && canStageForBulkSend(lead)).slice(0, 25),
    [savedLeads]
  );
  const preparableVerifiedLeads = useMemo(
    () =>
      savedLeads
        .filter((lead) => Boolean(verifiedLeadEmail(lead)))
        .filter((lead) => lead.status !== "sent" && lead.status !== "do_not_contact" && !lead.send?.sentAt),
    [savedLeads]
  );
  const sendFailedLeads = useMemo(() => savedLeads.filter((lead) => lead.status === "send_failed"), [savedLeads]);
  const readyToSendLeads = useMemo(
    () =>
      savedLeads
        .filter(canStageForBulkSend)
        .sort((a, b) => b.fit.score - a.fit.score || a.company.name.localeCompare(b.company.name)),
    [savedLeads]
  );
  const readyToSendText = useMemo(
    () =>
      readyToSendLeads
        .map((lead) =>
          [
            lead.company.name,
            lead.draft?.to ?? "",
            lead.fit.score,
            lead.status,
            lead.followUpAt ?? "",
            lead.draft?.subject ?? ""
          ].join("\t")
        )
        .join("\n"),
    [readyToSendLeads]
  );

  const stats = useMemo(
    () => ({
      total: companies.length,
      strong: companies.filter((company) => company.fit.score >= 78).length,
      hiring: companies.filter((company) => company.isHiring).length,
      saved: savedLeads.length,
      today: todayQueue.length
    }),
    [companies, savedLeads.length, todayQueue.length]
  );

  async function saveProfile() {
    setSavingProfile(true);
    setError(null);
    try {
      const response = await fetch("/api/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ profile: profileDraft })
      });
      if (!response.ok) throw new Error(await readError(response));
      const saved = (await response.json()) as CandidateProfile;
      setProfile(saved);
      setProfileDraft(saved);
      setEditingProfile(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to save profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function saveLead(
    company: ScoredCompany,
    patch: {
      status?: LeadStatus;
      notes?: string;
      followUpAt?: string | null;
      enrichment?: EnrichmentResult;
      draft?: HiringEmailDraft;
      send?: LeadSendState;
      fit?: FitScore;
    }
  ) {
    setSavingLead(true);
    setError(null);
    try {
      const response = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          company,
          fit: patch.fit ?? company.fit,
          status: patch.status,
          notes: patch.notes,
          followUpAt: patch.followUpAt,
          enrichment: patch.enrichment,
          draft: patch.draft,
          send: patch.send
        })
      });
      if (!response.ok) throw new Error(await readError(response));
      const saved = (await response.json()) as LeadRecord;
      setLeads((current) => ({ ...current, [company.slug]: saved }));
      if (patch.fit) {
        setCompanies((current) =>
          current.map((item) => (item.slug === company.slug ? { ...item, fit: patch.fit ?? item.fit } : item))
        );
      }
      return saved;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to save lead.");
      return null;
    } finally {
      setSavingLead(false);
    }
  }

  async function enrichSelected(company: ScoredCompany) {
    setEnrichingSlug(company.slug);
    setError(null);
    setCopied(false);
    try {
      const response = await fetch("/api/enrich", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ company })
      });
      if (!response.ok) throw new Error(await readError(response));
      const saved = (await response.json()) as LeadRecord;
      setLeads((current) => ({ ...current, [company.slug]: saved }));
      setCompanies((current) =>
        current.map((item) => (item.slug === company.slug ? { ...item, fit: saved.fit, lead: saved } : item))
      );
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to enrich company.");
    } finally {
      setEnrichingSlug(null);
    }
  }

  async function generateDraft(company: ScoredCompany, variant?: DraftVariant) {
    const enrichment = leads[company.slug]?.enrichment;
    const selectedVariant = variant ?? chooseDraftVariant(company, company.fit, enrichment);
    const draft = buildHiringEmail(company, company.fit, enrichment, profile, selectedVariant);
    draft.sequence = buildFollowUpSequence(company, draft);
    await saveLead(company, {
      status: "drafted",
      enrichment,
      draft,
      followUpAt: draft.sequence[0]?.dueAt ?? null
    });
  }

  function mergeReturnedLeads(items: BulkResultItem[] = []) {
    const returnedLeads = items.map((item) => item.lead).filter((lead): lead is LeadRecord => Boolean(lead));
    if (!returnedLeads.length) return;
    setLeads((current) => {
      const next = { ...current };
      for (const lead of returnedLeads) next[lead.company.slug] = lead;
      return next;
    });
    setCompanies((current) =>
      current.map((company) => {
        const returned = returnedLeads.find((lead) => lead.company.slug === company.slug);
        return returned ? { ...company, fit: returned.fit, lead: returned } : company;
      })
    );
  }

  async function bulkUpdateStatus(status: "queued" | "approved", slugs: string[]) {
    if (!slugs.length) return;
    setBulkAction(status === "queued" ? "queue" : "approve");
    setBulkResult(null);
    setError(null);
    try {
      const response = await fetch("/api/leads/bulk-status", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slugs, status })
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { updated: BulkResultItem[]; skipped: BulkResultItem[] };
      mergeReturnedLeads(data.updated);
      setBulkResult({
        title: status === "queued" ? "Queued verified drafts" : "Approved queued drafts",
        updated: data.updated,
        skipped: data.skipped
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to update bulk statuses.");
    } finally {
      setBulkAction(null);
    }
  }

  async function prepareVerifiedLeads() {
    const slugs = preparableVerifiedLeads.map((lead) => lead.company.slug);
    if (!slugs.length) return;
    setBulkAction("prepare");
    setBulkResult(null);
    setError(null);
    try {
      const response = await fetch("/api/leads/prepare-verified", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slugs, limit: 100 })
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as { prepared: BulkResultItem[]; skipped: BulkResultItem[] };
      mergeReturnedLeads(data.prepared);
      setBulkResult({
        title: "Prepared verified leads",
        updated: data.prepared,
        skipped: data.skipped
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to prepare verified leads.");
    } finally {
      setBulkAction(null);
    }
  }

  async function bulkSendApproved() {
    const slugs = approvedLeads.map((lead) => lead.company.slug);
    if (!slugs.length) return;
    setBulkAction("send");
    setBulkResult(null);
    setError(null);
    try {
      const response = await fetch("/api/resend/bulk-send", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ slugs, limit: 25 })
      });
      if (!response.ok) throw new Error(await readError(response));
      const data = (await response.json()) as {
        sent: BulkResultItem[];
        failed: BulkResultItem[];
        skipped: BulkResultItem[];
      };
      mergeReturnedLeads([...data.sent, ...data.failed]);
      setBulkResult({
        title: "Resend bulk send finished",
        sent: data.sent,
        failed: data.failed,
        skipped: data.skipped
      });
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Failed to send approved leads.");
    } finally {
      setBulkAction(null);
    }
  }

  function selectSavedLead(lead: LeadRecord) {
    setCompanies((current) => {
      if (current.some((company) => company.slug === lead.company.slug)) return current;
      return [{ ...lead.company, fit: lead.fit, lead }, ...current];
    });
    setSelectedSlug(lead.company.slug);
    setCopied(false);
  }

  async function copyDraft(draft: HiringEmailDraft) {
    await navigator.clipboard.writeText(formatEmailDraft(draft));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function copyReadyToSendList() {
    const header = "company\temail\tscore\tstatus\tfollow_up_at\tsubject";
    await navigator.clipboard.writeText([header, readyToSendText].filter(Boolean).join("\n"));
    setCopiedReadyList(true);
    window.setTimeout(() => setCopiedReadyList(false), 1600);
  }

  function openGmailCompose(draft: HiringEmailDraft) {
    if (!draft.to) {
      setError("No safe email recipient is available for this draft.");
      return;
    }
    window.open(gmailComposeUrl(draft), "_blank", "noopener,noreferrer");
  }

  const candidateCounts = selectedEnrichment
    ? {
        high: selectedEnrichment.emailCandidates.filter((email) => email.confidence === "high").length,
        medium: selectedEnrichment.emailCandidates.filter((email) => email.confidence === "medium").length,
        low: selectedEnrichment.emailCandidates.filter((email) => email.confidence === "low").length,
        rejected: selectedEnrichment.rejectedEmails.length
      }
    : { high: 0, medium: 0, low: 0, rejected: 0 };

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-hero">
          <div className="brand-lockup">
            <span className="brand-mark" aria-hidden="true">
              <span />
            </span>
            <div>
              <p className="brand-name">Beacon</p>
              <p className="eyebrow">Verified founder outreach</p>
            </div>
          </div>
          <h1>Batch-wise targeting for early engineering roles</h1>
        </div>
        <div className="profile-strip" aria-label="Candidate profile">
          <div>
            <strong>{profile.name}</strong>
            <span>{profile.headline}</span>
          </div>
          <a href={profile.githubUrl} target="_blank" rel="noreferrer" aria-label="GitHub">
            <Code2 size={18} aria-hidden="true" />
          </a>
          <a href={profile.linkedinUrl} target="_blank" rel="noreferrer" aria-label="LinkedIn">
            <Contact size={18} aria-hidden="true" />
          </a>
          <button type="button" aria-label="Edit profile" onClick={() => setEditingProfile(true)}>
            <Edit3 size={18} aria-hidden="true" />
          </button>
        </div>
      </header>

      {editingProfile ? (
        <section className="profile-editor" aria-label="Profile editor">
          <div className="section-heading">
            <h2>Profile editor</h2>
            <button type="button" aria-label="Close profile editor" onClick={() => setEditingProfile(false)}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
          <div className="profile-grid">
            <label>
              Name
              <input
                value={profileDraft.name}
                onChange={(event) => setProfileDraft({ ...profileDraft, name: event.target.value })}
                autoComplete="name"
              />
            </label>
            <label>
              Email
              <input
                type="email"
                value={profileDraft.email}
                onChange={(event) => setProfileDraft({ ...profileDraft, email: event.target.value })}
                autoComplete="email"
                spellCheck={false}
              />
            </label>
            <label className="wide-field">
              Headline
              <input
                value={profileDraft.headline}
                onChange={(event) => setProfileDraft({ ...profileDraft, headline: event.target.value })}
              />
            </label>
            <label>
              GitHub URL
              <input
                type="url"
                value={profileDraft.githubUrl}
                onChange={(event) => setProfileDraft({ ...profileDraft, githubUrl: event.target.value })}
                spellCheck={false}
              />
            </label>
            <label>
              LinkedIn URL
              <input
                type="url"
                value={profileDraft.linkedinUrl}
                onChange={(event) => setProfileDraft({ ...profileDraft, linkedinUrl: event.target.value })}
                spellCheck={false}
              />
            </label>
            <label>
              Calendly URL
              <input
                type="url"
                value={profileDraft.calendlyUrl}
                onChange={(event) => setProfileDraft({ ...profileDraft, calendlyUrl: event.target.value })}
                spellCheck={false}
              />
            </label>
            <label>
              Target roles
              <textarea
                value={textareaLines(profileDraft.targetRoles)}
                onChange={(event) =>
                  setProfileDraft({ ...profileDraft, targetRoles: linesFromTextarea(event.target.value) })
                }
              />
            </label>
            <label>
              Strengths
              <textarea
                value={textareaLines(profileDraft.strengths)}
                onChange={(event) =>
                  setProfileDraft({ ...profileDraft, strengths: linesFromTextarea(event.target.value) })
                }
              />
            </label>
          </div>
          <button className="primary-action" type="button" onClick={() => void saveProfile()} disabled={savingProfile}>
            {savingProfile ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <Save size={17} aria-hidden="true" />}
            Save profile
          </button>
        </section>
      ) : null}

      <section className="controls-band" aria-label="Search controls">
        <form
          className="batch-form"
          onSubmit={(event) => {
            event.preventDefault();
            void loadBatch();
          }}
        >
          <label htmlFor="batch">Batch</label>
          <div className="input-row">
            <input
              id="batch"
              value={batchInput}
              onChange={(event) => setBatchInput(event.target.value)}
              placeholder="P26"
              autoComplete="off"
            />
            <button className="primary-action" type="submit" disabled={loading}>
              {loading ? <Loader2 className="spin" size={18} aria-hidden="true" /> : <Search size={18} aria-hidden="true" />}
              Load
            </button>
          </div>
        </form>

        <div className="filter-grid">
          <label htmlFor="query">Search</label>
          <input
            id="query"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="crypto, devtools, AI agents"
            autoComplete="off"
          />
        </div>

        <div className="filter-grid score-filter">
          <label htmlFor="score">Minimum score: {minScore}</label>
          <input
            id="score"
            type="range"
            min="0"
            max="100"
            step="5"
            value={minScore}
            onChange={(event) => setMinScore(Number(event.target.value))}
          />
        </div>

        <label className="toggle">
          <input
            type="checkbox"
            checked={onlyHiring}
            onChange={(event) => setOnlyHiring(event.target.checked)}
          />
          Hiring only
        </label>
      </section>

      {error ? (
        <div className="error-banner" role="alert">
          {error}
        </div>
      ) : null}

      <section className="stats-row" aria-label="Batch summary">
        <div>
          <span>{batch?.fullName ?? "Batch"}</span>
          <strong>{stats.total}</strong>
          <small>companies</small>
        </div>
        <div>
          <span>Strong fit</span>
          <strong>{stats.strong}</strong>
          <small>score 78+</small>
        </div>
        <div>
          <span>Hiring</span>
          <strong>{stats.hiring}</strong>
          <small>YC flag</small>
        </div>
        <div>
          <span>Saved</span>
          <strong>{stats.saved}</strong>
          <small>SQLite leads</small>
        </div>
        <div>
          <span>Today</span>
          <strong>{stats.today}</strong>
          <small>sends due</small>
        </div>
      </section>

      <section className="today-panel" aria-label="Today's sends">
        <div className="today-heading">
          <div>
            <h2>Today&apos;s sends</h2>
            <p>{todayQueue.length ? "Drafts and follow-ups that need action." : "No outreach is due today."}</p>
          </div>
          <span className="status-chip status-follow-up-due">{todayQueue.length} due</span>
        </div>
        {todayQueue.length ? (
          <div className="today-list">
            {todayQueue.slice(0, 8).map((lead) => (
              <button className="today-item" type="button" key={lead.company.slug} onClick={() => selectSavedLead(lead)}>
                <span className="today-main">
                  <strong>{lead.company.name}</strong>
                  <span>
                    {roleText(lead.status)} · {followUpLabel(lead, todayIso)}
                  </span>
                </span>
                <span className="today-actions">
                  {lead.draft?.gmail ? <span className="badge badge-saved">Gmail draft</span> : null}
                  {lead.draft?.to ? <span className="meta-token">{lead.draft.to}</span> : <span className="meta-token">No recipient</span>}
                </span>
              </button>
            ))}
          </div>
        ) : null}
      </section>

      <section className="bulk-panel" aria-label="Resend bulk sending">
        <div className="bulk-heading">
          <div>
            <h2>Resend bulk send</h2>
            <p>MX-verified emails only. Queue visible drafts, approve the queue, then send approved leads.</p>
          </div>
          <span className="status-chip status-approved">{approvedLeads.length} approved</span>
        </div>
        <div className="bulk-metrics" aria-label="Bulk sending summary">
          <div>
            <span>Verified saved</span>
            <strong>{preparableVerifiedLeads.length}</strong>
          </div>
          <div>
            <span>Verified drafts</span>
            <strong>{visibleSafeDraftLeads.length}</strong>
          </div>
          <div>
            <span>Queued</span>
            <strong>{queuedLeads.length}</strong>
          </div>
          <div>
            <span>Failed</span>
            <strong>{sendFailedLeads.length}</strong>
          </div>
        </div>
        <div className="bulk-actions">
          <button
            type="button"
            onClick={() => void prepareVerifiedLeads()}
            disabled={bulkAction !== null || preparableVerifiedLeads.length === 0}
          >
            {bulkAction === "prepare" ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <Mail size={17} aria-hidden="true" />}
            Prepare verified
          </button>
          <button
            type="button"
            onClick={() => void bulkUpdateStatus("queued", visibleSafeDraftLeads.map((lead) => lead.company.slug))}
            disabled={bulkAction !== null || visibleSafeDraftLeads.length === 0}
          >
            {bulkAction === "queue" ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <ListChecks size={17} aria-hidden="true" />}
            Queue visible
          </button>
          <button
            type="button"
            onClick={() => void bulkUpdateStatus("approved", queuedLeads.map((lead) => lead.company.slug))}
            disabled={bulkAction !== null || queuedLeads.length === 0}
          >
            {bulkAction === "approve" ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <ShieldCheck size={17} aria-hidden="true" />}
            Approve queued
          </button>
          <button
            className="primary-action"
            type="button"
            onClick={() => void bulkSendApproved()}
            disabled={bulkAction !== null || approvedLeads.length === 0}
          >
            {bulkAction === "send" ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <Send size={17} aria-hidden="true" />}
            Send approved
          </button>
        </div>
        {bulkResult ? (
          <div className="bulk-result" role="status">
            <strong>{bulkResult.title}</strong>
            <span>
              {(bulkResult.updated?.length ?? 0) + (bulkResult.sent?.length ?? 0)} updated
              {bulkResult.failed?.length ? ` · ${bulkResult.failed.length} failed` : ""}
              {bulkResult.skipped?.length ? ` · ${bulkResult.skipped.length} skipped` : ""}
            </span>
            {bulkResult.failed?.length || bulkResult.skipped?.length ? (
              <ul>
                {[...(bulkResult.failed ?? []), ...(bulkResult.skipped ?? [])].slice(0, 4).map((item) => (
                  <li key={`${item.slug}-${item.reason}`}>
                    {item.company ?? item.slug}: {item.reason}
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        <div className="ready-list" aria-label="Ready-to-send verified emails">
          <div className="ready-list-heading">
            <div>
              <h3>Ready to send</h3>
              <p>{readyToSendLeads.length} saved drafts have a high-confidence MX-verified recipient.</p>
            </div>
            <button
              className="secondary-action"
              type="button"
              onClick={() => void copyReadyToSendList()}
              disabled={readyToSendLeads.length === 0}
            >
              {copiedReadyList ? <Check size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
              {copiedReadyList ? "Copied" : "Copy list"}
            </button>
          </div>
          {readyToSendLeads.length ? (
            <div className="ready-table" role="table" aria-label="Verified ready leads">
              {readyToSendLeads.slice(0, 8).map((lead) => (
                <button
                  className="ready-row"
                  type="button"
                  key={lead.company.slug}
                  onClick={() => selectSavedLead(lead)}
                >
                  <span>
                    <strong>{lead.company.name}</strong>
                    <small>{lead.draft?.to}</small>
                  </span>
                  <span className="meta-token">MX verified</span>
                  <span className={scoreClass(lead.fit.score)}>{lead.fit.score}</span>
                  <span className={statusClass(lead.status)}>{roleText(lead.status)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="muted">No saved draft has a verified recipient yet. Enrich companies, then generate drafts.</p>
          )}
        </div>
      </section>

      <section className="workspace">
        <div className="lead-list" aria-label="Company list">
          <div className="list-header">
            <div>
              <h2>Targets</h2>
              <p>{filteredCompanies.length} visible</p>
            </div>
            <div className="action-row">
              <a href="/api/export" target="_blank" rel="noreferrer">
                <Download size={17} aria-hidden="true" />
                CSV
              </a>
              <ArrowUpDown size={18} aria-hidden="true" />
            </div>
          </div>

          {loading ? (
            <div className="skeleton-stack" aria-label="Loading companies">
              <span />
              <span />
              <span />
              <span />
            </div>
          ) : filteredCompanies.length === 0 ? (
            <div className="empty-state">
              <BriefcaseBusiness size={22} aria-hidden="true" />
              <p>No targets match the current filters.</p>
              <button type="button" onClick={() => setMinScore(0)}>
                Show all
              </button>
            </div>
          ) : (
            <div className="lead-scroll">
              {filteredCompanies.map((company) => {
                const isSelected = company.slug === selectedCompany?.slug;
                const lead = leads[company.slug];
                const status = lead?.status ?? "new";
                const isSaved = Boolean(lead);
                const dueToday = lead ? isFollowUpDue(lead, todayIso) : false;
                return (
                  <button
                    className={`lead-row ${isSelected ? "selected" : ""} ${isSaved ? "saved" : ""}`}
                    key={company.slug}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => {
                      setSelectedSlug(company.slug);
                      setCopied(false);
                    }}
                  >
                    <span className={scoreClass(company.fit.score)}>{company.fit.score}</span>
                    <span className="lead-main">
                      <span className="lead-title-line">
                        <strong>{company.name}</strong>
                        {company.isHiring ? <span className="badge badge-green">Hiring</span> : null}
                        {isSaved ? <span className="badge badge-saved">Saved</span> : null}
                        {dueToday ? <span className="badge badge-due">Due today</span> : null}
                      </span>
                      <span className="lead-copy">{summarizeText(company.oneLiner || company.industry, 92)}</span>
                      <span className="lead-badges">
                        <span className={statusClass(status)}>{roleText(status)}</span>
                        <span className="meta-token">{company.teamSize ? `${company.teamSize} people` : "Team unknown"}</span>
                        {company.industry ? <span className="meta-token">{company.industry}</span> : null}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="detail-panel" aria-label="Selected company details">
          {selectedCompany ? (
            <>
              <div className="detail-header">
                <div>
                  <div className="title-row">
                    <h2>{selectedCompany.name}</h2>
                    <span className="fit-inline">
                      <strong>{selectedCompany.fit.tier}</strong>
                      <span>{selectedCompany.fit.score}/100 fit</span>
                    </span>
                    <span className={statusClass(selectedStatus)}>{roleText(selectedStatus)}</span>
                    {selectedCompany.isHiring ? <span className="badge badge-green">Hiring</span> : null}
                    {selectedIsDue ? <span className="badge badge-due">Due today</span> : null}
                  </div>
                  <p>{selectedCompany.oneLiner}</p>
                </div>
                <div className="action-row">
                  <a href={selectedCompany.ycUrl} target="_blank" rel="noreferrer">
                    <ExternalLink size={17} aria-hidden="true" />
                    YC
                  </a>
                  {selectedCompany.website ? (
                    <a href={selectedCompany.website} target="_blank" rel="noreferrer">
                      <ExternalLink size={17} aria-hidden="true" />
                      Site
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="company-grid">
                <div>
                  <span>Batch</span>
                  <strong>{selectedCompany.batch}</strong>
                </div>
                <div>
                  <span>Team</span>
                  <strong>{selectedCompany.teamSize ?? "Unknown"}</strong>
                </div>
                <div>
                  <span>Status</span>
                  <strong>{selectedCompany.status || "Unknown"}</strong>
                </div>
                <div>
                  <span>Location</span>
                  <strong>{selectedCompany.location || "Unknown"}</strong>
                </div>
              </div>

              <div className="section-block fit-block">
                <div className="section-heading">
                  <h3>Fit rationale</h3>
                  <Sparkles size={18} aria-hidden="true" />
                </div>
                <div className="pill-row">
                  {selectedCompany.fit.reasons.map((reason) => (
                    <span className="pill" key={reason}>
                      {reason}
                    </span>
                  ))}
                  {selectedCompany.fit.founderSignals.map((reason) => (
                    <span className="pill" key={reason}>
                      {reason}
                    </span>
                  ))}
                </div>
                <ul className="proof-list">
                  {selectedCompany.fit.proofPoints.map((proof) => (
                    <li key={proof}>{proof}</li>
                  ))}
                </ul>
              </div>

              <div className="section-block pipeline-block">
                <div className="section-heading">
                  <h3>Pipeline</h3>
                  {savingLead ? <Loader2 className="spin" size={17} aria-hidden="true" /> : <CalendarDays size={18} aria-hidden="true" />}
                </div>
                <div className="pipeline-grid">
                  <label>
                    Status
                    <select
                      value={selectedStatus}
                      onChange={(event) =>
                        void saveLead(selectedCompany, { status: event.target.value as LeadStatus })
                      }
                    >
                      {STATUS_OPTIONS.map((status) => (
                        <option value={status} key={status}>
                          {STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Follow-up date
                    <input
                      type="date"
                      value={selectedFollowUp}
                      onChange={(event) =>
                        void saveLead(selectedCompany, { followUpAt: event.target.value || null })
                      }
                    />
                  </label>
                </div>
                <div className="status-actions" aria-label="Quick status actions">
                  <button
                    type="button"
                    onClick={() =>
                      void saveLead(selectedCompany, {
                        status: "queued",
                        send: {
                          ...leadForSelected?.send,
                          provider: "resend",
                          queuedAt: leadForSelected?.send?.queuedAt ?? new Date().toISOString(),
                          lastError: undefined
                        }
                      })
                    }
                    disabled={!canStageForBulkSend(leadForSelected)}
                  >
                    Queue
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void saveLead(selectedCompany, {
                        status: "approved",
                        send: {
                          ...leadForSelected?.send,
                          provider: "resend",
                          queuedAt: leadForSelected?.send?.queuedAt ?? new Date().toISOString(),
                          approvedAt: new Date().toISOString(),
                          lastError: undefined
                        }
                      })
                    }
                    disabled={!canStageForBulkSend(leadForSelected)}
                  >
                    Approve
                  </button>
                  <button type="button" onClick={() => void saveLead(selectedCompany, { status: "opened" })}>
                    Opened?
                  </button>
                  <button type="button" onClick={() => void saveLead(selectedCompany, { status: "follow_up_due" })}>
                    Due today
                  </button>
                  <button type="button" onClick={() => void saveLead(selectedCompany, { status: "replied" })}>
                    Replied
                  </button>
                  <button type="button" onClick={() => void saveLead(selectedCompany, { status: "do_not_contact" })}>
                    Do not contact
                  </button>
                </div>
                {leadForSelected?.send ? (
                  <div className="send-metadata">
                    <span>Resend</span>
                    {leadForSelected.send.sentAt ? <span>Sent {leadForSelected.send.sentAt}</span> : null}
                    {leadForSelected.send.providerMessageId ? <span>ID {leadForSelected.send.providerMessageId}</span> : null}
                    {leadForSelected.send.lastError ? <span className="send-error">{leadForSelected.send.lastError}</span> : null}
                  </div>
                ) : null}
                <label className="notes-field">
                  Notes
                  <textarea
                    defaultValue={selectedNotes}
                    key={`${selectedCompany.slug}-${selectedNotes}`}
                    onBlur={(event) => void saveLead(selectedCompany, { notes: event.currentTarget.value })}
                    placeholder="Add angle, connection, or next action"
                  />
                </label>
              </div>

              <div className="section-block research-block">
                <div className="section-heading">
                  <h3>Founders, jobs and contacts</h3>
                  <UserRound size={18} aria-hidden="true" />
                </div>
                <div className="action-row">
                  <button
                    className="primary-action"
                    type="button"
                    onClick={() => void enrichSelected(selectedCompany)}
                    disabled={enrichingSlug === selectedCompany.slug}
                  >
                    {enrichingSlug === selectedCompany.slug ? (
                      <Loader2 className="spin" size={17} aria-hidden="true" />
                    ) : (
                      <RefreshCcw size={17} aria-hidden="true" />
                    )}
                    Enrich
                  </button>
                  <button className="secondary-action" type="button" onClick={() => void generateDraft(selectedCompany)}>
                    <Mail size={17} aria-hidden="true" />
                    Draft
                  </button>
                </div>

                {selectedEnrichment ? (
                  <>
                    <div className="trust-summary">
                      <span className="source-chip">Checked {selectedEnrichment.checkedUrls.length} public sources</span>
                      <span className={trustClass("high")}>{candidateCounts.high} high and visible</span>
                      <span className={trustClass("medium")}>{candidateCounts.medium} medium hidden</span>
                      <span className={trustClass("low")}>{candidateCounts.low} low hidden</span>
                      <span className={trustClass("rejected")}>{candidateCounts.rejected} rejected</span>
                    </div>
                    <div className="contact-grid">
                      <div>
                        <h4>Founders</h4>
                        {selectedEnrichment.founders.length ? (
                          <ul>
                            {selectedEnrichment.founders.map((founder) => (
                              <li className="founder-item" key={founder.name}>
                                <strong>{founder.name}</strong>
                                {founder.role ? <span>{founder.role}</span> : null}
                                {founder.bio ? <span>{summarizeText(founder.bio, 140)}</span> : null}
                                <div className="mini-links">
                                  {founder.linkedinUrl ? (
                                    <a href={founder.linkedinUrl} target="_blank" rel="noreferrer">
                                      LinkedIn
                                    </a>
                                  ) : null}
                                  {founder.twitterUrl ? (
                                    <a href={founder.twitterUrl} target="_blank" rel="noreferrer">
                                      X
                                    </a>
                                  ) : null}
                                </div>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p>No founder names found.</p>
                        )}
                      </div>
                      <div>
                        <h4>Safe emails</h4>
                        {selectedEnrichment.emails.length ? (
                          <ul>
                            {selectedEnrichment.emails.map((email) => (
                              <li className="email-item" key={email.email}>
                                <span className="email-line">
                                  <strong>{email.email}</strong>
                                  <span className={trustClass(email.confidence)}>{email.confidence}</span>
                                </span>
                                <span>
                                  {sourceKindLabel(email.sourceKind)} · {mxLabel(email.mx)}
                                </span>
                                <span>{email.reason}</span>
                                <a href={email.source} target="_blank" rel="noreferrer">
                                  Source
                                </a>
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="muted">No safe email found. Use LinkedIn or the YC profile before sending.</p>
                        )}
                      </div>
                    </div>
                    {selectedEnrichment.hiringSignals.length ? (
                      <div className="signal-list">
                        <h4>Hiring signals</h4>
                        {selectedEnrichment.hiringSignals.map((signal) => (
                          <a
                            className="pill signal-pill"
                            href={signal.source}
                            target="_blank"
                            rel="noreferrer"
                            key={`${signal.title}-${signal.source}`}
                          >
                            {signal.title}
                          </a>
                        ))}
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="muted">
                    Run enrichment to pull YC founder details, jobs pages and safe official emails.
                  </p>
                )}
              </div>

              <div className="section-block draft-block">
                <div className="section-heading">
                  <h3>Email draft</h3>
                  <Send size={18} aria-hidden="true" />
                </div>
                {selectedDraft ? (
                  <>
                    <div className="draft-toolbar">
                      <label>
                        Variant
                        <select
                          value={selectedDraft.variant}
                          onChange={(event) => void generateDraft(selectedCompany, event.target.value as DraftVariant)}
                        >
                          {Object.entries(VARIANT_LABELS).map(([value, label]) => (
                            <option value={value} key={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        className="primary-action"
                        type="button"
                        onClick={() => openGmailCompose(selectedDraft)}
                        disabled={!selectedDraft.to}
                      >
                        <Send size={17} aria-hidden="true" />
                        Review in Gmail
                      </button>
                      <button className="secondary-action" type="button" onClick={() => void copyDraft(selectedDraft)}>
                        {copied ? <Check size={17} aria-hidden="true" /> : <Clipboard size={17} aria-hidden="true" />}
                        {copied ? "Copied" : "Copy draft"}
                      </button>
                      {selectedDraft.gmail ? (
                        <a className="gmail-created" href={selectedDraft.gmail.draftsUrl} target="_blank" rel="noreferrer">
                          Gmail draft created · {selectedDraft.gmail.id}
                        </a>
                      ) : null}
                    </div>
                    <label htmlFor="draft">Draft</label>
                    <textarea id="draft" readOnly value={formatEmailDraft(selectedDraft)} />
                    <div className="sequence-list">
                      <h4>Follow-up sequence</h4>
                      {selectedDraft.sequence.map((touch) => (
                        <div key={touch.dayOffset}>
                          <strong>Day {touch.dayOffset}</strong>
                          <span>{touch.dueAt}</span>
                          <span>{touch.subject}</span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="empty-state inline-empty">
                    <Mail size={22} aria-hidden="true" />
                    <p>No draft yet.</p>
                    <button className="primary-action" type="button" onClick={() => void generateDraft(selectedCompany)}>
                      Generate
                    </button>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="empty-state">
              <BriefcaseBusiness size={24} aria-hidden="true" />
              <p>Load a batch to begin.</p>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
