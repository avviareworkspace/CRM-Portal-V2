import Link from "next/link";
import { redirect } from "next/navigation";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { formatDjango } from "@/lib/time";
import { LeadActivityForm } from "@/modules/activities/activity.form";
import {
  applyActivityToLead,
  counsellorActivityFrozenMessage,
  createPendingFollowup,
  isActivityFrozen,
  maybeFreezeForActivityBurst,
} from "@/modules/activities/activity.service";
import { invalidateCounsellorSnapshot } from "@/modules/dashboard/cache-keys";
import { presentLead } from "@/modules/presenters";
import { formInput, recordFromFormData, type FormState } from "@/server/form";
import { flash } from "@/server/flash";
import { readSearch, requiredId, type SearchParams } from "@/server/request";
import { ActivityFormSection } from "@/components/activity-form-section";
import { PriorityBadge, StatusBadge } from "@/components/ui";
import { activityFormMarkup } from "@/modules/activities/activity-form-markup";
import { fail } from "../../../../../_lib/access";
import { myLeadFiltersFrom, myLeadsRedirectPath } from "../../../../../_lib/my-leads-filters";
import { ownedLead } from "../../../../_lib/owned";

export const metadata = { title: "Add Activity" };

async function save(leadId: number, _state: FormState, fd: FormData): Promise<FormState> {
  "use server";
  const { counsellor, lead } = await ownedLead(leadId);
  const input = await formInput(fd);
  const form = await LeadActivityForm.create({ ...input, leadStatus: lead.status });
  if (await isActivityFrozen(counsellor.id)) {
    await flash("error", counsellorActivityFrozenMessage());
    return { markup: activityFormMarkup(form) };
  }
  if (!(await form.isValid())) {
    await flash("error", "Please fill the form properly!");
    return { markup: activityFormMarkup(form) };
  }
  const notices: Array<["success" | "warning", string]> = [];
  try {
    const data = form.activityData();
    const activity = await prisma.leadActivity.create({
      data: { ...data, lead_id: lead.id, counsellor_id: counsellor.id },
    });
    await maybeFreezeForActivityBurst(counsellor.id);
    await applyActivityToLead(lead, activity.outcome, {
      touchContact: activity.is_completed,
      isCompleted: activity.is_completed,
      followupDate: form.hasNextAction() ? form.cleaned_data.followup_date : null,
      explicitStatus: form.changedLeadStatus(lead.status),
    });
    if (form.hasNextAction() && form.cleaned_data.followup_date) {
      if (await isActivityFrozen(counsellor.id)) {
        notices.push(["success", "Activity added successfully!"]);
        notices.push(["warning", `Follow-up could not be scheduled: ${counsellorActivityFrozenMessage()}`]);
      } else {
        await createPendingFollowup(lead.id, counsellor.id, {
          ...activity,
          followup_notes: form.cleaned_data.followup_notes,
          next_action_title: form.cleaned_data.next_action_title,
        }, form.cleaned_data.followup_date);
        await maybeFreezeForActivityBurst(counsellor.id);
        notices.push(["success", "Activity completed & next follow-up scheduled!"]);
      }
    } else {
      notices.push(["success", "Activity added successfully!"]);
    }
    await invalidateCounsellorSnapshot(counsellor.id);
  } catch (err) {
    await flash("error", fail(err, "Could not add activity"));
    return { markup: activityFormMarkup(form) };
  }
  for (const [level, text] of notices) await flash(level, text);
  redirect(reverse("lead_detail", lead.id));
}

export default async function AddActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ lead_id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { lead_id } = await params;
  const query = await readSearch(searchParams);
  const { counsellor, lead: raw } = await ownedLead(requiredId(lead_id));
  const lead = presentLead(raw);
  const blank = await LeadActivityForm.create({ leadStatus: lead.status });
  const previous = await prisma.leadActivity.findFirst({
    where: { lead_id: lead.id, counsellor_id: counsellor.id },
    orderBy: [{ completed_date: "desc" }, { id: "desc" }],
  });
  const frozen = await isActivityFrozen(counsellor.id);
  const filters = myLeadFiltersFrom(query);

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
              {previous?.completed_date ? (
                <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                  Previous activity: {formatDjango(previous.completed_date, "M d, Y H:i")}
                </span>
              ) : null}
            </div>
          </div>
          <div className="crm-lead-actions">
            <Link className="btn btn-sm btn-light" href={reverse("lead_detail", lead.id)}>
              <i className="fas fa-arrow-left mr-1" /> Back to lead
            </Link>
          </div>
        </div>
      </header>

      {frozen ? <div className="alert alert-danger">{counsellorActivityFrozenMessage()}</div> : null}

      <div className="crm-card">
        <div className="crm-card-header">
          <h3 className="crm-card-title">
            <i className="fas fa-clipboard-check mr-2 text-success" />
            Add Activity
          </h3>
        </div>
        <div className="crm-card-body">
          <ActivityFormSection
            action={save.bind(null, lead.id)}
            markup={activityFormMarkup(blank)}
            submitLabel="Save activity"
            cancelHref={reverse("lead_detail", lead.id)}
            extra={Object.entries(filters).map(([key, value]) => value ? <input key={key} type="hidden" name={key} value={value} /> : null)}
          />
        </div>
      </div>
    </div>
  );
}
