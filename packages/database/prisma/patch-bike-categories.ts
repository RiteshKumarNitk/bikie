// One-off, idempotent: creates the bike categories a Service Provider picks from when adding a
// bike (`GET /api/categories`, the "Category" dropdown in the app's Add bike form).
//
// `prisma/seed.ts` deliberately seeds no Category rows and there is no admin screen to create
// them, so on a fresh production database the dropdown is empty and no bike can be listed. This
// script inserts one Category per `BikeCategory` enum value that doesn't exist yet. It never
// updates or deletes an existing row (a category an admin already created or renamed is left
// exactly as it is), and re-running it changes nothing.
//
// ORDER MATTERS: deploy the `CategoriesScroller` empty-image guard to production FIRST — the
// homepage renders every category with next/image, which throws on the empty `imageUrl` used here.
//
// --- Run it against the PRODUCTION database ---
//
// The prod DB host only resolves inside the Compose network and the prod `DATABASE_URL` is in the
// running `web` container's env, so run it there:
//
//   cd /opt/bikie
//   git fetch origin app-release-fixes
//   git show origin/app-release-fixes:packages/database/prisma/patch-bike-categories.ts > /tmp/patch-bike-categories.ts
//   docker compose cp /tmp/patch-bike-categories.ts web:/app/packages/database/prisma/patch-bike-categories.ts
//   docker compose exec -w /app/packages/database web pnpm exec tsx prisma/patch-bike-categories.ts
//
// Locally against a dev DB: `corepack pnpm --filter @bikie/database db:patch:bike-categories`
// (reads apps/web/.env.local — do NOT use that against prod).

import { prisma } from "../src/client";

/** Display order = `sortOrder`. `type` is the unique key (`Category.type @unique`). */
export const BIKE_CATEGORIES = [
  { type: "SCOOTER", name: "Scooter", slug: "scooter" },
  { type: "CRUISER", name: "Cruiser", slug: "cruiser" },
  { type: "ROYAL_ENFIELD", name: "Royal Enfield", slug: "royal-enfield" },
  { type: "ADVENTURE", name: "Adventure", slug: "adventure" },
  { type: "TOURING", name: "Touring", slug: "touring" },
  { type: "SPORTS", name: "Sports", slug: "sports" },
  { type: "OFF_ROAD", name: "Off-road", slug: "off-road" },
  { type: "ELECTRIC", name: "Electric", slug: "electric" },
  { type: "LUXURY", name: "Luxury", slug: "luxury" },
] as const;

async function main() {
  const existing = await prisma.category.findMany({ select: { type: true, slug: true } });
  const takenTypes = new Set<string>(existing.map((c) => c.type));
  const takenSlugs = new Set<string>(existing.map((c) => c.slug));
  console.log(`Categories already on this database: ${existing.length}`);

  let created = 0;
  for (const [index, c] of BIKE_CATEGORIES.entries()) {
    if (takenTypes.has(c.type)) {
      console.log(`  skip ${c.type} (already exists)`);
      continue;
    }
    const slug = takenSlugs.has(c.slug) ? `${c.slug}-bikes` : c.slug;
    await prisma.category.create({
      data: { type: c.type, name: c.name, slug, imageUrl: "", sortOrder: index },
    });
    created += 1;
    console.log(`  created ${c.type} (${c.name})`);
  }

  const total = await prisma.category.count();
  console.log(`\nDone. Created ${created}; categories now: ${total}.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
