import { beforeEach, describe, expect, it, vi } from "vitest";
import { activityFormMarkup } from "./activity-form-markup";
import { LeadActivityForm, OTHER_OUTCOME } from "./activity.form";
import { OUTCOME_VISIT_SCHEDULED } from "./activity.service";

vi.mock("../reference/reference.service", () => ({
  activityTypeChoices: async () => [
    ["CALL", "Call"],
    ["FOLLOW_UP", "Follow-up"],
  ],
  nextActionChoices: async () => [
    ["", "— None —"],
    ["CALLBACK", "Callback"],
    ["SCHEDULE_VISIT", "Schedule visit"],
    ["FOLLOW_UP", "Follow-up"],
  ],
  leadStatusChoices: async () => [
    ["NEW", "New"],
    ["CONTACTED", "Contacted"],
    ["QUALIFIED", "Qualified"],
  ],
}));

describe("LeadActivityForm next action", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders next-action wrappers expected by lead_activity_form.js", async () => {
    const form = await LeadActivityForm.create();
    const markup = activityFormMarkup(form);
    expect(markup).toContain('id="next-action-fields"');
    expect(markup).toContain('name="has_next_action"');
    expect(markup).toContain('name="next_action"');
    expect(markup).toContain('name="followup_date"');
    expect(markup).not.toContain('name="next_action_title"');
    expect(markup).not.toContain('name="followup_notes"');
    expect(markup).toContain('value="yes"');
    expect(markup).toContain('value="no"');
    expect(markup).toMatch(/name="has_next_action"[^>]*value="no"/);
    expect(markup).not.toMatch(/name="has_next_action"[^>]*custom-control-input/);
    expect(markup).toContain('id="outcome-other-wrap"');
    expect(markup).toContain('id="scheduleVisitActivityModal"');
    expect(markup).not.toContain('name="subject"');
    expect(markup).not.toContain('name="duration"');
    // nextActionChoices already has empty option — do not add a second blank.
    const nextSelect = markup.match(/id="id_next_action">([\s\S]*?)<\/select>/)?.[1] ?? "";
    expect(nextSelect.match(/option value=""/g)?.length).toBe(1);
  });

  const base = {
    activity_type: "CALL",
    description: "Spoke with lead",
    duration: "0",
    is_completed: "on",
    subject: "",
    scheduled_date: "",
    outcome_other: "",
    next_action_title: "",
    followup_notes: "",
  };

  it("requires follow-up fields when has_next_action is yes", async () => {
    const form = await LeadActivityForm.create({
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "yes",
        next_action: "",
        followup_date: "",
      },
    });
    expect(await form.isValid()).toBe(false);
    expect(form.errors.next_action?.length || form.errors.followup_date?.length).toBeTruthy();
  });

  it("clears next_action when has_next_action is no", async () => {
    const form = await LeadActivityForm.create({
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "CALLBACK",
        followup_date: "2026-11-26T10:00",
        followup_notes: "Call again",
      },
    });
    expect(await form.isValid()).toBe(true);
    expect(form.hasNextAction()).toBe(false);
    expect(form.activityData().next_action).toBe("");
  });

  it("forces next action for visit scheduled outcome", async () => {
    const form = await LeadActivityForm.create({
      data: {
        ...base,
        outcome_preset: OUTCOME_VISIT_SCHEDULED,
        has_next_action: "no",
        next_action: "",
        followup_date: "2026-11-26T10:00",
      },
    });
    expect(await form.isValid()).toBe(true);
    expect(form.hasNextAction()).toBe(true);
    expect(form.activityData().next_action).toBe("SCHEDULE_VISIT");
  });

  it("accepts other outcome text", async () => {
    const form = await LeadActivityForm.create({
      data: {
        ...base,
        outcome_preset: OTHER_OUTCOME,
        outcome_other: "Left voicemail",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
      },
    });
    expect(await form.isValid()).toBe(true);
    expect(form.activityData().outcome).toBe("Left voicemail");
  });

  const existingInstance = {
    id: 9,
    lead_id: 1,
    counsellor_id: 2,
    activity_type: "CALL",
    subject: "Callback — Dec 20",
    description: "Follow-up from: Initial call",
    outcome: "",
    next_action: "",
    scheduled_date: new Date("2026-12-20T10:00:00Z"),
    completed_date: new Date("2026-12-14T10:00:00Z"),
    updated_at: new Date(),
    edited_at: null,
    logged_by_admin_id: null,
    duration: 0,
    is_completed: false,
  };

  it("omits is_completed and scheduled_date on add activity", async () => {
    const form = await LeadActivityForm.create();
    const markup = activityFormMarkup(form);
    expect(markup).not.toContain('name="is_completed"');
    expect(markup).not.toContain('id="scheduled-date-wrap"');
  });

  it("requires scheduled_date when is_completed is unchecked on edit", async () => {
    const form = await LeadActivityForm.create({
      instance: existingInstance,
      data: {
        ...base,
        is_completed: "",
        scheduled_date: "",
        outcome_preset: "",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
      },
    });
    expect(await form.isValid()).toBe(false);
    expect(form.errors.scheduled_date?.length).toBeGreaterThan(0);
  });

  it("accepts scheduled_date when is_completed is unchecked on edit", async () => {
    const form = await LeadActivityForm.create({
      instance: existingInstance,
      data: {
        ...base,
        is_completed: "",
        scheduled_date: "2026-12-20T14:30",
        outcome_preset: "",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
      },
    });
    expect(await form.isValid()).toBe(true);
    expect(form.activityData().is_completed).toBe(false);
    expect(form.activityData().scheduled_date).toBeInstanceOf(Date);
  });

  it("attend mode hides is_completed, clears placeholder description, and marks completed on save", async () => {
    const form = await LeadActivityForm.create({
      attend: true,
      instance: existingInstance,
    });
    const markup = activityFormMarkup(form);
    expect(markup).not.toContain('name="is_completed"');
    expect(markup).not.toContain("Follow-up from: Initial call");

    const submitted = await LeadActivityForm.create({
      attend: true,
      instance: existingInstance,
      data: {
        ...base,
        is_completed: "",
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
      },
    });
    expect(await submitted.isValid()).toBe(true);
    expect(submitted.activityData().is_completed).toBe(true);
  });

  it("includes optional lead_status field and only reports a change when modified", async () => {
    const unchanged = await LeadActivityForm.create({
      leadStatus: "NEW",
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
        lead_status: "NEW",
      },
    });
    expect(await unchanged.isValid()).toBe(true);
    expect(unchanged.changedLeadStatus("NEW")).toBeNull();

    const cleared = await LeadActivityForm.create({
      leadStatus: "NEW",
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
        lead_status: "",
      },
    });
    expect(await cleared.isValid()).toBe(true);
    expect(cleared.changedLeadStatus("NEW")).toBeNull();

    const changed = await LeadActivityForm.create({
      leadStatus: "NEW",
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
        lead_status: "QUALIFIED",
      },
    });
    expect(await changed.isValid()).toBe(true);
    expect(changed.changedLeadStatus("NEW")).toBe("QUALIFIED");
    const markup = activityFormMarkup(changed);
    expect(markup).toContain('name="lead_status"');
    expect(markup).toContain('name="lead_status_other"');
    expect(markup).toContain('value="__OTHER__"');

    const missingOther = await LeadActivityForm.create({
      leadStatus: "NEW",
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
        lead_status: "__OTHER__",
        lead_status_other: "",
      },
    });
    expect(await missingOther.isValid()).toBe(false);
    expect(missingOther.errors.lead_status_other?.length).toBeGreaterThan(0);

    const customStatus = await LeadActivityForm.create({
      leadStatus: "NEW",
      data: {
        ...base,
        outcome_preset: "Interested",
        has_next_action: "no",
        next_action: "",
        followup_date: "",
        lead_status: "__OTHER__",
        lead_status_other: "Scholarship Review",
      },
    });
    expect(await customStatus.isValid()).toBe(true);
    expect(customStatus.changedLeadStatus("NEW")).toBe("Scholarship Review");
  });
});
