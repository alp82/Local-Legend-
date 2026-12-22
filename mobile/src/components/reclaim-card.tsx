// Reclaiming land with the army: a short panel over the map once the player picks a spot (the
// cells show in gold on the map), and the card to choose the army. Only land the player lost
// to the Mist, or Mist fenced in by their own land, within 150 m of the spot; open Mist has to be
// walked (docs/camps.md). The server checks everything again and reclaims on arrival.

import { useState } from 'react';
import { Text, useWindowDimensions } from 'react-native';

import { useLandUnit } from '@/hooks/use-land-unit';
import { cellsM2, marchMinutes, previewReclaimMarch, unitCount, type Units, unitsText } from '@/lib/army';
import type { Army, ReclaimPreview, SendResult } from '@/lib/armyApi';
import { landSize } from '@/lib/format';

import { UnitRows } from './camp-card';
import { Medallion } from './dialog-card';
import { lairStyles, MainButton, NamePlate, PLATE, popupWidth, PopupCard, RuledLine, SectionTitle, StatusBox, Versus } from './lair-ui';
import { MapPanel } from './map-panel';
import { UI } from './theme';

const FLAG = require('@/assets/hud/banner.png');
const fmt = new Intl.NumberFormat('en-US');

const FAILURES: Record<string, string> = {
  no_home: 'Go for a walk to claim land first.',
  nothing_to_reclaim: 'There’s nothing left to reclaim here.',
  army_away: 'Your army is out. Try again when it’s home.',
  no_units: 'Choose the units to send.',
  not_enough_units: 'Some of these units aren’t home any more.',
  too_weak: 'You need more Attack for this much land.',
};

/** How far the land is from home, if there's a home to march from. */
function farText(p: ReclaimPreview): string {
  return p.distanceM !== null ? ` · ${(p.distanceM / 1000).toFixed(1)} km from home` : '';
}

/** The panel over the map: what can be reclaimed around the spot, or why nothing can. */
export function ReclaimPanel({ preview, onChoose, onClose }: { preview: ReclaimPreview; onChoose: () => void; onClose: () => void }) {
  const unit = useLandUnit();
  if (preview.cells.length === 0) {
    return (
      <MapPanel
        title="Nothing to reclaim here"
        text="You can reclaim land the Mist took, or Mist surrounded by your land."
        onClose={onClose}
      />
    );
  }
  return (
    <MapPanel
      title="Reclaim this land"
      line={`${landSize(cellsM2(preview.cells), unit)}${farText(preview)}`}
      text={`Your army needs ${fmt.format(preview.required)} Attack.`}
      actions={[{ label: 'Choose units', onPress: onChoose }]}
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
  const unit = useLandUnit();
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
      <RuledLine>{landSize(cellsM2(preview.cells), unit)}</RuledLine>
      <Text style={lairStyles.blurb}>
        {`The land is yours again when your army gets there. You lose ${Math.round(army.rules.reclaimLoss * 100)}% of the units you send, but never Archers.`}
      </Text>

      {out ? (
        <StatusBox text="Your army is out. You can reclaim this when it’s home." />
      ) : empty ? (
        <StatusBox text="You have no units at home. Recruit some first." />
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
                    ? '✓ Enough. You’d lose no one.'
                    : `✓ Enough. You’d lose about ${unitsText(verdict.lost)}.`
                  : `You need ${fmt.format(preview.required - verdict.attack)} more.`}
              </Text>
            )}
          </Versus>
          <Text style={lairStyles.tip}>Units you send can’t defend until they’re back.</Text>
          <MainButton
            label={minutes === null ? 'Send army' : `Send army · ${minutes} min each way`}
            disabled={!canSend}
            onPress={async () => {
              const r = await onSend(units);
              if (!r) return;
              if (r.ok) onClose();
              else setMessage(FAILURES[r.reason] ?? 'Something went wrong. Try again.');
            }}
          />
          {message && <Text style={lairStyles.message}>{message}</Text>}
        </>
      )}
    </PopupCard>
  );
}
