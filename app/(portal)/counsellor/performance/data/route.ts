import { refreshCounsellorPerformance } from "@/modules/dashboard/reports.service";
import { requirePermission } from "@/server/actor";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  await requirePermission("performance");
  const url = new URL(request.url);
  const from = url.searchParams.get("from") ?? undefined;
  const to = url.searchParams.get("to") ?? undefined;
  try {
    return Response.json({
      updated_at: new Date().toISOString(),
      rows: await refreshCounsellorPerformance({ from, to }),
    });
  } catch {
    return Response.json({ error: "Unable to load performance data." }, { status: 500 });
  }
}
