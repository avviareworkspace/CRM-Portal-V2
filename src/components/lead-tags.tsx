import { TAG_COLORS, type LeadTag } from "../modules/leads/tags.service";

const COLOR_LABELS: Record<(typeof TAG_COLORS)[number], string> = {
  primary: "Blue",
  success: "Green",
  warning: "Yellow",
  danger: "Red",
  info: "Teal",
  secondary: "Gray",
};

export function LeadTagPills({ tags, small = false }: { tags: LeadTag[]; small?: boolean }) {
  if (!tags.length) return null;
  return (
    <div className="d-flex flex-wrap mt-1" style={{ gap: "0.25rem" }}>
      {tags.map((tag) => (
        <span
          key={tag.id}
          className={`badge badge-${tag.color}`}
          style={small ? { fontSize: "0.68rem", fontWeight: 600 } : { fontSize: "0.75rem", fontWeight: 600 }}
        >
          <i className="fas fa-tag mr-1" style={{ fontSize: "0.65em" }} />
          {tag.name}
        </span>
      ))}
    </div>
  );
}

export function LeadTagsPanel({
  tags,
  allTags,
  addAction,
  removeAction,
}: {
  tags: LeadTag[];
  allTags: LeadTag[];
  addAction: (fd: FormData) => Promise<void>;
  removeAction: (tagId: number) => Promise<void>;
}) {
  const attachedIds = new Set(tags.map((t) => t.id));
  const available = allTags.filter((t) => !attachedIds.has(t.id));

  return (
    <div className="mb-3">
      <div className="d-flex flex-wrap align-items-center mb-2" style={{ gap: "0.4rem" }}>
        {tags.length === 0 ? (
          <span className="text-muted small">No tags added yet.</span>
        ) : (
          tags.map((tag) => (
            <form key={tag.id} action={removeAction.bind(null, tag.id)} className="d-inline-flex align-items-center">
              <span
                className={`badge badge-${tag.color} d-inline-flex align-items-center`}
                style={{ fontSize: "0.78rem", padding: "0.35rem 0.55rem", gap: "0.35rem" }}
              >
                <i className="fas fa-tag" style={{ fontSize: "0.7em" }} />
                {tag.name}
                <button
                  type="submit"
                  aria-label={`Remove tag ${tag.name}`}
                  title={`Remove ${tag.name}`}
                  style={{
                    background: "none",
                    border: "none",
                    color: "inherit",
                    padding: 0,
                    marginLeft: "0.15rem",
                    lineHeight: 1,
                    cursor: "pointer",
                    fontWeight: 700,
                    opacity: 0.85,
                  }}
                >
                  &times;
                </button>
              </span>
            </form>
          ))
        )}
      </div>

      <form action={addAction} className="form-row align-items-center" style={{ rowGap: "0.4rem" }}>
        <div className="col-sm-4">
          <select name="tag_id" className="form-control form-control-sm" defaultValue="" aria-label="Select existing tag">
            <option value="">— Existing tag —</option>
            {available.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <div className="col-sm-4">
          <input
            type="text"
            name="tag_name"
            maxLength={60}
            className="form-control form-control-sm"
            placeholder="Or type new tag…"
            aria-label="New tag name"
          />
        </div>
        <div className="col-sm-2">
          <select name="tag_color" className="form-control form-control-sm" defaultValue="primary" aria-label="Tag color">
            {TAG_COLORS.map((color) => (
              <option key={color} value={color}>
                {COLOR_LABELS[color]}
              </option>
            ))}
          </select>
        </div>
        <div className="col-sm-2">
          <button type="submit" className="btn btn-sm btn-outline-primary btn-block font-weight-bold">
            <i className="fas fa-plus mr-1" /> Add Tag
          </button>
        </div>
      </form>
    </div>
  );
}
