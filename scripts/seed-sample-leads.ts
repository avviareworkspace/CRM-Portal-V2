import { prisma } from "../src/lib/prisma";
import { allocateLeadIds } from "../src/modules/leads/lead-ids";
import { attachTagsToImportedLeads, DEFAULT_TAG_SEEDS, seedDefaultTags } from "../src/modules/leads/tags.service";
import { seedReferenceData } from "../src/modules/reference/seeds";

const COUNT = Number(process.argv[2] ?? 100);

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Ayaan", "Krishna", "Ishaan",
  "Ananya", "Diya", "Saanvi", "Aadhya", "Kiara", "Myra", "Pari", "Riya", "Sneha", "Pooja",
  "Rohan", "Karan", "Nikhil", "Siddharth", "Rahul", "Manish", "Gaurav", "Harsh", "Pranav", "Varun",
  "Neha", "Priya", "Kavya", "Shruti", "Simran", "Tanya", "Muskan", "Nandini", "kritika", "Meera",
];

const LAST_NAMES = [
  "Sharma", "Verma", "Gupta", "Singh", "Kumar", "Patel", "Jain", "Agarwal", "Mishra", "Tiwari",
  "Yadav", "Chauhan", "Nair", "Mehta", "Malhotra", "Kapoor", "Bansal", "Saxena", "Joshi", "Rao",
];

const CITIES: Array<[string, string]> = [
  ["Noida", "Uttar Pradesh"],
  ["Delhi", "Delhi"],
  ["Ghaziabad", "Uttar Pradesh"],
  ["Gurugram", "Haryana"],
  ["Faridabad", "Haryana"],
  ["Lucknow", "Uttar Pradesh"],
  ["Meerut", "Uttar Pradesh"],
  ["Jaipur", "Rajasthan"],
  ["Agra", "Uttar Pradesh"],
  ["Kanpur", "Uttar Pradesh"],
];

const SCHOOLS = [
  "DPS Noida",
  "Amity International School",
  "Ryan International School",
  "Kendriya Vidyalaya",
  "Lotus Valley International",
  "Bal Bharati Public School",
  "Cambridge School Noida",
  "St. Xavier's High School",
  "DAV Public School",
  "Modern Public School",
];

const PG_COLLEGES = [
  "Delhi University",
  "CCS University",
  "AKTU Lucknow",
  "IP University",
  "Jamia Millia Islamia",
  "Lucknow University",
];

const COURSES: Array<{ name: string; isPg: boolean; gradCourses: string[] }> = [
  { name: "BBA", isPg: false, gradCourses: [] },
  { name: "BCA", isPg: false, gradCourses: [] },
  { name: "BCOM", isPg: false, gradCourses: [] },
  { name: "BJMC", isPg: false, gradCourses: [] },
  { name: "MCA", isPg: true, gradCourses: ["BCA", "B.Sc IT", "B.Sc CS"] },
  { name: "PGDM", isPg: true, gradCourses: ["BBA", "B.Com", "B.Tech", "BA"] },
];

const STATUSES = [
  "NEW",
  "NEW",
  "CONTACTED",
  "CONTACTED",
  "AWAITING_RESPONSE",
  "QUALIFIED",
  "COUNSELLING_SCHEDULED",
  "COUNSELLING_COMPLETED",
  "APPLICATION_IN_PROGRESS",
  "ADMISSION_OFFERED",
  "CONVERTED",
  "ON_HOLD",
];

const PRIORITIES = ["LOW", "MEDIUM", "MEDIUM", "HIGH", "URGENT"];

function pick<T>(arr: readonly T[], idx: number): T {
  return arr[idx % arr.length]!;
}

async function main() {
  if (!Number.isInteger(COUNT) || COUNT <= 0 || COUNT > 5000) {
    throw new Error(`Invalid count: ${COUNT}`);
  }

  await seedReferenceData();
  await seedDefaultTags();

  const [sources, counsellors, existingLeads] = await Promise.all([
    prisma.leadSource.findMany({ where: { is_active: true }, select: { id: true }, orderBy: { id: "asc" } }),
    prisma.counsellor.findMany({ where: { is_active: true }, select: { id: true }, orderBy: { id: "asc" } }),
    prisma.lead.findMany({ select: { phone: true } }),
  ]);

  if (!sources.length) throw new Error("No active lead sources found.");

  const usedPhones = new Set(existingLeads.map((l) => l.phone));
  let phoneSeq = 9810100001;
  const nextUniquePhone = () => {
    while (usedPhones.has(String(phoneSeq))) phoneSeq++;
    const p = String(phoneSeq++);
    usedPhones.add(p);
    return p;
  };

  const leadIds = await allocateLeadIds(COUNT);
  const now = Date.now();
  const rows: Array<Record<string, unknown>> = [];
  const tagsByCode = new Map<string, string[]>();

  for (let i = 0; i < COUNT; i++) {
    const firstRaw = pick(FIRST_NAMES, i * 3 + 1);
    const first = firstRaw.charAt(0).toUpperCase() + firstRaw.slice(1);
    const last = pick(LAST_NAMES, i * 7 + 3);
    const phone = nextUniquePhone();
    const alternatePhone = i % 3 !== 0 ? String(9710100001 + i) : "";
    const whatsappPhone = i % 5 !== 0 ? (i % 4 === 0 && alternatePhone ? alternatePhone : phone) : null;

    const course = pick(COURSES, i);
    const [city, state] = pick(CITIES, i * 2);
    const sourceId = pick(sources, i).id;
    const status = pick(STATUSES, i * 5);
    const priority = pick(PRIORITIES, i * 3);
    const assignedCounsellorId = counsellors.length && i % 10 < 7 ? pick(counsellors, i).id : null;
    const createdAt = new Date(now - (COUNT - i) * 3600 * 1000);
    const leadCode = leadIds[i]!;

    rows.push({
      lead_id: leadCode,
      first_name: first,
      last_name: last,
      email: `${first.toLowerCase()}.${last.toLowerCase()}.${i + 1}@example.com`,
      phone,
      alternate_phone: alternatePhone,
      whatsapp_phone: whatsappPhone,
      school_name: pick(SCHOOLS, i),
      graduation_status: course.isPg ? "YES" : "NO",
      graduation_course: course.isPg ? pick(course.gradCourses, i) : "Not Applicable",
      graduation_year: course.isPg ? 2023 + (i % 3) : null,
      graduation_college: course.isPg ? pick(PG_COLLEGES, i) : "Not Applicable",
      is_graduated: course.isPg ? "YES" : "NO",
      course_interested: course.name,
      industry: course.name === "PGDM" && i % 2 === 0 ? "IT / Services" : "",
      position: course.name === "PGDM" && i % 2 === 0 ? "Executive" : "",
      source_id: sourceId,
      status,
      priority,
      assigned_counsellor_id: assignedCounsellorId,
      city,
      state,
      country: "India",
      address: `${10 + (i % 90)}, Sector ${15 + (i % 50)}, ${city}`,
      notes: `Seeded sample inquiry for ${course.name} from ${city}.`,
      enrichment_notes: "",
      routing_reason: "",
      created_at: createdAt,
      updated_at: createdAt,
    });

    const tagList: string[] = [];
    if (i % 7 !== 0) {
      tagList.push(pick(DEFAULT_TAG_SEEDS, i).name);
      if (i % 2 === 0) {
        const second = pick(DEFAULT_TAG_SEEDS, i + 3).name;
        if (!tagList.includes(second)) tagList.push(second);
      }
    }
    if (tagList.length) tagsByCode.set(leadCode, tagList);
  }

  await prisma.lead.createMany({ data: rows as never });

  const inserted = await prisma.lead.findMany({
    where: { lead_id: { in: leadIds } },
    select: { id: true, lead_id: true },
  });

  await attachTagsToImportedLeads(
    inserted.map((l) => ({ leadId: l.id, tagNames: tagsByCode.get(l.lead_id) ?? [] })),
    null,
  );

  console.log(`Seeded ${inserted.length} sample leads (${leadIds[0]} .. ${leadIds[leadIds.length - 1]}).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
