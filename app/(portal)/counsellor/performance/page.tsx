import { PageHeader } from "@/components/ui";
import { reverse } from "@/http/urls";
import { localNow, localToday } from "@/lib/time";
import { refreshCounsellorPerformance } from "@/modules/dashboard/reports.service";
import { requirePermission } from "@/server/actor";
import { PerformanceLive } from "./live";

export const metadata = { title: "Counsellor Performance" };

export default async function CounsellorPerformancePage() {
  await requirePermission("performance");
  const defaultFrom = localNow().startOf("month").toISODate() ?? localToday();
  const defaultTo = localToday();
  const rows = await refreshCounsellorPerformance();
  return (
    <>
      <PageHeader title="Counsellor Performance" />
      <section className="content">
        <div className="container-fluid">
          <PerformanceLive
            initialRows={rows}
            pollUrl={reverse("counsellor_performance_data")}
            defaultFrom={defaultFrom}
            defaultTo={defaultTo}
          />
        </div>
      </section>
    </>
  );
}
