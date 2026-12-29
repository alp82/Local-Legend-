import { describe, expect, it } from '@jest/globals';

import { CAMP_BLURBS, LAIR_SCENARIOS } from '../army';
import { ARTIFACTS, BOSSES, NEXT_BOSS, oddsText } from '../bosses';
import { buildingUnlock } from '../buildingUnlocks';
import { CHEST_NAMES } from '../detours';
import { HEROES } from '../heroes';
import { BUILDING_BLURBS } from '../kingdomScene';
import { REVEAL_CAPTIONS } from '../mapReveal';
import { castleMovedDialog, moveCastleDialog } from '../powerDialogs';
import { MAP_POWER_TEXT, SPELL_ORDER, spellEffect } from '../powers';
import { type BuildingId, rules } from '../rules.generated';
import { TUTORIAL_STEPS } from '../tutorial';
import { UNIT_INFO } from '../units';

/** Every string anywhere inside a value. */
function strings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(strings);
  return [];
}

const TEXTS = strings([
  CAMP_BLURBS,
  LAIR_SCENARIOS,
  CHEST_NAMES,
  Object.values(HEROES).map((h) => [h.title, h.ability, h.detail, h.forWho]),
  BUILDING_BLURBS,
  (Object.keys(rules.buildings) as BuildingId[]).map(buildingUnlock),
  REVEAL_CAPTIONS,
  [moveCastleDialog()],
  (['no_land', 'not_your_land', 'once_a_day'] as const).map((reason) => castleMovedDialog({ ok: false, reason })),
  SPELL_ORDER.map(spellEffect),
  MAP_POWER_TEXT,
  TUTORIAL_STEPS.map((s) => [s.title, s.hint, s.done]),
  Object.values(UNIT_INFO).map((u) => u.about),
  Object.values(BOSSES).map((b) => [b.name, b.fights]),
  (['easy', 'good', 'hard', 'no'] as const).map((odds) => oddsText({ odds, perfects: 3 })),
  NEXT_BOSS,
  Object.values(ARTIFACTS).map((a) => [a.name, a.gives(20)]),
]);

describe('the words of the app (docs/words.md)', () => {
  it('use one word for each thing', () => {
    const wrong = /\b(realm|empire|territory|frontier|fog|garrison|soldiers?|troops?|caches?|spoils|constructions?|cells|deeds?)\b/i;
    expect(TEXTS.filter((t) => wrong.test(t))).toEqual([]);
  });

  it('use curly apostrophes', () => {
    expect(TEXTS.filter((t) => /[a-z]'/i.test(t))).toEqual([]);
  });
});
