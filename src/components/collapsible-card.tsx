"use client";

import { useState } from "react";

export function CollapsibleCard({
  title,
  icon,
  count,
  children,
}: {
  title: string;
  icon?: string;
  count?: number;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="crm-card">
      <div className="crm-card-header">
        <h3 className="crm-card-title">
          {icon ? <i className={`${icon} crm-card-title-icon`} /> : null}
          {title}
          {typeof count === "number" ? (
            <span className="badge badge-light ml-2 border" style={{ fontSize: "0.75rem" }}>
              {count}
            </span>
          ) : null}
        </h3>
        <button
          type="button"
          className="btn btn-sm btn-outline-primary"
          style={{ borderRadius: "8px", fontWeight: 600 }}
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
        >
          <i className={`fas ${open ? "fa-eye-slash" : "fa-eye"} mr-1`} />
          {open ? "Hide" : "View"}
        </button>
      </div>
      {open ? <div className="crm-card-body">{children}</div> : null}
    </div>
  );
}
