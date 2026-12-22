import { describe, expect, it } from "vitest";
import { extractImportTags, IMPORT_TEMPLATE_HEADERS, leadFromImportRow } from "./import.service";

describe("lead import fields", () => {
  it("uses Avviare CRM column names in the template", () => {
    expect(IMPORT_TEMPLATE_HEADERS).toEqual([
      "name",
      "email",
      "phone",
      "alternate_phone",
      "whatsapp_phone",
      "address",
      "School Name",
      "graduation_status",
      "graduation_course",
      "graduation_year",
      "graduation_college",
      "course_interested",
      "industry",
      "source",
      "tags",
    ]);
  });

  it("maps Avviare template columns into lead fields", () => {
    const lead = leadFromImportRow(
      {
        name: "Riya Sharma",
        email: "riya@example.com",
        phone: "+919876543210",
        alternate_phone: "9876500000",
        whatsapp_phone: "+919876511111",
        address: "Sector 62, Noida",
        "School Name": "DPS Noida",
        graduation_status: "YES",
        graduation_course: "B.Com",
        graduation_year: "2024",
        graduation_college: "Delhi University",
        course_interested: "MBA",
        industry: "Education",
      },
      3,
      null,
    );
    expect(lead.first_name).toBe("Riya");
    expect(lead.last_name).toBe("Sharma");
    expect(lead.phone).toBe("9876543210");
    expect(lead.alternate_phone).toBe("9876500000");
    expect(lead.whatsapp_phone).toBe("9876511111");
    expect(lead.school_name).toBe("DPS Noida");
    expect(lead.graduation_status).toBe("YES");
    expect(lead.is_graduated).toBe("YES");
    expect(lead.graduation_course).toBe("B.Com");
    expect(lead.graduation_year).toBe(2024);
    expect(lead.graduation_college).toBe("Delhi University");
    expect(lead.course_interested).toBe("MBA");
    expect(lead.industry).toBe("Education");
    expect(lead.source_id).toBe(3);
  });

  it("defaults graduation fields to Not Applicable when graduation_status is NO", () => {
    const lead = leadFromImportRow(
      { name: "Aman", phone: "9123456780", "School Name": "Legacy School", course_interested: "BBA", graduation_status: "NO" },
      1,
      9,
    );
    expect(lead.first_name).toBe("Aman");
    expect(lead.school_name).toBe("Legacy School");
    expect(lead.course_interested).toBe("BBA");
    expect(lead.graduation_status).toBe("NO");
    expect(lead.graduation_course).toBe("Not Applicable");
    expect(lead.graduation_college).toBe("Not Applicable");
    expect(lead.assigned_counsellor_id).toBe(9);
    expect(lead.email).toContain("@example.com");
  });

  it("accepts human-readable similar column labels", () => {
    const lead = leadFromImportRow(
      {
        "Full Name": "Priya Nair",
        "Mobile Number": "9000012345",
        "Email Address": "priya@example.com",
        "Course Interested": "BCA",
        City: "Noida",
      },
      5,
      null,
    );
    expect(lead.first_name).toBe("Priya");
    expect(lead.phone).toBe("9000012345");
    expect(lead.email).toBe("priya@example.com");
    expect(lead.course_interested).toBe("BCA");
    expect(lead.city).toBe("Noida");
  });

  it("extracts and deduplicates optional tags from import rows", () => {
    expect(extractImportTags({ tags: "Hot, Scholarship; hot | Campus Visit, " })).toEqual([
      "Hot",
      "Scholarship",
      "Campus Visit",
    ]);
    expect(extractImportTags({ "Lead Tags": "Warm" })).toEqual(["Warm"]);
    expect(extractImportTags({ name: "No Tags" })).toEqual([]);
  });
});
