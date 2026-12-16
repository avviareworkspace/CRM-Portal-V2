import Link from "next/link";
import { redirect } from "next/navigation";
import { ClientForm } from "@/components/client-form";
import { Card, PageHeader } from "@/components/ui";
import { reverse } from "@/http/urls";
import { prisma } from "@/lib/prisma";
import { formatAdminReplyMessage } from "@/modules/notifications/coordination";
import { CounsellorNotificationForm } from "@/modules/notifications/notification.form";
import { fullName } from "@/modules/presenters";
import { requireAdmin } from "@/server/actor";
import { flash } from "@/server/flash";
import { formInput, formMarkup, type FormState } from "@/server/form";
import { readSearch, type SearchParams } from "@/server/request";

export const dynamic = "force-dynamic";
export const metadata = { title: "Send Notification" };

export default async function SendNotificationPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireAdmin();
  const search = await readSearch(searchParams);
  const preselected = search.counsellor && /^\d+$/.test(search.counsellor) ? Number(search.counsellor) : undefined;
  const leadId = search.leadId && /^\d+$/.test(search.leadId) ? Number(search.leadId) : null;
  const leadCode = search.leadCode ?? "";
  const leadName = search.leadName ?? "";
  const form = await CounsellorNotificationForm.create(preselected ? { initial: { counsellor: preselected } } : {});

  async function save(_state: FormState, fd: FormData): Promise<FormState> {
    "use server";
    const adminUser = await requireAdmin();
    const bound = await CounsellorNotificationForm.create(await formInput(fd));
    if (!(await bound.isValid())) {
      await flash("error", "Please fill the form properly!");
      return { markup: formMarkup(bound) };
    }
    const body = bound.cleaned_data.message;
    const storedMessage = leadId
      ? formatAdminReplyMessage({
          adminName: fullName(adminUser) || adminUser.email,
          leadId,
          leadCode,
          leadName,
          body,
        })
      : body;
    await prisma.notificationCounsellor.create({
      data: { counsellor_id: bound.cleaned_data.counsellor, message: storedMessage },
    });
    await flash("success", "Notification sent successfully!");
    redirect(reverse("admin_view_notifications"));
  }

  return (
    <>
      <PageHeader title="Send Notification" />
      <section className="content">
        <div className="container-fluid">
          <Card title="Send Notification to Counsellors">
            {leadId ? (
              <div className="alert alert-light border mb-3" style={{ borderLeft: "3px solid #0B7200" }}>
                Replying regarding lead <strong>{leadCode || `#${leadId}`}</strong>
                {leadName ? ` · ${leadName}` : ""}
              </div>
            ) : null}
            <ClientForm action={save} markup={formMarkup(form)} submitLabel="Send Notification" />
            <Link className="btn btn-secondary mt-3" href={reverse("admin_home")}>
              Cancel
            </Link>
          </Card>
        </div>
      </section>
    </>
  );
}
