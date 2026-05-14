import type { LeadRecord } from "@/lib/types";

function csvCell(value: unknown): string {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function leadsToCsv(leads: LeadRecord[]): string {
  const header = [
    "company",
    "batch",
    "status",
    "score",
    "tier",
    "founders",
    "safe_email",
    "follow_up_at",
    "gmail_draft_id",
    "send_provider",
    "send_provider_message_id",
    "sent_at",
    "last_send_error",
    "draft_subject",
    "draft_body",
    "notes"
  ];

  const rows = leads.map((lead) => [
    lead.company.name,
    lead.company.batch,
    lead.status,
    lead.fit.score,
    lead.fit.tier,
    lead.enrichment?.founders.map((founder) => founder.name).join("; ") ?? "",
    lead.enrichment?.emails.find((email) => email.safeToUse)?.email ?? "",
    lead.followUpAt ?? "",
    lead.draft?.gmail?.id ?? "",
    lead.send?.provider ?? "",
    lead.send?.providerMessageId ?? "",
    lead.send?.sentAt ?? "",
    lead.send?.lastError ?? "",
    lead.draft?.subject ?? "",
    lead.draft?.body ?? "",
    lead.notes
  ]);

  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
