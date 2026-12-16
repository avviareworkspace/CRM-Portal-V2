"use client";

import { useState } from "react";

export function LatestWithViewAll({
  latest,
  rest,
  totalCount,
  itemLabel = "items",
}: {
  latest: React.ReactNode;
  rest: React.ReactNode;
  totalCount: number;
  itemLabel?: string;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <>
      {latest}
      {totalCount > 1 ? (
        <>
          {expanded ? rest : null}
          <div className="mt-2">
            <button
              type="button"
              className="btn btn-sm btn-outline-primary"
              style={{ borderRadius: "8px", fontWeight: 600 }}
              aria-expanded={expanded}
              onClick={() => setExpanded((prev) => !prev)}
            >
              <i className={`fas ${expanded ? "fa-chevron-up" : "fa-chevron-down"} mr-1`} />
              {expanded ? `Hide older ${itemLabel}` : `View all (${totalCount})`}
            </button>
          </div>
        </>
      ) : null}
    </>
  );
}
