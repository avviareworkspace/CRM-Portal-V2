import { prisma } from "../../lib/prisma";

export const TAG_COLORS = ["primary", "success", "warning", "danger", "info", "secondary"] as const;
export type TagColor = (typeof TAG_COLORS)[number];

export interface LeadTag {
  id: number;
  name: string;
  slug: string;
  color: TagColor;
}

export const DEFAULT_TAG_SEEDS: Array<{ name: string; color: TagColor }> = [
  { name: "Hot", color: "danger" },
  { name: "Warm", color: "warning" },
  { name: "Cold", color: "secondary" },
  { name: "Scholarship", color: "info" },
  { name: "Campus Visit", color: "success" },
  { name: "Document Pending", color: "warning" },
  { name: "Fee Pending", color: "danger" },
  { name: "Callback", color: "primary" },
  { name: "Hostel Required", color: "info" },
  { name: "Direct Walk-in", color: "success" },
];

let tablesReady = false;
let seededDefaults = false;

export function normalizeTagSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export function sanitizeTagColor(raw: unknown): TagColor {
  const val = String(raw ?? "").trim().toLowerCase();
  return (TAG_COLORS as readonly string[]).includes(val) ? (val as TagColor) : "primary";
}

async function ensureTagTables(): Promise<void> {
  if (!tablesReady) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS crm_lead_tags (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(60) NOT NULL,
        slug VARCHAR(60) NOT NULL UNIQUE,
        color VARCHAR(20) NOT NULL DEFAULT 'primary',
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS crm_lead_tag_links (
        lead_id INT NOT NULL,
        tag_id INT NOT NULL,
        created_by_user_id INT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (lead_id, tag_id),
        INDEX idx_crm_lead_tag_links_tag (tag_id, lead_id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    tablesReady = true;
  }
  if (!seededDefaults) {
    seededDefaults = true;
    const countRows = await prisma.$queryRawUnsafe<Array<{ n: number | bigint }>>(
      "SELECT COUNT(*) AS n FROM crm_lead_tags",
    );
    if (Number(countRows[0]?.n ?? 0) === 0) {
      for (const item of DEFAULT_TAG_SEEDS) {
        const slug = normalizeTagSlug(item.name);
        if (!slug) continue;
        await prisma.$executeRawUnsafe(
          "INSERT IGNORE INTO crm_lead_tags (name, slug, color) VALUES (?, ?, ?)",
          item.name,
          slug,
          item.color,
        );
      }
    }
  }
}

function toTag(row: { id: number | bigint; name: string; slug: string; color: string }): LeadTag {
  return {
    id: Number(row.id),
    name: row.name,
    slug: row.slug,
    color: sanitizeTagColor(row.color),
  };
}

export async function seedDefaultTags(tags: Array<{ name: string; color: TagColor }> = DEFAULT_TAG_SEEDS): Promise<number> {
  try {
    if (typeof prisma.$executeRawUnsafe !== "function") return 0;
    await ensureTagTables();
    let inserted = 0;
    for (const item of tags) {
      const slug = normalizeTagSlug(item.name);
      if (!slug) continue;
      const res = await prisma.$executeRawUnsafe(
        "INSERT IGNORE INTO crm_lead_tags (name, slug, color) VALUES (?, ?, ?)",
        item.name,
        slug,
        sanitizeTagColor(item.color),
      );
      if (Number(res) > 0) inserted++;
    }
    return inserted;
  } catch {
    return 0;
  }
}

export async function listAllTags(): Promise<LeadTag[]> {
  try {
    if (typeof prisma.$executeRawUnsafe !== "function" || typeof prisma.$queryRawUnsafe !== "function") return [];
    await ensureTagTables();
    const rows = await prisma.$queryRawUnsafe<Array<{ id: number; name: string; slug: string; color: string }>>(
      "SELECT id, name, slug, color FROM crm_lead_tags ORDER BY name ASC",
    );
    return rows.map(toTag);
  } catch {
    return [];
  }
}

export async function tagsForLeads(leadIds: number[]): Promise<Map<number, LeadTag[]>> {
  const out = new Map<number, LeadTag[]>();
  const cleanIds = Array.from(new Set(leadIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (!cleanIds.length) return out;
  try {
    if (typeof prisma.$executeRawUnsafe !== "function" || typeof prisma.$queryRawUnsafe !== "function") return out;
    await ensureTagTables();
    const placeholders = cleanIds.map(() => "?").join(",");
    const rows = await prisma.$queryRawUnsafe<Array<{ lead_id: number; id: number; name: string; slug: string; color: string }>>(
      `SELECT l.lead_id, t.id, t.name, t.slug, t.color
       FROM crm_lead_tag_links l
       INNER JOIN crm_lead_tags t ON t.id = l.tag_id
       WHERE l.lead_id IN (${placeholders})
       ORDER BY t.name ASC`,
      ...cleanIds,
    );
    for (const row of rows) {
      const lid = Number(row.lead_id);
      const list = out.get(lid) ?? [];
      list.push(toTag(row));
      out.set(lid, list);
    }
    return out;
  } catch {
    return out;
  }
}

export async function tagsForLead(leadId: number): Promise<LeadTag[]> {
  const map = await tagsForLeads([leadId]);
  return map.get(leadId) ?? [];
}

export async function resolveOrCreateTag(input: {
  tagId?: number | null;
  tagName?: string;
  color?: unknown;
}): Promise<LeadTag | null> {
  await ensureTagTables();
  if (input.tagId && Number.isInteger(input.tagId) && input.tagId > 0) {
    const existing = await prisma.$queryRawUnsafe<Array<{ id: number; name: string; slug: string; color: string }>>(
      "SELECT id, name, slug, color FROM crm_lead_tags WHERE id = ? LIMIT 1",
      input.tagId,
    );
    if (existing[0]) return toTag(existing[0]);
  }
  const cleanName = (input.tagName ?? "").trim().slice(0, 60);
  const slug = normalizeTagSlug(cleanName);
  if (!cleanName || !slug) return null;
  const color = sanitizeTagColor(input.color);
  await prisma.$executeRawUnsafe(
    "INSERT IGNORE INTO crm_lead_tags (name, slug, color) VALUES (?, ?, ?)",
    cleanName,
    slug,
    color,
  );
  const rows = await prisma.$queryRawUnsafe<Array<{ id: number; name: string; slug: string; color: string }>>(
    "SELECT id, name, slug, color FROM crm_lead_tags WHERE slug = ? LIMIT 1",
    slug,
  );
  return rows[0] ? toTag(rows[0]) : null;
}

export async function attachTagToLeads(
  leadIds: number[],
  input: { tagId?: number | null; tagName?: string; color?: unknown },
  actorUserId: number | null,
): Promise<{ tag: LeadTag | null; count: number }> {
  const cleanIds = Array.from(new Set(leadIds.filter((id) => Number.isInteger(id) && id > 0)));
  if (!cleanIds.length) return { tag: null, count: 0 };
  const tag = await resolveOrCreateTag(input);
  if (!tag) return { tag: null, count: 0 };
  for (const leadId of cleanIds) {
    await prisma.$executeRawUnsafe(
      "INSERT IGNORE INTO crm_lead_tag_links (lead_id, tag_id, created_by_user_id) VALUES (?, ?, ?)",
      leadId,
      tag.id,
      actorUserId,
    );
  }
  return { tag, count: cleanIds.length };
}

export async function removeTagFromLead(leadId: number, tagId: number): Promise<void> {
  if (!Number.isInteger(leadId) || leadId <= 0 || !Number.isInteger(tagId) || tagId <= 0) return;
  await ensureTagTables();
  await prisma.$executeRawUnsafe(
    "DELETE FROM crm_lead_tag_links WHERE lead_id = ? AND tag_id = ?",
    leadId,
    tagId,
  );
}

export async function leadIdsWithTag(rawTagId: string): Promise<number[]> {
  if (!/^\d+$/.test(rawTagId.trim())) return [];
  try {
    if (typeof prisma.$executeRawUnsafe !== "function" || typeof prisma.$queryRawUnsafe !== "function") return [];
    await ensureTagTables();
    const rows = await prisma.$queryRawUnsafe<Array<{ lead_id: number }>>(
      "SELECT lead_id FROM crm_lead_tag_links WHERE tag_id = ?",
      Number(rawTagId),
    );
    return rows.map((r) => Number(r.lead_id));
  } catch {
    return [];
  }
}

export interface LeadTagWithCount extends LeadTag {
  lead_count: number;
}

export async function listTagsWithCounts(): Promise<LeadTagWithCount[]> {
  try {
    if (typeof prisma.$executeRawUnsafe !== "function" || typeof prisma.$queryRawUnsafe !== "function") return [];
    await ensureTagTables();
    const rows = await prisma.$queryRawUnsafe<
      Array<{ id: number; name: string; slug: string; color: string; lead_count: number | bigint }>
    >(
      `SELECT t.id, t.name, t.slug, t.color, COUNT(l.lead_id) AS lead_count
       FROM crm_lead_tags t
       LEFT JOIN crm_lead_tag_links l ON l.tag_id = t.id
       GROUP BY t.id, t.name, t.slug, t.color
       ORDER BY t.name ASC`,
    );
    return rows.map((r) => ({ ...toTag(r), lead_count: Number(r.lead_count ?? 0) }));
  } catch {
    return [];
  }
}

export async function updateTag(
  tagId: number,
  input: { name: string; color: unknown },
): Promise<{ ok: true; tag: LeadTag } | { ok: false; error: string }> {
  if (!Number.isInteger(tagId) || tagId <= 0) return { ok: false, error: "Invalid tag ID." };
  const cleanName = input.name.trim().slice(0, 60);
  const slug = normalizeTagSlug(cleanName);
  if (!cleanName || !slug) return { ok: false, error: "Tag label is required." };
  await ensureTagTables();
  const conflict = await prisma.$queryRawUnsafe<Array<{ id: number }>>(
    "SELECT id FROM crm_lead_tags WHERE slug = ? AND id <> ? LIMIT 1",
    slug,
    tagId,
  );
  if (conflict.length > 0) return { ok: false, error: `A tag named “${cleanName}” already exists.` };
  const color = sanitizeTagColor(input.color);
  await prisma.$executeRawUnsafe(
    "UPDATE crm_lead_tags SET name = ?, slug = ?, color = ? WHERE id = ?",
    cleanName,
    slug,
    color,
    tagId,
  );
  return { ok: true, tag: { id: tagId, name: cleanName, slug, color } };
}

export async function deleteTag(tagId: number): Promise<void> {
  if (!Number.isInteger(tagId) || tagId <= 0) return;
  await ensureTagTables();
  await prisma.$executeRawUnsafe("DELETE FROM crm_lead_tag_links WHERE tag_id = ?", tagId);
  await prisma.$executeRawUnsafe("DELETE FROM crm_lead_tags WHERE id = ?", tagId);
}

/** Resolve/create tag names (cached by slug) and attach them to newly imported leads. */
export async function attachTagsToImportedLeads(
  items: Array<{ leadId: number; tagNames: string[] }>,
  actorUserId: number | null,
): Promise<void> {
  const nonEmpty = items.filter((item) => Number.isInteger(item.leadId) && item.leadId > 0 && item.tagNames.length > 0);
  if (!nonEmpty.length) return;
  await ensureTagTables();
  const existing = await listAllTags();
  const tagIdBySlug = new Map(existing.map((t) => [t.slug, t.id]));

  for (const item of nonEmpty) {
    for (const rawName of item.tagNames) {
      const cleanName = rawName.trim().slice(0, 60);
      const slug = normalizeTagSlug(cleanName);
      if (!cleanName || !slug) continue;
      let tagId = tagIdBySlug.get(slug);
      if (!tagId) {
        const created = await resolveOrCreateTag({ tagName: cleanName });
        if (!created) continue;
        tagId = created.id;
        tagIdBySlug.set(slug, tagId);
      }
      await prisma.$executeRawUnsafe(
        "INSERT IGNORE INTO crm_lead_tag_links (lead_id, tag_id, created_by_user_id) VALUES (?, ?, ?)",
        item.leadId,
        tagId,
        actorUserId,
      );
    }
  }
}
