import { describe, expect, it } from "vitest";
import { base64UrlEncode, buildMimeMessage } from "@/lib/gmail";

describe("Gmail draft helpers", () => {
  it("builds a plain text MIME message for Gmail drafts", () => {
    const mime = buildMimeMessage({
      from: "vaibhav@example.com",
      to: "founder@example.com",
      subject: "Early engineer interest - InfraAI",
      body: "Hi there,\n\nQuick note."
    });

    expect(mime).toContain("From: vaibhav@example.com\r\n");
    expect(mime).toContain("To: founder@example.com\r\n");
    expect(mime).toContain("Subject: Early engineer interest - InfraAI\r\n");
    expect(mime).toContain('Content-Type: text/plain; charset="UTF-8"\r\n');
    expect(mime).toContain("\r\n\r\nHi there,\r\n\r\nQuick note.");
  });

  it("uses URL-safe base64 without padding", () => {
    expect(base64UrlEncode("hello?")).toBe("aGVsbG8_");
  });
});
