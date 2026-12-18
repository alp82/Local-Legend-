// Reclaiming land with the army: a short panel over the map once the player picks a spot (the
// cells show in gold on the map), and the card to choose the army. Only land the player lost
// to the Mist, or fog fenced in by their own land, within 150 m of the spot; open Mist has to be
// walked (docs/camps.md). The server checks everything again and reclaims on arrival.

import { useState } from 'react';
import { Text, useWindowDimensions } from 'react-native';

import { marchMinutes, previewReclaimMarch, unitCount, type Units, unitsText } from '@/lib/army';
import type { Army, ReclaimPreview, SendResult } from '@/lib/armyApi';

import { UnitRows } from './camp-card';
import { Medallion } from './dialog-card';
import { lairStyles, MainButton, NamePlate, PLATE, popupWidth, PopupCard, RuledLine, SectionTitle, StatusBox, Versus } from './lair-ui';
import { MapPanel } from './map-panel';
import { UI } from './theme';

const FLAG = require('@/assets/ui/icon-flag.png');
const fmt = new Intl.NumberFormat('en-US');

const FAILURES: Record<string, string> = {
  no_home: 'Claim some land on foot first.',
  nothing_to_reclaim: 'There’s nothing to reclaim here any more.',
  army_away: 'Your army is out. Send it again when it’s home.',
  no_units: 'Choose some units to send.',
  not_enough_units: 'Some of those units aren’t in the garrison any more.',
  too_weak: 'Not enough Attack for this much land.',
};

/** What the land around the spot is: "9 fenced-in and 2 lost cells". */
function landText(p: ReclaimPreview): string {
  const parts = [];
  if (p.pocket > 0) parts.push(`${p.pocket} fenced-in`);
  if (p.lost > 0) parts.push(`${p.lost} lost`);
  return `${parts.join(' and ')} cell${p.pocket + p.lost === 1 ? '' : 's'}`;
}

/** How far the land is from home, if there's a home to march from. */
function farText(p: ReclaimPreview): string {
  return p.distanceM !== null ? ` · ${(p.distanceM / 1000).toFixed(1)} km from home` : '';
}

/** The panel over the map: what can be reclaimed around the spot, or why nothing can. */
export function ReclaimPanel({ preview, onChoose, onClose }: { preview: ReclaimPreview; onChoose: () => void; onClose: () => void }) {
  if (preview.cells.length === 0) {
    return (
      <MapPanel
        title="Nothing to reclaim here"
        text={`The army reclaims only land you lost to the Mist, or fog fenced in by your own land, within ${preview.radiusM} m. Open Mist has to be walked.`}
        onClose={onClose}
      />
    );
  }
  return (
    <MapPanel
      title="Reclaim this land"
      line={`${landText(preview)}${farText(preview)}`}
      text={`It takes ⚔ ${fmt.format(preview.required)} Attack to drive the Mist out.`}
      actions={[{ label: 'Choose the army', onPress: onChoose }]}
      onClose={onClose}
    />
  );
}

/** The army picker for a reclaim. */
export function ReclaimCard({
  preview,
  army,
  busy,
  onSend,
  onClose,
}: {
  preview: ReclaimPreview;
  army: Army;
  busy: boolean;
  onSend: (units: Units) => Promise<SendResult | null>;
  onClose: () => void;
}) {
  const { width } = useWindowDimensions();
  const garrison = army.garrison ?? {};
  const [units, setUnits] = useState<Units>({});
  const [message, setMessage] = useState<string | null>(null);
  const out = army.march && army.march.status !== 'home' ? army.march : null;
  const verdict = previewReclaimMarch(units, preview.required, army.rules);
  const minutes = marchMinutes(units, preview.distanceM ?? 0, army.rules);
  const canSend = !out && verdict.enough && !busy;
  const empty = unitCount(garrison) === 0;

  return (
    <PopupCard onClose={onClose}>
      <Medallion tone="gold" kicker="Reclaim" icon={FLAG} width={popupWidth(width)} />
      <NamePlate text="Lost land" color={PLATE.gold} />
      <RuledLine>{landText(preview)}</RuledLine>
      <Text style={lairStyles.blurb}>
        {`Your army drives the Mist out, and the land comes back as yours when they arrive. The Mist fights back: ${Math.round(army.rules.reclaimLoss * 100)}% of each unit sent falls, but never Archers.`}
      </Text>

      {out ? (
        <StatusBox text="Your army is out. Reclaim this when it’s home." />
      ) : empty ? (
        <StatusBox text="Your garrison is empty. Recruit units first." />
      ) : (
        <>
          <SectionTitle text="SEND YOUR ARMY" />
          <UnitRows garrison={garrison} units={units} onChange={setUnits} />
          <Versus
            attack={fmt.format(verdict.attack)}
            defense={fmt.format(preview.required)}
            attackColor={verdict.attack === 0 ? UI.muted : verdict.enough ? UI.good : UI.bad}
            attackLabel="Your Attack"
            defenseLabel="Needed"
            tone={verdict.attack === 0 ? 'plain' : verdict.enough ? 'good' : 'bad'}>
            {verdict.attack > 0 && (
              <Text style={[lairStyles.outcome, { color: verdict.enough ? UI.good : UI.bad }]} accessibilityLiveRegion="polite">
                {verdict.enough
                  ? unitCount(verdict.lost) === 0
                    ? '✓ Enough. No one would fall.'
                    : `✓ Enough. About ${unitsText(verdict.lost)} would fall.`
                  : `Not enough: ⚔ ${fmt.format(preview.required - verdict.attack)} more.`}
              </Text>
            )}
          </Versus>
          <Text style={lairStyles.tip}>Units out on a march don’t defend in Sunday’s surge.</Text>
          <MainButton
            label={minutes === null ? 'March out' : `March out · ${minutes} min each way`}
            disabled={!canSend}
            onPress={async () => {
              const r = await onSend(units);
              if (!r) return;
              if (r.ok) onClose();
              else setMessage(FAILURES[r.reason] ?? 'The army couldn’t march.');
            }}
          />
          {message && <Text style={lairStyles.message}>{message}</Text>}
        </>
      )}
    </PopupCard>
  );
}
