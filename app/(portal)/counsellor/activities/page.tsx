import Link from "next/link";
import { field } from "@/http/params";
import { reverse, withQuery } from "@/http/urls";
import { paginate, type Page } from "@/lib/pagination";
import { likePattern, prisma, type Prisma } from "@/lib/prisma";
import { formatDjango, localDayBounds, parseIsoDate } from "@/lib/time";
import { ADMISSION_ACTIVITY_TYPES, presentActivity, presentAll, presentStudentActivity } from "@/modules/presenters";
import { activityTypeChoices, nextActionChoices } from "@/modules/reference/reference.service";
import { readSearch, type SearchParams } from "@/server/request";
import { Card, Empty, Pager } from "@/components/ui";
import { PostButton } from "@/components/client-form";
import { shown } from "../../_lib/access";
import { counsellorContext } from "../_lib/owned";
import { deleteLeadActivity } from "../_lib/lead-actions";

export const metadata = { title: "Follow-ups" };

async function activityWhere(counsellorId: number, q: Record<string, string>): Promise<Prisma.LeadActivityWhereInput> {
  const and: Prisma.LeadActivityWhereInput[] = [{ counsellor_id: counsellorId }];
  const search = field(q, "search").trim();
  if (search) {
    const pattern = likePattern(search);
    const rows = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT la.id
      FROM lead_activities la
      INNER JOIN leads l ON l.id = la.lead_id
      WHERE la.counsellor_id = ${counsellorId}
        AND (
          la.subject COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR la.outcome COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR la.description COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.first_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.last_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR CONCAT(l.first_name, _utf8mb4 ' ', l.last_name) COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.lead_id COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.email COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.phone COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR l.school_name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        )
    `;
    and.push({ id: { in: rows.map((r) => Number(r.id)) } });
  }
  const type = field(q, "activity_type");
  if (type) and.push({ activity_type: type });
  const completed = field(q, "completed").toLowerCase();
  if (completed === "yes" || completed === "true" || completed === "1") and.push({ is_completed: true });
  else if (completed === "no" || completed === "false" || completed === "0") and.push({ is_completed: false });
  const next = field(q, "next_action");
  if (next) and.push({ next_action: next });
  const from = parseIsoDate(field(q, "date_from"));
  if (from) {
    const start = localDayBounds(from).start;
    and.push({
      OR: [
        { is_completed: false, scheduled_date: { gte: start } },
        { completed_date: { gte: start } },
      ],
    });
  }
  const to = parseIsoDate(field(q, "date_to"));
  if (to) {
    const end = localDayBounds(to).end;
    and.push({
      OR: [
        { is_completed: false, scheduled_date: { lt: end } },
        { completed_date: { lt: end } },
      ],
    });
  }
  return { AND: and };
}

async function studentActivityWhere(counsellorId: number, q: Record<string, string>): Promise<Prisma.AdmittedStudentActivityWhereInput> {
  const and: Prisma.AdmittedStudentActivityWhereInput[] = [{ counsellor_id: counsellorId }];
  const search = field(q, "s_search").trim();
  if (search) {
    const pattern = likePattern(search);
    const rows = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT sa.id
      FROM admitted_student_activities sa
      INNER JOIN admitted_students st ON st.id = sa.student_id
      WHERE sa.counsellor_id = ${counsellorId}
        AND (
          sa.subject COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR sa.description COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR st.name COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR st.phone COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
          OR st.course COLLATE utf8mb4_unicode_ci LIKE (${pattern} COLLATE utf8mb4_unicode_ci)
        )
    `;
    and.push({ id: { in: rows.map((r) => Number(r.id)) } });
  }
  const type = field(q, "s_activity_type");
  if (type) and.push({ activity_type: type });
  const completed = field(q, "s_completed").toLowerCase();
  if (completed === "yes" || completed === "true" || completed === "1") and.push({ is_completed: true });
  else if (completed === "no" || completed === "false" || completed === "0") and.push({ is_completed: false });
  const from = parseIsoDate(field(q, "s_date_from"));
  if (from) and.push({ completed_date: { gte: localDayBounds(from).start } });
  const to = parseIsoDate(field(q, "s_date_to"));
  if (to) and.push({ completed_date: { lt: localDayBounds(to).end } });
  return { AND: and };
}

function Spager<T>({ page, path, query }: { page: Page<T>; path: string; query: Record<string, string> }) {
  if (!page.has_other_pages) return null;
  const href = (n: number) => withQuery(path, { ...query, spage: n });
  return (
    <nav aria-label="Student pagination">
      <ul className="pagination pagination-sm m-0">
        <li className={`page-item${page.has_previous ? "" : " disabled"}`}>
          {page.has_previous ? <a className="page-link" href={href(page.previous_page_number)}>Previous</a> : <span className="page-link">Previous</span>}
        </li>
        <li className="page-item active"><span className="page-link">{page.number}</span></li>
        <li className={`page-item${page.has_next ? "" : " disabled"}`}>
          {page.has_next ? <a className="page-link" href={href(page.next_page_number)}>Next</a> : <span className="page-link">Next</span>}
        </li>
      </ul>
    </nav>
  );
}

export default async function MyActivitiesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const query = await readSearch(searchParams);
  const { counsellor } = await counsellorContext();
  const canAdmission = counsellor.can_handle_admission_followup;
  let activeTab = field(query, "tab") || "leads";
  if (!canAdmission || (activeTab !== "leads" && activeTab !== "students")) activeTab = "leads";
  const leadWhere = await activityWhere(counsellor.id, query);
  const [leadActivities, pendingCount, completedCount, types, rawNextChoices] = await Promise.all([
    paginate(
      query.page,
      25,
      () => prisma.leadActivity.count({ where: leadWhere }),
      (skip, take) =>
        prisma.leadActivity.findMany({
          where: leadWhere,
          include: { lead: { include: { source: true } } },
          orderBy: [{ is_completed: "asc" }, { scheduled_date: "desc" }, { completed_date: "desc" }],
          skip,
          take,
        }),
    ),
    prisma.leadActivity.count({ where: { counsellor_id: counsellor.id, is_completed: false } }),
    prisma.leadActivity.count({ where: { counsellor_id: counsellor.id, is_completed: true } }),
    activityTypeChoices(),
    nextActionChoices(),
  ]);
  presentAll(leadActivities, (activity) => presentActivity(activity));

  let studentActivities = null;
  if (canAdmission) {
    const sWhere = await studentActivityWhere(counsellor.id, query);
    studentActivities = await paginate(
      query.spage,
      25,
      () => prisma.admittedStudentActivity.count({ where: sWhere }),
      (skip, take) =>
        prisma.admittedStudentActivity.findMany({
          where: sWhere,
          include: { student: true },
          orderBy: [{ completed_date: "desc" }, { created_at: "desc" }],
          skip,
          take,
        }),
    );
    presentAll(studentActivities, (activity) => presentStudentActivity(activity));
  }

  const shared: Record<string, string> = {};
  for (const key of ["search", "activity_type", "completed", "next_action", "date_from", "date_to", "s_search", "s_activity_type", "s_completed", "s_date_from", "s_date_to"]) {
    if (query[key]) shared[key] = query[key];
  }
  const leadQuery = canAdmission ? { ...shared, tab: "leads" } : shared;
  const studentQuery = { ...shared, tab: "students" };
  const nextChoices = [["", "All next actions"], ...rawNextChoices.filter(([code]) => code)] as Array<[string, string]>;

  return (
    <div className="crm-lead-page">
      <header className="crm-lead-header">
        <div className="crm-lead-header-top">
          <div>
            <div className="crm-lead-id">Counsellor Workspace</div>
            <h1>Follow-ups &amp; Activities</h1>
            <div className="crm-lead-header-meta">
              <span className="badge badge-warning">Pending: {pendingCount}</span>
              <span className="badge badge-success">Completed: {completedCount}</span>
              <span className="badge badge-light" style={{ background: "rgba(255,255,255,0.12)", color: "#e2e8f0" }}>
                Total: {pendingCount + completedCount}
              </span>
            </div>
          </div>
          <div className="crm-lead-actions">
            <Link href={reverse("pending_tasks")} className="btn btn-sm btn-light">
              <i className="fas fa-clipboard-list mr-1" /> My Tasks
            </Link>
            <Link href={reverse("counsellor_call_queue")} className="btn btn-sm btn-light">
              <i className="fas fa-headset mr-1" /> Call Queue
            </Link>
          </div>
        </div>
      </header>

      <section className="content px-0">
        <div className="container-fluid px-0">
          {canAdmission ? (
            <ul className="nav nav-tabs mb-3">
              <li className="nav-item"><Link className={`nav-link${activeTab === "leads" ? " active" : ""}`} href={withQuery(reverse("my_activities"), leadQuery)}>Leads</Link></li>
              <li className="nav-item"><Link className={`nav-link${activeTab === "students" ? " active" : ""}`} href={withQuery(reverse("my_activities"), studentQuery)}>Students</Link></li>
            </ul>
          ) : null}
          {activeTab === "leads" ? (
            <Card title="Lead follow-ups & activity log">
              <form method="get" action={reverse("my_activities")} className="mb-3 p-3 rounded" style={{ background: "#f8fafc", border: "1px solid #e2e8f0" }}>
                {canAdmission ? <input type="hidden" name="tab" value="leads" /> : null}
                <div className="form-row align-items-end">
                  <div className="col-md-3 mb-2">
                    <label className="small font-weight-bold text-muted mb-1">Search</label>
                    <input className="form-control form-control-sm" name="search" placeholder="Lead, subject, outcome…" defaultValue={field(query, "search")} />
                  </div>
                  <div className="col-md-2 mb-2">
                    <label className="small font-weight-bold text-muted mb-1">Type</label>
                    <select className="form-control form-control-sm" name="activity_type" defaultValue={field(query, "activity_type")}>
                      <option value="">All types</option>
                      {types.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                    </select>
                  </div>
                  <div className="col-md-2 mb-2">
                    <label className="small font-weight-bold text-muted mb-1">Status</label>
                    <select className="form-control form-control-sm" name="completed" defaultValue={field(query, "completed")}>
                      <option value="">Any status</option>
                      <option value="no">Pending</option>
                      <option value="yes">Completed</option>
                    </select>
                  </div>
                  <div className="col-md-2 mb-2">
                    <label className="small font-weight-bold text-muted mb-1">Next action</label>
                    <select className="form-control form-control-sm" name="next_action" defaultValue={field(query, "next_action")}>
                      {nextChoices.map(([code, name]) => <option key={code || "all"} value={code}>{name}</option>)}
                    </select>
                  </div>
                  <div className="col-md-3 mb-2">
                    <div className="form-row">
                      <div className="col-5">
                        <label className="small font-weight-bold text-muted mb-1">From</label>
                        <input className="form-control form-control-sm" type="date" name="date_from" defaultValue={field(query, "date_from")} />
                      </div>
                      <div className="col-5">
                        <label className="small font-weight-bold text-muted mb-1">To</label>
                        <input className="form-control form-control-sm" type="date" name="date_to" defaultValue={field(query, "date_to")} />
                      </div>
                      <div className="col-2 d-flex align-items-end">
                        <button className="btn btn-primary btn-sm btn-block" type="submit" title="Apply filters">
                          <i className="fas fa-filter" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </form>
              {leadActivities.length === 0 ? <Empty text="No activities." /> : (
                <div className="table-responsive">
                  <table className="table table-sm table-striped">
                    <thead><tr><th>When</th><th>Lead</th><th>Type</th><th>Subject</th><th>Outcome</th><th>Next</th><th>Duration</th><th></th></tr></thead>
                    <tbody>
                      {leadActivities.map((activity) => {
                        const when = !activity.is_completed && activity.scheduled_date ? activity.scheduled_date : activity.completed_date;
                        return (
                        <tr key={activity.id}>
                          <td>
                            {when ? formatDjango(when, "M d, Y H:i") : "—"}
                            {!activity.is_completed && activity.scheduled_date ? <small className="text-muted d-block">Scheduled</small> : null}
                          </td>
                          <td>{activity.lead.first_name} {activity.lead.last_name}</td>
                          <td>{shown(activity, "get_activity_type_display")}</td>
                          <td>{activity.subject}</td>
                          <td>{activity.outcome || "—"}</td>
                          <td>{activity.next_action ? (nextChoices.find(([code]) => code === activity.next_action)?.[1] ?? activity.next_action) : "—"}</td>
                          <td>{activity.duration} min</td>
                          <td className="text-nowrap">
                            <a className="btn btn-sm btn-info mr-1" href={reverse("lead_detail", activity.lead.id)} target="_blank" rel="noopener noreferrer">View</a>
                            {!activity.is_completed ? (
                              <Link className="btn btn-sm btn-success mr-1" href={`${reverse("edit_lead_activity", activity.lead.id, activity.id)}?attend=1`}>Attend</Link>
                            ) : (
                              <span className="badge badge-success mr-1">Completed</span>
                            )}
                            <Link className="btn btn-sm btn-warning mr-1" href={reverse("edit_lead_activity", activity.lead.id, activity.id)}>Edit</Link>
                            <PostButton className="btn btn-sm btn-danger" confirm="Delete this activity?" action={deleteLeadActivity.bind(null, activity.lead.id, activity.id)}>Delete</PostButton>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <Pager page={leadActivities} path={reverse("my_activities")} query={leadQuery} />
            </Card>
          ) : null}
          {activeTab === "students" && studentActivities ? (
            <Card title="Student activities">
              <form method="get" action={reverse("my_activities")} className="mb-3">
                <input type="hidden" name="tab" value="students" />
                <div className="form-row">
                  <div className="col-md-3 mb-2"><input className="form-control" name="s_search" placeholder="Search" defaultValue={field(query, "s_search")} /></div>
                  <div className="col-md-3 mb-2">
                    <select className="form-control" name="s_activity_type" defaultValue={field(query, "s_activity_type")}>
                      <option value="">All types</option>
                      {ADMISSION_ACTIVITY_TYPES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
                    </select>
                  </div>
                  <div className="col-md-2 mb-2">
                    <select className="form-control" name="s_completed" defaultValue={field(query, "s_completed")}>
                      <option value="">Any</option>
                      <option value="yes">Completed</option>
                      <option value="no">Pending</option>
                    </select>
                  </div>
                  <div className="col-md-2 mb-2"><input className="form-control" type="date" name="s_date_from" defaultValue={field(query, "s_date_from")} /></div>
                  <div className="col-md-2 mb-2"><input className="form-control" type="date" name="s_date_to" defaultValue={field(query, "s_date_to")} /></div>
                </div>
                <button className="btn btn-primary" type="submit">Filter</button>
              </form>
              {studentActivities.length === 0 ? <Empty text="No student activities." /> : (
                <table className="table table-sm table-striped">
                  <thead><tr><th>When</th><th>Student</th><th>Type</th><th>Subject</th><th></th></tr></thead>
                  <tbody>
                    {studentActivities.map((activity) => {
                      const when = !activity.is_completed && activity.scheduled_date ? activity.scheduled_date : activity.completed_date;
                      return (
                      <tr key={activity.id}>
                        <td>
                          {when ? formatDjango(when, "M d, Y H:i") : "—"}
                          {!activity.is_completed && activity.scheduled_date ? <small className="text-muted d-block">Scheduled</small> : null}
                        </td>
                        <td><Link href={reverse("counsellor_view_admitted_student", activity.student.id)}>{activity.student.name}</Link></td>
                        <td>{shown(activity, "get_activity_type_display")}</td>
                        <td>{activity.subject}</td>
                        <td>{activity.is_completed ? <span className="badge badge-success">Completed</span> : <span className="badge badge-warning">Pending</span>}</td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              <Spager page={studentActivities} path={reverse("my_activities")} query={studentQuery} />
            </Card>
          ) : null}
        </div>
      </section>
    </div>
  );
}
