// What the Ruler screen says about the levels ahead: which Ruler level unlocks what, read from the
// rules. A building opens at its unlock level; a higher building level waits for the Keep, which
// waits for the Ruler (rules.buildings.*.levels[].requiredRulerLevel), so units trained above
// level 1 come later than their building. A unit's Tiers II and III come at their own Ruler levels, or
// later when the building level needs a higher one.

import type { WeekGoals } from './economyApi';
import { unitPlural } from './units';
import { type BuildingId, rules, type UnitId } from './rules.generated';
import { type Tier, TIER_NAMES } from './troops';

/** What the Ruler screen pictures an unlock with. */
export type UnlockArt = { kind: 'unit'; id: UnitId; tier?: Tier } | { kind: 'building'; id: BuildingId } | { kind: 'mines' } | { kind: 'builder' };

export type UnlockItem = {
  /** "Knights", "Keep Lv 4". */
  name: string;
  /** "Stable Lv 3", "Archers"; null when there's nothing to add. */
  note: string | null;
  art: UnlockArt;
};

export type Unlock = {
  level: number;
  entries: UnlockItem[];
  /** Each entry in one line: "Knights (Stable Lv 3)". */
  items: string[];
};

/** The week's distance goals in one line: km walked, and the next goal or that all are reached. */
export function weekGoalLine(week: Pick<WeekGoals, 'km' | 'goals'>): string {
  const walked = `${(Math.floor(week.km * 10) / 10).toFixed(1)} km this week`;
  const next = week.goals.find((g) => !g.done);
  if (!next) return `${walked} · all goals reached`;
  const left = Math.max(0.1, Math.ceil((next.km - week.km) * 10) / 10);
  return `${walked} · ${left.toFixed(1)} km to the ${next.km} km goal (+${next.xp} XP)`;
}

/** Everything the rules unlock at each Ruler level, in level order. */
export function unlockLadder(): Unlock[] {
  const at = new Map<number, UnlockItem[]>();
  const add = (level: number, item: UnlockItem) => at.set(level, [...(at.get(level) ?? []), item]);

  const firstUnits = new Map<BuildingId, UnitId[]>();
  for (const id of Object.keys(rules.units) as UnitId[]) {
    const u = rules.units[id];
    if (u.buildingLevel === 1) firstUnits.set(u.building, [...(firstUnits.get(u.building) ?? []), id]);
    else
      add(rules.buildings[u.building].levels[u.buildingLevel - 1].requiredRulerLevel, {
        name: unitPlural(id),
        note: `${rules.buildings[u.building].name} Lv ${u.buildingLevel}`,
        art: { kind: 'unit', id },
      });
    for (const [tier, t] of [[2, u.tier2], [3, u.tier3]] as const) {
      const b = rules.buildings[u.building].levels[t.buildingLevel - 1];
      add(Math.max(t.rulerLevel, b.requiredRulerLevel, rules.buildings[u.building].unlockRulerLevel), {
        name: TIER_NAMES[tier][id].many,
        note: `${rules.buildings[u.building].name} Lv ${t.buildingLevel}`,
        art: { kind: 'unit', id, tier },
      });
    }
  }
  for (const id of Object.keys(rules.buildings) as BuildingId[]) {
    const b = rules.buildings[id];
    if (b.unlockRulerLevel <= 1) continue;
    const units = firstUnits.get(id);
    add(b.unlockRulerLevel, { name: b.name, note: units ? units.map(unitPlural).join(', ') : null, art: { kind: 'building', id } });
  }
  add(rules.mines.unlockRulerLevel, { name: 'Mines', note: null, art: { kind: 'mines' } });
  add(rules.construction.secondBuilderRulerLevel, { name: 'Build twice a day', note: null, art: { kind: 'builder' } });
  // The Keep's levels: each one raises the cap on every other building.
  for (const l of rules.buildings.keep.levels) {
    if (l.level > 1) add(l.requiredRulerLevel, { name: `Keep Lv ${l.level}`, note: null, art: { kind: 'building', id: 'keep' } });
  }

  return [...at.entries()]
    .sort(([a], [b]) => a - b)
    .map(([level, entries]) => ({ level, entries, items: entries.map((e) => (e.note ? `${e.name} (${e.note})` : e.name)) }));
}

/** The next `count` Ruler levels that unlock something, after `level`. */
export function nextUnlocks(level: number, count = 3): Unlock[] {
  return unlockLadder()
    .filter((u) => u.level > level)
    .slice(0, count);
}
