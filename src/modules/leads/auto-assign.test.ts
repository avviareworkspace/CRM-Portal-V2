import { describe, expect, it } from "vitest";
import { inferLeadLevel, matchAutoAssignAction, normalizeAutoAssignConfig, ruleMatchesLead } from "./auto-assign.service";

describe("auto-assign rules", () => {
  const lead = {
    id: 1,
    source_id: 3,
    applied_via: "ASSOCIATE",
    admission_associate_id: 12,
    course_interested: "PGDM Executive",
    priority: "HIGH",
  };

  it("matches rules by source, associate, appliedVia, course, and priority", () => {
    const cfg = normalizeAutoAssignConfig({
      enabled: true,
      defaultMethod: "round_robin",
      defaultCounsellorIds: [],
      rules: [
        {
          id: "r1",
          name: "Inactive rule",
          active: false,
          sourceId: 3,
          appliedVia: "",
          associateId: null,
          course: "",
          priority: "",
          method: "specific",
          counsellorIds: [99],
        },
        {
          id: "r2",
          name: "Associate 12 PGDM",
          active: true,
          sourceId: 3,
          appliedVia: "ASSOCIATE",
          associateId: 12,
          course: "pgdm",
          priority: "HIGH",
          method: "specific",
          counsellorIds: [7],
        },
      ],
    });

    expect(ruleMatchesLead(cfg.rules[0]!, lead)).toBe(false);
    expect(ruleMatchesLead(cfg.rules[1]!, lead)).toBe(true);
    expect(matchAutoAssignAction(cfg, lead, [5, 7, 9])).toEqual({
      method: "round_robin",
      counsellorIds: [7],
    });
  });

  it("falls back to defaultMethod and pool when no rule matches", () => {
    const cfg = normalizeAutoAssignConfig({
      enabled: true,
      defaultMethod: "workload_balanced",
      defaultCounsellorIds: [5, 9],
      rules: [
        {
          id: "r1",
          active: true,
          sourceId: 999,
          method: "specific",
          counsellorIds: [7],
        },
      ],
    });

    expect(matchAutoAssignAction(cfg, lead, [5, 7, 9])).toEqual({
      method: "workload_balanced",
      counsellorIds: [5, 9],
    });
  });

  it("returns null when no rule matches and defaultMethod is none", () => {
    const cfg = normalizeAutoAssignConfig({
      enabled: true,
      defaultMethod: "none",
      rules: [],
    });

    expect(matchAutoAssignAction(cfg, lead, [5, 7])).toBeNull();
  });

  it("matches undergraduate/postgraduate levels and normalized courses (BBA, BCA, MCA, BCOM, BJMC, PGDM)", () => {
    expect(inferLeadLevel("BBA", "NO")).toBe("UNDERGRADUATE");
    expect(inferLeadLevel("BCA", "NO")).toBe("UNDERGRADUATE");
    expect(inferLeadLevel("B.Com (Hons)", "NO")).toBe("UNDERGRADUATE");
    expect(inferLeadLevel("BJMC", "NO")).toBe("UNDERGRADUATE");
    expect(inferLeadLevel("MCA", "YES")).toBe("POSTGRADUATE");
    expect(inferLeadLevel("PGDM", "NO")).toBe("POSTGRADUATE");

    const cfg = normalizeAutoAssignConfig({
      enabled: true,
      defaultMethod: "none",
      rules: [
        {
          id: "ug-bcom",
          active: true,
          level: "UNDERGRADUATE",
          course: "BCOM",
          method: "specific",
          counsellorIds: [4],
        },
        {
          id: "pg-any",
          active: true,
          level: "POSTGRADUATE",
          course: "",
          method: "round_robin",
          counsellorIds: [8],
        },
      ],
    });

    expect(
      matchAutoAssignAction(
        cfg,
        { id: 10, source_id: 1, applied_via: "DIRECT", admission_associate_id: null, course_interested: "B.Com", priority: "MEDIUM" },
        [4, 8],
      ),
    ).toEqual({ method: "round_robin", counsellorIds: [4] });

    expect(
      matchAutoAssignAction(
        cfg,
        { id: 11, source_id: 1, applied_via: "DIRECT", admission_associate_id: null, course_interested: "MCA", priority: "MEDIUM" },
        [4, 8],
      ),
    ).toEqual({ method: "round_robin", counsellorIds: [8] });
  });
});
