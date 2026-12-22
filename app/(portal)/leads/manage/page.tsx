import Link from "next/link";
import { Card, Empty, PageHeader, Pager, PriorityBadge, StatusBadge } from "@/components/ui";
import { LeadTagPills } from "@/components/lead-tags";
import { reverse } from "@/http/urls";
import { paginate } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { extractManageLeadFilters, leadListInclude, manageLeadsWhere, UNASSIGNED } from "@/modules/leads/lead.queries";
import { listAllTags, tagsForLeads } from "@/modules/leads/tags.service";
import { ensureRecentPortalSync } from "@/modules/integrations/portal-backfill.service";
import { fullName, presentAll, presentCounsellor, presentLead } from "@/modules/presenters";
import { activeLeadStatusChoices, allLeadStatusChoices, LEAD_PRIORITIES } from "@/modules/reference/reference.service";
import { requireAdmin } from "@/server/actor";
import { adminCan } from "@/server/auth";
import { readSearch, type SearchParams } from "@/server/request";
import { DELETE_ALL_CONFIRM_PHRASE } from "../format";
import { ConfirmButton, SelectAll } from "./controls";
import { assignRowLead, assignSelectedLeads, bulkDeleteLeads, bulkTagSelectedLeads, deleteAllLeads, deleteLead, openBulkTransfer } from "../mutations";

export const metadata = { title: "Manage Leads" };

function rowNumber(total: number, startIndex: number, index0: number): number {
  if (![total, startIndex, index0].every(Number.isFinite)) return 1;
  return Math.max(total - startIndex - index0 + 1, 1);
}

export default async function ManageLeadsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAdmin();
  await ensureRecentPortalSync();
  const search = await readSearch(searchParams);
  const filters = extractManageLeadFilters(search);
  const where = await manageLeadsWhere(search);
  const canAddLead = adminCan(user.admin_profile, "add_lead");
  const canUploadLead = adminCan(user.admin_profile, "upload_lead");
  const canDelete = adminCan(user.admin_profile, "delete");

  const [leads, totalInSystem, unassignedCount, statusRows, counsellors, sources, associates, allTags, statusChoices, allStatuses] = await Promise.all([
    paginate(
      search.page,
      50,
      () => prisma.lead.count({ where }),
      (skip, take) => prisma.lead.findMany({ where, include: leadListInclude, orderBy: { id: "desc" }, skip, take }),
    ),
    prisma.lead.count(),
    prisma.lead.count({ where: { assigned_counsellor_id: null } }),
    prisma.lead.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.counsellor.findMany({ where: { is_active: true }, include: { admin: true }, orderBy: { admin: { first_name: "asc" } } }),
    prisma.leadSource.findMany({ where: { is_active: true }, orderBy: { name: "asc" } }),
    prisma.admissionAssociate.findMany({ orderBy: { name: "asc" } }),
    listAllTags(),
    activeLeadStatusChoices(),
    allLeadStatusChoices(),
  ]);
  const tagsByLead = await tagsForLeads(leads.map((lead) => lead.id));
  presentAll(leads, (lead) => presentLead(lead));
  const counsellorRows = presentAll(counsellors, (counsellor) => presentCounsellor(counsellor));

  let selectedCounsellorName = "";
  if (filters.counsellor === UNASSIGNED) selectedCounsellorName = "Not assigned";
  else if (filters.counsellor && /^\d+$/.test(filters.counsellor)) {
    const counsellor = await prisma.counsellor.findUnique({ where: { id: Number(filters.counsellor) }, include: { admin: true } });
    if (counsellor) selectedCounsellorName = `${counsellor.admin.first_name} ${counsellor.admin.last_name}`;
  }
  let selectedSourceName = "";
  if (filters.source && /^\d+$/.test(filters.source)) {
    selectedSourceName = (await prisma.leadSource.findUnique({ where: { id: Number(filters.source) } }))?.name ?? "";
  }

  const statusDisplay = filters.status ? (new Map(allStatuses).get(filters.status) ?? filters.status) : "";
  const priorityDisplay = filters.priority ? (new Map(LEAD_PRIORITIES).get(filters.priority) ?? filters.priority) : "";
  const filtersActive = Object.keys(filters).length > 0;
  const filteredCount = leads.paginator.count;
  const returnQs = new URLSearchParams();
  for (const [k, v] of Object.entries(filters)) if (v) returnQs.set(k, v);
  if (search.page) returnQs.set("page", search.page);
  const currentManageUrl = `${reverse("manage_leads")}${returnQs.toString() ? `?${returnQs.toString()}` : ""}`;

  const statusCounts = Object.fromEntries(statusRows.map((r) => [r.status, r._count._all]));
  const stageHref = (statusCode: string) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) {
      if (v && k !== "status") qs.set(k, v);
    }
    if (filters.status !== statusCode) qs.set("status", statusCode);
    const str = qs.toString();
    return `${reverse("manage_leads")}${str ? `?${str}` : ""}`;
  };
  const pipelineStages = [
    { id: "NEW", name: "New Inquiries", count: statusCounts.NEW ?? 0, badge: "Fresh", cls: "crm-stage-new" },
    { id: "CONTACTED", name: "Contacted", count: statusCounts.CONTACTED ?? 0, badge: "Outreach", cls: "crm-stage-contacted" },
    { id: "QUALIFIED", name: "Qualified", count: statusCounts.QUALIFIED ?? 0, badge: "In Review", cls: "crm-stage-qualified" },
    { id: "CLOSED_WON", name: "Admitted", count: statusCounts.CLOSED_WON ?? 0, badge: "Enrolled", cls: "crm-stage-won" },
    { id: "CLOSED_LOST", name: "Closed Lost", count: statusCounts.CLOSED_LOST ?? 0, badge: "Archived", cls: "crm-stage-lost" },
  ];

  return (
    <>
      <PageHeader
        title="Manage Leads"
        subtitle="Search, filter, assign, and manage aspirants across all counselling stages"
      />
      <section className="content">
        <div className="container-fluid">
          {/* Top Metric Cards */}
          <div className="admin-stat-grid">
            <div className="admin-stat-card">
              <div className="admin-stat-info">
                <div className="admin-stat-label">Total in CRM</div>
                <div className="admin-stat-num">{totalInSystem.toLocaleString()}</div>
                <p className="admin-stat-meta">Total applicant pool</p>
              </div>
              <div className="admin-stat-icon" style={{ background: "#eff6ff", color: "#3157E8" }}>
                <i className="fas fa-users" />
              </div>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-info">
                <div className="admin-stat-label">Filtered View</div>
                <div className="admin-stat-num">{filteredCount.toLocaleString()}</div>
                <p className="admin-stat-meta">
                  {filtersActive ? "Matching current filter" : "All records in current view"}
                </p>
              </div>
              <div className="admin-stat-icon" style={{ background: "#eef2ff", color: "#4f46e5" }}>
                <i className="fas fa-filter" />
              </div>
            </div>

            <div className="admin-stat-card">
              <div className="admin-stat-info">
                <div className="admin-stat-label">Unassigned Leads</div>
                <div className="admin-stat-num">{unassignedCount.toLocaleString()}</div>
                <p className="admin-stat-meta">
                  {unassignedCount > 0 ? "Awaiting counsellor assignment" : "All leads assigned"}
                </p>
              </div>
              <div
                className="admin-stat-icon"
                style={{
                  background: unassignedCount > 0 ? "#fffbeb" : "#ecfdf5",
                  color: unassignedCount > 0 ? "#d97706" : "#059669",
                }}
              >
                <i className="fas fa-user-clock" />
              </div>
            </div>
          </div>

          {/* Admissions Conversion Pipeline */}
          <section className="crm-pipeline-card" aria-label="Admissions Conversion Pipeline">
            <div className="crm-pipeline-header">
              <div className="crm-pipeline-title-group">
                <h2>Admissions Conversion Pipeline</h2>
                <p>Click any stage to filter leads from initial enquiry to final admission</p>
              </div>
              {filters.status ? (
                <a
                  href={stageHref(filters.status)}
                  className="btn btn-sm btn-outline-secondary"
                  style={{ borderRadius: "8px", fontWeight: 600 }}
                >
                  Show All Stages
                </a>
              ) : null}
            </div>
            <div className="crm-pipeline-steps">
              {pipelineStages.map((st) => {
                const pct = totalInSystem > 0 ? ((st.count / totalInSystem) * 100).toFixed(0) : "0";
                const active = filters.status === st.id;
                return (
                  <a
                    href={stageHref(st.id)}
                    key={st.id}
                    className={`crm-pipeline-step ${st.cls}`}
                    style={active ? { outline: "2px solid #0B7200", outlineOffset: "2px" } : undefined}
                  >
                    <div className="crm-pipeline-step-top">
                      <span className="crm-pipeline-badge">{st.badge}</span>
                      <span style={{ fontSize: "0.78rem", fontWeight: 700, color: "#64748b" }}>{pct}%</span>
                    </div>
                    <div className="crm-pipeline-step-count">{st.count}</div>
                    <div className="crm-pipeline-step-name">{st.name}</div>
                    <div className="crm-pipeline-bar-bg">
                      <div
                        className="crm-pipeline-bar-fill"
                        style={{ width: `${Math.max(Number(pct), st.count > 0 ? 8 : 0)}%` }}
                      />
                    </div>
                  </a>
                );
              })}
            </div>
          </section>

          <Card
            title="Leads Directory"
            tools={
              <div className="d-flex align-items-center flex-wrap" style={{ gap: "0.5rem" }}>
                {canAddLead ? (
                  <Link href={reverse("add_lead")} className="btn btn-primary btn-sm font-weight-bold">
                    <i className="fas fa-user-plus mr-1" /> Add Lead
                  </Link>
                ) : null}
                {canUploadLead ? (
                  <Link href={reverse("import_leads")} className="btn btn-outline-secondary btn-sm font-weight-500">
                    <i className="fas fa-file-arrow-up mr-1" /> Import CSV
                  </Link>
                ) : null}
                <Link href={reverse("assign_leads_to_counsellors")} className="btn btn-outline-warning btn-sm font-weight-500">
                  <i className="fas fa-share-nodes mr-1" /> Assign Leads
                </Link>
                {canDelete && totalInSystem > 0 ? (
                  <button type="button" className="btn btn-outline-danger btn-sm" data-toggle="modal" data-target="#deleteAllLeadsModal">
                    <i className="fas fa-trash-alt mr-1" /> Delete all
                  </button>
                ) : null}
              </div>
            }
          >
            <form method="get" action={reverse("manage_leads")} className="mb-3">
              <div className="row">
                <div className="col-md-3">
                  <div className="form-group">
                    <label htmlFor="search">Search</label>
                    <input
                      type="text"
                      className="form-control"
                      id="search"
                      name="search"
                      placeholder="Name (first, last, or full), phone, email, school…"
                      defaultValue={filters.search ?? ""}
                    />
                    <small className="form-text text-muted">Searches the full lead list. Press Enter or click Filter.</small>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="status">Status</label>
                    <select className="form-control" id="status" name="status" defaultValue={filters.status ?? ""}>
                      <option value="">All Statuses</option>
                      {statusChoices.map(([code, name]) => (
                        <option key={code} value={code}>{name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="priority">Priority</label>
                    <select className="form-control" id="priority" name="priority" defaultValue={filters.priority ?? ""}>
                      <option value="">All Priorities</option>
                      {LEAD_PRIORITIES.map(([code, name]) => (
                        <option key={code} value={code}>{name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="counsellor">Counsellor</label>
                    <select className="form-control" id="counsellor" name="counsellor" defaultValue={filters.counsellor ?? ""}>
                      <option value="">All Counsellors</option>
                      <option value={UNASSIGNED}>Not assigned</option>
                      {counsellorRows.map((counsellor) => (
                        <option key={counsellor.id} value={String(counsellor.id)}>{fullName(counsellor.admin)}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="source">Source</label>
                    <select className="form-control" id="source" name="source" defaultValue={filters.source ?? ""}>
                      <option value="">All Sources</option>
                      {sources.map((source) => (
                        <option key={source.id} value={String(source.id)}>{source.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="applied_via">Applied Via</label>
                    <select className="form-control" id="applied_via" name="applied_via" defaultValue={filters.applied_via ?? ""}>
                      <option value="">All</option>
                      <option value="DIRECT">Direct</option>
                      <option value="ASSOCIATE">Associate</option>
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="associate">Associate</label>
                    <select className="form-control" id="associate" name="associate" defaultValue={filters.associate ?? ""}>
                      <option value="">All Associates</option>
                      {associates.map((a) => (
                        <option key={a.id} value={String(a.id)}>{a.name} ({a.associate_code})</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-2">
                  <div className="form-group">
                    <label htmlFor="tag">Tag</label>
                    <select className="form-control" id="tag" name="tag" defaultValue={filters.tag ?? ""}>
                      <option value="">All Tags</option>
                      {allTags.map((t) => (
                        <option key={t.id} value={String(t.id)}>{t.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="col-md-1">
                  <div className="form-group">
                    <label>&nbsp;</label>
                    <button type="submit" className="btn btn-primary btn-block">Filter</button>
                  </div>
                </div>
              </div>
              {filtersActive ? (
                <div className="mb-2">
                  <a href={reverse("manage_leads")} className="btn btn-sm btn-secondary">Clear Filters</a>
                  <span className="ml-2">
                    {filters.search ? <span className="badge badge-info mr-1">Search: {filters.search}</span> : null}
                    {filters.status ? <span className="badge badge-info mr-1">Status: {statusDisplay}</span> : null}
                    {filters.priority ? <span className="badge badge-info mr-1">Priority: {priorityDisplay}</span> : null}
                    {filters.counsellor ? <span className="badge badge-info mr-1">Counsellor: {selectedCounsellorName}</span> : null}
                    {filters.source ? <span className="badge badge-info mr-1">Source: {selectedSourceName}</span> : null}
                    {filters.applied_via ? <span className="badge badge-info mr-1">Applied Via: {filters.applied_via}</span> : null}
                    {filters.associate ? <span className="badge badge-info mr-1">Associate: {associates.find((a) => String(a.id) === filters.associate)?.name ?? filters.associate}</span> : null}
                    {filters.tag ? <span className="badge badge-info mr-1">Tag: {allTags.find((t) => String(t.id) === filters.tag)?.name ?? filters.tag}</span> : null}
                  </span>
                </div>
              ) : null}
            </form>

            {filtersActive ? (
              <div className="d-flex align-items-center justify-content-between flex-wrap border rounded px-3 py-2 mb-3">
                <div>
                  <strong>{filteredCount}</strong> lead{filteredCount === 1 ? "" : "s"} match{filteredCount === 1 ? "es" : ""} your filters
                  {totalInSystem !== filteredCount ? <span className="text-muted ml-1">(of {totalInSystem} total in CRM)</span> : null}
                </div>
                <form action={openBulkTransfer} className="mt-2 mt-md-0">
                  <input type="hidden" name="transfer_scope" value="filtered" />
                  <input type="hidden" name="search" value={filters.search ?? ""} />
                  <input type="hidden" name="status" value={filters.status ?? ""} />
                  <input type="hidden" name="priority" value={filters.priority ?? ""} />
                  <input type="hidden" name="counsellor" value={filters.counsellor ?? ""} />
                  <input type="hidden" name="source" value={filters.source ?? ""} />
                  <input type="hidden" name="applied_via" value={filters.applied_via ?? ""} />
                  <input type="hidden" name="associate" value={filters.associate ?? ""} />
                  <ConfirmButton className="btn btn-sm btn-warning" confirm={`Transfer all ${filteredCount} lead(s) matching your current filters?`}>
                    Transfer all {filteredCount} matching
                  </ConfirmButton>
                </form>
              </div>
            ) : null}

            <Pager page={leads} path={reverse("manage_leads")} query={filters} />

            <form action={bulkDeleteLeads} className="mt-3">
              <input type="hidden" name="transfer_scope" value="selected" />
              <input type="hidden" name="return_to" value={currentManageUrl} />
              <div className="table-responsive">
                <table className="table table-bordered table-striped crm-leads-table">
                  <thead>
                    <tr>
                      <th style={{ width: "28px" }}><SelectAll /></th>
                      <th style={{ width: "42px" }}>#</th>
                      <th>Lead</th>
                      <th>Course &amp; School</th>
                      <th>Source &amp; Via</th>
                      <th>Status &amp; Priority</th>
                      <th>Counsellor</th>
                      <th style={{ width: "92px" }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leads.length === 0 ? (
                      <tr>
                        <td colSpan={8}><Empty text="No leads found." /></td>
                      </tr>
                    ) : (
                      leads.map((lead, index) => (
                        <tr key={lead.id}>
                          <td>
                            <input type="checkbox" className="lead-checkbox" name="lead_ids" value={lead.id} />
                          </td>
                          <td>{rowNumber(filteredCount, leads.start_index, index)}</td>
                          <td>
                            <div className="font-weight-semibold">{lead.first_name} {lead.last_name}</div>
                            <div className="small mt-1">
                              {lead.phone ? <a href={`tel:${lead.phone}`}>{lead.phone}</a> : <span className="text-muted">Not provided</span>}
                            </div>
                            <LeadTagPills tags={tagsByLead.get(lead.id) ?? []} small />
                          </td>
                          <td>
                            <div>{lead.course_interested || "-"}</div>
                            <div className="small text-muted mt-1">{lead.school_name || "-"}</div>
                          </td>
                          <td>
                            <div>{lead.source?.name || "—"}</div>
                            <div className="mt-1">
                              {lead.admission_associate ? (
                                <span className="badge badge-info" title={lead.admission_associate.associate_code}>
                                  {lead.admission_associate.name}
                                </span>
                              ) : lead.applied_via === "ASSOCIATE" ? (
                                <span className="badge badge-info">Associate</span>
                              ) : (
                                <span className="badge badge-light border">Direct</span>
                              )}
                              {lead.payment_status ? (
                                <span className={`badge ml-1 badge-${lead.payment_status === "PAID" ? "success" : "warning"}`}>
                                  {lead.payment_status}
                                </span>
                              ) : null}
                            </div>
                          </td>
                          <td>
                            <div><StatusBadge code={lead.status} /></div>
                            <div className="mt-1"><PriorityBadge code={lead.priority} /></div>
                          </td>
                          <td>
                            {lead.assigned_counsellor ? (
                              fullName(lead.assigned_counsellor.admin)
                            ) : (
                              <div className="d-flex align-items-center" style={{ gap: "0.35rem", minWidth: "185px" }}>
                                <select
                                  name={`row_counsellor_${lead.id}`}
                                  aria-label={`Assign counsellor to ${lead.first_name} ${lead.last_name}`}
                                  className="form-control form-control-sm"
                                  defaultValue=""
                                >
                                  <option value="">Not assigned…</option>
                                  {counsellorRows.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {fullName(c.admin)}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="submit"
                                  formAction={assignRowLead.bind(null, lead.id)}
                                  className="btn btn-sm btn-success text-nowrap"
                                  title="Assign Counsellor"
                                >
                                  Assign
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="text-nowrap">
                            <div className="table-actions-group">
                              <a href={reverse("admin_view_lead", lead.id)} className="btn-table-action btn-outline-primary" title="View Lead Profile">
                                <i className="fas fa-eye" /> View
                              </a>
                              <a href={reverse("edit_lead", lead.id)} className="btn-table-action btn-outline-secondary" title="Edit Lead">
                                <i className="fas fa-pen" /> Edit
                              </a>
                              <a href={reverse("transfer_lead", lead.id)} className="btn-table-action btn-outline-warning" title="Transfer Lead">
                                <i className="fas fa-share" /> Transfer
                              </a>
                              {canDelete ? (
                                <ConfirmButton
                                  formAction={deleteLead.bind(null, lead.id)}
                                  className="btn btn-table-action btn-outline-danger"
                                  confirm="Are you sure you want to delete this lead?"
                                  title="Delete Lead"
                                >
                                  <i className="fas fa-trash" /> Delete
                                </ConfirmButton>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="d-flex flex-wrap align-items-center mt-3" style={{ gap: "0.5rem" }}>
                <div className="d-flex flex-wrap align-items-center" style={{ gap: "0.4rem" }}>
                  <select
                    name="assign_counsellor_id"
                    aria-label="Assign selected leads to counsellor"
                    className="form-control form-control-sm"
                    style={{ width: "auto", minWidth: "220px" }}
                    defaultValue=""
                  >
                    <option value="">— Select Counsellor to Assign —</option>
                    {counsellors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {fullName(c.admin)} ({c.employee_id})
                      </option>
                    ))}
                    <option value="unassign">Unassign selected</option>
                  </select>
                  <ConfirmButton
                    formAction={assignSelectedLeads}
                    className="btn btn-success btn-sm"
                    confirm="Assign the selected leads to the chosen counsellor?"
                  >
                    <i className="fas fa-user-check mr-1" /> Assign Selected
                  </ConfirmButton>
                </div>
                <div className="d-flex flex-wrap align-items-center" style={{ gap: "0.4rem" }}>
                  <select
                    name="bulk_tag_id"
                    aria-label="Tag selected leads"
                    className="form-control form-control-sm"
                    style={{ width: "auto", minWidth: "150px" }}
                    defaultValue=""
                  >
                    <option value="">— Existing tag —</option>
                    {allTags.map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    name="bulk_tag_name"
                    placeholder="Or new tag…"
                    className="form-control form-control-sm"
                    style={{ width: "130px" }}
                    maxLength={60}
                  />
                  <button type="submit" formAction={bulkTagSelectedLeads} className="btn btn-info btn-sm">
                    <i className="fas fa-tag mr-1" /> Tag Selected
                  </button>
                </div>
                <ConfirmButton formAction={openBulkTransfer} className="btn btn-warning btn-sm">
                  Transfer Selected
                </ConfirmButton>
                {canDelete ? (
                  <ConfirmButton className="btn btn-danger btn-sm" confirm="Are you sure you want to delete the selected leads?">
                    Delete Selected
                  </ConfirmButton>
                ) : null}
              </div>
            </form>
            <div className="mt-3">
              <Pager page={leads} path={reverse("manage_leads")} query={filters} />
            </div>
          </Card>
        </div>
      </section>
      {canDelete && totalInSystem > 0 ? (
        <div className="modal fade" id="deleteAllLeadsModal" tabIndex={-1} role="dialog" aria-hidden="true">
          <div className="modal-dialog modal-dialog-centered" role="document">
            <div className="modal-content border-danger">
              <div className="modal-header bg-danger text-white">
                <h5 className="modal-title">Delete all leads</h5>
                <button type="button" className="close text-white" data-dismiss="modal" aria-label="Close">
                  <span aria-hidden="true">&times;</span>
                </button>
              </div>
              <form action={deleteAllLeads}>
                <div className="modal-body">
                  <p className="font-weight-bold">This will permanently delete all {totalInSystem} lead(s) in the database.</p>
                  <p className="text-muted small">This is not limited to the current page or filters.</p>
                  <p>
                    Type <code>{DELETE_ALL_CONFIRM_PHRASE}</code> to confirm.
                  </p>
                  <div className="form-group">
                    <label htmlFor="confirm_text">Confirmation</label>
                    <input type="text" className="form-control" id="confirm_text" name="confirm_text" autoComplete="off" placeholder={DELETE_ALL_CONFIRM_PHRASE} required />
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-secondary" data-dismiss="modal">Cancel</button>
                  <button type="submit" className="btn btn-danger">Delete every lead</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
