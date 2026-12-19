import { describe, expect, it } from "vitest";
import { matchAutoAssignAction, normalizeAutoAssignConfig, ruleMatchesLead } from "./auto-assign.service";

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
});
