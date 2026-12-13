import type { BikeCityDTO } from "@bikie/types";

/** Merges per-city bike counts whose names differ only by case/spacing ("Goa", "goa ", "GOA")
 * into one entry, named by its most-used spelling, sorted by bike count (then name). The bike
 * search's `city` filter is a case-insensitive equals, so any merged name finds all of them. */
export function mergeBikeCities(rows: Array<{ city: string; count: number }>): BikeCityDTO[] {
  const groups = new Map<string, { total: number; spellings: Map<string, number> }>();
  for (const row of rows) {
    const name = row.city.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { total: 0, spellings: new Map<string, number>() };
    group.total += row.count;
    group.spellings.set(name, (group.spellings.get(name) ?? 0) + row.count);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map((g) => ({
      city: [...g.spellings.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0],
      count: g.total,
    }))
    .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city));
}
