// The Legend map's state on the map screen: whether it shows, its tile URL, and the
// requests that get unpainted tiles painted.
//
// - The switches (kill switch, tile version) come from the server and are kept in local
//   storage, so the map still shows cached tiles offline.
// - The tiles on screen and a ring around them are requested when that set of tiles
//   changes, not on every camera move (the walking camera moves every second or so). The
//   server queues the ones never painted near the player's own ground, within its limits.
// - While tiles on screen are being painted the request repeats, backing off from 1.5 s to
//   15 s, until no requested tile got painted for STALL_LIMIT_MS (lib/legendMapTiles.ts,
//   nextPoll). Then "Painting the map" goes away; the next pan or return to the app asks again.
// - MapLibre doesn't fetch a missing tile again while it stays in view, so when a pending
//   tile on screen becomes ready, `revision` changes and the layer is mounted afresh under a
//   new source id (painted tiles come back from MapLibre's cache, without the network).
// - Label files are loaded only for tiles the server reports painted.
// - A new player has no ground yet, so nothing near them would be painted until their first
//   walk. useLegendMapStart tells the server where they are as soon as the app knows.
import { OfflineManager } from '@maplibre/maplibre-react-native';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { fetchLegendMapConfig, requestLegendMapTiles, setLegendMapStart, type LegendMapConfig } from '@/lib/legendMapApi';
import {
  legendMapLabelUrl,
  legendMapTileUrl,
  labelsGeoJSON,
  nextPoll,
  tileKey,
  tileSetKey,
  tilesForView,
  tilesOfSetKey,
  type LegendMapLabel,
  type PollState,
  type TileZXY,
} from '@/lib/legendMapTiles';
import type { BBox } from '@/lib/sitesApi';

const DEBOUNCE_MS = 400;
const CONFIG_KEY = 'legendMapConfig';
const NO_LABELS = labelsGeoJSON([]);
/** Label files kept in memory (a few hundred bytes each). */
const LABEL_CACHE_MAX = 1500;
/**
 * MapLibre's on-device tile cache. The default (50 MB) holds about 400 painted tiles, less
 * than a tester's home area with the street map tiles beside it, so tiles would be fetched
 * again on every visit.
 */
const AMBIENT_CACHE_BYTES = 200 * 1024 * 1024;

export type LegendMapState = {
  /** Raster tile URL template, or null when the server switched the Legend map off. */
  tiles: string | null;
  /** The player's switch. Off hides the layer without unmounting it. */
  visible: boolean;
  /** Changes when tiles on screen were painted since the layer was mounted. */
  revision: number;
  /** The road and water names of the tiles around the view, as GeoJSON (from the tiles' label files). */
  labels: string;
  /** Tiles of the last request still being painted. */
  pending: number;
  /** Of those, the ones on screen. */
  pendingOnScreen: number;
  /** A limit kept tiles from being queued (daily cap, global limit, full queue). */
  capped: boolean;
  error: string | null;
  /** Asks for the tiles on screen again, with a fresh stall limit. */
  refresh: () => void;
};

function storedConfig(): LegendMapConfig | null {
  try {
    // (the earlier name's cached config still shows the map offline right after the update; remove after December 2026)
    const raw = globalThis.localStorage?.getItem(CONFIG_KEY) ?? globalThis.localStorage?.getItem('fantasyConfig');
    return raw ? (JSON.parse(raw) as LegendMapConfig) : null;
  } catch {
    return null;
  }
}

export function useLegendMap(
  view: { bounds: BBox; zoom: number } | null,
  wanted: boolean,
  supabaseUrl: string | undefined,
): LegendMapState {
  const [config, setConfig] = useState<LegendMapConfig | null>(storedConfig);
  const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState<string[]>([]);
  const [pendingOnScreen, setPendingOnScreen] = useState(0);
  const [capped, setCapped] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pollTick, setPollTick] = useState(0);
  /** Tiles reported unpainted since the layer was last mounted: MapLibre may hold a failed fetch for any of them. */
  const unpainted = useRef(new Set<string>());
  /** Polling for the current tile set; reset only when the set changes. */
  const poll = useRef<{ key: string; state: PollState | null }>({ key: '', state: null });
  /** Label files of one tile version by tile key (only painted tiles are asked for). */
  const labelFiles = useRef({ url: '', files: new Map<string, LegendMapLabel[]>() });
  const [labels, setLabels] = useState(NO_LABELS);

  /** Loads the label files of painted tiles not loaded yet, then shows those of the tiles around the view. */
  const showLabels = useEffectEvent(async (url: string, tiles: TileZXY[], ready: TileZXY[]) => {
    // a new tile version has new label files
    if (labelFiles.current.url !== url) labelFiles.current = { url, files: new Map() };
    const { files } = labelFiles.current;
    await Promise.all(
      ready
        .filter((t) => !files.has(tileKey(t)))
        .map(async (t) => {
          try {
            const res = await fetch(legendMapLabelUrl(url, t));
            if (res.ok) files.set(tileKey(t), (await res.json()) as LegendMapLabel[]);
          } catch {
            // offline: keep what is known
          }
        }),
    );
    while (files.size > LABEL_CACHE_MAX) files.delete(files.keys().next().value!);
    const json = labelsGeoJSON(tiles.map((t) => files.get(tileKey(t)) ?? []));
    setLabels((cur) => (cur === json ? cur : json));
  });

  const loadConfig = useEffectEvent(() => {
    fetchLegendMapConfig().then(
      (c) => {
        setConfig(c);
        globalThis.localStorage?.setItem(CONFIG_KEY, JSON.stringify(c));
      },
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  });
  const refresh = () => {
    poll.current = { key: '', state: null };
    setPollTick((t) => t + 1);
  };
  useEffect(() => {
    OfflineManager.setMaximumAmbientCacheSize(AMBIENT_CACHE_BYTES).catch(() => {});
    loadConfig();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      loadConfig();
      // tiles painted while the app was away: ask again, with a fresh stall limit
      poll.current = { key: '', state: null };
      setPollTick((t) => t + 1);
    });
    return () => sub.remove();
  }, []);

  const available = !!config?.enabled && !!supabaseUrl;
  const on = wanted && available;
  const tileUrl = available && config && supabaseUrl ? legendMapTileUrl(supabaseUrl, config.bucket, config.version) : null;
  // The set of tiles the view needs, independent of their order: a camera move inside the
  // same tiles changes nothing here.
  let setKey = '';
  if (view) {
    const { tiles, visible } = tilesForView(view.bounds, view.zoom);
    if (tiles.length > 0) setKey = tileSetKey(tiles, visible);
  }

  useEffect(() => {
    if (!on || !setKey || !tileUrl) return;
    const { tiles, visible } = tilesOfSetKey(setKey);
    if (poll.current.key !== setKey) poll.current = { key: setKey, state: null };
    let cancelled = false;
    let pollTimer: ReturnType<typeof setTimeout> | null = null;
    const timer = setTimeout(() => {
      requestLegendMapTiles(tiles, visible).then(
        (r) => {
          if (cancelled) return;
          const now = r.pending.map(tileKey);
          const onScreen = new Set(tiles.slice(0, visible).map(tileKey));
          // A tile on screen reported unpainted since the layer mounted is painted now: mount it
          // afresh so MapLibre fetches it again. The new mount has fetched nothing that's
          // unpainted yet, so only the tiles still pending are kept.
          if (r.ready.some((t) => onScreen.has(tileKey(t)) && unpainted.current.has(tileKey(t)))) {
            setRevision((v) => v + 1);
            unpainted.current = new Set(now);
          } else for (const k of now) unpainted.current.add(k);
          const waiting = now.filter((k) => onScreen.has(k)).length;
          setPending(now);
          setPendingOnScreen(waiting);
          setCapped(r.capped && r.reason !== 'throttled');
          setError(null);
          if (!r.enabled) setConfig((c) => (c ? { ...c, enabled: false } : c));
          showLabels(tileUrl, tiles, r.ready);
          // Ask again only for tiles on screen being painted (or a call that came too soon).
          const next = nextPoll(poll.current.state, Date.now(), waiting > 0 || r.reason === 'throttled', now.length);
          poll.current = { key: setKey, state: next.state };
          if (next.delayMs !== null) pollTimer = setTimeout(() => !cancelled && setPollTick((t) => t + 1), next.delayMs);
          // given up waiting: don't show "Painting the map" for tiles nobody is waiting for any more
          else setPendingOnScreen(0);
        },
        (e: unknown) => {
          if (cancelled) return;
          setError(e instanceof Error ? e.message : String(e));
          showLabels(tileUrl, tiles, []); // offline: the label files loaded before still show
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      if (pollTimer) clearTimeout(pollTimer);
    };
  }, [on, tileUrl, setKey, pollTick]);

  return {
    tiles: tileUrl,
    visible: wanted,
    revision,
    labels,
    pending: pending.length,
    pendingOnScreen: on ? pendingOnScreen : 0,
    capped,
    error,
    refresh,
  };
}

/**
 * Tells the server where a player with no land is (set_legend_map_start, once per position):
 * it counts as their own ground until their first walk, so the streets around them are painted
 * before they've walked them, and the tiles around it are queued at once. Then `onSent` (the
 * map's refresh) asks for the tiles on screen again, now near the player's ground.
 * Pass null once they have land (their land is their ground), and while the position is unknown.
 */
export function useLegendMapStart(at: [number, number] | null, onSent: () => void) {
  const key = at ? `${at[0].toFixed(4)},${at[1].toFixed(4)}` : '';
  const send = useEffectEvent(() => {
    if (!at) return undefined;
    let cancelled = false;
    setLegendMapStart(at).then(
      (r) => {
        if (!cancelled && r.ok) onSent();
      },
      () => {}, // offline: the app's next start sends it again
    );
    return () => {
      cancelled = true;
    };
  });
  useEffect(() => (key ? send() : undefined), [key]);
}
