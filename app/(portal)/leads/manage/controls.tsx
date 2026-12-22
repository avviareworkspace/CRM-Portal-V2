"use client";

import { useState } from "react";

export function SelectAll() {
  return (
    <input
      type="checkbox"
      aria-label="Select all leads on this page"
      onChange={(event) => {
        const checked = event.currentTarget.checked;
        document.querySelectorAll<HTMLInputElement>("input.lead-checkbox").forEach((box) => {
          box.checked = checked;
        });
      }}
    />
  );
}

export function ConfirmButton({
  confirm,
  className,
  children,
  formAction,
  name,
  value,
  title,
}: {
  confirm?: string;
  className?: string;
  children: React.ReactNode;
  formAction?: (fd: FormData) => Promise<void>;
  name?: string;
  value?: string;
  title?: string;
}) {
  return (
    <button
      type="submit"
      className={className}
      name={name}
      value={value}
      formAction={formAction}
      title={title}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {children}
    </button>
  );
}

export function BulkAssignControls({
  counsellors,
  formAction,
}: {
  counsellors: Array<{ id: number; label: string }>;
  formAction: (fd: FormData) => Promise<void>;
}) {
  const [selected, setSelected] = useState("");
  const isUnassign = selected === "unassign";

  return (
    <div className="d-flex flex-wrap align-items-center" style={{ gap: "0.4rem" }}>
      <select
        name="assign_counsellor_id"
        aria-label="Assign selected leads to counsellor"
        className="form-control form-control-sm"
        style={{ width: "auto", minWidth: "220px" }}
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
      >
        <option value="">— Select Counsellor to Assign —</option>
        {counsellors.map((c) => (
          <option key={c.id} value={String(c.id)}>
            {c.label}
          </option>
        ))}
        <option value="unassign">Unassign selected</option>
      </select>
      <ConfirmButton
        formAction={formAction}
        className={isUnassign ? "btn btn-warning btn-sm" : "btn btn-success btn-sm"}
        confirm={isUnassign ? "Unassign the selected leads?" : "Assign the selected leads to the chosen counsellor?"}
      >
        <i className={isUnassign ? "fas fa-user-minus mr-1" : "fas fa-user-check mr-1"} />
        {isUnassign ? "Unassign" : "Assign Selected"}
      </ConfirmButton>
    </div>
  );
}
