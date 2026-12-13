import { bootstrapFields } from "../../forms/bootstrap";
import {
  CharField,
  ChoiceField,
  DateTimeField,
  DecimalField,
  EmailField,
  IntegerField,
  ModelChoiceField,
  TextField,
  URLField,
  ValidationError,
  type Field,
} from "../../forms/fields";
import { Form, type FormInput } from "../../forms/form";
import type { Lead } from "../../generated/prisma/client";
import { normalizeLeadPhone, placeholderLeadEmail } from "../../lib/phone";
import { prisma } from "../../lib/prisma";
import { GRADUATION_CHOICES } from "../presenters";
import { LEAD_PRIORITIES, leadStatusChoices } from "../reference/reference.service";
import { counsellorOptions } from "../users/user-options";
import { duplicatePhoneMessage, findLeadByPhone } from "./phone-lookup";

type Variant = "admin" | "counsellor-edit" | "counsellor-create";

const COMMON_FIELDS = [
  "name",
  "email",
  "phone",
  "alternate_phone",
  "whatsapp_phone",
  "preferred_language",
  "school_name",
  "position",
  "graduation_status",
  "graduation_course",
  "graduation_year",
  "graduation_college",
  "course_interested",
  "industry",
  "source",
  "status",
  "priority",
] as const;

const TAIL_FIELDS = [
  "notes",
  "address",
  "city",
  "state",
  "country",
  "postal_code",
  "website",
  "linkedin",
  "expected_value",
  "next_follow_up",
] as const;

const FIELD_ORDER: Record<Variant, string[]> = {
  admin: [...COMMON_FIELDS, "assigned_counsellor", ...TAIL_FIELDS],
  "counsellor-edit": [...COMMON_FIELDS, ...TAIL_FIELDS],
  "counsellor-create": [...COMMON_FIELDS, ...TAIL_FIELDS],
};

const MODEL_REQUIRED = new Set(["phone", "graduation_status", "status", "priority", "name"]);
const ALWAYS_REQUIRED = new Set(["name", "phone", "source"]);

export interface LeadCleaned {
  name: string;
  email: string;
  phone: string;
  alternate_phone: string;
  whatsapp_phone: string;
  preferred_language: string;
  school_name: string;
  position: string;
  graduation_status: string;
  graduation_course: string;
  graduation_year: number | null;
  graduation_college: string;
  course_interested: string;
  industry: string;
  source: number | null;
  status: string;
  priority: string;
  assigned_counsellor: number | null;
  notes: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postal_code: string;
  website: string;
  linkedin: string;
  expected_value: string | null;
  next_follow_up: Date | null;
}

export class LeadForm extends Form<LeadCleaned> {
  static async create(variant: Variant, input: FormInput & { instance?: Lead | null } = {}) {
    const form = new LeadForm(variant, input, input.instance ?? null);
    await form.build();
    return form;
  }

  private constructor(
    readonly variant: Variant,
    input: FormInput,
    readonly instance: Lead | null,
  ) {
    super(input);
  }

  private async build() {
    const [statuses, sources, counsellors] = await Promise.all([
      leadStatusChoices(),
      prisma.leadSource.findMany({
        where: this.variant === "counsellor-create" ? { is_active: true } : {},
        orderBy: this.variant === "counsellor-create" ? { name: "asc" } : { id: "asc" },
        select: { id: true, name: true },
      }),
      this.variant === "admin" ? counsellorOptions() : Promise.resolve([]),
    ]);

    const all: Record<string, Field> = {
      name: new CharField({ maxLength: 200, label: "Full Name" }),
      email: new EmailField({ label: "Email" }),
      phone: new CharField({ maxLength: 15, label: "Phone" }),
      alternate_phone: new CharField({ maxLength: 15, label: "Alternate Phone" }),
      whatsapp_phone: new CharField({ maxLength: 20, label: "WhatsApp" }),
      preferred_language: new CharField({ maxLength: 50, label: "Preferred Language" }),
      school_name: new CharField({ maxLength: 200, label: "School Name" }),
      position: new CharField({ maxLength: 100, label: "Position" }),
      graduation_status: new ChoiceField({ choices: GRADUATION_CHOICES, initial: "NO", label: "Graduation Status" }),
      graduation_course: new CharField({ maxLength: 200, label: "Graduation Course" }),
      graduation_year: new IntegerField({ label: "Graduation Year" }),
      graduation_college: new CharField({ maxLength: 200, label: "Graduation College" }),
      course_interested: new CharField({ maxLength: 200, label: "Course Interested" }),
      industry: new CharField({ maxLength: 100, label: "Industry" }),
      source: new ModelChoiceField(
        sources.map((s) => ({ id: s.id, label: s.name })),
        { label: "Source", emptyLabel: this.variant === "counsellor-create" ? "Select lead source" : "---------" },
      ),
      status: new ChoiceField({ choices: statuses, initial: "NEW", label: "Lead Status" }),
      priority: new ChoiceField({ choices: LEAD_PRIORITIES, initial: "MEDIUM", label: "Priority" }),
      assigned_counsellor: new ModelChoiceField(counsellors, { label: "Assigned counsellor" }),
      notes: new TextField({ label: "Notes" }),
      address: new TextField({ label: "Address" }),
      city: new CharField({ maxLength: 100, label: "City" }),
      state: new CharField({ maxLength: 100, label: "State" }),
      country: new CharField({ maxLength: 100, label: "Country" }),
      postal_code: new CharField({ maxLength: 30, label: "Postal Code" }),
      website: new URLField({ label: "Website" }),
      linkedin: new URLField({ label: "LinkedIn" }),
      expected_value: new DecimalField({ label: "Expected Fee / Value", maxDigits: 12, decimalPlaces: 2 }),
      next_follow_up: new DateTimeField({ label: "Next follow up" }),
    };

    const fields: Record<string, Field> = {};
    for (const name of FIELD_ORDER[this.variant]) {
      const field = all[name]!;
      field.required =
        this.variant === "counsellor-edit"
          ? (MODEL_REQUIRED.has(name) && name !== "email") || name === "source"
          : ALWAYS_REQUIRED.has(name);
      fields[name] = field;
    }
    this.setFields(bootstrapFields(fields));

    this.cleaners = {
      name: (v: string) => v.trim(),
      email: (v: string) => v.trim().toLowerCase(),
      alternate_phone: (v: string) => (v.trim() ? normalizeLeadPhone(v) : ""),
      whatsapp_phone: (v: string) => v.trim(),
      preferred_language: (v: string) => v.trim(),
      school_name: (v: string) => v.trim(),
      position: (v: string) => v.trim(),
      graduation_course: (v: string) => v.trim(),
      graduation_college: (v: string) => v.trim(),
      course_interested: (v: string) => v.trim(),
      industry: (v: string) => v.trim(),
      address: (v: string) => v.trim(),
      city: (v: string) => v.trim(),
      state: (v: string) => v.trim(),
      country: (v: string) => v.trim(),
      postal_code: (v: string) => v.trim(),
      phone: async (v: string) => {
        const phone = normalizeLeadPhone(v);
        if (!phone) throw ValidationError.of("Phone number is required.");
        const existing = await findLeadByPhone(phone, this.instance?.id ?? null);
        if (existing) throw ValidationError.of(duplicatePhoneMessage(existing));
        return phone;
      },
      status: (v: string) => {
        if (v && !statuses.some(([code]) => code === v)) throw ValidationError.of("Please select a valid lead status.");
        return v;
      },
    };

    if (this.instance) {
      const lead = this.instance;
      for (const name of FIELD_ORDER[this.variant]) {
        if (name === "name") this.setInitial("name", `${lead.first_name} ${lead.last_name}`.trim() || lead.first_name);
        else if (name === "source") this.setInitial(name, lead.source_id);
        else if (name === "assigned_counsellor") this.setInitial(name, lead.assigned_counsellor_id);
        else if (name === "graduation_course" || name === "graduation_college") {
          const raw = String((lead as Record<string, unknown>)[name] ?? "");
          this.setInitial(name, ["Not Specified", "Not Applicable", ""].includes(raw) ? "" : raw);
        } else if (name === "expected_value") {
          const raw = lead.expected_value;
          this.setInitial(name, raw == null || String(raw) === "0" ? "" : String(raw));
        } else {
          this.setInitial(name, (lead as Record<string, unknown>)[name]);
        }
      }
    }
  }

  /** Column values to persist on the Lead model. */
  leadData(): Record<string, unknown> {
    const c = this.cleaned_data;
    const [first = "", ...rest] = String(c.name ?? "").split(/\s+/).filter(Boolean);
    const phone = String(c.phone ?? "");
    const email = String(c.email ?? "").trim().toLowerCase() || placeholderLeadEmail(phone);
    const graduationStatus = String(c.graduation_status ?? this.instance?.graduation_status ?? "NO").toUpperCase() === "YES"
      ? "YES"
      : "NO";
    const graduated = graduationStatus === "YES";
    const gradCourse = String(c.graduation_course ?? "").trim();
    const gradCollege = String(c.graduation_college ?? "").trim();

    const out: Record<string, unknown> = {
      first_name: first.slice(0, 100),
      last_name: (rest.length ? String(c.name).trim().slice(first.length).trim() : "").slice(0, 100),
      email,
      phone,
      alternate_phone: c.alternate_phone ?? "",
      whatsapp_phone: String(c.whatsapp_phone ?? "").trim() || null,
      preferred_language: String(c.preferred_language ?? "").trim() || null,
      school_name: String(c.school_name ?? "").slice(0, 200),
      position: String(c.position ?? "").slice(0, 100),
      graduation_status: graduationStatus,
      graduation_course: (graduated ? gradCourse || "Not Specified" : "Not Applicable").slice(0, 200),
      graduation_college: (graduated ? gradCollege || "Not Specified" : "Not Applicable").slice(0, 200),
      graduation_year: c.graduation_year ?? null,
      is_graduated: graduated ? "YES" : "NO",
      course_interested: String(c.course_interested ?? "").slice(0, 200),
      industry: String(c.industry ?? "").slice(0, 100),
      notes: String(c.notes ?? ""),
      address: String(c.address ?? ""),
      city: String(c.city ?? "").slice(0, 100),
      state: String(c.state ?? "").slice(0, 100),
      country: String(c.country ?? "").slice(0, 100),
      postal_code: String(c.postal_code ?? "").slice(0, 30),
      website: String(c.website ?? "").slice(0, 200),
      linkedin: String(c.linkedin ?? "").slice(0, 200),
      expected_value: c.expected_value ?? this.instance?.expected_value ?? 0,
      status: c.status,
      priority: c.priority,
      next_follow_up: c.next_follow_up ?? null,
    };

    if (FIELD_ORDER[this.variant].includes("source")) {
      out.source_id = c.source;
    }
    if (this.variant === "admin") {
      out.assigned_counsellor_id = c.assigned_counsellor;
    }
    return out;
  }
}
