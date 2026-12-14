import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  sources: [{ id: 1, name: "Website enquiry form" }],
  statuses: [["NEW", "New"], ["CONTACTED", "Contacted"]] as Array<[string, string]>,
  counsellors: [{ id: 4, label: "Counsellor One" }],
  phoneHit: null as { id: number; lead_id: string } | null,
}));

vi.mock("../../lib/prisma", () => ({
  prisma: {
    leadSource: {
      findMany: async () => state.sources,
    },
  },
}));

vi.mock("../reference/reference.service", () => ({
  LEAD_PRIORITIES: [
    ["LOW", "Low"],
    ["MEDIUM", "Medium"],
    ["HIGH", "High"],
  ],
  leadStatusChoices: async () => state.statuses,
}));

vi.mock("../users/user-options", () => ({
  counsellorOptions: async () => state.counsellors,
}));

vi.mock("./phone-lookup", () => ({
  findLeadByPhone: async () => state.phoneHit,
  duplicatePhoneMessage: () => "Duplicate phone",
}));

describe("LeadForm Avviare fields", () => {
  beforeEach(() => {
    state.phoneHit = null;
  });

  it("maps Avviare lead fields into Lead columns on save", async () => {
    const { LeadForm } = await import("./lead.forms");
    const form = await LeadForm.create("admin", {
      data: {
        name: "Riya Sharma",
        phone: "+919876543210",
        email: "riya@example.com",
        alternate_phone: "",
        school_name: "DPS Noida",
        position: "Student",
        graduation_status: "YES",
        graduation_course: "B.Com",
        graduation_year: "2024",
        graduation_college: "Delhi University",
        course_interested: "MBA",
        industry: "Education",
        city: "Noida",
        address: "Sector 62, Noida",
        notes: "Evening callback",
        source: "1",
        status: "NEW",
        priority: "MEDIUM",
        assigned_counsellor: "4",
        next_follow_up: "",
      },
    });
    expect(await form.isValid()).toBe(true);
    const data = form.leadData();
    expect(data.first_name).toBe("Riya");
    expect(data.last_name).toBe("Sharma");
    expect(data.phone).toBe("9876543210");
    expect(data.school_name).toBe("DPS Noida");
    expect(data.position).toBe("Student");
    expect(data.graduation_status).toBe("YES");
    expect(data.is_graduated).toBe("YES");
    expect(data.graduation_course).toBe("B.Com");
    expect(data.graduation_year).toBe(2024);
    expect(data.graduation_college).toBe("Delhi University");
    expect(data.course_interested).toBe("MBA");
    expect(data.industry).toBe("");
    expect(data.city).toBe("Noida");
    expect(data.address).toBe("Sector 62, Noida");
    expect(data.source_id).toBe(1);
    expect(data.assigned_counsellor_id).toBe(4);
    expect(data.notes).toBe("Evening callback");
  });

  it("sets graduation_course and graduation_college to Not Applicable when not graduated", async () => {
    const { LeadForm } = await import("./lead.forms");
    const form = await LeadForm.create("counsellor-create", {
      data: {
        name: "Aman Verma",
        phone: "9988776655",
        email: "",
        school_name: "Amity International",
        graduation_status: "NO",
        course_interested: "BBA",
        source: "1",
        status: "NEW",
        priority: "MEDIUM",
      },
    });
    expect(await form.isValid()).toBe(true);
    const data = form.leadData();
    expect(data.graduation_status).toBe("NO");
    expect(data.is_graduated).toBe("NO");
    expect(data.graduation_course).toBe("Not Applicable");
    expect(data.graduation_college).toBe("Not Applicable");
    expect(data.course_interested).toBe("BBA");
  });

  it("omits Industry, Website, LinkedIn, Expected Value and hides graduation fields when NO", async () => {
    const { LeadForm, leadFormMarkup } = await import("./lead.forms");
    const form = await LeadForm.create("admin");
    const markup = leadFormMarkup(form);
    expect(markup).not.toContain('name="industry"');
    expect(markup).not.toContain('name="website"');
    expect(markup).not.toContain('name="linkedin"');
    expect(markup).not.toContain('name="expected_value"');
    expect(markup).toContain('id="lead-graduation-fields" hidden style="display:none;"');
  });
});
