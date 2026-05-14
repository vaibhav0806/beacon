import type { BatchInfo } from "@/lib/types";

const SEASONS = {
  W: "Winter",
  P: "Spring",
  S: "Summer",
  F: "Fall"
} as const;

const SEASON_TO_CODE: Record<string, keyof typeof SEASONS> = {
  winter: "W",
  spring: "P",
  summer: "S",
  fall: "F"
};

function toFourDigitYear(value: string): number {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) {
    throw new Error(`Invalid YC batch year: ${value}`);
  }
  if (value.length === 2) {
    return 2000 + numeric;
  }
  if (value.length === 4) {
    return numeric;
  }
  throw new Error(`Invalid YC batch year: ${value}`);
}

function buildBatchInfo(code: keyof typeof SEASONS, year: number): BatchInfo {
  const fullName = `${SEASONS[code]} ${year}`;
  return {
    fullName,
    slug: fullName.toLowerCase().replace(/\s+/g, "-"),
    shortCode: `${code}${String(year).slice(-2)}`
  };
}

export function normalizeBatchInput(input: string): BatchInfo {
  const trimmed = input.trim();
  const compactCode = trimmed.match(/^([WPSF])\s*'?(\d{2}|\d{4})$/i);
  if (compactCode) {
    const code = compactCode[1].toUpperCase() as keyof typeof SEASONS;
    return buildBatchInfo(code, toFourDigitYear(compactCode[2]));
  }

  const readable = trimmed.match(/^(winter|spring|summer|fall)[\s-]+(\d{2}|\d{4})$/i);
  if (readable) {
    const code = SEASON_TO_CODE[readable[1].toLowerCase()];
    return buildBatchInfo(code, toFourDigitYear(readable[2]));
  }

  throw new Error(
    `Unsupported YC batch "${input}". Use a code like P26/W25/S26/F25 or a name like Spring 2026.`
  );
}

