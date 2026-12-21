// What the app shows about Mist camps and marches: names, where a camp is, and
// a preview of a march before it's sent, using the same formulas as the server
// (supabase/migrations/*_mist_camps.sql, private.fight and private.send_army)
// with the settings the server sends. The server fights the real battle.

import type { ArmyRules, Camp, CampKind, LairPossibility, LairScenario, March } from './armyApi';
import { cellSizeM } from './geo';
import { troopName, type Troops, troopsTotal, unitOf, type TroopId } from './troops';

export const CAMP_NAMES: Record<CampKind, string> = {
  raiders: 'Mist raiders',
  warband: 'Monster warband',
  stronghold: 'Mist stronghold',
};

export const CAMP_BLURBS: Record<CampKind, string> = {
  raiders: 'A small lair. A few Pikemen are enough.',
  warband: 'A bigger lair with more monsters. Bring Archers.',
  stronghold: 'The toughest kind of lair, with the best loot.',
};

/** What a lair can hide: its `name` and `line` for the lair's card, and what the battle report says it `was`. */
export const LAIR_SCENARIOS: Record<LairScenario, { name: string; line: string; was?: string }> = {
  ordinary: { name: 'Ordinary lair', line: 'Nothing unusual about it.' },
  hoard: { name: 'Treasure hoard', line: 'A little stronger, with a lot more loot.', was: 'It was a treasure hoard.' },
  sleeping: { name: 'Sleeping monsters', line: 'Only half as strong, with the same loot.', was: 'The monsters were asleep.' },
  empty: { name: 'Empty lair', line: 'Very weak, but there’s no loot.', was: 'It was almost empty.' },
  warhost: { name: 'War host', line: 'Much stronger, with more loot.', was: 'It was a war host.' },
  trap: { name: 'Trap', line: 'It looks weak, but you lose a big part of your army and get nothing.' },
};

/**
 * What the lair could hide as the app shows it: the server's possibilities,
 * or just the truth once an army has fought there. Older servers send none:
 * then it's an ordinary lair.
 */
export function lairPossibilities(camp: Pick<Camp, 'possible' | 'scenario' | 'defense' | 'loot'>): LairPossibility[] {
  if (camp.scenario) return [{ scenario: camp.scenario, defense: camp.defense, loot: camp.loot }];
  return camp.possible?.length ? camp.possible : [{ scenario: 'ordinary', defense: camp.defense, loot: camp.loot }];
}

/** The lowest and highest Defense among the possibilities. */
export function defenseRange(possible: LairPossibility[]): [number, number] {
  const d = possible.map((p) => p.defense);
  return [Math.min(...d), Math.max(...d)];
}

/**
 * How much stronger and richer renown makes a lair, in whole percent: (1 + step)^renown − 1, as the
 * server places it (docs/camps.md, "Renown"). 8% a point when the server doesn't say.
 */
export function renownBonus(renown: number, step = 0.08): number {
  return Math.round(((1 + step) ** Math.max(0, renown) - 1) * 100);
}

/** "🛡 45" when sure, "🛡 14–113" when not. */
export function defenseText(possible: LairPossibility[]): string {
  const [lo, hi] = defenseRange(possible);
  return lo === hi ? `🛡 ${fmt.format(lo)}` : `🛡 ${fmt.format(lo)}–${fmt.format(hi)}`;
}

/**
 * The Watchtower level from which the lair shows only the truth, or null when
 * the player is there already (or the server didn't say).
 */
export function clearSightLevel(army: ArmyRules): number | null {
  const intel = army.lairIntel;
  if (!intel) return null;
  const level = intel.findIndex((n) => n <= 1);
  return level > (army.watchtower ?? 0) ? level : null;
}

export type MonsterId = 'goblin' | 'brute' | 'shaman' | 'elder';

/** The monsters of the Mist's lairs (UI Assets/Camp - Lair monsters.png). */
export const MONSTERS: Record<MonsterId, string> = {
  goblin: 'Goblin Trickster',
  brute: 'Rhino Brute',
  shaman: 'Storm Shaman',
  elder: 'Stone Elder',
};

/** Who lives in each kind of camp: the bigger the camp, the more of them. */
export const CAMP_MONSTERS: Record<CampKind, MonsterId[]> = {
  raiders: ['goblin', 'brute'],
  warband: ['goblin', 'brute', 'shaman'],
  stronghold: ['goblin', 'brute', 'shaman', 'elder'],
};

const SPOT_PLACES: Record<string, string> = {
  place: 'by a landmark',
  park: 'in a park',
  square: 'on a square',
  path: 'on a path',
};

const fmt = new Intl.NumberFormat('en-US');

/** Where the camp is: "at Planty Park", "in a park". */
export function campPlace(camp: Pick<Camp, 'name' | 'spotKind'>): string {
  if (camp.name) return `at ${camp.name}`;
  return SPOT_PLACES[camp.spotKind ?? ''] ?? 'in the Mist';
}

/** How many of each troop (each unit's tiers apart) go, fall or come home. */
export type Units = Troops;

/** The army's Attack: each troop's Attack (its tier's) times how many go. */
export function attackOf(units: Units): number {
  return troopsTotal(units, (s) => s.attack);
}

export function unitCount(units: Units): number {
  return (Object.values(units) as number[]).reduce((sum, n) => sum + (n ?? 0), 0);
}

/** Minutes to march `distanceM` one way, at the slowest sent unit's speed; null with no units. */
export function marchMinutes(units: Units, distanceM: number, army: ArmyRules): number | null {
  const speeds = (Object.keys(units) as TroopId[]).filter((u) => (units[u] ?? 0) > 0).map((u) => army.unitSpeedKmh[unitOf(u)] ?? 4);
  if (speeds.length === 0) return null;
  return Math.round(distanceM / ((Math.min(...speeds) * (1 + (army.speedBonus ?? 0)) * 1000) / 60));
}

export type BattlePreview = { won: boolean; attack: number; lossShare: number; lost: Units };

/** The battle as the server would fight it now; `led`: the player leads the charge. */
export function previewBattle(units: Units, defense: number, army: ArmyRules, led = false): BattlePreview {
  const attack = Math.round(attackOf(units) * (1 + (led ? army.leadBonus : 0)) * (1 + (army.attackBonus ?? 0)) * 100) / 100;
  const won = attack > 0 && attack >= defense;
  const lossShare = won
    ? Math.min(army.winLossMax, Math.max(army.winLossMin, army.winLossScale * (defense / Math.max(attack, 1)) ** 2))
    : army.defeatLoss;
  const lost: Units = {};
  for (const u of Object.keys(units) as TroopId[]) {
    const n = units[u] ?? 0;
    if (n > 0) lost[u] = army.neverLost.includes(unitOf(u)) ? 0 : Math.floor(n * lossShare);
  }
  return { won, attack, lossShare, lost };
}

export type LairPreview = BattlePreview & { scenario: LairScenario; trap: boolean };

/**
 * The battle against each thing the lair could hide. A trap springs whatever
 * the Attack: no win, and its trapLoss of every unit falls, Archers too.
 */
export function previewLair(units: Units, possible: LairPossibility[], army: ArmyRules, led = false): LairPreview[] {
  return possible.map((p) => {
    if (p.scenario !== 'trap') return { ...previewBattle(units, p.defense, army, led), scenario: p.scenario, trap: false };
    const lossShare = army.trapLoss ?? 0.5;
    const lost: Units = {};
    for (const u of Object.keys(units) as TroopId[]) {
      const n = units[u] ?? 0;
      if (n > 0) lost[u] = Math.floor(n * lossShare);
    }
    const attack = previewBattle(units, p.defense, army, led).attack;
    return { won: false, attack, lossShare, lost, scenario: 'trap', trap: true };
  });
}

export type MarchPhase = {
  status: March['status'];
  /** Where the army is along home → camp: 0 at home, 1 at the camp. */
  along: number;
  /** When the current leg ends (ISO time), or null once home. */
  until: string | null;
};

/** Where a march is at `now`: out to the camp, back home, or home. */
export function marchPhase(march: March, now: number): MarchPhase {
  const t0 = Date.parse(march.departedAt);
  const t1 = Date.parse(march.arriveAt);
  const t2 = Date.parse(march.returnAt);
  if (now >= t2 || march.status === 'home') return { status: 'home', along: 0, until: null };
  if (now < t1) return { status: 'marching', along: Math.max(0, (now - t0) / Math.max(1, t1 - t0)), until: march.arriveAt };
  return { status: 'returning', along: Math.max(0, 1 - (now - t1) / Math.max(1, t2 - t1)), until: march.returnAt };
}

/** "12 Shieldwardens and 5 Archers". */
export function unitsText(units: Units): string {
  const parts = (Object.keys(units) as TroopId[])
    .filter((u) => (units[u] ?? 0) > 0)
    .map((u) => `${units[u]} ${troopName(u, units[u])}`);
  if (parts.length <= 1) return parts[0] ?? 'no units';
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Camps as map features: the icon by kind (grey once defeated), labeled with their Defense (a range while unsure). */
export function campsJson(camps: Camp[]): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: camps.map((c) => ({
      type: 'Feature',
      properties: {
        id: c.id,
        icon: c.defeated ? `camp-${c.kind}-defeated` : `camp-${c.kind}`,
        label: c.defeated ? '✓' : defenseText(lairPossibilities(c)),
        defeated: c.defeated,
      },
      geometry: { type: 'Point', coordinates: [c.lng, c.lat] },
    })),
  });
}

/** Where a march goes: its camp, or the spot it reclaims around. */
export function marchTarget(march: March, camps: Camp[]): { lat: number; lng: number } | null {
  if (march.kind === 'reclaim') return march.target;
  return camps.find((c) => c.id === march.campId) ?? null;
}

/** The march as map features: the route home → target and the army along it, or nothing once home. */
export function marchJson(march: March | null, camps: Camp[], home: { lat: number; lng: number } | null, now: number): string {
  const camp = march && marchTarget(march, camps);
  const phase = march ? marchPhase(march, now) : null;
  if (!march || !camp || !home || !phase || phase.status === 'home') return JSON.stringify({ type: 'FeatureCollection', features: [] });
  const lng = home.lng + (camp.lng - home.lng) * phase.along;
  const lat = home.lat + (camp.lat - home.lat) * phase.along;
  return JSON.stringify({
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { kind: 'route' }, geometry: { type: 'LineString', coordinates: [[home.lng, home.lat], [camp.lng, camp.lat]] } },
      { type: 'Feature', properties: { kind: 'army' }, geometry: { type: 'Point', coordinates: [lng, lat] } },
    ],
  });
}

const CELLS = 2 ** 21;

/** The latitude of a row's upper edge, for zoom 21 cells. */
const rowLat = (j: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * j) / CELLS))) * 180) / Math.PI;

/** How much land zoom 21 cells cover, in square meters. */
export function cellsM2(cells: number[]): number {
  return cells.reduce((sum, cell) => sum + cellSizeM(rowLat((cell % CELLS) + 0.5)) ** 2, 0);
}

/** A zoom 21 cell (x × 2^21 + y) as a GeoJSON ring of [lng, lat]. */
function cellRing(cell: number): [number, number][] {
  const x = Math.floor(cell / CELLS);
  const y = cell % CELLS;
  const lng = (i: number) => (i / CELLS) * 360 - 180;
  const lat = rowLat;
  return [
    [lng(x), lat(y)],
    [lng(x + 1), lat(y)],
    [lng(x + 1), lat(y + 1)],
    [lng(x), lat(y + 1)],
    [lng(x), lat(y)],
  ];
}

/** The cells an army could reclaim, as map polygons. */
export function cellsJson(cells: number[]): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: cells.map((c) => ({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [cellRing(c)] } })),
  });
}

export type ReclaimVerdict = { enough: boolean; attack: number; lost: Units };

/** Whether `units` can reclaim land needing `required` Attack, and how many would fall. */
export function previewReclaimMarch(units: Units, required: number, army: ArmyRules): ReclaimVerdict {
  const attack = attackOf(units);
  const lost: Units = {};
  for (const u of Object.keys(units) as TroopId[]) {
    const n = units[u] ?? 0;
    if (n > 0) lost[u] = army.neverLost.includes(unitOf(u)) ? 0 : Math.floor(n * army.reclaimLoss);
  }
  return { enough: attack > 0 && attack >= required, attack, lost };
}
