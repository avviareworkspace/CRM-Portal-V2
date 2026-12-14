import Link from "next/link";
import { redirect } from "next/navigation";
import { Card, Empty, PageHeader } from "@/components/ui";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { ensureRecentPortalSync, isPortalBackfillConfigured, syncFromPortalDatabase } from "@/modules/integrations/portal-backfill.service";
import { requireAdmin } from "@/server/actor";
import { flash } from "@/server/flash";

export const metadata = { title: "Admission Associates | Avviare CRM" };

async function runPortalSync() {
  "use server";
  await requireAdmin();
  try {
    const res = await syncFromPortalDatabase();
    const summary = `Synced ${res.associatesSynced} associate(s): ${res.leadsCreated} lead(s) created, ${res.leadsUpdated} updated.`;
    if (res.errors.length > 0) {
      await flash("warning", `${summary} ${res.errors.length} error(s): ${res.errors[0]}`);
    } else {
      await flash("success", summary);
    }
  } catch (err) {
    await flash("error", err instanceof Error ? err.message : "Could not sync from Admission Portal database.");
  }
  redirect(reverse("manage_admission_associates"));
}

export default async function AdmissionAssociatesPage() {
  await requireAdmin();
  await ensureRecentPortalSync();
  const canSyncPortal = isPortalBackfillConfigured();

  const [associates, leadStats, paidStats] = await Promise.all([
    prisma.admissionAssociate.findMany({
      orderBy: [{ is_active: "desc" }, { created_at: "desc" }],
      include: { _count: { select: { leads: true } } },
    }),
    prisma.lead.groupBy({
      by: ["admission_associate_id"],
      where: { admission_associate_id: { not: null } },
      _sum: { actual_value: true },
    }),
    prisma.lead.groupBy({
      by: ["admission_associate_id"],
      where: { admission_associate_id: { not: null }, payment_status: "PAID" },
      _count: { _all: true },
    }),
  ]);

  const paidCountById = new Map(paidStats.map((s) => [s.admission_associate_id!, s._count._all]));
  const valueById = new Map(leadStats.map((s) => [s.admission_associate_id!, Number(s._sum.actual_value ?? 0)]));

  const totalLeads = associates.reduce((sum, a) => sum + a._count.leads, 0);
  const totalPaid = associates.reduce((sum, a) => sum + (paidCountById.get(a.id) ?? 0), 0);
  const totalFees = associates.reduce((sum, a) => sum + (valueById.get(a.id) ?? 0), 0);

  return (
    <>
      <PageHeader title="Admission Associates" />
      <section className="content">
        <div className="container-fluid">
          <div className="row mb-3">
            <div className="col-md-3 col-sm-6">
              <div className="info-box">
                <span className="info-box-icon bg-info"><i className="fas fa-handshake" /></span>
                <div className="info-box-content">
                  <span className="info-box-text">Total Associates</span>
                  <span className="info-box-number">{associates.length}</span>
                </div>
              </div>
            </div>
            <div className="col-md-3 col-sm-6">
              <div className="info-box">
                <span className="info-box-icon bg-primary"><i className="fas fa-users" /></span>
                <div className="info-box-content">
                  <span className="info-box-text">Associate Leads</span>
                  <span className="info-box-number">{totalLeads}</span>
                </div>
              </div>
            </div>
            <div className="col-md-3 col-sm-6">
              <div className="info-box">
                <span className="info-box-icon bg-success"><i className="fas fa-check-circle" /></span>
                <div className="info-box-content">
                  <span className="info-box-text">Paid Applications</span>
                  <span className="info-box-number">{totalPaid}</span>
                </div>
              </div>
            </div>
            <div className="col-md-3 col-sm-6">
              <div className="info-box">
                <span className="info-box-icon bg-warning"><i className="fas fa-rupee-sign" /></span>
                <div className="info-box-content">
                  <span className="info-box-text">Fees Collected</span>
                  <span className="info-box-number">₹{totalFees.toLocaleString("en-IN")}</span>
                </div>
              </div>
            </div>
          </div>

          <Card
            title={`Synced Admission Associates (${associates.length})`}
            tools={
              canSyncPortal ? (
                <form action={runPortalSync} className="d-inline">
                  <button type="submit" className="btn btn-primary btn-sm">
                    <i className="fas fa-sync-alt mr-1" /> Sync from Admission Portal DB
                  </button>
                </form>
              ) : (
                <span className="small text-muted">Set <code>PORTAL_DATABASE_URL</code> in .env to enable DB backfill</span>
              )
            }
          >
            <p className="text-muted small mb-3">
              Admission Associates are synced automatically from <strong>apply.avviareeducations.org</strong> when associates are updated or referred students register.
            </p>
            {associates.length === 0 ? (
              <Empty text="No Admission Associates synced yet." />
            ) : (
              <div className="table-responsive">
                <table className="table table-bordered table-striped">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Name &amp; Organization</th>
                      <th>Contact</th>
                      <th>Leads</th>
                      <th>Paid</th>
                      <th>Fees Collected</th>
                      <th>Portal Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {associates.map((a) => {
                      const paidCount = paidCountById.get(a.id) ?? 0;
                      const fees = valueById.get(a.id) ?? 0;
                      return (
                        <tr key={a.id}>
                          <td>
                            <code>{a.associate_code}</code>
                            {a.discount_code ? <div className="small text-muted">Disc: {a.discount_code}</div> : null}
                          </td>
                          <td>
                            <strong>{a.name}</strong>
                            {a.organization ? (
                              <div className="small text-muted">
                                {a.organization}
                                {a.city ? ` · ${a.city}` : ""}
                              </div>
                            ) : a.city ? (
                              <div className="small text-muted">{a.city}</div>
                            ) : null}
                          </td>
                          <td>
                            {a.phone ? <div>{a.phone}</div> : null}
                            {a.email ? <div className="small text-muted">{a.email}</div> : null}
                          </td>
                          <td>
                            <Link href={`${reverse("manage_leads")}?associate=${a.id}`} className="badge badge-info">
                              {a._count.leads} leads
                            </Link>
                          </td>
                          <td>{paidCount}</td>
                          <td>₹{fees.toLocaleString("en-IN")}</td>
                          <td>
                            {a.is_active ? (
                              <span className="badge badge-success">Active</span>
                            ) : (
                              <span className="badge badge-secondary">Inactive</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </section>
    </>
  );
}
