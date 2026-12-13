import { describe, expect, it } from "vitest";
import {
  isAvviarePortalPayload,
  isBschoolSpecificPayload,
  normalizeAvviarePortalPayload,
  normalizeAvviareWebsiteLead,
} from "./avviare-portal-payload";

describe("Avviare portal & main website webhook payloads", () => {
  it("detects portal lifecycle payloads", () => {
    expect(isAvviarePortalPayload({ event: "registered", applicationId: "app-1", phone: "9876543210" })).toBe(true);
    expect(isAvviarePortalPayload({ event: "payment_completed", applicationId: "app-1" })).toBe(true);
    expect(isAvviarePortalPayload({ fullName: "Riya", phone: "9876543210", targetExam: "CAT 2026" })).toBe(false);
  });

  it("normalizes associate registration and payment fields", () => {
    const row = normalizeAvviarePortalPayload({
      event: "payment_completed",
      applicationId: "app-123",
      applicationNumber: "AVV-2026-0042",
      fullName: "Riya Sharma",
      phone: "+919876543210",
      email: "Riya@Example.com",
      courseInterested: "BBA",
      appliedBy: "associate",
      associate: {
        code: "ASSOC-108",
        name: "Rahul Verma",
        phone: "+919811122233",
        organization: "Verma Career Point",
        city: "Noida",
      },
      schoolName: "DPS Noida",
      graduationStatus: "NO",
      paymentStatus: "paid",
      paymentId: "pay_xyz",
      amountPaid: 1500,
      feeAmount: 1500,
    });
    expect(row.event).toBe("payment_completed");
    expect(row.applied_via).toBe("ASSOCIATE");
    expect(row.associate?.associate_code).toBe("ASSOC-108");
    expect(row.associate?.phone).toBe("9811122233");
    expect(row.phone).toBe("9876543210");
    expect(row.email).toBe("riya@example.com");
    expect(row.school_name).toBe("DPS Noida");
    expect(row.payment_status).toBe("PAID");
    expect(row.amount_paid).toBe(1500);
  });

  it("normalizes main website avviareeducations.org enquiry payloads", () => {
    const raw = {
      name: "Karan Malhotra",
      phone: "+91 98765-12345",
      email: "karan@example.com",
      course: "BBA",
      schoolName: "DPS Noida",
      city: "Noida",
      source: "avviareeducations_enquiry",
      pageUrl: "https://avviareeducations.org/bba",
      message: "Looking for 2026 admission details",
    };
    expect(isAvviarePortalPayload(raw)).toBe(false);
    expect(isBschoolSpecificPayload(raw)).toBe(false);
    const lead = normalizeAvviareWebsiteLead(raw);
    expect(lead.full_name).toBe("Karan Malhotra");
    expect(lead.phone).toBe("9876512345");
    expect(lead.course_interested).toBe("BBA");
    expect(lead.school_name).toBe("DPS Noida");
    expect(lead.city).toBe("Noida");
    expect(lead.website).toBe("https://avviareeducations.org/bba");
    expect(lead.notes).toBe("Looking for 2026 admission details");
  });
});
