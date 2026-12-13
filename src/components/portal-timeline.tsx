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

interface ParsedNoteEvent {
  event: string;
  time: string;
  detail: string;
}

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

function parsePortalNoteEvents(notes: string): ParsedNoteEvent[] {
  const items: ParsedNoteEvent[] = [];
  const pattern = /^\[Portal\s+([a-z_]+)\s+([^\]]+)\]\s*(.*)$/i;
  for (const raw of (notes ?? "").split(/\r?\n/)) {
    const match = raw.trim().match(pattern);
    if (!match) continue;
    items.push({
      event: match[1]!.toLowerCase(),
      time: match[2]!.trim(),
      detail: match[3]!.trim(),
    });
  }
  return items;
}

function lastEvent(events: ParsedNoteEvent[], names: string[]): ParsedNoteEvent | undefined {
  for (let i = events.length - 1; i >= 0; i--) {
    if (names.includes(events[i]!.event)) return events[i];
  }
  return undefined;
}

export function PortalTimeline({ lead }: { lead: PortalTimelineLead }) {
  const noteEvents = parsePortalNoteEvents(lead.notes ?? "");
  const hasPortalData = Boolean(
    lead.application_id || lead.application_number || lead.payment_status || noteEvents.length > 0,
  );
  if (!hasPortalData) return null;

  const viaText = lead.admission_associate
    ? `Via Associate: ${lead.admission_associate.name} (${lead.admission_associate.associate_code})`
    : lead.applied_via === "ASSOCIATE"
      ? "Via Admission Associate"
      : "Direct Student Registration";

  const regEv = lastEvent(noteEvents, ["registered"]);
  const formSubEv = lastEvent(noteEvents, ["form_submitted"]);
  const formUpdEv = lastEvent(noteEvents, ["form_updated"]);
  const payOkEv = lastEvent(noteEvents, ["payment_completed"]);
  const payFailEv = lastEvent(noteEvents, ["payment_failed"]);

  const hasFormInfo = Boolean(
    formSubEv || formUpdEv || lead.school_name || lead.graduation_status === "YES" || lead.course_interested,
  );
  const formDone = Boolean(formSubEv || lead.school_name || lead.graduation_status === "YES");
  const paid = lead.payment_status === "PAID" || Boolean(payOkEv);
  const failed = !paid && (lead.payment_status === "FAILED" || Boolean(payFailEv));
  const amount = lead.actual_value && String(lead.actual_value) !== "0" ? `₹${String(lead.actual_value)}` : "";

  const items: TimelineItem[] = [
    {
      key: "registered",
      title: "Registered on Admission Portal",
      detail:
        regEv?.detail ||
        [lead.application_number ? `App #${lead.application_number}` : "", viaText].filter(Boolean).join(" · "),
      time: regEv?.time || formatDate(lead.created_at),
      state: "done",
      icon: "fas fa-user-plus",
    },
    {
      key: "form",
      title: formSubEv
        ? "Application Form Submitted"
        : formDone
          ? "Application Form Filled"
          : formUpdEv
            ? "Application Form In Progress"
            : "Application Form Incomplete",
      detail: formSubEv?.detail || formUpdEv?.detail || (
        hasFormInfo
          ? [lead.course_interested, lead.school_name].filter(Boolean).join(" · ")
          : "Pending — student has not filled the application form yet"
      ),
      time: formSubEv?.time || formUpdEv?.time || (formDone ? "Completed" : "Incomplete"),
      state: formDone ? "done" : "pending",
      icon: formDone ? "fas fa-file-check" : "fas fa-file-alt",
    },
    {
      key: "payment",
      title: paid ? "Fee Payment Completed" : failed ? "Fee Payment Failed" : "Fee Payment Incomplete",
      detail: paid
        ? payOkEv?.detail ||
          [amount, lead.payment_reference ? `Ref: ${lead.payment_reference}` : ""].filter(Boolean).join(" · ")
        : failed
          ? payFailEv?.detail || "Payment attempt failed — retry pending"
          : "Pending — student has not completed the fee payment yet",
      time:
        (paid && (payOkEv?.time || formatDate(lead.paid_at))) ||
        (paid ? "Paid" : failed ? payFailEv?.time || "Failed" : "Incomplete"),
      state: paid ? "done" : failed ? "failed" : "pending",
      icon: paid ? "fas fa-rupee-sign" : failed ? "fas fa-exclamation-triangle" : "fas fa-clock",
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
