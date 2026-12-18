import { prisma } from "../../lib/prisma";

export const COORDINATION_TOPICS = [
  "Lead Escalation",
  "Fee / Discount Query",
  "Transfer / Assignment",
  "Document / Admission",
  "General",
] as const;

export interface ParsedAdminCoordination {
  isCoordination: boolean;
  counsellorId: number | null;
  counsellorName: string;
  employeeId: string;
  topic: string;
  leadId: number | null;
  leadCode: string;
  leadName: string;
  body: string;
}

const META_PREFIX = /^\[CounsellorMsg\s+([^\]]+)\]\s*([\s\S]*)$/;

export function formatCoordinationMessage(opts: {
  counsellorId: number;
  counsellorName: string;
  employeeId: string;
  topic: string;
  leadId?: number | null;
  leadCode?: string;
  leadName?: string;
  body: string;
}): string {
  const safe = (v: string) => v.replace(/[\[\]|]/g, " ").trim();
  const parts = [
    `c=${opts.counsellorId}`,
    `name=${safe(opts.counsellorName)}`,
    `emp=${safe(opts.employeeId)}`,
    `topic=${safe(opts.topic || "General")}`,
  ];
  if (opts.leadId && opts.leadCode) {
    parts.push(`leadId=${opts.leadId}`, `leadCode=${safe(opts.leadCode)}`, `leadName=${safe(opts.leadName ?? "")}`);
  }
  return `[CounsellorMsg ${parts.join(" | ")}] ${opts.body.trim()}`;
}

export function parseAdminNotification(raw: string): ParsedAdminCoordination {
  const match = (raw ?? "").match(META_PREFIX);
  if (!match) {
    return {
      isCoordination: false,
      counsellorId: null,
      counsellorName: "",
      employeeId: "",
      topic: "",
      leadId: null,
      leadCode: "",
      leadName: "",
      body: raw,
    };
  }
  const kv: Record<string, string> = {};
  for (const chunk of match[1]!.split("|")) {
    const idx = chunk.indexOf("=");
    if (idx < 0) continue;
    kv[chunk.slice(0, idx).trim()] = chunk.slice(idx + 1).trim();
  }
  return {
    isCoordination: true,
    counsellorId: kv.c ? Number(kv.c) || null : null,
    counsellorName: kv.name ?? "Counsellor",
    employeeId: kv.emp ?? "",
    topic: kv.topic ?? "General",
    leadId: kv.leadId ? Number(kv.leadId) || null : null,
    leadCode: kv.leadCode ?? "",
    leadName: kv.leadName ?? "",
    body: match[2]?.trim() ?? "",
  };
}

export async function notifyAdminsFromCounsellor(opts: {
  counsellorId: number;
  counsellorName: string;
  employeeId: string;
  targetAdminId: number | null;
  topic: string;
  leadId: number | null;
  message: string;
}) {
  const body = opts.message.trim().slice(0, 2000);
  if (!body) throw new Error("Message cannot be empty.");

  let leadMeta: { id: number; lead_id: string; first_name: string; last_name: string } | null = null;
  if (opts.leadId) {
    leadMeta = await prisma.lead.findFirst({
      where: { id: opts.leadId, assigned_counsellor_id: opts.counsellorId },
      select: { id: true, lead_id: true, first_name: true, last_name: true },
    });
  }

  const formatted = formatCoordinationMessage({
    counsellorId: opts.counsellorId,
    counsellorName: opts.counsellorName,
    employeeId: opts.employeeId,
    topic: opts.topic,
    leadId: leadMeta?.id ?? null,
    leadCode: leadMeta?.lead_id ?? "",
    leadName: leadMeta ? `${leadMeta.first_name} ${leadMeta.last_name}`.trim() : "",
    body,
  });

  if (opts.targetAdminId) {
    const admin = await prisma.user.findFirst({
      where: { id: opts.targetAdminId, user_type: "1", is_active: true },
      select: { id: true },
    });
    if (!admin) throw new Error("Selected admin was not found.");
    await prisma.notificationAdmin.create({ data: { admin_id: admin.id, message: formatted } });
    return 1;
  }

  const admins = await prisma.user.findMany({
    where: { user_type: "1", is_active: true },
    select: { id: true },
  });
  if (admins.length === 0) throw new Error("No active admins found.");
  await prisma.notificationAdmin.createMany({
    data: admins.map((a) => ({ admin_id: a.id, message: formatted })),
  });
  return admins.length;
}

const ADMIN_REPLY_PREFIX = /^\[AdminReply\s+([^\]]+)\]\s*([\s\S]*)$/;

export interface ParsedAdminReply {
  isAdminReply: boolean;
  adminName: string;
  leadId: number | null;
  leadCode: string;
  leadName: string;
  body: string;
}

export function formatAdminReplyMessage(opts: {
  adminName: string;
  leadId: number;
  leadCode?: string;
  leadName?: string;
  body: string;
}): string {
  const safe = (v: string) => v.replace(/[\[\]|]/g, " ").trim();
  const parts = [`leadId=${opts.leadId}`, `admin=${safe(opts.adminName || "Admin")}`];
  if (opts.leadCode) parts.push(`leadCode=${safe(opts.leadCode)}`);
  if (opts.leadName) parts.push(`leadName=${safe(opts.leadName)}`);
  return `[AdminReply ${parts.join(" | ")}] ${opts.body.trim()}`;
}

export function parseCounsellorReplyNotification(raw: string): ParsedAdminReply {
  const match = (raw ?? "").match(ADMIN_REPLY_PREFIX);
  if (!match) {
    return {
      isAdminReply: false,
      adminName: "",
      leadId: null,
      leadCode: "",
      leadName: "",
      body: raw,
    };
  }
  const kv: Record<string, string> = {};
  for (const chunk of match[1]!.split("|")) {
    const idx = chunk.indexOf("=");
    if (idx < 0) continue;
    kv[chunk.slice(0, idx).trim()] = chunk.slice(idx + 1).trim();
  }
  return {
    isAdminReply: true,
    adminName: kv.admin ?? "Admin",
    leadId: kv.leadId ? Number(kv.leadId) || null : null,
    leadCode: kv.leadCode ?? "",
    leadName: kv.leadName ?? "",
    body: match[2]?.trim() ?? "",
  };
}

export interface CoordinationThreadItem {
  id: string;
  sender: "counsellor" | "admin";
  senderName: string;
  topic: string;
  body: string;
  createdAt: Date;
}

export async function leadCoordinationThread(
  leadId: number,
  counsellorId: number | null,
): Promise<CoordinationThreadItem[]> {
  const markerPattern = `%leadId=${leadId}%`;
  const [adminRows, counsellorRows] = await Promise.all([
    prisma.$queryRaw<Array<{ id: number; message: string; created_at: Date }>>`
      SELECT id, message, created_at
      FROM admin_notifications
      WHERE message COLLATE utf8mb4_unicode_ci LIKE (${markerPattern} COLLATE utf8mb4_unicode_ci)
      ORDER BY created_at ASC
      LIMIT 100
    `,
    counsellorId
      ? prisma.$queryRaw<Array<{ id: number; message: string; created_at: Date }>>`
          SELECT id, message, created_at
          FROM counsellor_notifications
          WHERE counsellor_id = ${counsellorId}
            AND message COLLATE utf8mb4_unicode_ci LIKE (${markerPattern} COLLATE utf8mb4_unicode_ci)
          ORDER BY created_at ASC
          LIMIT 100
        `
      : Promise.resolve([]),
  ]);

  const items: CoordinationThreadItem[] = [];
  const seenCounsellorMsgs = new Set<string>();
  for (const row of adminRows) {
    const parsed = parseAdminNotification(row.message);
    if (!parsed.isCoordination || parsed.leadId !== leadId) continue;
    if (counsellorId && parsed.counsellorId && parsed.counsellorId !== counsellorId) continue;
    // notifyAdminsFromCounsellor creates one row per active admin; deduplicate identical broadcasts.
    const dedupeKey = `${Math.floor(row.created_at.getTime() / 2000)}|${parsed.topic}|${parsed.body}`;
    if (seenCounsellorMsgs.has(dedupeKey)) continue;
    seenCounsellorMsgs.add(dedupeKey);
    items.push({
      id: `a-${row.id}`,
      sender: "counsellor",
      senderName: parsed.counsellorName || "Counsellor",
      topic: parsed.topic || "General",
      body: parsed.body,
      createdAt: row.created_at,
    });
  }

  for (const row of counsellorRows) {
    const parsed = parseCounsellorReplyNotification(row.message);
    if (!parsed.isAdminReply || parsed.leadId !== leadId) continue;
    items.push({
      id: `c-${row.id}`,
      sender: "admin",
      senderName: parsed.adminName || "Admin",
      topic: "Admin reply",
      body: parsed.body,
      createdAt: row.created_at,
    });
  }

  items.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  return items;
}
