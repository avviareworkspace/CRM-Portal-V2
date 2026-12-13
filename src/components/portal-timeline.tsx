interface PortalTimelineLead {
  created_at: Date;
  application_id: string | null;
  application_number: string;
  applied_via: string;
  school_name: string;
  graduation_status: string;
  course_interested: string;
  payment_status: string;
  payment_reference: string;
  paid_at: Date | null;
  actual_value: unknown;
  notes: string;
  admission_associate?: { name: string; associate_code: string } | null;
}

interface TimelineItem {
  key: string;
  title: string;
  detail: string;
  time: string;
  state: "done" | "pending" | "failed";
  icon: string;
}

const EVENT_LABELS: Record<string, { title: string; icon: string; state: "done" | "failed" }> = {
  registered: { title: "Registered on Admission Portal", icon: "fas fa-user-plus", state: "done" },
  form_updated: { title: "Application Form Updated", icon: "fas fa-edit", state: "done" },
  form_submitted: { title: "Application Form Submitted", icon: "fas fa-file-check", state: "done" },
  payment_completed: { title: "Fee Payment Completed", icon: "fas fa-rupee-sign", state: "done" },
  payment_failed: { title: "Fee Payment Failed", icon: "fas fa-exclamation-triangle", state: "failed" },
};

function formatDate(d: Date | null | undefined): string {
  if (!d) return "";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function parsePortalNoteEvents(notes: string): TimelineItem[] {
  const items: TimelineItem[] = [];
  const pattern = /^\[Portal\s+([a-z_]+)\s+([^\]]+)\]\s*(.*)$/i;
  for (const [idx, raw] of (notes ?? "").split(/\r?\n/).entries()) {
    const match = raw.trim().match(pattern);
    if (!match) continue;
    const event = match[1]!.toLowerCase();
    const time = match[2]!.trim();
    const detail = match[3]!.trim();
    const meta = EVENT_LABELS[event] ?? { title: `Portal: ${event}`, icon: "fas fa-circle", state: "done" as const };
    items.push({
      key: `note-${idx}-${event}`,
      title: meta.title,
      detail,
      time,
      state: meta.state,
      icon: meta.icon,
    });
  }
  return items;
}

export function PortalTimeline({ lead }: { lead: PortalTimelineLead }) {
  const hasPortalData = Boolean(
    lead.application_id || lead.application_number || lead.payment_status || /\[Portal\s+/i.test(lead.notes ?? ""),
  );
  if (!hasPortalData) return null;

  const noteEvents = parsePortalNoteEvents(lead.notes ?? "");
  const viaText = lead.admission_associate
    ? `Via Associate: ${lead.admission_associate.name} (${lead.admission_associate.associate_code})`
    : lead.applied_via === "ASSOCIATE"
      ? "Via Admission Associate"
      : "Direct Student Registration";

  const hasFormInfo = Boolean(lead.school_name || lead.graduation_status === "YES" || lead.course_interested);
  const paid = lead.payment_status === "PAID";
  const failed = lead.payment_status === "FAILED";
  const amount = lead.actual_value && String(lead.actual_value) !== "0" ? `₹${String(lead.actual_value)}` : "";

  const items: TimelineItem[] =
    noteEvents.length > 0
      ? noteEvents
      : [
          {
            key: "registered",
            title: "Registered on Admission Portal",
            detail: [lead.application_number ? `App #${lead.application_number}` : "", viaText].filter(Boolean).join(" · "),
            time: formatDate(lead.created_at),
            state: "done",
            icon: "fas fa-user-plus",
          },
          {
            key: "form",
            title: hasFormInfo ? "Application Form Filled" : "Application Form Pending",
            detail: hasFormInfo
              ? [lead.course_interested, lead.school_name].filter(Boolean).join(" · ")
              : "Waiting for student to complete form details",
            time: hasFormInfo ? "Completed" : "Pending",
            state: hasFormInfo ? "done" : "pending",
            icon: "fas fa-file-alt",
          },
          {
            key: "payment",
            title: paid ? "Fee Payment Completed" : failed ? "Fee Payment Failed" : "Fee Payment Pending",
            detail: paid
              ? [amount, lead.payment_reference ? `Ref: ${lead.payment_reference}` : ""].filter(Boolean).join(" · ")
              : failed
                ? "Payment attempt failed"
                : "Awaiting portal payment",
            time: paid && lead.paid_at ? formatDate(lead.paid_at) : paid ? "Paid" : failed ? "Failed" : "Pending",
            state: paid ? "done" : failed ? "failed" : "pending",
            icon: "fas fa-rupee-sign",
          },
        ];

  return (
    <div className="crm-card">
      <div className="crm-card-header">
        <h3 className="crm-card-title">
          <i className="fas fa-stream crm-card-title-icon" style={{ color: "#0B7200" }} /> Admission Portal Timeline
        </h3>
        {lead.application_number ? <span className="badge badge-light border">{lead.application_number}</span> : null}
      </div>
      <div className="crm-card-body">
        <ol className="crm-portal-timeline">
          {items.map((item) => (
            <li key={item.key} className={`crm-timeline-step is-${item.state}`}>
              <span className="crm-timeline-dot">
                <i className={item.icon} />
              </span>
              <div className="crm-timeline-content">
                <div className="crm-timeline-head">
                  <span className="crm-timeline-title">{item.title}</span>
                  {item.time ? <span className="crm-timeline-time">{item.time}</span> : null}
                </div>
                {item.detail ? <div className="crm-timeline-detail">{item.detail}</div> : null}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
