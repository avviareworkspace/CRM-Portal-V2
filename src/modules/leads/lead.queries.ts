import { field, type FieldBag } from "../../http/params";
import { normalizeLeadPhone } from "../../lib/phone";
import { likePattern, prisma, Prisma } from "../../lib/prisma";
import { localDayBounds, parseIsoDate } from "../../lib/time";
import { PRESET_OUTCOMES } from "../activities/activity.form";
import { leadIdsWithTag } from "./tags.service";

export const MANAGE_LEADS_FILTER_PARAMS = ["search", "status", "priority", "counsellor", "source", "applied_via", "associate", "tag"] as const;
export const UNASSIGNED = "none";

export type ManageLeadFilters = Partial<Record<(typeof MANAGE_LEADS_FILTER_PARAMS)[number], string>>;

export function extractManageLeadFilters(params: FieldBag): ManageLeadFilters {
  const out: ManageLeadFilters = {};
  for (const key of MANAGE_LEADS_FILTER_PARAMS) {
    const value = field(params, key);
    if (value) out[key] = value;
  }
  return out;
}

/**
 * Collation-safe lead search IDs. Prisma binds LIKE params as utf8mb4_bin, which
 * triggers MariaDB error 1267 on Hostinger's utf8mb4_unicode_ci columns.
 */
async function idsMatchingLeadSearch(rawTerm: string, assignedCounsellorId?: number): Promise<number[]> {
  const term = rawTerm.trim();
  if (!term) return [];
  const pattern = likePattern(term);
  const norm = normalizeLeadPhone(term);
  const normPattern = norm && norm !== term.replace(/ /g, "") ? likePattern(norm) : null;
  const rows = await prisma.$queryRaw<Array<{ id: number }>>`
    SELECT DISTINCT l.id
    FROM leads l
    LEFT JOIN lead_sources s ON s.id = l.source_id
    LEFT JOIN admission_associates aa ON aa.id = l.admission_associate_id
    LEFT JOIN counsellors c ON c.id = l.assigned_counsellor_id
    LEFT JOIN users u ON u.id = c.admin_id
    WHERE (${assignedCounsellorId ?? null} IS NULL OR l.assigned_counsellor_id = ${assignedCounsellorId ?? 0})
      AND (
        l.first_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.last_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR CONCAT(l.first_name, _utf8mb4 ' ', l.last_name) COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.email COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.phone COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.alternate_phone COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.whatsapp_phone COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.lead_id COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.school_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.course_interested COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR s.name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.notes COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.address COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR l.application_number COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR aa.name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR aa.associate_code COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR u.first_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR u.last_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR CONCAT(u.first_name, _utf8mb4 ' ', u.last_name) COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        OR (${normPattern !== null} AND (
          l.phone COLLATE utf8mb4_unicode_ci LIKE (${normPattern ?? ""} COLLATE utf8mb4_unicode_ci)
          OR l.alternate_phone COLLATE utf8mb4_unicode_ci LIKE (${normPattern ?? ""} COLLATE utf8mb4_unicode_ci)
          OR l.whatsapp_phone COLLATE utf8mb4_unicode_ci LIKE (${normPattern ?? ""} COLLATE utf8mb4_unicode_ci)
        ))
      )
  `;
  return rows.map((r) => Number(r.id));
}

/** Manage Leads search: names (incl. full name), contact fields, source, notes, counsellor. */
export async function leadSearchWhere(rawTerm: string): Promise<Prisma.LeadWhereInput> {
  if (!rawTerm.trim()) return {};
  return { id: { in: await idsMatchingLeadSearch(rawTerm) } };
}

export async function manageLeadsWhere(params: FieldBag): Promise<Prisma.LeadWhereInput> {
  const f = extractManageLeadFilters(params);
  const and: Prisma.LeadWhereInput[] = [];
  if (f.search) and.push(await leadSearchWhere(f.search));
  if (f.status) and.push({ status: f.status });
  if (f.priority) and.push({ priority: f.priority });
  if (f.counsellor === UNASSIGNED) and.push({ assigned_counsellor_id: null });
  else if (f.counsellor && /^-?\d+$/.test(f.counsellor)) and.push({ assigned_counsellor_id: Number(f.counsellor) });
  if (f.source && /^-?\d+$/.test(f.source)) and.push({ source_id: Number(f.source) });
  if (f.applied_via === "DIRECT" || f.applied_via === "ASSOCIATE") and.push({ applied_via: f.applied_via });
  if (f.associate && /^-?\d+$/.test(f.associate)) and.push({ admission_associate_id: Number(f.associate) });
  if (f.tag && /^\d+$/.test(f.tag)) and.push({ id: { in: await leadIdsWithTag(f.tag) } });
  return and.length ? { AND: and } : {};
}

export const leadListInclude = {
  source: true,
  admission_associate: true,
  assigned_counsellor: { include: { admin: true } },
} satisfies Prisma.LeadInclude;

// ── Counsellor "My Leads" ───────────────────────────────────────────────────

export const MY_LEADS_FILTER_PARAMS = [
  "search", "status", "priority", "source", "tag", "created_from", "created_to", "follow_up", "outcome", "page",
] as const;
export type MyLeadFilters = Partial<Record<(typeof MY_LEADS_FILTER_PARAMS)[number], string>>;

export function extractMyLeadFilters(params: FieldBag): MyLeadFilters {
  const out: MyLeadFilters = {};
  for (const key of MY_LEADS_FILTER_PARAMS) {
    const value = field(params, key);
    if (value) out[key] = value;
  }
  return out;
}

/** Lead IDs (for this counsellor) whose most recent activity outcome matches the filter. */
async function idsByLatestOutcome(counsellorId: number, filter: string): Promise<number[]> {
  const rows = await prisma.$queryRaw<Array<{ id: number; outcome: string | null }>>`
    SELECT l.id, (
      SELECT a.outcome FROM lead_activities a
      WHERE a.lead_id = l.id AND a.counsellor_id = ${counsellorId}
      ORDER BY a.completed_date DESC, a.id DESC
      LIMIT 1
    ) AS outcome
    FROM leads l
    WHERE l.assigned_counsellor_id = ${counsellorId}`;
  return rows
    .filter(({ outcome }) => {
      const o = outcome ?? "";
      if (filter === "__awaiting__") return o === "";
      if (filter === "__other__") return o !== "" && !PRESET_OUTCOMES.includes(o);
      return o === filter;
    })
    .map((r) => Number(r.id));
}

export async function myLeadsWhere(counsellorId: number, f: MyLeadFilters): Promise<Prisma.LeadWhereInput> {
  const and: Prisma.LeadWhereInput[] = [{ assigned_counsellor_id: counsellorId }];
  if (f.search?.trim()) {
    and.push({ id: { in: await idsMatchingLeadSearch(f.search, counsellorId) } });
  }
  if (f.status) and.push({ status: f.status });
  if (f.priority) and.push({ priority: f.priority });
  if (f.source && /^-?\d+$/.test(f.source)) and.push({ source_id: Number(f.source) });
  if (f.tag && /^\d+$/.test(f.tag)) and.push({ id: { in: await leadIdsWithTag(f.tag) } });
  const from = parseIsoDate(f.created_from);
  if (from) and.push({ created_at: { gte: localDayBounds(from).start } });
  const to = parseIsoDate(f.created_to);
  if (to) and.push({ created_at: { lt: localDayBounds(to).end } });
  if (f.follow_up === "yes") and.push({ next_follow_up: { not: null } });
  else if (f.follow_up === "no") and.push({ next_follow_up: null });
  if (f.outcome) and.push({ id: { in: await idsByLatestOutcome(counsellorId, f.outcome) } });
  return { AND: and };
}

/** Never-contacted leads first (newest on top); worked leads sink to the bottom. */
export const counsellorQueueOrder: Prisma.LeadOrderByWithRelationInput[] = [
  { last_contact_date: { sort: "asc", nulls: "first" } },
  { created_at: "desc" },
];
