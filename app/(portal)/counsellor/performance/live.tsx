"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export interface PerformanceRow {
  counsellor_id: number;
  first_name: string;
  last_name: string;
  employee_id: string;
  department: string;
  total_leads_assigned: number;
  new_leads: number;
  total_leads_contacted: number;
  total_leads_qualified: number;
  won_all_time: number;
  closed_lost: number;
  converted_leads: number;
  contact_rate: number | string;
  conversion_rate: number | string;
  average_response_time: number | string | null;
  activities_total: number;
  activities_this_month: number;
  pending_followups: number;
  fees_collected: number;
  daily_target: number;
  daily_completed: number;
}

function num(value: number | string | null | undefined): number {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function rate(value: number | string | null | undefined, digits: number): string {
  return num(value).toFixed(digits);
}

export function PerformanceLive({
  initialRows,
  pollUrl,
  defaultFrom,
  defaultTo,
}: {
  initialRows: PerformanceRow[];
  pollUrl: string;
  defaultFrom: string;
  defaultTo: string;
}) {
  const [rows, setRows] = useState(initialRows);
  const [fromInput, setFromInput] = useState(defaultFrom);
  const [toInput, setToInput] = useState(defaultTo);
  const [appliedRange, setAppliedRange] = useState<{ from: string; to: string } | null>(null);
  const [status, setStatus] = useState("Updating every 15s…");
  const [isError, setIsError] = useState(false);
  const [spinning, setSpinning] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function poll() {
      setSpinning(true);
      try {
        const qs = appliedRange
          ? `?${new URLSearchParams({
              ...(appliedRange.from ? { from: appliedRange.from } : {}),
              ...(appliedRange.to ? { to: appliedRange.to } : {}),
            }).toString()}`
          : "";
        const response = await fetch(`${pollUrl}${qs}`, {
          method: "GET",
          credentials: "same-origin",
          headers: { "X-Requested-With": "XMLHttpRequest", Accept: "application/json" },
        });
        const contentType = response.headers.get("content-type") ?? "";
        if (!contentType.includes("application/json")) {
          throw new Error("Session may have expired or you were redirected. Reload the page.");
        }
        const body = (await response.json()) as { rows?: PerformanceRow[]; updated_at?: string; error?: string };
        if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
        if (!Array.isArray(body.rows)) {
          if (!cancelled) {
            setIsError(true);
            setStatus("Could not refresh metrics (unexpected response). Try reloading the page.");
          }
          return;
        }
        if (cancelled) return;
        setRows(body.rows);
        setIsError(false);
        const updated = body.updated_at ? new Date(body.updated_at) : null;
        setStatus(updated && !Number.isNaN(updated.getTime()) ? `Updated ${updated.toLocaleTimeString()}` : "");
      } catch (err) {
        if (!cancelled) {
          setIsError(true);
          setStatus(err instanceof Error ? err.message : "Could not refresh metrics.");
        }
      } finally {
        if (!cancelled) setSpinning(false);
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 15000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [pollUrl, appliedRange]);

  function applyRange(e: React.FormEvent) {
    e.preventDefault();
    setAppliedRange({ from: fromInput, to: toInput });
  }

  function resetRange() {
    setFromInput(defaultFrom);
    setToInput(defaultTo);
    setAppliedRange(null);
  }

  function exportPdf() {
    const prevTitle = document.title;
    const rangeTag = appliedRange ? `${appliedRange.from || "start"}_to_${appliedRange.to || "today"}` : "all-time";
    document.title = `Avviare_Performance_Report_${rangeTag}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  }

  function exportReport() {
    const header =
      "Counsellor,Employee ID,Department,Assigned,New,Contacted,Qualified,Admitted (All-Time),Admitted (Month),Closed Lost,Contact Rate,Conversion Rate,Activities (Month),Pending Visits,Fees Collected\n";
    const csv =
      header +
      rows
        .map((row) => {
          const name = `${row.first_name || ""} ${row.last_name || ""}`.trim().replace(/"/g, '""');
          return [
            `"${name}"`,
            row.employee_id,
            `"${row.department}"`,
            row.total_leads_assigned,
            row.new_leads,
            row.total_leads_contacted,
            row.total_leads_qualified,
            row.won_all_time,
            row.converted_leads,
            row.closed_lost,
            `${rate(row.contact_rate, 1)}%`,
            `${rate(row.conversion_rate, 2)}%`,
            row.activities_this_month,
            row.pending_followups,
            row.fees_collected,
          ].join(",");
        })
        .join("\n") +
      (rows.length ? "\n" : "");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const suffix = appliedRange ? `_${appliedRange.from || "start"}_to_${appliedRange.to || "today"}` : "";
    link.download = `counsellor_performance${suffix}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const totals = rows.reduce(
    (acc, r) => {
      acc.assigned += r.total_leads_assigned;
      acc.contacted += r.total_leads_contacted;
      acc.qualified += r.total_leads_qualified;
      acc.won += r.won_all_time;
      acc.wonMonth += r.converted_leads;
      acc.activitiesMonth += r.activities_this_month;
      acc.fees += r.fees_collected;
      return acc;
    },
    { assigned: 0, contacted: 0, qualified: 0, won: 0, wonMonth: 0, activitiesMonth: 0, fees: 0 },
  );
  const teamConversion = totals.assigned > 0 ? ((totals.won * 100) / totals.assigned).toFixed(1) : "0.0";

  const rangeLabel = appliedRange
    ? `${appliedRange.from || "Start"} to ${appliedRange.to || "Today"}`
    : `All-Time Roster (${defaultFrom} – ${defaultTo} current month)`;

  return (
    <>
      <div className="crm-print-only mb-3 pb-2 border-bottom">
        <h2 className="mb-1" style={{ color: "#18204A", fontWeight: 800 }}>
          Avviare Educational Hub — Counsellor Performance Report
        </h2>
        <div className="small text-muted">
          Date Range: <strong>{rangeLabel}</strong> · Generated: {new Date().toLocaleString("en-IN")}
        </div>
      </div>

      <div className="row mb-3">
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon" style={{ background: "#18204A", color: "#fff" }}>
              <i className="fas fa-user-tie" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Active Team</span>
              <span className="info-box-number">{rows.length}</span>
            </div>
          </div>
        </div>
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon bg-info">
              <i className="fas fa-users" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Assigned Leads</span>
              <span className="info-box-number">{totals.assigned}</span>
            </div>
          </div>
        </div>
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon bg-primary">
              <i className="fas fa-phone-alt" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Contacted</span>
              <span className="info-box-number">{totals.contacted}</span>
            </div>
          </div>
        </div>
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon" style={{ background: "#0B7200", color: "#fff" }}>
              <i className="fas fa-user-graduate" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Admissions</span>
              <span className="info-box-number">
                {totals.won} <small className="text-muted">({totals.wonMonth} mo)</small>
              </span>
            </div>
          </div>
        </div>
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon bg-secondary">
              <i className="fas fa-percentage" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Team Conversion</span>
              <span className="info-box-number">{teamConversion}%</span>
            </div>
          </div>
        </div>
        <div className="col-md-2 col-sm-6">
          <div className="info-box">
            <span className="info-box-icon bg-success">
              <i className="fas fa-rupee-sign" />
            </span>
            <div className="info-box-content">
              <span className="info-box-text">Fees Collected</span>
              <span className="info-box-number">₹{totals.fees.toLocaleString("en-IN")}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="crm-card">
        <div className="crm-card-header">
          <h3 className="crm-card-title">
            <i className="fas fa-chart-bar crm-card-title-icon" style={{ color: "#0B7200" }} /> Counsellor Performance Overview
          </h3>
          <div className="d-flex align-items-center flex-wrap crm-no-print" style={{ gap: "0.5rem" }}>
            <form onSubmit={applyRange} className="d-flex align-items-center flex-wrap" style={{ gap: "0.35rem" }}>
              <label htmlFor="perf-from" className="small text-muted mb-0">From</label>
              <input
                id="perf-from"
                type="date"
                className="form-control form-control-sm"
                style={{ width: "auto" }}
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
              />
              <label htmlFor="perf-to" className="small text-muted mb-0">To</label>
              <input
                id="perf-to"
                type="date"
                className="form-control form-control-sm"
                style={{ width: "auto" }}
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
              />
              <button type="submit" className="btn btn-outline-primary btn-sm">
                Apply
              </button>
              {appliedRange ? (
                <button type="button" className="btn btn-outline-secondary btn-sm" onClick={resetRange}>
                  Reset
                </button>
              ) : null}
            </form>
            <span className="badge badge-success">
              <i className={`fas fa-sync-alt${spinning ? " fa-spin" : ""} mr-1`} />
              Live
            </span>
            <small className={isError ? "text-danger" : "text-muted"}>{status}</small>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={exportPdf}
              style={{ background: "#0B7200", borderColor: "#0B7200" }}
            >
              <i className="fas fa-file-pdf mr-1" /> Export PDF
            </button>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={exportReport}>
              <i className="fas fa-download mr-1" /> CSV
            </button>
          </div>
        </div>
        <div className="crm-card-body">
          {rows.length === 0 ? (
            <div className="text-center py-5">
              <i className="fas fa-chart-bar fa-3x text-muted mb-3" />
              <h4 className="text-muted">No Performance Data Available</h4>
              <p className="text-muted mb-0">Performance data will appear here once active counsellors are available.</p>
            </div>
          ) : (
            <>
              <div className="row">
                {rows.map((row) => {
                  const conv = num(row.conversion_rate);
                  const contact = num(row.contact_rate);
                  const targetPct = row.daily_target > 0 ? Math.min(Math.round((row.daily_completed * 100) / row.daily_target), 100) : 0;
                  return (
                    <div className="col-md-6 col-lg-4 mb-3" key={row.counsellor_id}>
                      <div className="card h-100 mb-0" style={{ borderTop: "3px solid #0B7200" }} data-counsellor-id={row.counsellor_id}>
                        <div className="card-header py-2 px-3" style={{ background: "#18204A", color: "#fff" }}>
                          <div className="d-flex justify-content-between align-items-center w-100">
                            <div>
                              <strong className="d-block">
                                <i className="fas fa-user-tie mr-2" />
                                {row.first_name} {row.last_name}
                              </strong>
                              <small style={{ color: "#cbd5e1" }}>
                                {row.employee_id} · {row.department}
                              </small>
                            </div>
                            <span className="badge badge-light" style={{ color: "#0B7200", fontWeight: 700 }}>
                              {rate(row.conversion_rate, 1)}% Conv
                            </span>
                          </div>
                        </div>
                        <div className="card-body p-3">
                          <div className="row text-center mb-3">
                            <div className="col-3 border-right">
                              <div className="font-weight-bold">{row.total_leads_assigned}</div>
                              <small className="text-muted">Assigned</small>
                            </div>
                            <div className="col-3 border-right">
                              <div className="font-weight-bold text-warning">{row.new_leads}</div>
                              <small className="text-muted">New</small>
                            </div>
                            <div className="col-3 border-right">
                              <div className="font-weight-bold text-primary">{row.total_leads_qualified}</div>
                              <small className="text-muted">Qualified</small>
                            </div>
                            <div className="col-3">
                              <div className="font-weight-bold" style={{ color: "#0B7200" }}>{row.won_all_time}</div>
                              <small className="text-muted">Admitted</small>
                            </div>
                          </div>

                          <div className="mb-2">
                            <div className="d-flex justify-content-between small mb-1">
                              <span>Contact Rate</span>
                              <strong>{contact.toFixed(1)}% ({row.total_leads_contacted}/{row.total_leads_assigned})</strong>
                            </div>
                            <div className="progress" style={{ height: "6px" }}>
                              <div className="progress-bar bg-info" style={{ width: `${contact}%` }} />
                            </div>
                          </div>

                          <div className="mb-3">
                            <div className="d-flex justify-content-between small mb-1">
                              <span>Conversion Rate</span>
                              <strong>{conv.toFixed(1)}% ({row.converted_leads} this month)</strong>
                            </div>
                            <div className="progress" style={{ height: "6px" }}>
                              <div className="progress-bar" style={{ width: `${conv}%`, background: "#0B7200" }} />
                            </div>
                          </div>

                          <div className="small border-top pt-2">
                            <div className="d-flex justify-content-between py-1">
                              <span className="text-muted">Activities (Month / Total)</span>
                              <strong>{row.activities_this_month} / {row.activities_total}</strong>
                            </div>
                            <div className="d-flex justify-content-between py-1">
                              <span className="text-muted">Pending / Overdue Visits</span>
                              <strong className={row.pending_followups > 0 ? "text-danger" : ""}>{row.pending_followups}</strong>
                            </div>
                            <div className="d-flex justify-content-between py-1">
                              <span className="text-muted">Today&apos;s Daily Target</span>
                              <strong>
                                {row.daily_target > 0 ? `${row.daily_completed}/${row.daily_target} (${targetPct}%)` : "Not set"}
                              </strong>
                            </div>
                            <div className="d-flex justify-content-between py-1">
                              <span className="text-muted">Fees Collected</span>
                              <strong style={{ color: "#0B7200" }}>₹{row.fees_collected.toLocaleString("en-IN")}</strong>
                            </div>
                          </div>

                          <div className="d-flex flex-wrap border-top pt-2 mt-2 crm-no-print" style={{ gap: "0.4rem" }}>
                            <Link href={`/counsellor/${row.counsellor_id}/`} className="btn btn-xs btn-outline-primary">
                              Details
                            </Link>
                            <Link href={`/leads/manage/?counsellor=${row.counsellor_id}`} className="btn btn-xs btn-outline-secondary">
                              Leads
                            </Link>
                            <Link href={`/counsellor/work/?counsellor=${row.counsellor_id}`} className="btn btn-xs btn-outline-secondary">
                              Work Log
                            </Link>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div>
                <h5 className="crm-section-title mt-3">Side-by-Side Comparison</h5>
                <div className="table-responsive">
                  <table className="table table-bordered table-striped table-sm mb-0">
                    <thead>
                      <tr>
                        <th>Counsellor</th>
                        <th>Assigned</th>
                        <th>New</th>
                        <th>Contacted</th>
                        <th>Qualified</th>
                        <th>Admitted (Mo / Total)</th>
                        <th>Lost</th>
                        <th>Activities (Mo)</th>
                        <th>Pending Visits</th>
                        <th>Fees Collected</th>
                        <th>Conv %</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((row) => (
                      <tr key={`tbl-${row.counsellor_id}`}>
                        <td>
                          <Link href={`/counsellor/${row.counsellor_id}/`} className="font-weight-bold">
                            {row.first_name} {row.last_name}
                          </Link>{" "}
                          <small className="text-muted">({row.employee_id})</small>
                        </td>
                        <td>{row.total_leads_assigned}</td>
                        <td>{row.new_leads}</td>
                        <td>{row.total_leads_contacted}</td>
                        <td>{row.total_leads_qualified}</td>
                        <td>
                          {row.converted_leads} / <strong>{row.won_all_time}</strong>
                        </td>
                        <td>{row.closed_lost}</td>
                        <td>{row.activities_this_month}</td>
                        <td className={row.pending_followups > 0 ? "text-danger font-weight-bold" : ""}>{row.pending_followups}</td>
                        <td>₹{row.fees_collected.toLocaleString("en-IN")}</td>
                        <td><strong>{rate(row.conversion_rate, 1)}%</strong></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
