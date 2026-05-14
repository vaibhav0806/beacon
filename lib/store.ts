import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { CANDIDATE_PROFILE } from "@/lib/profile";
import type {
  CandidateProfile,
  Company,
  EnrichmentResult,
  FitScore,
  HiringEmailDraft,
  LeadRecord,
  LeadSendState,
  LeadStatus
} from "@/lib/types";

type LeadRow = {
  slug: string;
  company_json: string;
  fit_json: string;
  enrichment_json: string | null;
  draft_json: string | null;
  send_json: string | null;
  status: LeadStatus;
  notes: string | null;
  follow_up_at: string | null;
  created_at: string;
  updated_at: string;
};

export type LeadUpsert = {
  company: Company;
  fit: FitScore;
  enrichment?: EnrichmentResult;
  draft?: HiringEmailDraft;
  send?: LeadSendState;
  status?: LeadStatus;
  notes?: string;
  followUpAt?: string | null;
};

function defaultDbPath() {
  return process.env.BEACON_DB_PATH ?? process.env.YC_FLOW_DB_PATH ?? join(process.cwd(), "data", "yc-flow.sqlite");
}

function stringify(value: unknown): string {
  return JSON.stringify(value);
}

function parseJson<T>(value: string | null | undefined): T | undefined {
  if (!value) return undefined;
  return JSON.parse(value) as T;
}

function nowIso() {
  return new Date().toISOString();
}

function rowToLead(row: LeadRow): LeadRecord {
  return {
    company: JSON.parse(row.company_json) as Company,
    fit: JSON.parse(row.fit_json) as FitScore,
    status: row.status,
    notes: row.notes ?? "",
    followUpAt: row.follow_up_at,
    updatedAt: row.updated_at,
    enrichment: parseJson<EnrichmentResult>(row.enrichment_json),
    draft: parseJson<HiringEmailDraft>(row.draft_json),
    send: parseJson<LeadSendState>(row.send_json)
  };
}

function normalizeProfile(profile: CandidateProfile): CandidateProfile {
  return {
    ...CANDIDATE_PROFILE,
    ...profile,
    targetRoles: profile.targetRoles ?? CANDIDATE_PROFILE.targetRoles,
    companies: profile.companies ?? CANDIDATE_PROFILE.companies,
    achievements: profile.achievements ?? CANDIDATE_PROFILE.achievements,
    strengths: profile.strengths ?? CANDIDATE_PROFILE.strengths,
    proofLinks: profile.proofLinks ?? CANDIDATE_PROFILE.proofLinks
  };
}

export class PipelineStore {
  private db: DatabaseSync;

  constructor(dbPath = defaultDbPath()) {
    mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS leads (
        slug TEXT PRIMARY KEY,
        company_json TEXT NOT NULL,
        fit_json TEXT NOT NULL,
        enrichment_json TEXT,
        draft_json TEXT,
        send_json TEXT,
        status TEXT NOT NULL DEFAULT 'new',
        notes TEXT,
        follow_up_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
    this.ensureLeadColumns();
  }

  private ensureLeadColumns() {
    const columns = this.db.prepare("PRAGMA table_info(leads)").all() as Array<{ name: string }>;
    if (!columns.some((column) => column.name === "send_json")) {
      this.db.exec("ALTER TABLE leads ADD COLUMN send_json TEXT;");
    }
  }

  close() {
    this.db.close();
  }

  getProfile(): CandidateProfile {
    const row = this.db.prepare("SELECT data_json FROM profile WHERE id = 1").get() as
      | { data_json: string }
      | undefined;
    return row ? normalizeProfile(JSON.parse(row.data_json) as CandidateProfile) : CANDIDATE_PROFILE;
  }

  saveProfile(profile: CandidateProfile): CandidateProfile {
    const updatedAt = nowIso();
    this.db
      .prepare(
        `INSERT INTO profile (id, data_json, updated_at)
         VALUES (1, ?, ?)
         ON CONFLICT(id) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
      )
      .run(stringify(profile), updatedAt);
    return profile;
  }

  getLead(slug: string): LeadRecord | null {
    const row = this.db.prepare("SELECT * FROM leads WHERE slug = ?").get(slug) as LeadRow | undefined;
    return row ? rowToLead(row) : null;
  }

  getLeads(): LeadRecord[] {
    const rows = this.db.prepare("SELECT * FROM leads ORDER BY updated_at DESC").all() as LeadRow[];
    return rows.map(rowToLead);
  }

  upsertLead(input: LeadUpsert): LeadRecord {
    const existing = this.getLead(input.company.slug);
    const createdAt = existing?.updatedAt ?? nowIso();
    const updatedAt = nowIso();
    const status = input.status ?? existing?.status ?? "new";
    const notes = input.notes ?? existing?.notes ?? "";
    const followUpAt = input.followUpAt === undefined ? existing?.followUpAt ?? null : input.followUpAt;
    const enrichment = input.enrichment ?? existing?.enrichment;
    const draft = input.draft ?? existing?.draft;
    const send = input.send ?? existing?.send;

    this.db
      .prepare(
        `INSERT INTO leads (
          slug, company_json, fit_json, enrichment_json, draft_json, send_json,
          status, notes, follow_up_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(slug) DO UPDATE SET
          company_json = excluded.company_json,
          fit_json = excluded.fit_json,
          enrichment_json = excluded.enrichment_json,
          draft_json = excluded.draft_json,
          send_json = excluded.send_json,
          status = excluded.status,
          notes = excluded.notes,
          follow_up_at = excluded.follow_up_at,
          updated_at = excluded.updated_at`
      )
      .run(
        input.company.slug,
        stringify(input.company),
        stringify(input.fit),
        enrichment ? stringify(enrichment) : null,
        draft ? stringify(draft) : null,
        send ? stringify(send) : null,
        status,
        notes,
        followUpAt,
        createdAt,
        updatedAt
      );

    const saved = this.getLead(input.company.slug);
    if (!saved) throw new Error("Failed to save lead.");
    return saved;
  }
}

let singleton: PipelineStore | null = null;

export function createPipelineStore(dbPath?: string) {
  return new PipelineStore(dbPath);
}

export function getPipelineStore() {
  singleton ??= new PipelineStore();
  return singleton;
}
