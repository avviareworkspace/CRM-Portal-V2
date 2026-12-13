import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { syncFromPortalDatabase } from "../src/modules/integrations/portal-backfill.service";

async function main() {
  const result = await syncFromPortalDatabase();
  console.log("Portal sync completed:", result);
  await prisma.$disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await prisma.$disconnect();
  process.exit(1);
});
