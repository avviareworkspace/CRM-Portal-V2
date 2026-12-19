import Link from "next/link";
import { unstable_rethrow, notFound, redirect } from "next/navigation";
import { ActivityFormSection } from "@/components/activity-form-section";
import { PriorityBadge, StatusBadge } from "@/components/ui";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { LeadActivityForm } from "@/modules/activities/activity.form";
import { activityFormMarkup } from "@/modules/activities/activity-form-markup";
import { fullName, presentActivity, presentLead } from "@/modules/presenters";
import { requireSuperadmin } from "@/server/actor";
import { flash } from "@/server/flash";
import { formInput, type FormState } from "@/server/form";
import { requiredId } from "@/server/request";
import { saveAdminActivity } from "../../../../../activity-save";
import { failureText, formatStamp, presentedString } from "../../../../../format";

export const metadata = { title: "Edit Activity" };

export default async function EditLeadActivityPage({
  params,
}: {
  params: Promise<{ lead_id: string; activity_id: string }>;
}) {
  const { lead_id, activity_id } = await params;
  const leadId = requiredId(lead_id);
  const activityId = requiredId(activity_id);
  await requireSuperadmin();
  const lead = await prisma.lead.findUnique({ where: { id: leadId } });
  if (!lead) notFound();
  const activity = await prisma.leadActivity.findFirst({
    where: { id: activityId, lead_id: leadId },
    include: { counsellor: { include: { admin: true } }, logged_by_admin: true },
  });
  if (!activity) notFound();
  presentLead(lead);
  presentActivity(activity);

  async function save(_state: FormState, fd: FormData): Promise<FormState> {
    "use server";
    const user = await requireSuperadmin();
    const current = await prisma.lead.findUnique({ where: { id: leadId } });
    if (!current) notFound();
    const existing = await prisma.leadActivity.findFirst({ where: { id: activityId, lead_id: leadId } });
    if (!existing) notFound();
    const form = await LeadActivityForm.create({ ...(await formInput(fd)), instance: existing, leadStatus: current.status });
    if (!(await form.isValid())) {
      await flash("error", "Please correct the errors below.");
      return { markup: activityFormMarkup(form) };
    }
    try {
      const scheduled = await saveAdminActivity(user.id, form, current, existing.counsellor_id, existing);
      await flash("success", scheduled ? "Activity updated and next follow-up scheduled." : "Activity updated.");
      redirect(reverse("admin_view_lead", leadId));
    } catch (err) {
      unstable_rethrow(err);
      await flash("error", failureText("Could not update activity", err));
      return { markup: activityFormMarkup(form) };
    }
  }

  const form = await LeadActivityForm.create({ instance: activity, leadStatus: lead.status });
  const loggerName = presentedString(activity, "admin_logger_name");
  return (
    <div className="crm-lead-page">
      <header className="crm-lead-header">
        <div className="crm-lead-header-top">
          <div>
            <div className="crm-lead-id">{lead.lead_id} · Edit Activity</div>
            <h1>{lead.first_name} {lead.last_name}</h1>
            <div className="crm-lead-header-meta">
              <StatusBadge code={lead.status} />
              <PriorityBadge code={lead.priority} />
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                Counsellor: {fullName(activity.counsellor.admin)}
              </span>
              {loggerName ? (
                <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                  Logged by admin: {loggerName}
                </span>
              ) : null}
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                Added {formatStamp(activity.completed_date)}
              </span>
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
            <i className="fas fa-edit mr-2 text-success" />
            Edit Activity — {activity.subject}
          </h3>
        </div>
        <div className="crm-card-body">
          <ActivityFormSection
            action={save}
            markup={activityFormMarkup(form)}
            submitLabel="Update activity"
            cancelHref={reverse("admin_view_lead", lead.id)}
          />
        </div>
      </div>
    </div>
  );
}
