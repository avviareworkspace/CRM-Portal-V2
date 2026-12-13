import { describe, expect, it, vi } from "vitest";
import { logLeadProfileChanges } from "./field-history";

vi.mock("../reference/reference.service", () => ({
  ensureProfileEditActivityType: async () => {},
}));

describe("logLeadProfileChanges", () => {
  it("records changed Avviare lead fields as a PROFILE_EDIT activity", async () => {
    const create = vi.fn(async ({ data }: { data: Record<string, unknown> }) => data);
    const db = { leadActivity: { create } } as never;

    await logLeadProfileChanges(
      {
        id: 7,
        assigned_counsellor_id: 4,
        school_name: "Old School",
        course_interested: "BBA",
        notes: "Initial note",
      },
      {
        id: 7,
        assigned_counsellor_id: 4,
        school_name: "DPS Noida",
        course_interested: "MBA",
        notes: "Updated note",
      },
      { counsellorId: 4, db },
    );

    expect(create).toHaveBeenCalledTimes(1);
    const created = create.mock.calls[0]![0].data;
    expect(created.activity_type).toBe("PROFILE_EDIT");
    expect(String(created.description)).toContain('School name: "Old School" → "DPS Noida"');
    expect(String(created.description)).toContain('Course interested: "BBA" → "MBA"');
    expect(String(created.description)).toContain('Notes: "Initial note" → "Updated note"');
  });

  it("skips creating an activity when no tracked fields changed", async () => {
    const create = vi.fn();
    const db = { leadActivity: { create } } as never;

    const result = await logLeadProfileChanges(
      { id: 7, assigned_counsellor_id: 4, school_name: "DPS Noida" },
      { id: 7, assigned_counsellor_id: 4, school_name: "DPS Noida" },
      { counsellorId: 4, db },
    );

    expect(result).toBeNull();
    expect(create).not.toHaveBeenCalled();
  });
});
