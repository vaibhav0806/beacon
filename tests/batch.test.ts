import { describe, expect, it } from "vitest";
import { normalizeBatchInput } from "@/lib/batch";

describe("normalizeBatchInput", () => {
  it("maps modern YC short batch codes to full batch names", () => {
    expect(normalizeBatchInput("P26")).toEqual({
      fullName: "Spring 2026",
      slug: "spring-2026",
      shortCode: "P26"
    });
    expect(normalizeBatchInput("w25").fullName).toBe("Winter 2025");
    expect(normalizeBatchInput("S26").slug).toBe("summer-2026");
    expect(normalizeBatchInput("F25").shortCode).toBe("F25");
  });

  it("accepts already-readable batch names", () => {
    expect(normalizeBatchInput("Spring 2026")).toEqual({
      fullName: "Spring 2026",
      slug: "spring-2026",
      shortCode: "P26"
    });
  });
});
