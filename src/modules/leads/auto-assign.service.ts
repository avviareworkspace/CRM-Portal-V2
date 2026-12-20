import { logger } from "../../lib/logger";
import { prisma } from "../../lib/prisma";
import { assignLeads, ASSIGNMENT_METHODS } from "./assignment.service";

export type AutoAssignMethod = "specific" | (typeof ASSIGNMENT_METHODS)[number];
export type AutoAssignFallbackMethod = "none" | (typeof ASSIGNMENT_METHODS)[number];
export type AutoAssignLevel = "" | "UNDERGRADUATE" | "POSTGRADUATE";

export const AUTO_ASSIGN_COURSES = ["BBA", "BCA", "MCA", "BCOM", "BJMC", "PGDM"] as const;

export interface AutoAssignRule {
  id: string;
  name: string;
  active: boolean;
  sourceId: number | null;
  appliedVia: "" | "DIRECT" | "ASSOCIATE";
  associateId: number | null;
  level: AutoAssignLevel;
  course: string;
  priority: string;
  method: AutoAssignMethod;
  counsellorIds: number[];
}

export interface AutoAssignConfig {
  enabled: boolean;
  defaultMethod: AutoAssignFallbackMethod;
  defaultCounsellorIds: number[];
  rules: AutoAssignRule[];
}

export const DEFAULT_AUTO_ASSIGN_CONFIG: AutoAssignConfig = {
  enabled: false,
  defaultMethod: "round_robin",
  defaultCounsellorIds: [],
  rules: [],
};

let tableReady = false;

async function ensureSettingsTable() {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS crm_auto_assign_settings (
      id INT PRIMARY KEY,
      enabled TINYINT(1) NOT NULL DEFAULT 0,
      config LONGTEXT NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tableReady = true;
}

function sanitizeMethod(raw: unknown): AutoAssignMethod {
  const val = String(raw ?? "");
  if (val === "specific") return "specific";
  if ((ASSIGNMENT_METHODS as readonly string[]).includes(val)) {
    return val as (typeof ASSIGNMENT_METHODS)[number];
  }
  return "round_robin";
}

function sanitizeFallbackMethod(raw: unknown): AutoAssignFallbackMethod {
  const val = String(raw ?? "");
  if (val === "none") return "none";
  if ((ASSIGNMENT_METHODS as readonly string[]).includes(val)) {
    return val as (typeof ASSIGNMENT_METHODS)[number];
  }
  return "round_robin";
}

function toIntArray(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const v of raw) {
    const n = Number(v);
    if (Number.isInteger(n) && n > 0 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  return out;
}

export function normalizeAutoAssignConfig(raw: unknown): AutoAssignConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AUTO_ASSIGN_CONFIG, rules: [] };
  const obj = raw as Record<string, unknown>;
  const rulesRaw = Array.isArray(obj.rules) ? obj.rules : [];
  const rules: AutoAssignRule[] = [];
  for (let i = 0; i < rulesRaw.length; i++) {
    const r = rulesRaw[i];
    if (!r || typeof r !== "object") continue;
    const rec = r as Record<string, unknown>;
    const sourceNum = rec.sourceId != null && rec.sourceId !== "" ? Number(rec.sourceId) : null;
    const assocNum = rec.associateId != null && rec.associateId !== "" ? Number(rec.associateId) : null;
    const applied = rec.appliedVia === "DIRECT" || rec.appliedVia === "ASSOCIATE" ? rec.appliedVia : "";
    const levelRaw = String(rec.level ?? "").trim().toUpperCase();
    const level: AutoAssignLevel =
      levelRaw === "UNDERGRADUATE" || levelRaw === "POSTGRADUATE" ? levelRaw : "";
    rules.push({
      id: String(rec.id || `rule-${i + 1}`),
      name: String(rec.name ?? "").trim().slice(0, 120),
      active: rec.active !== false,
      sourceId: sourceNum && Number.isInteger(sourceNum) && sourceNum > 0 ? sourceNum : null,
      appliedVia: applied,
      associateId: assocNum && Number.isInteger(assocNum) && assocNum > 0 ? assocNum : null,
      level,
      course: String(rec.course ?? "").trim().slice(0, 120),
      priority: String(rec.priority ?? "").trim().toUpperCase(),
      method: sanitizeMethod(rec.method),
      counsellorIds: toIntArray(rec.counsellorIds),
    });
  }
  return {
    enabled: Boolean(obj.enabled),
    defaultMethod: sanitizeFallbackMethod(obj.defaultMethod),
    defaultCounsellorIds: toIntArray(obj.defaultCounsellorIds),
    rules,
  };
}

export async function getAutoAssignConfig(): Promise<AutoAssignConfig> {
  try {
    await ensureSettingsTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ enabled: number | boolean; config: string }>>(
      "SELECT enabled, config FROM crm_auto_assign_settings WHERE id = 1 LIMIT 1",
    );
    if (!rows.length) return { ...DEFAULT_AUTO_ASSIGN_CONFIG, rules: [] };
    const parsed = JSON.parse(rows[0]!.config) as Record<string, unknown>;
    return normalizeAutoAssignConfig({ ...parsed, enabled: Boolean(rows[0]!.enabled) });
  } catch (err) {
    logger.warn({ err }, "failed to load auto-assign settings");
    return { ...DEFAULT_AUTO_ASSIGN_CONFIG, rules: [] };
  }
}

export async function saveAutoAssignConfig(raw: unknown): Promise<AutoAssignConfig> {
  const cfg = normalizeAutoAssignConfig(raw);
  await ensureSettingsTable();
  const payload = JSON.stringify(cfg);
  const enabledFlag = cfg.enabled ? 1 : 0;
  await prisma.$executeRawUnsafe(
    `INSERT INTO crm_auto_assign_settings (id, enabled, config)
     VALUES (1, ?, ?)
     ON DUPLICATE KEY UPDATE enabled = VALUES(enabled), config = VALUES(config)`,
    enabledFlag,
    payload,
  );
  return cfg;
}

export interface LeadMatchInput {
  id: number;
  source_id: number;
  applied_via: string;
  admission_associate_id: number | null;
  course_interested: string;
  graduation_status?: string;
  priority: string;
}

function normalizeToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

const PG_COURSE_TOKENS = ["pgdm", "mca", "mba", "mcom", "msc", "mtech", "postgraduate", "master"];
const UG_COURSE_TOKENS = ["bba", "bca", "bcom", "bjmc", "btech", "bsc", "bachelor", "undergraduate"];

export function inferLeadLevel(courseInterested: string, graduationStatus?: string): "UNDERGRADUATE" | "POSTGRADUATE" {
  const token = normalizeToken(courseInterested || "");
  if (token) {
    if (PG_COURSE_TOKENS.some((kw) => token.includes(kw)) || /^pg\b/i.test(courseInterested.trim())) {
      return "POSTGRADUATE";
    }
    if (UG_COURSE_TOKENS.some((kw) => token.includes(kw)) || /^ug\b/i.test(courseInterested.trim()) || /^ba\b/i.test(courseInterested.trim())) {
      return "UNDERGRADUATE";
    }
  }
  return String(graduationStatus ?? "").toUpperCase() === "YES" ? "POSTGRADUATE" : "UNDERGRADUATE";
}

export function ruleMatchesLead(rule: AutoAssignRule, lead: LeadMatchInput): boolean {
  if (!rule.active) return false;
  if (rule.sourceId !== null && lead.source_id !== rule.sourceId) return false;
  if (rule.appliedVia && lead.applied_via !== rule.appliedVia) return false;
  if (rule.associateId !== null && lead.admission_associate_id !== rule.associateId) return false;
  if (rule.level && inferLeadLevel(lead.course_interested, lead.graduation_status) !== rule.level) return false;
  if (rule.priority && lead.priority.toUpperCase() !== rule.priority) return false;
  if (rule.course) {
    const needle = normalizeToken(rule.course);
    const hay = normalizeToken(lead.course_interested || "");
    if (!hay.includes(needle)) return false;
  }
  return true;
}

export function matchAutoAssignAction(
  cfg: AutoAssignConfig,
  lead: LeadMatchInput,
  activeCounsellorIds: number[],
): { method: string; counsellorIds: number[] } | null {
  if (!activeCounsellorIds.length) return null;
  const activeSet = new Set(activeCounsellorIds);

  for (const rule of cfg.rules) {
    if (!ruleMatchesLead(rule, lead)) continue;
    const pool = rule.counsellorIds.filter((id) => activeSet.has(id));
    const targetIds = pool.length ? pool : rule.method === "specific" ? [] : activeCounsellorIds;
    if (!targetIds.length) continue;
    if (rule.method === "specific") {
      return { method: "round_robin", counsellorIds: [targetIds[0]!] };
    }
    return { method: rule.method, counsellorIds: targetIds };
  }

  if (cfg.defaultMethod === "none") return null;
  const fallbackPool = cfg.defaultCounsellorIds.filter((id) => activeSet.has(id));
  const targetIds = fallbackPool.length ? fallbackPool : activeCounsellorIds;
  return { method: cfg.defaultMethod, counsellorIds: targetIds };
}

/** Auto-assign a newly created unassigned lead if auto-assignment is enabled. */
export async function tryAutoAssignNewLead(leadId: number): Promise<boolean> {
  try {
    const cfg = await getAutoAssignConfig();
    if (!cfg.enabled) return false;
    const lead = await prisma.lead.findUnique({
      where: { id: leadId },
      select: {
        id: true,
        source_id: true,
        applied_via: true,
        admission_associate_id: true,
        course_interested: true,
        graduation_status: true,
        priority: true,
        assigned_counsellor_id: true,
      },
    });
    if (!lead || lead.assigned_counsellor_id !== null) return false;
    const active = await prisma.counsellor.findMany({
      where: { is_active: true },
      select: { id: true },
      orderBy: { id: "asc" },
    });
    const activeIds = active.map((c) => c.id);
    const action = matchAutoAssignAction(cfg, lead, activeIds);
    if (!action) return false;
    const count = await assignLeads([lead.id], action.counsellorIds, action.method);
    return count > 0;
  } catch (err) {
    logger.warn({ err, leadId }, "auto-assign for new lead failed");
    return false;
  }
}

/** Apply configured auto-assign rules to existing unassigned leads (up to batchLimit). */
export async function runAutoAssignRulesOnUnassigned(batchLimit = 200): Promise<{
  assigned: number;
  remaining: number;
}> {
  const cfg = await getAutoAssignConfig();
  const active = await prisma.counsellor.findMany({
    where: { is_active: true },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  const activeIds = active.map((c) => c.id);
  if (!activeIds.length) {
    const remaining = await prisma.lead.count({ where: { assigned_counsellor_id: null } });
    return { assigned: 0, remaining };
  }

  const unassigned = await prisma.lead.findMany({
    where: { assigned_counsellor_id: null },
    orderBy: { id: "asc" },
    take: batchLimit,
    select: {
      id: true,
      source_id: true,
      applied_via: true,
      admission_associate_id: true,
      course_interested: true,
      graduation_status: true,
      priority: true,
    },
  });

  // Group lead IDs by (method + sorted counsellorIds) so each group executes in one batch.
  const groups = new Map<string, { method: string; counsellorIds: number[]; leadIds: number[] }>();
  for (const lead of unassigned) {
    const action = matchAutoAssignAction(cfg, lead, activeIds);
    if (!action) continue;
    const key = `${action.method}|${action.counsellorIds.join(",")}`;
    const existing = groups.get(key);
    if (existing) {
      existing.leadIds.push(lead.id);
    } else {
      groups.set(key, { ...action, leadIds: [lead.id] });
    }
  }

  let assigned = 0;
  for (const group of groups.values()) {
    assigned += await assignLeads(group.leadIds, group.counsellorIds, group.method);
  }
  const remaining = await prisma.lead.count({ where: { assigned_counsellor_id: null } });
  return { assigned, remaining };
}
