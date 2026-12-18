import { useRef, useState } from 'react';

import { errorText } from '@/lib/errors';
import { freshCells } from '@/lib/freshLand';
import { addLand, type GridLand, landOf, landOfCells, NO_LAND, polygonsOfLand, withoutLand } from '@/lib/gridLand';
import { unsettledWalks } from '@/lib/queue';
import { fetchTerritory, type Territory, type TerritoryGeoJSON } from '@/lib/territoryApi';

const NOTHING: TerritoryGeoJSON = { type: 'FeatureCollection', features: [] };

/** Redrawing the Mist may take at most this share of the time while walking (a huge realm waits for a later fix). */
const DRAW_SHARE = 1 / 20;
/** At least this long between redraws, in ms, so one opening fades before the next begins (map-layers.tsx). */
const DRAW_GAP_MS = 2000;

type Land = {
  /** What the server last said: the land that counts. */
  territory: Territory | null;
  /** The land to draw free of the Mist: the server's, and what the walk in progress just cleared. */
  claimed: TerritoryGeoJSON | undefined;
  /** The part that just opened, for the Mist to fade off it. */
  opened: TerritoryGeoJSON;
};

/**
 * The player's land, opening as they walk. `load` asks the server for it; `walked`, called with
 * each new GPS fix, opens the Mist along the walk without waiting for the server, which decides
 * about a stretch only 2 minutes later (lib/freshLand.ts). Once the server has decided, its
 * answer is what shows.
 */
export function useLand(stripM: number) {
  const [land, setLand] = useState<Land>({ territory: null, claimed: undefined, opened: NOTHING });
  const [error, setError] = useState<string | null>(null);
  /** The server's land, and just before when it was asked for. `cells` is null when it can't be read as cells. */
  const server = useRef<{ territory: Territory; cells: GridLand | null; asOf: number } | null>(null);
  const shown = useRef<GridLand | null>(null);
  const drawnAt = useRef(0);
  const asked = useRef(0);

  function draw() {
    const from = server.current;
    if (!from) return;
    drawnAt.current = Date.now();
    const { territory, cells } = from;
    if (!cells) {
      setLand((cur) => ({ ...cur, territory, claimed: territory.claimed }));
      return;
    }
    const fresh = withoutLand(landOfCells(freshCells(unsettledWalks(from.asOf), stripM)), cells);
    const next = fresh.size > 0 ? addLand(cells, fresh) : cells;
    const before = shown.current;
    shown.current = next;
    const opened = before ? withoutLand(next, before) : NO_LAND;
    // Nothing opened or closed: keep the old shape, so the map doesn't rebuild the Mist.
    const same = before !== null && opened.size === 0 && withoutLand(before, next).size === 0;
    setLand((cur) => ({
      territory:
        cur.territory && cur.territory.totalCells === territory.totalCells && cur.territory.areaM2 === territory.areaM2 ? cur.territory : territory,
      claimed: same && cur.claimed ? cur.claimed : fresh.size > 0 ? polygonsOfLand(next) : territory.claimed,
      opened: opened.size > 0 ? polygonsOfLand(opened) : cur.opened,
    }));
  }

  function load() {
    const asOf = Date.now();
    const ask = ++asked.current;
    fetchTerritory().then(
      (territory) => {
        setError(null);
        // An older answer that comes after a newer one would close land again.
        if (ask !== asked.current) return;
        server.current = { territory, cells: landOf(territory.claimed), asOf };
        draw();
      },
      (e: unknown) => setError(errorText(e)),
    );
  }

  /** New GPS fixes: opens the Mist along them. `drawMs` is how long the map last took to rebuild it. */
  function walked(drawMs: number) {
    if (Date.now() - drawnAt.current >= Math.max(DRAW_GAP_MS, drawMs / DRAW_SHARE)) draw();
  }

  return { ...land, error, load, walked };
}
