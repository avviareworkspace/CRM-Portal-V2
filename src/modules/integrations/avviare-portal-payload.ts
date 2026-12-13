import { normalizeLeadPhone } from "../../lib/phone";

export type AvviarePortalEventType =
  | "registered"
  | "form_updated"
  | "form_submitted"
  | "payment_completed"
  | "payment_failed"
  | "associate_sync";

export interface AvviareAssociatePayload {
  associate_code: string;
  name: string;
  phone: string;
  email: string;
  organization: string;
  city: string;
  discount_code: string;
  is_active: boolean;
}

export interface AvviarePortalPayload {
  event: AvviarePortalEventType;
  application_id: string;
  application_number: string;
  full_name: string;
  phone: string;
  email: string;
  applied_via: "DIRECT" | "ASSOCIATE";
  associate: AvviareAssociatePayload | null;
  school_name: string;
  graduation_status: "YES" | "NO" | "";
  graduation_course: string;
  graduation_year: number | null;
  graduation_college: string;
  course_interested: string;
  address: string;
  city: string;
  state: string;
  postal_code: string;
  payment_status: string;
  payment_reference: string;
  amount_paid: number | null;
  fee_amount: number | null;
  paid_at: Date | null;
  notes: string;
}

function str(v: unknown): string {
  return v == null ? "" : String(v).trim();
}

function firstStr(...vals: unknown[]): string {
  for (const v of vals) {
    const s = str(v);
    if (s) return s;
  }
  return "";
}

function parseOptionalInt(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseOptionalMoney(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseOptionalDate(v: unknown): Date | null {
  const s = str(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

const PORTAL_EVENTS = new Set<string>([
  "registered",
  "form_updated",
  "form_submitted",
  "payment_completed",
  "payment_failed",
  "associate_sync",
]);

export function isAvviarePortalPayload(data: Record<string, unknown>): boolean {
  const event = str(data.event).toLowerCase();
  if (PORTAL_EVENTS.has(event)) return true;
  return Boolean(
    str(data.applicationId) ||
      str(data.application_id) ||
      str(data.appliedBy) ||
      (data.associate && typeof data.associate === "object"),
  );
}

function normalizeAssociate(raw: unknown): AvviareAssociatePayload | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const code = firstStr(r.code, r.associate_code, r.associateCode).slice(0, 32);
  if (!code) return null;
  const fullName =
    firstStr(r.name, `${str(r.firstName)} ${str(r.lastName)}`.trim()) || code;
  const phoneRaw = firstStr(r.phone);
  return {
    associate_code: code,
    name: fullName.slice(0, 200),
    phone: phoneRaw ? normalizeLeadPhone(phoneRaw).slice(0, 15) : "",
    email: firstStr(r.email).toLowerCase().slice(0, 254),
    organization: firstStr(r.organization).slice(0, 150),
    city: firstStr(r.city).slice(0, 100),
    discount_code: firstStr(r.discountCode, r.discount_code).slice(0, 32),
    is_active: r.active === undefined ? true : Boolean(r.active),
  };
}

export function isBschoolSpecificPayload(data: Record<string, unknown>): boolean {
  return Boolean(
    str(data.targetExam) ||
      str(data.target_exam) ||
      str(data.percentile) ||
      str(data.score_band) ||
      str(data.exam_percentile) ||
      str(data.workExperience) ||
      str(data.work_experience) ||
      str(data.academicBackground) ||
      str(data.academic_background) ||
      str(data.budget) ||
      str(data.specialization),
  );
}

export function normalizeAvviareWebsiteLead(data: Record<string, unknown>) {
  const phoneRaw = firstStr(data.phone, data.mobile, data.phone_number, data.contact_number);
  const altRaw = firstStr(data.alternatePhone, data.alternate_phone, data.alt_phone);
  const gradRaw = firstStr(data.graduationStatus, data.graduation_status).toUpperCase();
  const graduation_status: "YES" | "NO" | "" = gradRaw === "YES" || gradRaw === "NO" ? gradRaw : "";
  const fullName = firstStr(
    data.fullName,
    data.full_name,
    data.name,
    `${str(data.firstName)} ${str(data.lastName)}`.trim(),
    `${str(data.first_name)} ${str(data.last_name)}`.trim(),
  );

  return {
    full_name: fullName,
    phone: phoneRaw ? normalizeLeadPhone(phoneRaw) : "",
    alternate_phone: altRaw ? normalizeLeadPhone(altRaw) : "",
    email: firstStr(data.email, data.email_address).toLowerCase().slice(0, 254),
    school_name: firstStr(data.schoolName, data.school_name, data.school, data.college).slice(0, 200),
    course_interested: firstStr(
      data.courseInterested,
      data.course_interested,
      data.course,
      data.program,
      data.programme,
    ).slice(0, 200),
    graduation_status,
    graduation_course: firstStr(data.graduationCourse, data.graduation_course).slice(0, 200),
    graduation_year: parseOptionalInt(data.graduationYear ?? data.graduation_year),
    graduation_college: firstStr(data.graduationCollege, data.graduation_college).slice(0, 200),
    address: firstStr(data.address, data.full_address),
    city: firstStr(data.city, data.location).slice(0, 100),
    state: firstStr(data.state).slice(0, 100),
    postal_code: firstStr(data.postalCode, data.postal_code, data.pincode).slice(0, 30),
    website: firstStr(data.pageUrl, data.page_url, data.website).slice(0, 200),
    source: firstStr(data.source, data.form, data.form_name, data.utm_source, data.campaign).slice(0, 150),
    notes: firstStr(data.message, data.notes, data.query, data.comments, data.remarks),
  };
}

export function normalizeAvviarePortalPayload(data: Record<string, unknown>): AvviarePortalPayload {
  const eventRaw = str(data.event).toLowerCase();
  const event: AvviarePortalEventType = PORTAL_EVENTS.has(eventRaw)
    ? (eventRaw as AvviarePortalEventType)
    : "form_updated";

  const associate = normalizeAssociate(data.associate ?? (event === "associate_sync" ? data : null));
  const appliedByRaw = firstStr(data.appliedBy, data.applied_via).toLowerCase();
  const applied_via: "DIRECT" | "ASSOCIATE" =
    appliedByRaw === "associate" || associate !== null ? "ASSOCIATE" : "DIRECT";

  const gradRaw = firstStr(data.graduationStatus, data.graduation_status).toUpperCase();
  const graduation_status: "YES" | "NO" | "" = gradRaw === "YES" || gradRaw === "NO" ? gradRaw : "";

  const phoneRaw = firstStr(data.phone, data.mobile);
  const fullName = firstStr(
    data.fullName,
    data.full_name,
    data.name,
    `${str(data.firstName)} ${str(data.lastName)}`.trim(),
  );

  return {
    event,
    application_id: firstStr(data.applicationId, data.application_id).slice(0, 64),
    application_number: firstStr(data.applicationNumber, data.application_number).slice(0, 32),
    full_name: fullName,
    phone: phoneRaw ? normalizeLeadPhone(phoneRaw) : "",
    email: firstStr(data.email).toLowerCase().slice(0, 254),
    applied_via,
    associate,
    school_name: firstStr(data.schoolName, data.school_name).slice(0, 200),
    graduation_status,
    graduation_course: firstStr(data.graduationCourse, data.graduation_course).slice(0, 200),
    graduation_year: parseOptionalInt(data.graduationYear ?? data.graduation_year),
    graduation_college: firstStr(data.graduationCollege, data.graduation_college).slice(0, 200),
    course_interested: firstStr(data.courseInterested, data.course_interested, data.programLabel, data.course).slice(0, 200),
    address: firstStr(data.address),
    city: firstStr(data.city).slice(0, 100),
    state: firstStr(data.state).slice(0, 100),
    postal_code: firstStr(data.postalCode, data.postal_code, data.pincode).slice(0, 30),
    payment_status: firstStr(data.paymentStatus, data.payment_status).toUpperCase().slice(0, 30),
    payment_reference: firstStr(data.paymentId, data.paymentReference, data.payment_reference).slice(0, 64),
    amount_paid: parseOptionalMoney(data.amountPaid ?? data.paymentAmount ?? data.amount_paid),
    fee_amount: parseOptionalMoney(data.feeAmount ?? data.fee_amount),
    paid_at: parseOptionalDate(data.paidAt ?? data.paid_at),
    notes: firstStr(data.notes),
  };
}
