import mariadb, { type ConnectionConfig } from "mariadb";
import { readEnv } from "../../config/env";
import { logger } from "../../lib/logger";
import { leadWebhookConfig, upsertAvviarePortalEvent } from "./lead-webhook.service";

interface PortalCounsellorRow {
  id: string;
  code: string;
  discount_code: string | null;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  organization: string | null;
  city: string | null;
  active: number | boolean;
}

interface PortalAppRow {
  application_id: string;
  application_number: string;
  status: string;
  fee_paid: number | boolean;
  fee_amount: number;
  amount_paid: number | null;
  payment_id: string | null;
  paid_at: Date | string | null;
  form: string | Record<string, unknown> | null;
  referral_code: string | null;
  phone: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  course: string | null;
  program_label: string | null;
  assoc_code: string | null;
  assoc_first_name: string | null;
  assoc_last_name: string | null;
  assoc_phone: string | null;
  assoc_email: string | null;
  assoc_org: string | null;
  assoc_city: string | null;
  assoc_discount_code: string | null;
  assoc_active: number | boolean | null;
}

export function isPortalBackfillConfigured(): boolean {
  return Boolean(readEnv("PORTAL_DATABASE_URL"));
}

function parsePortalForm(raw: PortalAppRow["form"]): Record<string, unknown> {
  if (!raw) return {};
  let form: Record<string, unknown> = {};
  if (typeof raw === "string") {
    try {
      form = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      return {};
    }
  } else if (typeof raw === "object") {
    form = raw;
  }

  const quals = Array.isArray(form.qualifications) ? (form.qualifications as Array<Record<string, unknown>>) : [];
  const schoolRow =
    quals.find((q) => /12|xii|senior|higher|hsc|school/i.test(String(q.examination ?? ""))) ??
    quals.find((q) => /10|x|ssc/i.test(String(q.examination ?? ""))) ??
    quals[0];
  const gradRow = quals.find((q) =>
    /grad|bachelor|ug|degree|b\.|ba|bcom|bsc|btech|bba|bca/i.test(String(q.examination ?? "")),
  );
  const gradRaw = String(form.graduationStatus ?? "").trim().toLowerCase();
  const graduationStatus =
    gradRaw === "completed" || gradRaw === "yes" || gradRaw === "graduated" ? "YES" : gradRaw ? "NO" : "";

  return {
    schoolName: String(schoolRow?.institution ?? "").trim(),
    graduationStatus,
    graduationCourse: String(form.graduationDiscipline ?? gradRow?.examination ?? "").trim(),
    graduationYear: String(gradRow?.year ?? "").trim(),
    graduationCollege: String(gradRow?.institution ?? "").trim(),
    address: String(form.permanentAddress ?? form.correspondenceAddress ?? "").trim(),
    city: String(form.permanentCity ?? form.correspondenceCity ?? "").trim(),
    state: String(form.permanentState ?? form.correspondenceState ?? "").trim(),
    postalCode: String(form.permanentPincode ?? form.correspondencePincode ?? "").trim(),
  };
}

function portalConnectionOptions(rawUrl: string): ConnectionConfig {
  const url = new URL(rawUrl);
  const socketPath = url.searchParams.get("socketPath") ?? undefined;
  return {
    host: socketPath ? undefined : url.hostname || "127.0.0.1",
    port: socketPath ? undefined : url.port ? Number(url.port) : 3306,
    socketPath,
    user: decodeURIComponent(url.username),
    password: url.password ? decodeURIComponent(url.password) : undefined,
    database: url.pathname.replace(/^\//, ""),
    connectTimeout: 5000,
  };
}

export interface PortalBackfillResult {
  associatesSynced: number;
  leadsCreated: number;
  leadsUpdated: number;
  errors: string[];
}

let inFlightSync: Promise<PortalBackfillResult> | null = null;
let lastSuccessfulSyncAt: Date | null = null;
let lastAttemptedSyncAt = 0;
let autoSyncStarted = false;

const AUTO_SYNC_INTERVAL_MS = 60_000;
const ON_DEMAND_THROTTLE_MS = 20_000;

async function runPortalSync(options: { since?: Date | null } = {}): Promise<PortalBackfillResult> {
  const portalUrl = readEnv("PORTAL_DATABASE_URL");
  if (!portalUrl) throw new Error("PORTAL_DATABASE_URL is not configured.");

  const cfg = leadWebhookConfig();
  const conn = await mariadb.createConnection(portalConnectionOptions(portalUrl));

  let associatesSynced = 0;
  let leadsCreated = 0;
  let leadsUpdated = 0;
  const errors: string[] = [];

  try {
    const counsellors = await conn.query<PortalCounsellorRow[]>(
      `SELECT id, code, discount_code, first_name, last_name, phone, email, organization, city, active
       FROM counsellors`,
    );

    for (const c of counsellors) {
      try {
        await upsertAvviarePortalEvent(
          {
            event: "associate_sync",
            associate: {
              code: c.code,
              firstName: c.first_name,
              lastName: c.last_name,
              phone: c.phone ?? "",
              email: c.email ?? "",
              organization: c.organization ?? "",
              city: c.city ?? "",
              discountCode: c.discount_code ?? "",
              active: Boolean(c.active),
            },
          },
          cfg,
        );
        associatesSynced += 1;
      } catch (err) {
        errors.push(`Associate ${c.code}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const since = options.since ? new Date(options.since.getTime() - 5000) : null;
    const apps = await conn.query<PortalAppRow[]>(
      `SELECT
         a.id AS application_id,
         a.application_number,
         a.status,
         a.fee_paid,
         a.fee_amount,
         a.amount_paid,
         a.payment_id,
         a.paid_at,
         a.form,
         COALESCE(a.referral_code, p.referral_code) AS referral_code,
         u.phone,
         u.email,
         p.first_name,
         p.last_name,
         p.course,
         pr.label AS program_label,
         c.code AS assoc_code,
         c.first_name AS assoc_first_name,
         c.last_name AS assoc_last_name,
         c.phone AS assoc_phone,
         c.email AS assoc_email,
         c.organization AS assoc_org,
         c.city AS assoc_city,
         c.discount_code AS assoc_discount_code,
         c.active AS assoc_active
       FROM applications a
       INNER JOIN users u ON u.id = a.user_id
       LEFT JOIN profiles p ON p.user_id = a.user_id
       LEFT JOIN programs pr ON pr.id = p.program
       LEFT JOIN counsellors c ON c.id = COALESCE(a.counsellor_id, p.counsellor_id, a.discount_counsellor_id)
       ${since ? "WHERE a.updated_at >= ?" : ""}
       ORDER BY a.updated_at ASC`,
      since ? [since] : [],
    );

    for (const row of apps) {
      try {
        const feePaid = Boolean(row.fee_paid);
        const event = feePaid ? "payment_completed" : row.status !== "draft" ? "form_submitted" : "registered";
        const formFields = parsePortalForm(row.form);
        const out = await upsertAvviarePortalEvent(
          {
            event,
            applicationId: row.application_id,
            applicationNumber: row.application_number,
            fullName: `${row.first_name ?? ""} ${row.last_name ?? ""}`.trim(),
            phone: row.phone,
            email: row.email ?? "",
            courseInterested: row.program_label || row.course || "",
            appliedBy: row.assoc_code || row.referral_code ? "associate" : "direct",
            ...(row.assoc_code
              ? {
                  associate: {
                    code: row.assoc_code,
                    firstName: row.assoc_first_name ?? "",
                    lastName: row.assoc_last_name ?? "",
                    phone: row.assoc_phone ?? "",
                    email: row.assoc_email ?? "",
                    organization: row.assoc_org ?? "",
                    city: row.assoc_city ?? "",
                    discountCode: row.assoc_discount_code ?? "",
                    active: row.assoc_active == null ? true : Boolean(row.assoc_active),
                  },
                }
              : {}),
            ...formFields,
            feeAmount: row.fee_amount,
            ...(feePaid
              ? {
                  paymentStatus: "PAID",
                  paymentId: row.payment_id ?? "",
                  amountPaid: row.amount_paid ?? row.fee_amount,
                  paidAt: row.paid_at ? new Date(row.paid_at).toISOString() : undefined,
                }
              : {}),
          },
          cfg,
        );
        if (out.created) leadsCreated += 1;
        else leadsUpdated += 1;
      } catch (err) {
        errors.push(`Application ${row.application_number}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } finally {
    await conn.end();
  }

  lastSuccessfulSyncAt = new Date();
  return { associatesSynced, leadsCreated, leadsUpdated, errors };
}

/** Full or incremental sync from the Admission Portal DB, serialized so concurrent calls share one run. */
export async function syncFromPortalDatabase(options: { incremental?: boolean } = {}): Promise<PortalBackfillResult> {
  if (inFlightSync) return inFlightSync;
  const since = options.incremental ? lastSuccessfulSyncAt : null;
  lastAttemptedSyncAt = Date.now();
  const job = runPortalSync({ since }).finally(() => {
    if (inFlightSync === job) inFlightSync = null;
  });
  inFlightSync = job;
  return job;
}

/** Throttled incremental sync for page loads so new Admission Portal leads appear automatically. */
export async function ensureRecentPortalSync(): Promise<void> {
  if (!isPortalBackfillConfigured()) return;
  if (inFlightSync) {
    await inFlightSync.catch(() => undefined);
    return;
  }
  if (Date.now() - lastAttemptedSyncAt < ON_DEMAND_THROTTLE_MS) return;
  try {
    const result = await syncFromPortalDatabase({ incremental: true });
    if (result.leadsCreated > 0 || result.leadsUpdated > 0) {
      logger.info(
        { leadsCreated: result.leadsCreated, leadsUpdated: result.leadsUpdated },
        "auto-synced admission portal leads",
      );
    }
  } catch (err) {
    logger.warn({ err }, "automatic admission portal sync failed");
  }
}

/** Starts background polling against PORTAL_DATABASE_URL so new leads arrive even without page visits. */
export function startPortalAutoSync(): void {
  if (autoSyncStarted || !isPortalBackfillConfigured()) return;
  autoSyncStarted = true;
  const initialTimer = setTimeout(() => {
    void ensureRecentPortalSync();
  }, 5000);
  initialTimer.unref();

  const interval = setInterval(() => {
    void ensureRecentPortalSync();
  }, AUTO_SYNC_INTERVAL_MS);
  interval.unref();
}
