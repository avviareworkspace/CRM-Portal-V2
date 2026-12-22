import { describe, expect, it } from "vitest";
import { normalizeTagSlug, sanitizeTagColor } from "./tags.service";

describe("lead tags helpers", () => {
  it("normalizes tag names into clean URL-safe slugs", () => {
    expect(normalizeTagSlug("  Campus Visit! ")).toBe("campus-visit");
    expect(normalizeTagSlug("Document_Pending 2026")).toBe("document-pending-2026");
    expect(normalizeTagSlug("   ")).toBe("");
  });

  it("sanitizes tag badge colors with primary fallback", () => {
    expect(sanitizeTagColor("danger")).toBe("danger");
    expect(sanitizeTagColor("SUCCESS")).toBe("success");
    expect(sanitizeTagColor("purple")).toBe("primary");
    expect(sanitizeTagColor(null)).toBe("primary");
  });
});
