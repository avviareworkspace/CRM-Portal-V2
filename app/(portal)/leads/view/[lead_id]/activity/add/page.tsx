import Link from "next/link";
import { unstable_rethrow, notFound, redirect } from "next/navigation";
import { ActivityFormSection } from "@/components/activity-form-section";
import { PageHeader, PriorityBadge, StatusBadge } from "@/components/ui";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { LeadActivityForm } from "@/modules/activities/activity.form";
import { activityFormMarkup } from "@/modules/activities/activity-form-markup";
import { fullName, presentCounsellor, presentLead } from "@/modules/presenters";
import { requireSuperadmin } from "@/server/actor";
import { flash } from "@/server/flash";
import { formInput, type FormState } from "@/server/form";
import { requiredId } from "@/server/request";
import { saveAdminActivity } from "../../../../activity-save";
import { failureText, formatStamp } from "../../../../format";

export const metadata = { title: "Add Activity" };

export default async function AddLeadActivityPage({ params }: { params: Promise<{ lead_id: string }> }) {
  const leadId = requiredId((await params).lead_id);
  await requireSuperadmin();
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: { assigned_counsellor: { include: { admin: true } } },
  });
  if (!lead) notFound();
  if (!lead.assigned_counsellor) {
    return (
      <>
        <PageHeader title="Add Activity" />
        <section className="content">
          <div className="container-fluid">
            <div className="alert alert-danger">This lead has no assigned counsellor. Assign a counsellor before adding activities.</div>
            <Link href={reverse("admin_view_lead", leadId)} className="btn btn-secondary">Back to lead</Link>
          </div>
        </section>
      </>
    );
  }
  const counsellor = presentCounsellor(lead.assigned_counsellor);
  presentLead(lead);

  async function save(_state: FormState, fd: FormData): Promise<FormState> {
    "use server";
    const user = await requireSuperadmin();
    const current = await prisma.lead.findUnique({
      where: { id: leadId },
      include: { assigned_counsellor: { include: { admin: true } } },
    });
    if (!current) notFound();
    if (!current.assigned_counsellor) {
      await flash("error", "This lead has no assigned counsellor. Assign a counsellor before adding activities.");
      redirect(reverse("admin_view_lead", leadId));
    }
    const form = await LeadActivityForm.create({ ...(await formInput(fd)), leadStatus: current.status });
    if (!(await form.isValid())) {
      await flash("error", "Please correct the errors below.");
      return { markup: activityFormMarkup(form) };
    }
    try {
      const scheduled = await saveAdminActivity(user.id, form, current, current.assigned_counsellor.id, null);
      await flash(
        "success",
        scheduled ? "Activity logged and next follow-up scheduled for the counsellor." : "Activity logged for the counsellor.",
      );
      redirect(reverse("admin_view_lead", leadId));
    } catch (err) {
      unstable_rethrow(err);
      await flash("error", failureText("Could not add activity", err));
      return { markup: activityFormMarkup(form) };
    }
  }

  const form = await LeadActivityForm.create({ leadStatus: lead.status });
  const previous = await prisma.leadActivity.findFirst({
    where: { lead_id: leadId, counsellor_id: counsellor.id },
    orderBy: [{ completed_date: "desc" }, { id: "desc" }],
  });

  return (
    <div className="crm-lead-page">
      <header className="crm-lead-header">
        <div className="crm-lead-header-top">
          <div>
            <div className="crm-lead-id">{lead.lead_id} · Log Activity</div>
            <h1>{lead.first_name} {lead.last_name}</h1>
            <div className="crm-lead-header-meta">
              <StatusBadge code={lead.status} />
              <PriorityBadge code={lead.priority} />
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                Counsellor: {fullName(counsellor.admin)}
              </span>
              {previous?.completed_date ? (
                <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                  Previous activity: {formatStamp(previous.completed_date)}
                </span>
              ) : null}
            </div>
          </div>
          <div className="crm-lead-actions">
            <Link href={reverse("admin_view_lead", lead.id)} className="btn btn-sm btn-light">
              <i className="fas fa-arrow-left mr-1" /> Back to lead
            </Link>
          </div>
        </div>
      </header>

      <div className="crm-card">
        <div className="crm-card-header">
          <h3 className="crm-card-title">
            <i className="fas fa-clipboard-check mr-2 text-success" />
            Add Activity for {fullName(counsellor.admin)}
          </h3>
        </div>
        <div className="crm-card-body">
          <ActivityFormSection
            action={save}
            markup={activityFormMarkup(form)}
            submitLabel="Save activity"
            cancelHref={reverse("admin_view_lead", lead.id)}
          />
        </div>
      </div>
    </div>
  );
}
