import { NextResponse } from "next/server";
import { leadsToCsv } from "@/lib/export";
import { getPipelineStore } from "@/lib/store";

export const runtime = "nodejs";

const EXPORTABLE_STATUSES = new Set([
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
  "interviewing"
]);

export function GET() {
  const leads = getPipelineStore()
    .getLeads()
    .filter((lead) => EXPORTABLE_STATUSES.has(lead.status));
  return new NextResponse(leadsToCsv(leads), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": "attachment; filename=\"beacon-leads.csv\""
    }
  });
}
