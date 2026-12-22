import Link from "next/link";
import { redirect } from "next/navigation";
import { PostButton } from "@/components/client-form";
import { Card, Empty, PageHeader } from "@/components/ui";
import { field } from "@/http/params";
import { reverse, withQuery } from "@/http/urls";
import {
  TAG_COLORS,
  deleteTag,
  listTagsWithCounts,
  resolveOrCreateTag,
  updateTag,
} from "@/modules/leads/tags.service";
import { requirePermission } from "@/server/actor";
import { adminCan } from "@/server/auth";
import { flash } from "@/server/flash";
import { recordFromFormData } from "@/server/form";

export const metadata = { title: "Manage Lead Tags" };

const COLOR_LABELS: Record<(typeof TAG_COLORS)[number], string> = {
  primary: "Blue",
  success: "Green",
  warning: "Yellow",
  danger: "Red",
  info: "Teal",
  secondary: "Gray",
};

async function createTagAction(fd: FormData): Promise<void> {
  "use server";
  await requirePermission("settings");
  const body = recordFromFormData(fd);
  const name = field(body, "name");
  const color = field(body, "color");
  const tag = await resolveOrCreateTag({ tagName: name, color });
  if (!tag) {
    await flash("error", "Please enter a valid tag label.");
  } else {
    await flash("success", `Tag “${tag.name}” saved.`);
  }
  redirect(reverse("manage_lead_tags"));
}

async function updateTagAction(tagId: number, fd: FormData): Promise<void> {
  "use server";
  await requirePermission("settings");
  const body = recordFromFormData(fd);
  const name = field(body, "name");
  const color = field(body, "color");
  const res = await updateTag(tagId, { name, color });
  if (!res.ok) {
    await flash("error", res.error);
  } else {
    await flash("success", `Tag updated to “${res.tag.name}”.`);
  }
  redirect(reverse("manage_lead_tags"));
}

async function deleteTagAction(tagId: number): Promise<void> {
  "use server";
  await requirePermission("delete");
  await deleteTag(tagId);
  await flash("success", "Tag deleted.");
  redirect(reverse("manage_lead_tags"));
}

export default async function ManageLeadTagsPage() {
  const user = await requirePermission("settings");
  const canDelete = adminCan(user.admin_profile, "delete");
  const tags = await listTagsWithCounts();

  return (
    <>
      <PageHeader
        title="Manage Lead Tags"
        subtitle="Create, rename, recolor, or remove tag labels used across leads"
      />
      <section className="content">
        <div className="container-fluid">
          <Card title="Add New Tag">
            <form action={createTagAction} className="form-row align-items-end">
              <div className="col-md-5 mb-2">
                <label htmlFor="new_tag_name" className="small font-weight-bold text-muted">
                  Tag Label
                </label>
                <input
                  id="new_tag_name"
                  name="name"
                  type="text"
                  maxLength={60}
                  required
                  className="form-control"
                  placeholder="e.g. Scholarship, Campus Visit, Hot"
                />
              </div>
              <div className="col-md-3 mb-2">
                <label htmlFor="new_tag_color" className="small font-weight-bold text-muted">
                  Badge Color
                </label>
                <select id="new_tag_color" name="color" className="form-control" defaultValue="primary">
                  {TAG_COLORS.map((c) => (
                    <option key={c} value={c}>
                      {COLOR_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="col-md-2 mb-2">
                <button type="submit" className="btn btn-primary btn-block font-weight-bold">
                  <i className="fas fa-plus mr-1" /> Add Tag
                </button>
              </div>
            </form>
          </Card>

          <Card title={`Lead Tags (${tags.length})`}>
            {tags.length === 0 ? (
              <Empty text="No lead tags yet." />
            ) : (
              <div className="table-responsive">
                <table className="table table-bordered table-striped mb-0">
                  <thead>
                    <tr>
                      <th>Preview</th>
                      <th>Tag Label &amp; Color</th>
                      <th style={{ width: "120px" }}>Leads</th>
                      {canDelete ? <th style={{ width: "110px" }}>Delete</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {tags.map((tag) => (
                      <tr key={tag.id}>
                        <td className="align-middle">
                          <span className={`badge badge-${tag.color}`} style={{ fontSize: "0.82rem" }}>
                            <i className="fas fa-tag mr-1" style={{ fontSize: "0.75em" }} />
                            {tag.name}
                          </span>
                        </td>
                        <td>
                          <form action={updateTagAction.bind(null, tag.id)} className="form-row align-items-center">
                            <div className="col-sm-6 mb-1 mb-sm-0">
                              <input
                                type="text"
                                name="name"
                                defaultValue={tag.name}
                                maxLength={60}
                                required
                                aria-label={`Edit label for ${tag.name}`}
                                className="form-control form-control-sm"
                              />
                            </div>
                            <div className="col-sm-3 mb-1 mb-sm-0">
                              <select
                                name="color"
                                defaultValue={tag.color}
                                aria-label={`Edit color for ${tag.name}`}
                                className="form-control form-control-sm"
                              >
                                {TAG_COLORS.map((c) => (
                                  <option key={c} value={c}>
                                    {COLOR_LABELS[c]}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="col-sm-3">
                              <button type="submit" className="btn btn-sm btn-success btn-block font-weight-bold">
                                <i className="fas fa-save mr-1" /> Save
                              </button>
                            </div>
                          </form>
                        </td>
                        <td className="align-middle">
                          <Link
                            href={withQuery(reverse("manage_leads"), { tag: tag.id })}
                            className="badge badge-light border"
                          >
                            {tag.lead_count} lead{tag.lead_count === 1 ? "" : "s"}
                          </Link>
                        </td>
                        {canDelete ? (
                          <td className="align-middle">
                            <PostButton
                              action={deleteTagAction.bind(null, tag.id)}
                              className="btn btn-sm btn-outline-danger"
                              confirm={`Delete tag “${tag.name}”? This will remove it from all leads.`}
                              title="Delete Tag"
                            >
                              <i className="fas fa-trash mr-1" /> Delete
                            </PostButton>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      </section>
    </>
  );
}
