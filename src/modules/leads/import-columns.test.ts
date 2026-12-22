import { describe, expect, it } from "vitest";
import {
  normalizeImportHeader,
  remapImportRow,
  resolveImportColumnMapping,
} from "./import-columns";
import { leadFromImportRow } from "./import.service";

describe("import column matching", () => {
  it("normalizes punctuation and case", () => {
    expect(normalizeImportHeader("Full Name")).toBe("fullname");
    expect(normalizeImportHeader("full_name")).toBe("fullname");
    expect(normalizeImportHeader("Mobile No.")).toBe("mobileno");
    expect(normalizeImportHeader("E-Mail")).toBe("email");
    expect(normalizeImportHeader("School Name")).toBe("schoolname");
  });

  it("maps human-readable spreadsheet headers to canonical Avviare fields", () => {
    const mapping = resolveImportColumnMapping([
      "Full Name",
      "Mobile Number",
      "Secondary Phone",
      "WhatsApp No",
      "E-mail Address",
      "School Name",
      "Course Interested",
      "Graduation Year",
      "Lead Source",
      "Remarks",
      "Lead Tags",
    ]);
    expect(mapping.name).toBe("Full Name");
    expect(mapping.phone).toBe("Mobile Number");
    expect(mapping.alternate_phone).toBe("Secondary Phone");
    expect(mapping.whatsapp_phone).toBe("WhatsApp No");
    expect(mapping.email).toBe("E-mail Address");
    expect(mapping.school_name).toBe("School Name");
    expect(mapping.course_interested).toBe("Course Interested");
    expect(mapping.graduation_year).toBe("Graduation Year");
    expect(mapping.source).toBe("Lead Source");
    expect(mapping.notes).toBe("Remarks");
    expect(mapping.tags).toBe("Lead Tags");
  });

  it("accepts close spellings without stealing another field's column", () => {
    const mapping = resolveImportColumnMapping(["Ful Name", "Phon", "City"]);
    expect(mapping.name).toBe("Ful Name");
    expect(mapping.phone).toBe("Phon");
    expect(mapping.city).toBe("City");
  });

  it("matches case-insensitive headers and near-names for secondary, whatsapp, and tags", () => {
    const mapping = resolveImportColumnMapping([
      "NAME",
      "PHONE",
      "SECONDRY PHONE",
      "WHATSAP NO",
      "EMAIL ID",
      "LEAD TGS",
    ]);
    expect(mapping.name).toBe("NAME");
    expect(mapping.phone).toBe("PHONE");
    expect(mapping.alternate_phone).toBe("SECONDRY PHONE");
    expect(mapping.whatsapp_phone).toBe("WHATSAP NO");
    expect(mapping.email).toBe("EMAIL ID");
    expect(mapping.tags).toBe("LEAD TGS");
  });

  it("imports a row whose headers only look similar to the template", () => {
    const lead = leadFromImportRow(
      remapImportRow({
        "Student Name": "Neha Kapoor",
        "Mobile No": "9876501234",
        "Email Id": "neha@example.com",
        "College Name": "SRCC",
        "Interested Course": "MBA",
        Remarks: "Call after 6pm",
      }),
      2,
      null,
    );
    // leadFromImportRow also remaps; calling remap twice must stay stable.
    const again = leadFromImportRow(
      {
        "Student Name": "Neha Kapoor",
        "Mobile No": "9876501234",
        "Email Id": "neha@example.com",
        "College Name": "SRCC",
        "Interested Course": "MBA",
        Remarks: "Call after 6pm",
      },
      2,
      null,
    );
    expect(lead.first_name).toBe("Neha");
    expect(lead.last_name).toBe("Kapoor");
    expect(lead.phone).toBe("9876501234");
    expect(lead.email).toBe("neha@example.com");
    expect(lead.school_name).toBe("SRCC");
    expect(lead.course_interested).toBe("MBA");
    expect(String(lead.notes)).toContain("Call after 6pm");
    expect(again.phone).toBe(lead.phone);
  });

  it("does not invent a mapping for unrelated headers", () => {
    const mapping = resolveImportColumnMapping(["Priority", "Status Color", "Internal Code"]);
    expect(mapping.name).toBeUndefined();
    expect(mapping.phone).toBeUndefined();
    expect(mapping.email).toBeUndefined();
  });
});
