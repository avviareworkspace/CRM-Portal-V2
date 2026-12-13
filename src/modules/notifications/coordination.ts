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
