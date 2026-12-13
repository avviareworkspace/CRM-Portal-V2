import { describe, expect, it } from "vitest";
import { isAvviarePortalPayload, normalizeAvviarePortalPayload } from "./avviare-portal-payload";

describe("Avviare portal webhook payload", () => {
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
});
