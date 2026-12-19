import Link from "next/link";
import { redirect } from "next/navigation";
import { reverse } from "@/http/urls";
import { formatDjango } from "@/lib/time";
import { LeadActivityForm } from "@/modules/activities/activity.form";
import {
  applyActivityToLead,
  counsellorActivityFrozenMessage,
  createPendingFollowup,
  isActivityFrozen,
  maybeFreezeForActivityBurst,
  updateActivity,
} from "@/modules/activities/activity.service";
import { invalidateCounsellorSnapshot } from "@/modules/dashboard/cache-keys";
import { presentActivity, presentLead } from "@/modules/presenters";
import { formInput, recordFromFormData, type FormState } from "@/server/form";
import { flash } from "@/server/flash";
import { readSearch, requiredId, type SearchParams } from "@/server/request";
import { ActivityFormSection } from "@/components/activity-form-section";
import { PriorityBadge, StatusBadge } from "@/components/ui";
import { activityFormMarkup } from "@/modules/activities/activity-form-markup";
import { fail } from "../../../../../../_lib/access";
import { myLeadFiltersFrom, myLeadsRedirectPath } from "../../../../../../_lib/my-leads-filters";
import { ownedActivity } from "../../../../../_lib/owned";

export const metadata = { title: "Edit Activity" };

async function save(
  leadId: number,
  activityId: number,
  attendMode: boolean,
  _state: FormState,
  fd: FormData,
): Promise<FormState> {
  "use server";
  const { counsellor, lead, activity } = await ownedActivity(leadId, activityId);
  const form = await LeadActivityForm.create({ ...(await formInput(fd)), instance: activity, attend: attendMode, leadStatus: lead.status });
  if (!(await form.isValid())) {
    await flash("error", "Please fill the form properly!");
    return { markup: activityFormMarkup(form) };
  }
  const notices: Array<["success" | "warning", string]> = [];
  try {
    const data = form.activityData();
    const saved = await updateActivity(activity.id, data);
    await applyActivityToLead(lead, saved.outcome, {
      touchContact: saved.is_completed,
      isCompleted: saved.is_completed,
      followupDate: form.hasNextAction() ? form.cleaned_data.followup_date : null,
      clearFollowupWhenNone: !activity.is_completed && saved.is_completed,
      explicitStatus: form.changedLeadStatus(lead.status),
    });
    if (form.hasNextAction() && form.cleaned_data.followup_date) {
      if (await isActivityFrozen(counsellor.id)) {
        notices.push(["warning", `Activity updated, but follow-up could not be scheduled: ${counsellorActivityFrozenMessage()}`]);
      } else {
        await createPendingFollowup(lead.id, counsellor.id, {
          ...saved,
          followup_notes: form.cleaned_data.followup_notes,
          next_action_title: form.cleaned_data.next_action_title,
        }, form.cleaned_data.followup_date);
        await maybeFreezeForActivityBurst(counsellor.id);
        notices.push(["success", "Activity completed & next follow-up scheduled!"]);
      }
    } else {
      notices.push(["success", "Activity updated successfully!"]);
    }
    await invalidateCounsellorSnapshot(counsellor.id);
  } catch (err) {
    await flash("error", fail(err, "Could not update activity"));
    return { markup: activityFormMarkup(form) };
  }
  for (const [level, text] of notices) await flash(level, text);
  redirect(reverse("lead_detail", lead.id));
}

export default async function EditActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ lead_id: string; activity_id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { lead_id, activity_id } = await params;
  const query = await readSearch(searchParams);
  const { lead: raw, activity: rawActivity } = await ownedActivity(requiredId(lead_id), requiredId(activity_id));
  const lead = presentLead(raw);
  const activity = presentActivity(rawActivity);
  const attendMode = query.attend === "1" || !rawActivity.is_completed;
  const blank = await LeadActivityForm.create({ instance: rawActivity, attend: attendMode, leadStatus: lead.status });
  const filters = myLeadFiltersFrom(query);
  return (
    <div className="crm-lead-page">
      <header className="crm-lead-header">
        <div className="crm-lead-header-top">
          <div>
            <div className="crm-lead-id">{lead.lead_id} · {attendMode ? "Attend Follow-up" : "Edit Activity"}</div>
            <h1>{lead.first_name} {lead.last_name}</h1>
            <div className="crm-lead-header-meta">
              <StatusBadge code={lead.status} />
              <PriorityBadge code={lead.priority} />
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                {activity.subject}
              </span>
            </div>
          </div>
          <div className="crm-lead-actions">
            <Link className="btn btn-sm btn-light" href={reverse("lead_detail", lead.id)}>
              <i className="fas fa-arrow-left mr-1" /> Back to lead
            </Link>
          </div>
        </div>
      </header>

      <div className="crm-card">
        <div className="crm-card-header">
          <h3 className="crm-card-title">
            <i className={`fas ${attendMode ? "fa-phone-volume" : "fa-edit"} mr-2 text-success`} />
            {attendMode ? `Attend Follow-up — ${activity.subject}` : `Edit Activity — ${activity.subject}`}
          </h3>
        </div>
        <div className="crm-card-body">
          {attendMode ? (
            <div className="alert alert-light border mb-3" style={{ borderLeft: "3px solid #0B7200" }}>
              <div className="small text-muted mb-1">
                Scheduled task{rawActivity.scheduled_date ? ` for ${formatDjango(rawActivity.scheduled_date, "M d, Y H:i")}` : ""}
              </div>
              {rawActivity.description ? <div className="small">{rawActivity.description}</div> : null}
            </div>
          ) : null}
          <ActivityFormSection
            action={save.bind(null, lead.id, activity.id, attendMode)}
            markup={activityFormMarkup(blank)}
            submitLabel={attendMode ? "Complete & save" : "Update activity"}
            cancelHref={reverse("lead_detail", lead.id)}
            extra={Object.entries(filters).map(([key, value]) => value ? <input key={key} type="hidden" name={key} value={value} /> : null)}
          />
        </div>
      </div>
    </div>
  );
}
