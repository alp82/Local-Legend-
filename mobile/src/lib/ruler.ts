// What the Ruler screen says about the levels ahead: which Ruler level unlocks what, read from the
// rules. A building opens at its unlock level; a higher building level waits for the Keep, which
// waits for the Ruler (rules.buildings.*.levels[].requiredRulerLevel), so units trained above
// level 1 come later than their building.

import { unitPlural } from './units';
import { type BuildingId, rules, type UnitId } from './rules.generated';

export type Unlock = { level: number; items: string[] };

/** Everything the rules unlock at each Ruler level, in level order. */
export function unlockLadder(): Unlock[] {
  const at = new Map<number, string[]>();
  const add = (level: number, item: string) => at.set(level, [...(at.get(level) ?? []), item]);

  const firstUnits = new Map<BuildingId, UnitId[]>();
  for (const id of Object.keys(rules.units) as UnitId[]) {
    const u = rules.units[id];
    if (u.buildingLevel === 1) firstUnits.set(u.building, [...(firstUnits.get(u.building) ?? []), id]);
    else add(rules.buildings[u.building].levels[u.buildingLevel - 1].requiredRulerLevel, `${unitPlural(id)} (${rules.buildings[u.building].name} Lv ${u.buildingLevel})`);
  }
  for (const id of Object.keys(rules.buildings) as BuildingId[]) {
    const b = rules.buildings[id];
    if (b.unlockRulerLevel <= 1) continue;
    const units = firstUnits.get(id);
    add(b.unlockRulerLevel, units ? `${b.name} (${units.map(unitPlural).join(', ')})` : b.name);
  }
  add(rules.mines.unlockRulerLevel, 'Mines');
  add(rules.construction.secondBuilderRulerLevel, 'A second construction a day');
  // The Keep's levels: each one raises the cap on every other building.
  for (const l of rules.buildings.keep.levels) if (l.level > 1) add(l.requiredRulerLevel, `Keep Lv ${l.level}`);

  return [...at.entries()].sort(([a], [b]) => a - b).map(([level, items]) => ({ level, items }));
}

/** The next `count` Ruler levels that unlock something, after `level`. */
export function nextUnlocks(level: number, count = 3): Unlock[] {
  return unlockLadder()
    .filter((u) => u.level > level)
    .slice(0, count);
}
