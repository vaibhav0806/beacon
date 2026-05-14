import { NextRequest, NextResponse } from "next/server";
import { getPipelineStore } from "@/lib/store";
import type { CandidateProfile } from "@/lib/types";

export const runtime = "nodejs";

export function GET() {
  return NextResponse.json(getPipelineStore().getProfile());
}

function isProfile(value: unknown): value is CandidateProfile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<CandidateProfile>;
  return (
    typeof profile.name === "string" &&
    typeof profile.headline === "string" &&
    typeof profile.email === "string" &&
    typeof profile.githubUrl === "string" &&
    typeof profile.linkedinUrl === "string" &&
    typeof profile.calendlyUrl === "string" &&
    Array.isArray(profile.targetRoles) &&
    Array.isArray(profile.companies) &&
    Array.isArray(profile.achievements) &&
    Array.isArray(profile.strengths) &&
    Array.isArray(profile.proofLinks)
  );
}

export async function PUT(request: NextRequest) {
  try {
    const body = (await request.json()) as { profile?: unknown };
    if (!isProfile(body.profile)) {
      return NextResponse.json({ error: "Request body must include a valid profile." }, { status: 400 });
    }
    return NextResponse.json(getPipelineStore().saveProfile(body.profile));
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save profile." },
      { status: 500 }
    );
  }
}
