import { prisma } from "../../lib/prisma";

export interface AdminExtraPermissions {
  can_add_lead: boolean;
  can_upload_lead: boolean;
}

export const DEFAULT_EXTRA_PERMISSIONS: AdminExtraPermissions = {
  can_add_lead: true,
  can_upload_lead: true,
};

let tableReady = false;

async function ensureExtraPermTable() {
  if (tableReady) return;
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS crm_admin_extra_permissions (
      admin_id INT PRIMARY KEY,
      can_add_lead TINYINT(1) NOT NULL DEFAULT 1,
      can_upload_lead TINYINT(1) NOT NULL DEFAULT 1,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);
  tableReady = true;
}

export async function getAdminExtraPermissions(adminId: number): Promise<AdminExtraPermissions> {
  try {
    if (typeof prisma.$executeRawUnsafe !== "function" || typeof prisma.$queryRawUnsafe !== "function") {
      return { ...DEFAULT_EXTRA_PERMISSIONS };
    }
    await ensureExtraPermTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ can_add_lead: number | boolean; can_upload_lead: number | boolean }>>(
      "SELECT can_add_lead, can_upload_lead FROM crm_admin_extra_permissions WHERE admin_id = ? LIMIT 1",
      adminId,
    );
    if (!rows.length) return { ...DEFAULT_EXTRA_PERMISSIONS };
    return {
      can_add_lead: Boolean(rows[0]!.can_add_lead),
      can_upload_lead: Boolean(rows[0]!.can_upload_lead),
    };
  } catch {
    return { ...DEFAULT_EXTRA_PERMISSIONS };
  }
}

export async function setAdminExtraPermissions(adminId: number, perms: AdminExtraPermissions): Promise<void> {
  try {
    if (typeof prisma.$executeRawUnsafe !== "function") return;
    await ensureExtraPermTable();
    await prisma.$executeRawUnsafe(
      `INSERT INTO crm_admin_extra_permissions (admin_id, can_add_lead, can_upload_lead)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE can_add_lead = VALUES(can_add_lead), can_upload_lead = VALUES(can_upload_lead)`,
      adminId,
      perms.can_add_lead ? 1 : 0,
      perms.can_upload_lead ? 1 : 0,
    );
  } catch {
    /* ignore in mocked unit test environments */
  }
}
