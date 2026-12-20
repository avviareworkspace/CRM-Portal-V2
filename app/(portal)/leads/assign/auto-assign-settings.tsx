"use client";

import { useState } from "react";
import type {
  AutoAssignConfig,
  AutoAssignFallbackMethod,
  AutoAssignLevel,
  AutoAssignMethod,
  AutoAssignRule,
} from "@/modules/leads/auto-assign.service";

const UG_COURSES = ["BBA", "BCA", "BJMC", "BCOM"] as const;
const PG_COURSES = ["MCA", "PGDM"] as const;
const ALL_COURSES = [...UG_COURSES, ...PG_COURSES] as const;

function coursesForLevel(level: AutoAssignLevel): readonly string[] {
  if (level === "UNDERGRADUATE") return UG_COURSES;
  if (level === "POSTGRADUATE") return PG_COURSES;
  return ALL_COURSES;
}
import { runAutoAssignRules, saveAutoAssignSettings } from "../mutations";

interface OptionItem {
  id: number;
  label: string;
}

const METHOD_OPTIONS: Array<{ value: AutoAssignMethod; label: string }> = [
  { value: "specific", label: "Specific Counsellor" },
  { value: "round_robin", label: "Round Robin" },
  { value: "workload_balanced", label: "Workload Balanced" },
  { value: "performance_based", label: "Performance Based" },
  { value: "specialization_based", label: "Specialization Based" },
];

const FALLBACK_OPTIONS: Array<{ value: AutoAssignFallbackMethod; label: string }> = [
  { value: "none", label: "None (Leave Unassigned)" },
  { value: "round_robin", label: "Round Robin" },
  { value: "workload_balanced", label: "Workload Balanced" },
  { value: "performance_based", label: "Performance Based" },
  { value: "specialization_based", label: "Specialization Based" },
];

function emptyRule(index: number): AutoAssignRule {
  return {
    id: `rule-${Date.now()}-${index}`,
    name: "",
    active: true,
    sourceId: null,
    appliedVia: "",
    associateId: null,
    level: "",
    course: "",
    priority: "",
    method: "specific",
    counsellorIds: [],
  };
}

export function AutoAssignSettingsCard({
  initialConfig,
  sources,
  associates,
  counsellors,
  unassignedCount,
}: {
  initialConfig: AutoAssignConfig;
  sources: OptionItem[];
  associates: OptionItem[];
  counsellors: OptionItem[];
  unassignedCount: number;
}) {
  const [config, setConfig] = useState<AutoAssignConfig>(initialConfig);
  const [open, setOpen] = useState<boolean>(initialConfig.enabled || initialConfig.rules.length > 0);

  function addRule() {
    setOpen(true);
    setConfig((prev) => ({ ...prev, rules: [...prev.rules, emptyRule(prev.rules.length + 1)] }));
  }

  function updateRule(index: number, patch: Partial<AutoAssignRule>) {
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    }));
  }

  function removeRule(index: number) {
    setConfig((prev) => ({
      ...prev,
      rules: prev.rules.filter((_, i) => i !== index),
    }));
  }

  function moveRule(index: number, dir: -1 | 1) {
    const target = index + dir;
    if (target < 0 || target >= config.rules.length) return;
    setConfig((prev) => {
      const next = [...prev.rules];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return { ...prev, rules: next };
    });
  }

  function togglePoolCounsellor(current: number[], counsellorId: number): number[] {
    return current.includes(counsellorId)
      ? current.filter((id) => id !== counsellorId)
      : [...current, counsellorId];
  }

  return (
    <div className="card shadow-none mb-4">
      <div className="card-header d-flex align-items-center justify-content-between flex-wrap" style={{ gap: "0.5rem" }}>
        <div>
          <h3 className="card-title font-weight-bold m-0" style={{ fontSize: "1.05rem" }}>
            <i className="fas fa-sliders text-success mr-2" /> Auto-Assignment Rules &amp; Settings
            <span className={`badge ml-2 badge-${config.enabled ? "success" : "secondary"}`}>
              {config.enabled ? "Auto-Assign ON" : "Auto-Assign OFF"}
            </span>
          </h3>
          <p className="text-muted small m-0 mt-1">
            Automatically assign incoming leads based on Source, Admission Associate, Applied Via, Course, or Priority.
          </p>
        </div>
        <div className="d-flex align-items-center" style={{ gap: "0.5rem" }}>
          <button
            type="button"
            className="btn btn-outline-secondary btn-sm"
            onClick={() => setOpen((v) => !v)}
          >
            <i className={`fas fa-chevron-${open ? "up" : "down"} mr-1`} />
            {open ? "Hide Settings" : "Configure Rules"}
          </button>
        </div>
      </div>

      {open ? (
        <div className="card-body">
          <div className="d-flex align-items-center justify-content-between flex-wrap p-3 mb-3 rounded" style={{ background: "#f8fafc", border: "1px solid #e2e8f0", gap: "0.75rem" }}>
            <div className="custom-control custom-switch">
              <input
                type="checkbox"
                className="custom-control-input"
                id="auto_assign_enabled"
                checked={config.enabled}
                onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
              />
              <label className="custom-control-label font-weight-bold" htmlFor="auto_assign_enabled">
                Automatically assign new incoming leads on arrival
              </label>
              <div className="small text-muted">
                Applies to Admission Portal syncs, Website webhooks, CSV imports, and manual leads created without a counsellor.
              </div>
            </div>
            <button type="button" className="btn btn-sm btn-primary font-weight-bold" onClick={addRule}>
              <i className="fas fa-plus mr-1" /> Add Rule
            </button>
          </div>

          {config.rules.length === 0 ? (
            <div className="alert alert-light border small text-muted mb-3">
              No specific routing rules configured yet. Click <strong>Add Rule</strong> to route by Lead Source, Admission Associate, Applied Via, Course, or Priority.
            </div>
          ) : (
            <div className="mb-3">
              {config.rules.map((rule, index) => (
                <div
                  key={rule.id}
                  className="border rounded p-3 mb-2"
                  style={{ background: rule.active ? "#ffffff" : "#f8fafc", borderColor: "#e2e8f0" }}
                >
                  <div className="d-flex align-items-center justify-content-between flex-wrap mb-2" style={{ gap: "0.5rem" }}>
                    <div className="d-flex align-items-center flex-wrap" style={{ gap: "0.5rem" }}>
                      <span className="badge badge-primary">Rule #{index + 1}</span>
                      <input
                        type="text"
                        className="form-control form-control-sm"
                        style={{ width: "220px" }}
                        placeholder="Rule name (e.g. Website PGDM)"
                        value={rule.name}
                        onChange={(e) => updateRule(index, { name: e.target.value })}
                      />
                      <div className="custom-control custom-checkbox ml-1">
                        <input
                          type="checkbox"
                          className="custom-control-input"
                          id={`rule_active_${rule.id}`}
                          checked={rule.active}
                          onChange={(e) => updateRule(index, { active: e.target.checked })}
                        />
                        <label className="custom-control-label small" htmlFor={`rule_active_${rule.id}`}>
                          Active
                        </label>
                      </div>
                    </div>
                    <div className="btn-group btn-group-sm">
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        disabled={index === 0}
                        onClick={() => moveRule(index, -1)}
                        title="Move Up"
                      >
                        <i className="fas fa-arrow-up" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-secondary"
                        disabled={index === config.rules.length - 1}
                        onClick={() => moveRule(index, 1)}
                        title="Move Down"
                      >
                        <i className="fas fa-arrow-down" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline-danger"
                        onClick={() => removeRule(index)}
                        title="Delete Rule"
                      >
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  </div>

                  <div className="form-row">
                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Lead Source</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.sourceId ?? ""}
                        onChange={(e) => updateRule(index, { sourceId: e.target.value ? Number(e.target.value) : null })}
                      >
                        <option value="">Any Source</option>
                        {sources.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Applied Via</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.appliedVia}
                        onChange={(e) =>
                          updateRule(index, {
                            appliedVia: e.target.value as "" | "DIRECT" | "ASSOCIATE",
                          })
                        }
                      >
                        <option value="">Any</option>
                        <option value="DIRECT">Direct</option>
                        <option value="ASSOCIATE">Associate</option>
                      </select>
                    </div>

                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Admission Associate</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.associateId ?? ""}
                        onChange={(e) =>
                          updateRule(index, { associateId: e.target.value ? Number(e.target.value) : null })
                        }
                      >
                        <option value="">Any Associate</option>
                        {associates.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Level</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.level}
                        onChange={(e) => {
                          const nextLevel = e.target.value as AutoAssignLevel;
                          const allowed = coursesForLevel(nextLevel);
                          const keepCourse = !rule.course || allowed.includes(rule.course);
                          updateRule(index, { level: nextLevel, ...(keepCourse ? {} : { course: "" }) });
                        }}
                      >
                        <option value="">Any Level</option>
                        <option value="UNDERGRADUATE">Undergraduate</option>
                        <option value="POSTGRADUATE">Postgraduate</option>
                      </select>
                    </div>

                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Course</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.course}
                        onChange={(e) => updateRule(index, { course: e.target.value })}
                      >
                        <option value="">Any Course</option>
                        {coursesForLevel(rule.level).map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                        {rule.course && !coursesForLevel(rule.level).includes(rule.course) ? (
                          <option value={rule.course}>{rule.course}</option>
                        ) : null}
                      </select>
                    </div>

                    <div className="col-md-2 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Priority</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.priority}
                        onChange={(e) => updateRule(index, { priority: e.target.value })}
                      >
                        <option value="">Any Priority</option>
                        <option value="LOW">Low</option>
                        <option value="MEDIUM">Medium</option>
                        <option value="HIGH">High</option>
                        <option value="URGENT">Urgent</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-row align-items-start mt-1 pt-2 border-top">
                    <div className="col-md-4 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">Assign Using</label>
                      <select
                        className="form-control form-control-sm"
                        value={rule.method}
                        onChange={(e) => updateRule(index, { method: e.target.value as AutoAssignMethod })}
                      >
                        {METHOD_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-md-8 mb-2">
                      <label className="small font-weight-bold text-muted mb-1">
                        {rule.method === "specific" ? "Target Counsellor" : "Counsellor Pool (leave unchecked for all active)"}
                      </label>
                      {rule.method === "specific" ? (
                        <select
                          className="form-control form-control-sm"
                          value={rule.counsellorIds[0] ?? ""}
                          onChange={(e) =>
                            updateRule(index, {
                              counsellorIds: e.target.value ? [Number(e.target.value)] : [],
                            })
                          }
                        >
                          <option value="">— Select Counsellor —</option>
                          {counsellors.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="d-flex flex-wrap border rounded p-2" style={{ gap: "0.65rem", background: "#f8fafc" }}>
                          {counsellors.map((c) => (
                            <label key={c.id} className="mb-0 small d-inline-flex align-items-center" style={{ gap: "0.3rem", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={rule.counsellorIds.includes(c.id)}
                                onChange={() =>
                                  updateRule(index, {
                                    counsellorIds: togglePoolCounsellor(rule.counsellorIds, c.id),
                                  })
                                }
                              />
                              {c.label}
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Fallback Rule */}
          <div className="border rounded p-3 mb-3" style={{ background: "#f8fafc", borderColor: "#e2e8f0" }}>
            <div className="font-weight-bold small text-dark mb-2">
              <i className="fas fa-route text-primary mr-1" /> Default Fallback (when no rule above matches)
            </div>
            <div className="form-row align-items-start">
              <div className="col-md-4 mb-2">
                <label className="small font-weight-bold text-muted mb-1">Fallback Method</label>
                <select
                  className="form-control form-control-sm"
                  value={config.defaultMethod}
                  onChange={(e) =>
                    setConfig((prev) => ({
                      ...prev,
                      defaultMethod: e.target.value as AutoAssignFallbackMethod,
                    }))
                  }
                >
                  {FALLBACK_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              {config.defaultMethod !== "none" ? (
                <div className="col-md-8 mb-2">
                  <label className="small font-weight-bold text-muted mb-1">
                    Fallback Counsellor Pool (leave unchecked for all active)
                  </label>
                  <div className="d-flex flex-wrap border rounded p-2 bg-white" style={{ gap: "0.65rem" }}>
                    {counsellors.map((c) => (
                      <label key={c.id} className="mb-0 small d-inline-flex align-items-center" style={{ gap: "0.3rem", cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={config.defaultCounsellorIds.includes(c.id)}
                          onChange={() =>
                            setConfig((prev) => ({
                              ...prev,
                              defaultCounsellorIds: togglePoolCounsellor(prev.defaultCounsellorIds, c.id),
                            }))
                          }
                        />
                        {c.label}
                      </label>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          <div className="d-flex align-items-center flex-wrap" style={{ gap: "0.5rem" }}>
            <form action={saveAutoAssignSettings}>
              <input type="hidden" name="auto_assign_payload" value={JSON.stringify(config)} />
              <button type="submit" className="btn btn-success font-weight-bold">
                <i className="fas fa-save mr-1" /> Save Auto-Assign Settings
              </button>
            </form>

            <form action={runAutoAssignRules}>
              <button type="submit" className="btn btn-outline-primary font-weight-bold" disabled={unassignedCount === 0}>
                <i className="fas fa-bolt mr-1" /> Run Rules on Unassigned Leads ({unassignedCount})
              </button>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
