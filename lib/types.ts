export type BatchInfo = {
  fullName: string;
  slug: string;
  shortCode: string;
};

export type Company = {
  id: number;
  name: string;
  slug: string;
  batch: string;
  website: string | null;
  ycUrl: string;
  oneLiner: string;
  longDescription: string;
  industry: string;
  subindustry: string;
  tags: string[];
  teamSize: number | null;
  location: string;
  status: string;
  isHiring: boolean;
  stage: string | null;
  logoUrl?: string | null;
  apiUrl?: string | null;
};

export type YcRawCompany = {
  id?: number;
  name?: string;
  slug?: string;
  batch?: string;
  batch_name?: string;
  website?: string | null;
  url?: string;
  ycdc_url?: string;
  one_liner?: string;
  long_description?: string;
  industry?: string;
  subindustry?: string;
  tags?: string[];
  team_size?: number | null;
  all_locations?: string;
  location?: string;
  status?: string;
  ycdc_status?: string;
  isHiring?: boolean;
  stage?: string | null;
  small_logo_thumb_url?: string | null;
  small_logo_url?: string | null;
  logo_url?: string | null;
  api?: string;
};

export type Founder = {
  name: string;
  role?: string;
  bio?: string;
  linkedinUrl?: string;
  twitterUrl?: string;
};

export type CandidateProfile = {
  name: string;
  headline: string;
  location: string;
  email: string;
  githubUrl: string;
  linkedinUrl: string;
  calendlyUrl: string;
  targetRoles: string[];
  companies: string[];
  achievements: string[];
  strengths: string[];
  proofLinks: Array<{
    label: string;
    url: string;
    note: string;
  }>;
};

export type EmailType = "public" | "founder" | "jobs" | "generic";
export type EmailConfidence = "high" | "medium" | "low" | "rejected";
export type EmailSourceKind = "official-site" | "official-careers" | "yc-page" | "third-party" | "unknown";
export type MxStatus = "verified" | "missing" | "unchecked";

export type EmailCandidate = {
  email: string;
  source: string;
  type: EmailType;
};

export type ContactEmail = EmailCandidate & {
  confidence: EmailConfidence;
  sourceKind: EmailSourceKind;
  mx: MxStatus;
  reason: string;
  safeToUse: boolean;
};

export type RejectedEmail = ContactEmail & { confidence: "rejected" };

export type CompanySocials = {
  linkedinUrl?: string;
  twitterUrl?: string;
  githubUrl?: string;
};

export type HiringSignal = {
  title: string;
  source: string;
  category: "backend" | "full-stack" | "infra" | "founding-engineer";
};

export type EnrichmentResult = {
  companySlug: string;
  founders: Founder[];
  emails: ContactEmail[];
  emailCandidates: ContactEmail[];
  rejectedEmails: RejectedEmail[];
  socials: CompanySocials;
  checkedUrls: string[];
  errors: string[];
  hiringSignals: HiringSignal[];
};

export type FitTier = "A+" | "A" | "B" | "C";

export type FitScore = {
  score: number;
  tier: FitTier;
  reasons: string[];
  proofPoints: string[];
  founderSignals: string[];
  hiringSignals: string[];
};

export type DraftVariant =
  | "ai-agents"
  | "crypto-fintech"
  | "infra-devtools"
  | "strong-fit-no-role"
  | "actively-hiring";

export type EmailTouch = {
  dayOffset: 0 | 4 | 10;
  dueAt: string;
  subject: string;
  body: string;
};

export type GmailDraftMetadata = {
  id: string;
  messageId?: string;
  draftsUrl: string;
  createdAt: string;
};

export type LeadSendState = {
  provider: "resend";
  queuedAt?: string;
  approvedAt?: string;
  sentAt?: string;
  failedAt?: string;
  providerMessageId?: string;
  lastError?: string;
};

export type HiringEmailDraft = {
  to: string;
  subject: string;
  body: string;
  variant: DraftVariant;
  sequence: EmailTouch[];
  gmail?: GmailDraftMetadata;
};

export type LeadStatus =
  | "new"
  | "shortlisted"
  | "drafted"
  | "queued"
  | "approved"
  | "sent"
  | "send_failed"
  | "opened"
  | "follow_up_due"
  | "followed_up"
  | "replied"
  | "interviewing"
  | "do_not_contact"
  | "rejected";

export type LeadRecord = {
  company: Company;
  fit: FitScore;
  status: LeadStatus;
  notes: string;
  followUpAt: string | null;
  updatedAt: string;
  enrichment?: EnrichmentResult;
  draft?: HiringEmailDraft;
  send?: LeadSendState;
};
