import type { BoundField, Form } from "../../forms/form";
import { SafeHtml, TemplateHtml, escapeHtml } from "../../forms/html";

function helpHtml(help: unknown): string {
  if (help === undefined || help === null || help === "") return "";
  if (help instanceof SafeHtml || help instanceof TemplateHtml) return String(help);
  return `<small class="form-text text-muted">${escapeHtml(help)}</small>`;
}

const CONDITIONALLY_REQUIRED = new Set(["scheduled_date", "outcome_other", "lead_status_other", "next_action", "followup_date"]);

function labelWithRequiredStar(bound: BoundField): string {
  const html = bound.label_tag.html();
  if (!bound.field.required && !CONDITIONALLY_REQUIRED.has(bound.name)) return html;
  const star = '<span class="text-danger ml-1" aria-hidden="true">*</span>';
  return html.includes("</label>") ? html.replace("</label>", `${star}</label>`) : `${html}${star}`;
}

function fieldGroup(bound: BoundField): string {
  return `<div class="form-group">${labelWithRequiredStar(bound)}${bound.html()}${bound.errors.html()}${helpHtml(bound.help_text)}</div>`;
}

/**
 * Lead activity form markup with wrappers expected by lead_activity_form.js:
 * #outcome-other-wrap, #next-action-fields, and the visit schedule modal hooks.
 */
export function activityFormMarkup(form: Form): string {
  const byName = new Map(form.visible_fields.map((bound) => [bound.name, bound]));
  const typedForm = form as { instance?: unknown; attend?: boolean };
  const hideCompletionFields = typedForm.instance == null || Boolean(typedForm.attend);
  const parts: string[] = [];
  const nonField = form.non_field_errors.html();
  if (nonField) parts.push(nonField);
  for (const hidden of form.hidden_fields) parts.push(hidden.html());

  const activityType = byName.get("activity_type");
  if (activityType) parts.push(fieldGroup(activityType));

  const order = hideCompletionFields
    ? ["description", "outcome_preset", "lead_status"]
    : ["description", "is_completed", "scheduled_date", "outcome_preset", "lead_status"];
  for (const name of order) {
    const bound = byName.get(name);
    if (!bound) continue;
    if (name === "scheduled_date") {
      const completedBound = byName.get("is_completed");
      const isCompleted = completedBound ? Boolean(completedBound.value) : true;
      const showScheduled = !isCompleted || bound.errors.length > 0;
      parts.push(
        `<div id="scheduled-date-wrap" class="activity-scheduled-wrap"${showScheduled ? "" : ' hidden style="display:none;"'}>${fieldGroup(bound)}</div>`,
      );
      continue;
    }
    parts.push(fieldGroup(bound));
  }

  const outcomeOther = byName.get("outcome_other");
  if (outcomeOther) {
    const outcomeVal = String(byName.get("outcome_preset")?.value ?? "");
    const showOther = outcomeVal === "__OTHER__" || outcomeOther.errors.length > 0;
    parts.push(
      `<div id="outcome-other-wrap" class="activity-outcome-other-wrap"${showOther ? "" : ' hidden style="display:none;"'}>${fieldGroup(outcomeOther)}</div>`,
    );
  }

  const leadStatusOther = byName.get("lead_status_other");
  if (leadStatusOther) {
    const statusVal = String(byName.get("lead_status")?.value ?? "");
    const showStatusOther = statusVal === "__OTHER__" || leadStatusOther.errors.length > 0;
    parts.push(
      `<div id="lead-status-other-wrap" class="activity-lead-status-other-wrap"${showStatusOther ? "" : ' hidden style="display:none;"'}>${fieldGroup(leadStatusOther)}</div>`,
    );
  }

  const hasNext = byName.get("has_next_action");
  if (hasNext) {
    parts.push(
      `<div class="form-group"><label class="d-block mb-2">${escapeHtml(hasNext.label)}</label>${hasNext.html()}${hasNext.errors.html()}${helpHtml(hasNext.help_text)}</div>`,
    );
  }

  const nextFields = ["next_action", "followup_date"]
    .map((name) => byName.get(name))
    .filter((bound): bound is BoundField => Boolean(bound));
  if (nextFields.length) {
    parts.push(
      `<div id="next-action-fields" class="activity-next-action-fields" hidden style="display:none;">${nextFields.map((bound) => fieldGroup(bound)).join("")}</div>`,
    );
  }

  // Any remaining visible fields (forward-compatible).
  const rendered = new Set([
    "activity_type",
    "subject",
    "duration",
    ...order,
    "is_completed",
    "scheduled_date",
    "outcome_other",
    "lead_status",
    "lead_status_other",
    "has_next_action",
    "next_action",
    "next_action_title",
    "followup_date",
    "followup_notes",
  ]);
  for (const bound of form.visible_fields) {
    if (!rendered.has(bound.name)) parts.push(fieldGroup(bound));
  }

  parts.push(`
<div class="modal fade" id="scheduleVisitActivityModal" tabindex="-1" role="dialog" aria-hidden="true">
  <div class="modal-dialog modal-dialog-centered" role="document">
    <div class="modal-content">
      <div class="modal-header">
        <h5 class="modal-title">Schedule visit</h5>
        <button type="button" class="close" data-dismiss="modal" aria-label="Close"><span aria-hidden="true">&times;</span></button>
      </div>
      <div class="modal-body">
        <label for="schedule_visit_datetime">Visit date and time</label>
        <input type="datetime-local" id="schedule_visit_datetime" class="form-control" />
      </div>
      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-dismiss="modal">Cancel</button>
        <button type="button" class="btn btn-primary" id="schedule_visit_save_btn">Save visit time</button>
      </div>
    </div>
  </div>
</div>`);

  return parts.join("");
}
