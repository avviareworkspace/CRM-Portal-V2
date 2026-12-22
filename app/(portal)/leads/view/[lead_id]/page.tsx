import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PostButton } from "@/components/client-form";
import { CollapsibleCard } from "@/components/collapsible-card";
import { Card, Empty, PriorityBadge, StatusBadge } from "@/components/ui";
import { LeadTagsPanel } from "@/components/lead-tags";
import { PortalTimeline } from "@/components/portal-timeline";
import { field } from "@/http/params";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { updateLead } from "@/modules/leads/lead.repository";
import { attachTagToLeads, listAllTags, removeTagFromLead, tagsForLead } from "@/modules/leads/tags.service";
import { statusHistory } from "@/modules/leads/status-history";
import { formatAdminReplyMessage, leadCoordinationThread } from "@/modules/notifications/coordination";
import { fullName, presentActivity, presentAll, presentBusiness, presentLead } from "@/modules/presenters";
import { counsellorOptions } from "@/modules/users/user-options";
import { requireAdmin } from "@/server/actor";
import { flash } from "@/server/flash";
import { recordFromFormData } from "@/server/form";
import { requiredId } from "@/server/request";
import { formatDay, formatStamp, presentedString, routeLabel, truncateChars } from "../../format";
import { deleteLeadActivity } from "../../mutations";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lead_id: string }>;
}): Promise<Metadata> {
  const { lead_id } = await params;
  const id = Number(lead_id);
  if (!Number.isInteger(id) || id <= 0) return { title: "Lead Details" };
  try {
    await requireAdmin();
    const lead = await prisma.lead.findUnique({
      where: { id },
      select: { first_name: true, last_name: true },
    });
    const name = `${lead?.first_name ?? ""} ${lead?.last_name ?? ""}`.trim();
    if (name) return { title: name };
  } catch {
    /* ignore auth/lookup errors in metadata */
  }
  return { title: "Lead Details" };
}

function businessBadge(status: string) {
  const color = status === "ACTIVE" ? "success" : status === "COMPLETED" ? "primary" : status === "CANCELLED" ? "danger" : "secondary";
  const label = status === "ACTIVE" ? "Active" : status === "COMPLETED" ? "Completed" : status === "CANCELLED" ? "Cancelled" : status;
  return <span className={`badge badge-${color}`}>{label}</span>;
}

async function assignSingleLead(leadId: number, fd: FormData) {
  "use server";
  await requireAdmin();
  const raw = field(recordFromFormData(fd), "counsellor_id");
  const nextId = raw && /^\d+$/.test(raw) ? Number(raw) : null;
  const current = await prisma.lead.findUnique({ where: { id: leadId }, select: { id: true, assigned_counsellor_id: true } });
  if (!current) notFound();
  await updateLead(leadId, {
    assigned_counsellor_id: nextId,
    ...(current.assigned_counsellor_id && current.assigned_counsellor_id !== nextId
      ? { previous_counsellor_id: current.assigned_counsellor_id }
      : {}),
  });
  await flash("success", nextId ? "Lead assigned to counsellor." : "Lead unassigned.");
  redirect(reverse("admin_view_lead", leadId));
}

async function replyToCounsellor(leadId: number, fd: FormData) {
  "use server";
  const adminUser = await requireAdmin();
  const body = field(recordFromFormData(fd), "message").trim().slice(0, 2000);
  if (!body) {
    await flash("error", "Reply message cannot be empty.");
    redirect(reverse("admin_view_lead", leadId));
  }
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: { id: true, lead_id: true, first_name: true, last_name: true, assigned_counsellor_id: true },
  });
  if (!lead || !lead.assigned_counsellor_id) {
    await flash("error", "Assign a counsellor before sending a coordination reply.");
    redirect(reverse("admin_view_lead", leadId));
  }
  await prisma.notificationCounsellor.create({
    data: {
      counsellor_id: lead.assigned_counsellor_id,
      message: formatAdminReplyMessage({
        adminName: fullName(adminUser) || adminUser.email,
        leadId: lead.id,
        leadCode: lead.lead_id,
        leadName: `${lead.first_name} ${lead.last_name}`.trim(),
        body,
      }),
    },
  });
  await flash("success", "Reply sent to counsellor.");
  redirect(reverse("admin_view_lead", leadId));
}

async function addAdminLeadTag(leadId: number, fd: FormData) {
  "use server";
  const adminUser = await requireAdmin();
  const body = recordFromFormData(fd);
  const tagRaw = field(body, "tag_id");
  const tagName = field(body, "tag_name");
  const tagColor = field(body, "tag_color");
  const tagId = tagRaw && /^\d+$/.test(tagRaw) ? Number(tagRaw) : null;
  const res = await attachTagToLeads([leadId], { tagId, tagName, color: tagColor }, adminUser.id);
  if (!res.tag) await flash("warning", "Select an existing tag or enter a tag name.");
  else await flash("success", `Tag “${res.tag.name}” added.`);
  redirect(reverse("admin_view_lead", leadId));
}

async function removeAdminLeadTag(leadId: number, tagId: number) {
  "use server";
  await requireAdmin();
  await removeTagFromLead(leadId, tagId);
  await flash("info", "Tag removed.");
  redirect(reverse("admin_view_lead", leadId));
}

export default async function ViewLeadPage({ params }: { params: Promise<{ lead_id: string }> }) {
  const leadId = requiredId((await params).lead_id);
  const user = await requireAdmin();
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    include: { assigned_counsellor: { include: { admin: true } }, source: true, admission_associate: true },
  });
  if (!lead) notFound();
  const [activities, business, history, counsellors, coordinationThread, leadTags, allTags] = await Promise.all([
    prisma.leadActivity.findMany({
      where: { lead_id: leadId },
      include: { counsellor: { include: { admin: true } }, logged_by_admin: true },
      orderBy: [{ completed_date: "desc" }, { id: "desc" }],
    }),
    prisma.business.findFirst({ where: { lead_id: leadId }, orderBy: { id: "asc" } }),
    statusHistory(leadId),
    counsellorOptions(),
    leadCoordinationThread(leadId, lead.assigned_counsellor_id).catch(() => []),
    tagsForLead(leadId),
    listAllTags(),
  ]);
  presentLead(lead);
  presentAll(activities, (activity) => presentActivity(activity));
  const shownBusiness = presentBusiness(business);
  const superadmin = Boolean(user.admin_profile?.is_superadmin);
  const latest = history[0];

  return (
    <div className="crm-lead-page">
      <header className="crm-lead-header">
        <div className="crm-lead-header-top">
          <div>
            <div className="crm-lead-id">{lead.lead_id}</div>
            <h1>{lead.first_name} {lead.last_name}</h1>
            <div className="crm-lead-header-meta">
              <StatusBadge code={lead.status} />
              <PriorityBadge code={lead.priority} />
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                {lead.source?.name || "—"}
              </span>
              {lead.admission_associate ? (
                <span className="badge badge-light" style={{ background: "rgba(11,114,0,0.35)", color: "#dcfce7" }}>
                  Associate: {lead.admission_associate.name}
                </span>
              ) : null}
              {lead.payment_status ? (
                <span className={`badge badge-${lead.payment_status === "PAID" ? "success" : "warning"}`}>
                  {lead.payment_status}
                </span>
              ) : null}
              {leadTags.map((tag) => (
                <span key={tag.id} className={`badge badge-${tag.color}`}>
                  <i className="fas fa-tag mr-1" style={{ fontSize: "0.75em" }} />
                  {tag.name}
                </span>
              ))}
            </div>
          </div>
          <div className="crm-lead-actions">
            <Link href={reverse("manage_leads")} className="btn btn-light btn-sm">
              <i className="fas fa-arrow-left" /> Back to Leads
            </Link>
            {lead.assigned_counsellor ? (
              <form action={reverse("admin_run_ai_workflow", lead.id)} method="post" className="d-inline">
                <button className="btn btn-info btn-sm" type="submit">
                  <i className="fas fa-robot" /> Run AI Workflow
                </button>
              </form>
            ) : (
              <button className="btn btn-info btn-sm" type="button" disabled title="Lead must be assigned to a counsellor to run AI workflow">
                <i className="fas fa-robot" /> Run AI Workflow
              </button>
            )}
            <Link href={reverse("promote_lead_to_admission", lead.id)} className="btn btn-success btn-sm">
              <i className="fas fa-user-graduate" /> After Admission
            </Link>
            <Link href={reverse("edit_lead", lead.id)} className="btn btn-warning btn-sm">
              <i className="fas fa-pen" /> Edit Lead
            </Link>
          </div>
        </div>
      </header>

      {lead.assigned_counsellor ? null : (
        <div className="alert alert-warning">
          This lead is not assigned to any counsellor. AI Workflow requires a counsellor assignment to function properly.
        </div>
      )}

      <div className="crm-card">
        <div className="crm-card-header">
          <h3 className="crm-card-title">
            <i className="fas fa-user crm-card-title-icon" /> Lead Information
          </h3>
        </div>
        <div className="crm-card-body">
          <div className="row">
            <div className="col-md-6">
              <h4 className="crm-section-title">Basic Information</h4>
              <table className="table table-borderless">
                  <tbody>
                    <tr><td><strong>Lead ID:</strong></td><td>{lead.lead_id}</td></tr>
                    <tr><td><strong>Name:</strong></td><td>{lead.first_name} {lead.last_name}</td></tr>
                    <tr><td><strong>Email:</strong></td><td>{lead.email}</td></tr>
                    <tr>
                      <td><strong>Phone:</strong></td>
                      <td>{lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : <span className="text-muted">Not provided</span>}</td>
                    </tr>
                    <tr>
                      <td><strong>Secondary / Alternate Phone:</strong></td>
                      <td>{lead.alternate_phone ? <a href={`tel:${lead.alternate_phone}`}>{lead.alternate_phone}</a> : <span className="text-muted">Not provided</span>}</td>
                    </tr>
                    <tr>
                      <td><strong>WhatsApp No.:</strong></td>
                      <td>
                        {lead.whatsapp_phone ? (
                          <a href={`https://wa.me/${lead.whatsapp_phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">
                            <i className="fab fa-whatsapp text-success mr-1" />
                            {lead.whatsapp_phone}
                          </a>
                        ) : (
                          <span className="text-muted">Not provided</span>
                        )}
                      </td>
                    </tr>
                    <tr><td><strong>School Name:</strong></td><td>{lead.school_name || "Not provided"}</td></tr>
                    <tr><td><strong>Position:</strong></td><td>{lead.position || "Not provided"}</td></tr>
                    <tr><td><strong>City:</strong></td><td>{lead.city || "Not provided"}</td></tr>
                  </tbody>
                </table>
              </div>
              <div className="col-md-6">
                <h4 className="crm-section-title">Education Information</h4>
                <table className="table table-borderless">
                  <tbody>
                    <tr>
                      <td><strong>Graduation Status:</strong></td>
                      <td>{lead.graduation_status === "YES" ? <span className="badge badge-success">Yes</span> : <span className="badge badge-secondary">No</span>}</td>
                    </tr>
                    {lead.graduation_status === "YES" ? (
                      <>
                        <tr><td><strong>Graduation Course:</strong></td><td>{lead.graduation_course || "Not provided"}</td></tr>
                        <tr><td><strong>Graduation Year:</strong></td><td>{lead.graduation_year ?? "Not provided"}</td></tr>
                        <tr><td><strong>Graduation College:</strong></td><td>{lead.graduation_college || "Not provided"}</td></tr>
                      </>
                    ) : null}
                    <tr><td><strong>Course Interested:</strong></td><td>{lead.course_interested || "Not provided"}</td></tr>
                    {lead.industry?.trim() ? <tr><td><strong>Industry:</strong></td><td>{lead.industry}</td></tr> : null}
                    <tr><td><strong>Address:</strong></td><td>{lead.address || "Not provided"}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div className="row mt-3">
              <div className="col-md-6">
                <h4 className="crm-section-title">Lead Status</h4>
                <table className="table table-borderless">
                  <tbody>
                    <tr>
                      <td><strong>Status:</strong></td>
                      <td>
                        <StatusBadge code={lead.status} />
                        {latest ? (
                          <div className="small text-muted mt-1">
                            Previous: <strong>{latest.from_label}</strong> → {latest.to_label} on {formatStamp(latest.changed_at)}
                          </div>
                        ) : null}
                      </td>
                    </tr>
                    <tr><td><strong>Priority:</strong></td><td><PriorityBadge code={lead.priority} /></td></tr>
                  </tbody>
                </table>
              </div>
              <div className="col-md-6">
                <h4 className="crm-section-title">Assignment &amp; Source</h4>
                <table className="table table-borderless">
                  <tbody>
                    <tr>
                      <td><strong>Assigned Counsellor:</strong></td>
                      <td>
                        <div className="mb-1">
                          {lead.assigned_counsellor ? fullName(lead.assigned_counsellor.admin) : <span className="text-muted">Not assigned</span>}
                        </div>
                        <form action={assignSingleLead.bind(null, lead.id)} className="d-flex align-items-center flex-wrap" style={{ gap: "0.4rem" }}>
                          <select
                            name="counsellor_id"
                            aria-label="Assign counsellor"
                            className="form-control form-control-sm"
                            style={{ width: "auto", minWidth: "180px" }}
                            defaultValue={lead.assigned_counsellor_id ? String(lead.assigned_counsellor_id) : ""}
                          >
                            <option value="">Unassigned</option>
                            {counsellors.map((c) => (
                              <option key={c.id} value={String(c.id)}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <button type="submit" className="btn btn-sm text-white" style={{ background: "#0B7200", borderColor: "#0B7200" }}>
                            {lead.assigned_counsellor_id ? "Reassign" : "Assign"}
                          </button>
                        </form>
                      </td>
                    </tr>
                    <tr><td><strong>Lead Source:</strong></td><td>{lead.source?.name || "—"}</td></tr>
                    <tr>
                      <td><strong>Applied Via:</strong></td>
                      <td>
                        {lead.admission_associate ? (
                          <>
                            <span className="badge badge-info mr-1">Associate</span>
                            {lead.admission_associate.name} (<code>{lead.admission_associate.associate_code}</code>)
                          </>
                        ) : lead.applied_via === "ASSOCIATE" ? (
                          <span className="badge badge-info">Associate</span>
                        ) : (
                          <span className="badge badge-light border">Direct</span>
                        )}
                      </td>
                    </tr>
                    {lead.application_number ? (
                      <tr><td><strong>Application #:</strong></td><td><code>{lead.application_number}</code></td></tr>
                    ) : null}
                    {lead.payment_status ? (
                      <tr>
                        <td><strong>Portal Payment:</strong></td>
                        <td>
                          <span className={`badge badge-${lead.payment_status === "PAID" ? "success" : "warning"}`}>{lead.payment_status}</span>
                          {lead.payment_reference ? <span className="small text-muted ml-2">Ref: {lead.payment_reference}</span> : null}
                        </td>
                      </tr>
                    ) : null}
                    <tr><td><strong>Created:</strong></td><td>{formatStamp(lead.created_at)}</td></tr>
                    <tr><td><strong>Last Updated:</strong></td><td>{formatStamp(lead.updated_at)}</td></tr>
                    <tr>
                      <td><strong>Last Contact:</strong></td>
                      <td>{lead.last_contact_date ? formatStamp(lead.last_contact_date) : <span className="text-muted">Never</span>}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            {lead.routed_to ? (
              <div className="alert alert-info mt-3">
                <div className="row">
                  <div className="col-md-6"><strong>Routed To:</strong> <span className="badge badge-primary">{routeLabel(lead.routed_to)}</span></div>
                  <div className="col-md-6"><strong>Routing Reason:</strong> {lead.routing_reason || "No reason provided"}</div>
                </div>
              </div>
            ) : null}
            <div className="mt-3">
              <h4 className="crm-section-title">Tags</h4>
              <LeadTagsPanel
                tags={leadTags}
                allTags={allTags}
                addAction={addAdminLeadTag.bind(null, leadId)}
                removeAction={removeAdminLeadTag.bind(null, leadId)}
              />
            </div>

            <div className="mt-3">
              <h4 className="crm-section-title">Notes</h4>
              {(() => {
                const cleanNotes = (lead.notes ?? "")
                  .split(/\r?\n/)
                  .filter((line) => !/^\[Portal\s+/i.test(line.trim()))
                  .join("\n")
                  .trim();
                return cleanNotes ? (
                  <div className="alert alert-info mb-0" style={{ whiteSpace: "pre-wrap" }}>{cleanNotes}</div>
                ) : (
                  <p className="text-muted mb-0">No notes available.</p>
                );
              })()}
            </div>
          </div>
        </div>

          <Card
            title="Counsellor Activities"
            tools={
              superadmin && lead.assigned_counsellor ? (
                <Link href={reverse("admin_add_lead_activity", lead.id)} className="btn btn-success btn-sm">Add Activity</Link>
              ) : superadmin ? (
                <span className="text-muted small">Assign a counsellor to add activities</span>
              ) : null
            }
          >
            {activities.length === 0 ? (
              <Empty text="No activities recorded for this lead yet." />
            ) : (
              <div className="table-responsive">
                <table className="table table-striped table-sm mb-0">
                  <thead>
                    <tr>
                      <th>Logged</th>
                      <th>Updated</th>
                      <th>Type</th>
                      <th>Subject</th>
                      <th>Description</th>
                      <th>Outcome</th>
                      <th>Status</th>
                      <th>Counsellor</th>
                      <th>Logged by admin</th>
                      {superadmin ? <th>Actions</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((activity) => {
                      const loggerName = presentedString(activity, "admin_logger_name");
                      return (
                        <tr key={activity.id}>
                          <td className="text-nowrap">
                            {!activity.is_completed && activity.scheduled_date
                              ? `Scheduled: ${formatStamp(activity.scheduled_date)}`
                              : formatStamp(activity.completed_date)}
                          </td>
                          <td className="text-nowrap">{activity.edited_at ? formatStamp(activity.edited_at) : "—"}</td>
                          <td><span className="badge badge-primary">{presentedString(activity, "get_activity_type_display")}</span></td>
                          <td>{activity.subject || "—"}</td>
                          <td>{truncateChars(activity.description, 80)}</td>
                          <td>{activity.outcome ? <span className="badge badge-success">{activity.outcome}</span> : <span className="text-muted">—</span>}</td>
                          <td>{activity.is_completed ? <span className="badge badge-success">Done</span> : <span className="badge badge-warning">Pending</span>}</td>
                          <td>{fullName(activity.counsellor.admin)}</td>
                          <td>{loggerName || "—"}</td>
                          {superadmin ? (
                            <td className="text-nowrap">
                              <Link href={reverse("admin_edit_lead_activity", lead.id, activity.id)} className="btn btn-info btn-sm mr-1">Edit</Link>
                              <PostButton
                                action={deleteLeadActivity.bind(null, lead.id, activity.id)}
                                className="btn btn-danger btn-sm"
                                confirm="Delete this activity?"
                              >
                                Delete
                              </PostButton>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          <PortalTimeline lead={lead} />

          <div className="crm-card">
            <div className="crm-card-header">
              <h3 className="crm-card-title">
                <i className="fas fa-comments crm-card-title-icon" style={{ color: "#0B7200" }} /> Coordinate with Counsellor
              </h3>
              {coordinationThread.length > 0 ? (
                <span className="badge badge-light border" style={{ fontSize: "0.75rem" }}>
                  {coordinationThread.length}
                </span>
              ) : null}
            </div>
            <div className="crm-card-body">
              {coordinationThread.length > 0 ? (
                <div className="mb-3 d-flex flex-column" style={{ gap: "0.55rem", maxHeight: "260px", overflowY: "auto" }}>
                  {coordinationThread.map((msg) => {
                    const isAdmin = msg.sender === "admin";
                    return (
                      <div
                        key={msg.id}
                        className="p-2 rounded border"
                        style={{
                          background: isAdmin ? "#f0fdf4" : "#f8fafc",
                          borderColor: isAdmin ? "#bbf7d0" : "#e2e8f0",
                          borderLeft: `3px solid ${isAdmin ? "#0B7200" : "#18204A"}`,
                        }}
                      >
                        <div className="d-flex justify-content-between align-items-center mb-1" style={{ gap: "0.5rem" }}>
                          <span className="small font-weight-bold" style={{ color: isAdmin ? "#0B7200" : "#18204A" }}>
                            {isAdmin ? `${msg.senderName} (Admin)` : msg.senderName}
                            {!isAdmin && msg.topic ? <span className="badge badge-light border ml-2">{msg.topic}</span> : null}
                          </span>
                          <span className="text-muted" style={{ fontSize: "0.72rem" }}>
                            {formatStamp(msg.createdAt)}
                          </span>
                        </div>
                        <div style={{ fontSize: "0.86rem", color: "#0f172a", whiteSpace: "pre-wrap" }}>{msg.body}</div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-muted small mb-3">No coordination messages for this lead yet.</p>
              )}
              {lead.assigned_counsellor ? (
                <form action={replyToCounsellor.bind(null, lead.id)}>
                  <div className="form-group mb-2">
                    <label htmlFor="admin-coord-reply" className="small font-weight-bold">Reply to {fullName(lead.assigned_counsellor.admin)}</label>
                    <input
                      id="admin-coord-reply"
                      name="message"
                      className="form-control form-control-sm"
                      required
                      maxLength={2000}
                      placeholder="Write a reply to the assigned counsellor…"
                    />
                  </div>
                  <button type="submit" className="btn btn-sm text-white" style={{ background: "#0B7200", borderColor: "#0B7200" }}>
                    <i className="fas fa-paper-plane mr-1" /> Send Reply
                  </button>
                </form>
              ) : (
                <p className="text-muted small mb-0">Assign a counsellor to send a coordination reply.</p>
              )}
            </div>
          </div>

          <CollapsibleCard title="Status history" icon="fas fa-clock-rotate-left" count={history.length}>
            {history.length === 0 ? (
              <Empty text="No status changes recorded yet. After you update this lead’s status, previous and new values will appear here with the date and time of each change." />
            ) : (
              <div className="table-responsive">
                <table className="table table-sm table-striped mb-0">
                  <thead>
                    <tr>
                      <th>Date & time</th>
                      <th>Previous status</th>
                      <th />
                      <th>New status</th>
                      <th>Changed by</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((row, index) => (
                      <tr key={`${row.activity.id}-${index}`}>
                        <td className="text-nowrap">{formatStamp(row.changed_at)}</td>
                        <td>{row.from_code ? <StatusBadge code={row.from_code} /> : <span className="text-muted">{row.from_label}</span>}</td>
                        <td className="text-center text-muted">→</td>
                        <td>{row.to_code ? <StatusBadge code={row.to_code} /> : <span className="badge badge-secondary">{row.to_label}</span>}</td>
                        <td>{row.changed_by || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CollapsibleCard>

          {shownBusiness ? (
            <Card title="Business Information">
              <div className="row">
                <div className="col-md-6">
                  <table className="table table-borderless">
                    <tbody>
                      <tr><td><strong>Business ID:</strong></td><td>{shownBusiness.business_id}</td></tr>
                      <tr><td><strong>Title:</strong></td><td>{shownBusiness.title}</td></tr>
                      <tr><td><strong>Value:</strong></td><td>${String(shownBusiness.value)}</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="col-md-6">
                  <table className="table table-borderless">
                    <tbody>
                      <tr><td><strong>Status:</strong></td><td>{businessBadge(shownBusiness.status)}</td></tr>
                      <tr><td><strong>Start Date:</strong></td><td>{formatDay(shownBusiness.start_date)}</td></tr>
                      <tr><td><strong>End Date:</strong></td><td>{shownBusiness.end_date ? formatDay(shownBusiness.end_date) : <span className="text-muted">Ongoing</span>}</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </Card>
          ) : null}
    </div>
  );
}
