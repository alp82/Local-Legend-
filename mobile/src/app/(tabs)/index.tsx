import { Camera, type CameraRef, Map, NativeUserLocation } from '@maplibre/maplibre-react-native';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, AppState, Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  CampsLayer,
  DetoursLayer,
  FogLayer,
  GridLayer,
  HomeLayer,
  mineIcon,
  MistFrontLayer,
  type MistLevel,
  MysteryLayer,
  ParchmentLayer,
  PowersLayer,
  ReclaimLayer,
  RevealLayer,
  SitesLayer,
  TerritoryLayer,
  TrackLayer,
} from '@/components/map-layers';
import { type Dialog, DialogCard } from '@/components/dialog-card';
import { LegendMapLayer } from '@/components/legend-map-layer';
import { LevelUpCard } from '@/components/level-up-card';
import { MapCompass, type MapCompassRef } from '@/components/map-compass';
import { MysteryCard, RevealAsk, RevealOverlay } from '@/components/map-reveal';
import { PerfReadout, type PerfStats } from '@/components/perf-readout';
import { GameHud } from '@/components/game-hud';
import { HeroMapMarker } from '@/components/hero-map-marker';
import { MapStats, type WalkAction, WalkBar } from '@/components/walk-bar';
import { MineCard } from '@/components/mine-card';
import { NewsCard } from '@/components/news-card';
import { CacheCard } from '@/components/cache-card';
import { CampCard } from '@/components/camp-card';
import { MarchReport } from '@/components/march-report';
import { ReclaimCard, ReclaimPanel } from '@/components/reclaim-card';
import { previewReclaim, type ReclaimPreview } from '@/lib/armyApi';
import { useArmy } from '@/hooks/use-army';
import { CAMP_NAMES, campsJson, cellsJson, marchJson, marchPhase } from '@/lib/army';
import { mineForSite } from '@/lib/mines';
import { FONT, RADIUS, UI } from '@/components/theme';
import { useDetours } from '@/hooks/use-detours';
import { useEconomy } from '@/hooks/use-economy';
import { useBuildingLevels } from '@/hooks/use-building-levels';
import { useHome } from '@/hooks/use-home';
import { useLand } from '@/hooks/use-land';
import { useLevelUps } from '@/hooks/use-level-ups';
import { useMapAsk } from '@/hooks/use-map-ask';
import { useMineLevels } from '@/hooks/use-mine-levels';
import { useSettled } from '@/hooks/use-settled';
import { useReportTutorial, useTutorialAsk, useTutorialStep } from '@/hooks/use-tutorial';
import { useLegendMap, useLegendMapStart } from '@/hooks/use-legend-map';
import { useFollowCamera } from '@/hooks/use-follow-camera';
import { useFirstMines } from '@/hooks/use-first-mines';
import { finishMapReveal, useMapReveal, usePlayerPosition } from '@/hooks/use-map-reveal';
import { useRuler } from '@/hooks/use-ruler';
import { useNews } from '@/hooks/use-news';
import { usePowers } from '@/hooks/use-powers';
import { aimDialog, beaconDialog, castDialog, spellDialog } from '@/lib/powerDialogs';
import { MAP_POWER_TEXT, type MapPower, mapPowers, zonesJson } from '@/lib/powers';
import { castSpell, placeBeacon } from '@/lib/powersApi';
import { artTier, formatResources } from '@/lib/kingdom';
import { rules } from '@/lib/rules.generated';
import { useSites } from '@/hooks/use-sites';
import { getKv, onQueueEvent, setKv } from '@/lib/db';
import { cachePlace, detoursJson } from '@/lib/detours';
import type { DetourOffer } from '@/lib/detoursApi';
import { useDebugSettings } from '@/lib/debugSettings';
import { fakeWorld, type FakeWorld } from '@/lib/fakeTerritory';
import { celebrate } from '@/lib/feedback';
import { walkStripM } from '@/lib/freshLand';
import { buildFog, cellGridLines, geometryStats } from '@/lib/geo';
import { LOOKING_CAPTION, mysteryJson, NO_MINES_CAPTION, REVEAL_CAPTIONS } from '@/lib/mapReveal';
import { buildMistBands } from '@/lib/mistBands';
import { pendingTrack } from '@/lib/queue';
import type { BBox, Site } from '@/lib/sitesApi';
import { siteType } from '@/lib/siteTypes';
import type { MineLevels } from '@/lib/minesApi';
import type { TerritoryGeoJSON } from '@/lib/territoryApi';
import {
  isTrackingWanted,
  openSettings,
  permissionState,
  requestBackground,
  requestForeground,
  requestNotifications,
  startTracking,
  stopTracking,
  type PermissionState,
} from '@/lib/tracking';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const MAP_BACKGROUND = '#f2efe9';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const EMPTY_JSON = JSON.stringify(EMPTY);
const GRID_MIN_ZOOM = 17;

const PROMPTS: Record<Exclude<PermissionState, 'granted'>, { text: string; action: string }> = {
  'foreground-ask': {
    text: 'Sneakers & Swords clears the Mist wherever you walk. It needs your location to show you on the map and record your walks.',
    action: 'Allow location',
  },
  'foreground-denied': {
    text: 'Location access is turned off for Sneakers & Swords. Open Settings → Permissions → Location and allow it.',
    action: 'Open settings',
  },
  'background-ask': {
    text: 'To keep recording with the phone locked in your pocket, choose "Allow all the time" on the next screen.',
    action: 'Continue',
  },
  'background-denied': {
    text: 'Walks are only recorded with "Allow all the time". Open Settings → Permissions → Location and select it.',
    action: 'Open settings',
  },
};

function message(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

const now = () => globalThis.performance?.now() ?? Date.now();

/** Fog, Mist band and outline data for the map, serialized once per territory change, with timings. */
function prepareTerritory(claimed: TerritoryGeoJSON | undefined) {
  let t0 = now();
  const fog = buildFog(claimed);
  const fogBuildMs = now() - t0;
  t0 = now();
  const fogJson = JSON.stringify(fog);
  const fogJsonMs = now() - t0;
  t0 = now();
  const bandsJson = JSON.stringify(buildMistBands(claimed));
  const bandsMs = now() - t0;
  return {
    fogJson,
    fogBuildMs,
    fogJsonMs,
    bandsJson,
    bandsMs,
    claimedJson: claimed ? JSON.stringify(claimed) : EMPTY_JSON,
    ...geometryStats(claimed),
  };
}

/**
 * Which kinds of site the map shows. Only mines (Sawmill, Quarry, Gold Mine) are part of the
 * game for now. Places (cafés, artworks, viewpoints…) come back with place cards.
 */
const MAP_SITE_KINDS: ReadonlySet<Site['kind']> = new Set(['mine']);

/** Sites as map features; the icon (a mine's at its level), label and draw priority are worked out here. */
function sitesJson(sites: Site[], mines: MineLevels): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: sites.filter((s) => MAP_SITE_KINDS.has(s.kind)).map((s) => {
      const owned = s.visibility === 'owned';
      const painted = s.kind === 'mine' ? mineIcon(s.subtype, owned ? mines[s.id] : 1) : null;
      return {
        type: 'Feature',
        properties: {
          id: s.id,
          icon: painted ?? siteType(s.kind, s.subtype).icon,
          painted: painted !== null,
          subtype: s.subtype,
          type: siteType(s.kind, s.subtype).label,
          kind: s.kind,
          name: s.name,
          vis: s.visibility,
          label: owned ? (s.name ?? '') : '',
          rank: owned ? 0 : 1,
        },
        geometry: { type: 'Point', coordinates: [s.lng, s.lat] },
      };
    }),
  });
}

// The fake realm is generated once per app run, around wherever the map was first.
let fakeCache: FakeWorld | null = null;
function getFakeWorld(center: { lat: number; lng: number }) {
  fakeCache ??= fakeWorld({ center });
  return fakeCache;
}

/** The Mist button steps through these: light → full → off → light. */
const NEXT_MIST: Record<MistLevel, MistLevel> = { high: 'full', full: 'off', off: 'high' };
const MIST_LABEL: Record<MistLevel, string> = { full: 'Mist: Full', high: 'Mist: High', off: 'Mist: Off' };

type SelectedSite = { id: string; name: string | null; type: string; kind: string; subtype: string; owned: boolean };

export default function MapScreen() {
  const cameraRef = useRef<CameraRef>(null);
  const compassRef = useRef<MapCompassRef>(null);
  /** The map's bearing, for the hero to face the right way on a turned map. */
  const bearingRef = useRef(0);
  const getBearing = useCallback(() => bearingRef.current, []);
  const [mist, setMist] = useState<MistLevel>('high');
  const [mapError, setMapError] = useState<string | null>(null);
  const [track, setTrack] = useState(pendingTrack);
  const [tracking, setTracking] = useState(isTrackingWanted);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [prompt, setPrompt] = useState<Exclude<PermissionState, 'granted'> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<{ bounds: BBox; zoom: number } | null>(null);
  const [selected, setSelected] = useState<SelectedSite | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<number | null>(null);
  /** A tapped "?" mark: the first mine's id. */
  const [selectedMystery, setSelectedMystery] = useState<string | null>(null);
  const [fake, setFake] = useState<FakeWorld | null>(fakeCache);
  const debug = useDebugSettings();

  const economy = useEconomy();
  // The land, opening along the walk as each GPS fix comes in (hooks/use-land.ts).
  const buildings = useBuildingLevels();
  const land = useLand(walkStripM(economy.economy?.ruler?.hero, buildings.cartographersGuild ?? 0));
  const { territory } = land;

  const fakeOn = debug.fakeTerritory && fake !== null;
  const shown = fakeOn ? fake.territory : territory;
  const claimed = fakeOn ? fake.territory.claimed : land.claimed;
  const prepared = useMemo(() => prepareTerritory(claimed), [claimed]);
  const revealJson = useMemo(() => JSON.stringify(land.opened), [land.opened]);
  const trackJson = useMemo(() => JSON.stringify(track), [track]);

  // Beacons, Wards and Scry patches; a new Scry patch reloads the sites it reveals.
  const powersState = usePowers(!debug.fakeTerritory);
  const powers = powersState.powers;
  const zonesData = useMemo(() => zonesJson(powers), [powers]);
  const sitesState = useSites(view, `${territory?.totalCells ?? 'none'}:${powers?.scries.length ?? 0}`, !debug.fakeTerritory);
  const sites = fakeOn ? fake.sites : sitesState.sites;
  // The real home; the fake realm (debug) has none.
  const home = useHome((territory?.totalCells ?? 0) > 0);
  // The player's upgraded mines, drawn at their level.
  const mines = useMineLevels();
  const sitesData = useMemo(() => sitesJson(sites, mines.levels), [sites, mines.levels]);

  const detoursState = useDetours(!debug.fakeTerritory);
  // Mines captured and chests opened, announced once each.
  const news = useNews(!debug.fakeTerritory);
  const legendMap = useLegendMap(view, debug.legendMap, process.env.EXPO_PUBLIC_SUPABASE_URL);
  const offers = useMemo(() => (fakeOn ? [] : (detoursState.detours?.offers ?? [])), [fakeOn, detoursState.detours]);
  const detoursData = useMemo(() => detoursJson(offers), [offers]);
  const offer: DetourOffer | null = offers.find((o) => o.id === selectedOffer) ?? null;

  // Mist camps and the army's march (lib/army.ts).
  const armyState = useArmy(!debug.fakeTerritory);
  const army = fakeOn ? null : armyState.army;
  const campsData = useMemo(() => campsJson(army?.camps ?? []), [army]);
  const marchData = useMemo(() => marchJson(army?.march ?? null, army?.camps ?? [], home, armyState.now), [army, home, armyState.now]);
  const [selectedCamp, setSelectedCamp] = useState<number | null>(null);
  const camp = army?.camps.find((c) => c.id === selectedCamp) ?? null;
  // The latest battle's report shows once.
  const [reportSeen, setReportSeen] = useState<number | null>(() => Number(getKv('army.reportSeen')) || null);
  const report = army?.march?.result && army.march.id !== reportSeen ? army.march : null;
  const out = army?.march && army.march.status !== 'home' ? army.march : null;
  const outPhase = out ? marchPhase(out, armyState.now) : null;
  const outCamp = out ? (army?.camps.find((c) => c.id === out.campId) ?? null) : null;
  // Reclaiming land: the Reclaim button turns the next tap into a spot to reclaim around.
  const [reclaimMode, setReclaimMode] = useState(false);
  const [reclaimSpot, setReclaimSpot] = useState<ReclaimPreview | null>(null);
  const [reclaimChoosing, setReclaimChoosing] = useState(false);
  const reclaimData = useMemo(() => cellsJson(reclaimSpot?.cells ?? []), [reclaimSpot]);
  // ✦ Magic: Scry, Ward or a beacon, aimed with the next tap.
  const magicChoices = fakeOn ? [] : mapPowers(powers);
  const [magicMenu, setMagicMenu] = useState(false);
  const [magic, setMagic] = useState<MapPower | null>(null);
  // The walk bar at the bottom: closed, or open on today's walk, detours, lairs and actions.
  const [barOpen, setBarOpen] = useState(false);
  /** Asking before a spell or a beacon, and what came of it. */
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // The first steps (docs/tutorial.md): the map ticks off the first land and the first raid,
  // points at the shoe, and opens the lairs when the step's button asks.
  const tutorialStep = useTutorialStep();
  const hasLand = !fakeOn && (territory?.totalCells ?? 0) > 0;
  const raided = !!army && (army.march?.kind === 'camp' || army.camps.some((c) => c.defeated));
  useReportTutorial({ hasLand, raided }, `${hasLand}-${raided}`);
  useTutorialAsk('map', () => {
    setSelected(null);
    setSelectedOffer(null);
    setSelectedCamp(null);
    setSelectedMystery(null);
    setBarOpen(true);
  });

  // From the Mage Guild or the Order of the Dawn: aim a spell or a beacon, or pick a detour to Lure.
  useMapAsk((ask) => {
    setSelected(null);
    setSelectedOffer(null);
    setSelectedCamp(null);
    setSelectedMystery(null);
    setReclaimMode(false);
    setReclaimSpot(null);
    setMagicMenu(false);
    setMagic(ask === 'detours' ? null : ask);
    setBarOpen(ask === 'detours');
  });

  const gridOn = debug.alignmentGrid && !!view && view.zoom >= GRID_MIN_ZOOM;
  const gridBounds = gridOn ? view.bounds.map((v) => v.toFixed(6)).join(',') : null;
  const gridJson = useMemo(() => {
    const fc = gridBounds && cellGridLines(gridBounds.split(',').map(Number) as BBox);
    return fc ? JSON.stringify(fc) : EMPTY_JSON;
  }, [gridBounds]);

  const perf: PerfStats | null =
    debug.perfReadout || debug.fakeTerritory
      ? {
          label: fakeOn ? 'FAKE realm' : 'real realm',
          fogBuildMs: prepared.fogBuildMs,
          fogJsonMs: prepared.fogJsonMs,
          fogJsonMB: prepared.fogJson.length / 1e6,
          bandsMs: prepared.bandsMs,
          bandsMB: prepared.bandsJson.length / 1e6,
          polygons: prepared.polygons,
          rings: prepared.rings,
          vertices: prepared.vertices,
          sites: sites.length,
          zoom: view?.zoom ?? 0,
          generateMs: fakeOn ? fake.generateMs : null,
        }
      : null;

  // Fake realm: generate on first use (a second or two on the phone), centered on the map.
  const fakeCenter = view ? { lng: (view.bounds[0] + view.bounds[2]) / 2, lat: (view.bounds[1] + view.bounds[3]) / 2 } : null;
  const needFake = debug.fakeTerritory && !fake && fakeCenter !== null;
  const onNeedFake = useEffectEvent(() => {
    if (fakeCenter) setFake(getFakeWorld(fakeCenter));
  });
  useEffect(() => {
    if (!needFake) return;
    // Let the "Generating" pill render before the JS thread is busy.
    const timer = setTimeout(onNeedFake, 50);
    return () => clearTimeout(timer);
  }, [needFake]);

  /** Asks before casting Scry or Ward, or raising a beacon, at a tapped point. */
  function aimMagic(power: MapPower, lat: number, lng: number) {
    if (!powers) return;
    const card = aimDialog(power, powers, economy.economy?.resources);
    if (card.note) {
      setDialog(card);
      return;
    }
    setDialog({
      ...card,
      confirm: {
        label: power === 'beacon' ? 'Light it' : `Cast ${rules.spells[power].name}`,
        run: async () => {
          if (power === 'beacon') {
            const r = await placeBeacon(lat, lng);
            powersState.set(r.powers);
            if (r.ok) celebrate('deed');
            return beaconDialog(r);
          }
          const r = await castSpell(power, { lat, lng });
          powersState.set(r.powers);
          economy.set(r.economy);
          if (r.ok) celebrate('deed');
          return castDialog(r);
        },
      },
    });
  }

  /** Lure: pulls the open detour closer, then reloads the detours to show where it moved. */
  function lureOffer(id: number) {
    if (!powers) return;
    const card = spellDialog('lure', powers, economy.economy?.resources);
    setSelectedOffer(null);
    // One modal at a time: the spell's card opens once the detour's has gone.
    setTimeout(
      () =>
        setDialog(
          card.note
            ? card
            : {
                ...card,
                confirm: {
                  label: 'Cast Lure',
                  run: async () => {
                    const r = await castSpell('lure', { offer: id });
                    powersState.set(r.powers);
                    economy.set(r.economy);
                    if (r.ok) {
                      celebrate('deed');
                      detoursState.reload();
                    }
                    return castDialog(r);
                  },
                },
              },
        ),
      400,
    );
  }

  function onOfferPress(feature: GeoJSON.Feature) {
    setSelected(null);
    setSelectedCamp(null);
    setSelectedMystery(null);
    setSelectedOffer(Number(feature.properties?.id));
  }

  function onCampPress(feature: GeoJSON.Feature) {
    setSelected(null);
    setSelectedOffer(null);
    setSelectedMystery(null);
    setSelectedCamp(Number(feature.properties?.id));
  }

  function closeReport() {
    if (!report) return;
    setReportSeen(report.id);
    setKv('army.reportSeen', report.id);
  }

  function onSitePress(feature: GeoJSON.Feature) {
    const p = feature.properties ?? {};
    setSelectedOffer(null);
    setSelectedMystery(null);
    setSelected({
      id: String(p.id ?? ''),
      name: typeof p.name === 'string' ? p.name : null,
      type: String(p.type ?? ''),
      kind: String(p.kind ?? ''),
      subtype: String(p.subtype ?? ''),
      owned: p.vis === 'owned',
    });
  }

  async function continueFlow(state: PermissionState) {
    setPermission(state);
    if (state !== 'granted') {
      setPrompt(state);
      return;
    }
    setPrompt(null);
    try {
      await requestNotifications();
      await startTracking();
      setTracking(true);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }

  async function onPromptAction() {
    try {
      if (prompt === 'foreground-ask') await continueFlow(await requestForeground());
      else if (prompt === 'background-ask') await continueFlow(await requestBackground());
      else await openSettings();
    } catch (e) {
      setError(message(e));
    }
  }

  async function toggleTracking() {
    try {
      if (tracking) {
        await stopTracking();
        setTracking(false);
      } else {
        await continueFlow(await permissionState());
      }
    } catch (e) {
      setError(message(e));
    }
  }

  /** Opens the Mist along the walk so far. In a pocket there's nothing to see, so it waits. */
  function openWalked() {
    if (!debug.fakeTerritory && AppState.currentState === 'active') land.walked(prepared.fogBuildMs + prepared.fogJsonMs + prepared.bandsMs);
  }

  // Back from settings or the background: refresh everything and resume a pending permission flow.
  const onActive = useEffectEvent(() => {
    openWalked();
    land.load();
    setTrack(pendingTrack());
    setTracking(isTrackingWanted());
    permissionState().then((state) => {
      setPermission(state);
      if (prompt) continueFlow(state);
    });
  });
  const onQueue = useEffectEvent((event: 'points' | 'upload' | 'tracking') => {
    setTrack(pendingTrack());
    if (event === 'points') openWalked();
    if (event === 'upload') land.load();
    if (event === 'tracking') setTracking(isTrackingWanted());
  });

  const onMount = useEffectEvent(() => {
    land.load();
    permissionState().then(setPermission);
  });

  useEffect(() => {
    onMount();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && onActive());
    const unsubscribe = onQueueEvent((e) => onQueue(e));
    return () => {
      sub.remove();
      unsubscribe();
    };
  }, []);

  const canShowLocation = permission === 'granted' || !!permission?.startsWith('background');

  // The map reveal, once for a new player (docs/map-reveal.md): streets, then the painted land,
  // then the Mist closing in, then "?" marks over their first mines (hooks/use-first-mines.ts).
  const { ruler } = useRuler();
  const onMap = usePathname() === '/';
  const position = usePlayerPosition(canShowLocation && !debug.fakeTerritory);
  const firstMines = useFirstMines({
    enabled: !debug.fakeTerritory,
    at: position,
    hasLand: territory ? territory.totalCells > 0 : undefined,
    landKey: String(territory?.totalCells ?? ''),
  });
  // Until a new player holds land, where they stand is their ground for the Legend map, so
  // their streets are painted before their first walk (docs/legend-map-deploy.md).
  useLegendMapStart(
    legendMap.tiles && debug.legendMap && territory?.totalCells === 0 ? position : null,
    legendMap.refresh,
  );
  const intro = useMapReveal({ due: !!ruler && onMap && !debug.fakeTerritory, at: position, cameraRef, mines: firstMines.mines });
  const mysteryData = useMemo(() => mysteryJson(intro.marks ? firstMines.mines : []), [intro.marks, firstMines.mines]);
  const mystery = firstMines.mines.find((m) => m.id === selectedMystery) ?? null;
  const revealCaption =
    intro.phase === 'mines'
      ? firstMines.mines.length > 0
        ? REVEAL_CAPTIONS.mines
        : firstMines.settled
          ? NO_MINES_CAPTION
          : LOOKING_CAPTION
      : intro.phase && REVEAL_CAPTIONS[intro.phase];
  // The game's own bars fade away while the reveal plays, and back after.
  const [hud] = useState(() => new Animated.Value(1));
  const hudOff = intro.mode === 'playing';
  useEffect(() => {
    Animated.timing(hud, { toValue: hudOff ? 0 : 1, duration: hudOff ? 300 : 600, useNativeDriver: true }).start();
  }, [hud, hudOff]);

  const cam = useFollowCamera(cameraRef, canShowLocation, intro.holdCamera);
  // A new Ruler level, congratulated once every other card has had its turn.
  const levelUps = useLevelUps(debug.fakeTerritory ? undefined : economy.economy?.rulerLevel);
  const newsUp = news.item && !offer && !selected && !camp && !report && !mystery && !dialog ? news.item : null;
  const showLevelUp = useSettled(
    !!levelUps.up && onMap && !hudOff && !news.item && !offer && !selected && !camp && !report && !mystery && !dialog && !reclaimSpot && !prompt,
  );
  const selectedMine = selected?.kind === 'mine' ? mineForSite(selected.subtype) : null;
  // The map's own controls sit just below the top bar and the button row.
  const insets = useSafeAreaInsets();
  const belowHud = insets.top + HUD_HEIGHT;
  // The map zooms out and pans freely. Zoomed out past the painting (LEGEND_MAP_MIN_ZOOM), the
  // realm is parchment under the Mist and no tiles are asked for; the server paints only near the
  // player's own ground, so far-off land stays parchment too.
  const [initialViewState] = useState(() => cam.initialViewState);

  // The map's actions, in the open walk bar. Each closes the bar, so the map is free to tap.
  const walkActions: WalkAction[] = [];
  if (army)
    walkActions.push({
      key: 'reclaim',
      label: reclaimMode ? 'Cancel reclaim' : '⚑ Reclaim land',
      on: reclaimMode,
      onPress: () => {
        setBarOpen(false);
        setReclaimSpot(null);
        setMagic(null);
        setMagicMenu(false);
        setReclaimMode((m) => !m);
      },
    });
  if (magicChoices.length > 0)
    walkActions.push({
      key: 'magic',
      label: magic ? 'Cancel spell' : '✦ Magic',
      on: !!magic || magicMenu,
      onPress: () => {
        setBarOpen(false);
        setReclaimMode(false);
        if (magic) setMagic(null);
        else setMagicMenu((m) => !m);
      },
    });
  walkActions.push({ key: 'debug', label: 'Debug', onPress: () => router.push('/debug') });

  return (
    <View style={styles.container}>
      <Map
        style={styles.map}
        mapStyle={STYLE_URL}
        logo={false}
        attribution
        attributionPosition={{ top: belowHud, left: 12 }}
        // The game draws its own compass (components/map-compass.tsx).
        compass={false}
        onDidFinishLoadingMap={() => setMapError(null)}
        onDidFailLoadingMap={() => setMapError('The map failed to load. Check your internet connection.')}
        onRegionWillChange={cam.onRegionWillChange}
        onRegionIsChanging={(e) => {
          bearingRef.current = e.nativeEvent.bearing;
          compassRef.current?.setBearing(e.nativeEvent.bearing);
        }}
        onRegionDidChange={(e) => {
          bearingRef.current = e.nativeEvent.bearing;
          compassRef.current?.setBearing(e.nativeEvent.bearing);
          cam.onRegionDidChange(e);
          setView({ bounds: e.nativeEvent.bounds, zoom: e.nativeEvent.zoom });
        }}
        onPress={(e) => {
          setSelected(null);
          setSelectedOffer(null);
          setSelectedCamp(null);
          setSelectedMystery(null);
          if (magic && 'lngLat' in e.nativeEvent) {
            const [lng, lat] = e.nativeEvent.lngLat;
            setMagic(null);
            aimMagic(magic, lat, lng);
          } else if (reclaimMode && 'lngLat' in e.nativeEvent) {
            const [lng, lat] = e.nativeEvent.lngLat;
            setReclaimMode(false);
            previewReclaim(lat, lng).then(setReclaimSpot, (err) => setError(message(err)));
          } else {
            setReclaimSpot(null);
          }
        }}>
        <Camera ref={cameraRef} initialViewState={initialViewState} />
        {/* Bottom to top; see components/map-layers.tsx. */}
        {/* During the reveal the painted land shows even without painted tiles. */}
        {(legendMap.tiles || intro.mode !== 'off') && (
          <LegendMapLayer
            tiles={legendMap.tiles}
            revision={legendMap.revision}
            labels={legendMap.labels}
            visible={legendMap.visible || intro.mode !== 'off'}
            fade={intro.paint}
          />
        )}
        <ParchmentLayer off={!!legendMap.tiles && legendMap.visible} />
        {/* The reveal: no Mist over the streets, then the Mist closing in (its shape, and its front). */}
        <FogLayer
          data={intro.curtain ? intro.curtain.mist : intro.noMist ? EMPTY_JSON : prepared.fogJson}
          bands={intro.mode === 'off' ? prepared.bandsJson : EMPTY_JSON}
          level={mist}
        />
        <MistFrontLayer data={intro.curtain?.front ?? EMPTY_JSON} level={mist} />
        <RevealLayer data={revealJson} level={mist} />
        <TerritoryLayer data={prepared.claimedJson} />
        <GridLayer data={gridJson} />
        {home && !fakeOn && <HomeLayer lng={home.lng} lat={home.lat} look={artTier(buildings.keep ?? 1, rules.buildings.keep.maxLevel)} />}
        <SitesLayer data={sitesData} onPress={onSitePress} />
        <MysteryLayer
          data={mysteryData}
          onPress={(f) => {
            setSelected(null);
            setSelectedOffer(null);
            setSelectedCamp(null);
            setSelectedMystery(String(f.properties?.id ?? ''));
          }}
        />
        <DetoursLayer data={detoursData} onPress={onOfferPress} />
        <PowersLayer data={zonesData} />
        <ReclaimLayer data={reclaimData} />
        <CampsLayer data={campsData} army={marchData} onPress={onCampPress} />
        <TrackLayer data={trackJson} />
        {canShowLocation && debug.gpsDot && <NativeUserLocation />}
        {canShowLocation && (
          <HeroMapMarker getBearing={getBearing} height={debug.heroSize} compassWidth={debug.compassSize} />
        )}
      </Map>

      <Animated.View style={[StyleSheet.absoluteFill, { opacity: hud }]} pointerEvents={hudOff ? 'none' : 'box-none'}>
        <SafeAreaView style={styles.overlay} edges={['top', 'left', 'right']} pointerEvents="box-none">
          <GameHud economy={economy.economy} error={economy.error} />

          <View style={styles.topRow} pointerEvents="box-none">
            <MapStats
              todayKm={economy.economy ? economy.economy.today.usualKm + economy.economy.today.newGroundKm : null}
              landM2={debug.fakeTerritory && !fake ? null : shown ? shown.areaM2 : 0}
              mistLabel={MIST_LABEL[mist]}
              onMist={() => setMist((m) => NEXT_MIST[m])}
            />
            {fakeOn && (
              <View style={styles.loadingPill}>
                <Text style={styles.statusText}>{`FAKE realm · ${shown?.totalCells ?? 0} cells`}</Text>
              </View>
            )}
            {debug.fakeTerritory && !fake && (
              <View style={styles.loadingPill}>
                <Text style={styles.statusText}>Generating fake realm…</Text>
              </View>
            )}
          </View>

          <View style={styles.middle} pointerEvents="box-none">
            {economy.economy && economy.economy.pendingTerrainKm > 0 && (
              <View style={styles.loadingPill}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.statusText}>Reading the terrain…</Text>
              </View>
            )}
            {economy.error && economy.economy && (
              <Text style={styles.error} numberOfLines={2}>
                {`Economy: ${economy.error}`}
              </Text>
            )}
            {sitesState.loading && !debug.fakeTerritory && (
              <View style={styles.loadingPill}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.statusText}>Loading sites…</Text>
              </View>
            )}
            {legendMap.tiles && legendMap.visible && legendMap.pendingOnScreen > 0 && (
              <View style={styles.loadingPill}>
                <ActivityIndicator size="small" color="#fff" />
                <Text style={styles.statusText}>Painting the map…</Text>
              </View>
            )}
            {magicMenu &&
              !magic &&
              magicChoices.map((p) => (
                <Pressable
                  key={p}
                  accessibilityRole="button"
                  onPress={() => {
                    setMagicMenu(false);
                    setReclaimMode(false);
                    setMagic(p);
                  }}
                  style={[styles.loadingPill, styles.roundButtonOn]}>
                  <Text style={styles.statusText}>{MAP_POWER_TEXT[p].label}</Text>
                </Pressable>
              ))}
            {magic && (
              <Pressable accessibilityRole="button" accessibilityHint="Cancels the spell" onPress={() => setMagic(null)} style={[styles.loadingPill, styles.aimPill]}>
                <Text style={styles.statusText}>{MAP_POWER_TEXT[magic].aim}</Text>
                <Text style={styles.cancel}>✕</Text>
              </Pressable>
            )}
            {reclaimMode && (
              <Pressable accessibilityRole="button" accessibilityHint="Cancels reclaiming" onPress={() => setReclaimMode(false)} style={[styles.loadingPill, styles.aimPill]}>
                <Text style={styles.statusText}>Tap land you lost to the Mist, or fog fenced in by your realm</Text>
                <Text style={styles.cancel}>✕</Text>
              </Pressable>
            )}
            {out && outPhase && outPhase.until && (
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Opens the camp"
                onPress={() => out.campId !== null && setSelectedCamp(out.campId)}
                style={styles.loadingPill}>
                <Text style={styles.statusText}>
                  {`⚔ ${outPhase.status === 'marching' ? (out.kind === 'reclaim' ? 'Marching to reclaim the land' : `Marching on the ${outCamp ? CAMP_NAMES[outCamp.kind] : 'camp'}`) : 'Marching home'} · ${Math.max(1, Math.ceil((Date.parse(outPhase.until) - armyState.now) / 60_000))} min`}
                </Text>
              </Pressable>
            )}
            {perf && <PerfReadout stats={perf} />}
          </View>

          <View style={styles.bottom} pointerEvents="box-none">
            {camp && army && (
              <CampCard camp={camp} army={army} busy={armyState.busy} onSend={(units) => armyState.send(camp.id, units)} onClose={() => setSelectedCamp(null)} />
            )}
            {reclaimSpot && !reclaimChoosing && (
              <ReclaimPanel preview={reclaimSpot} onChoose={() => setReclaimChoosing(true)} onClose={() => setReclaimSpot(null)} />
            )}
            {reclaimSpot && reclaimChoosing && army && (
              <ReclaimCard
                preview={reclaimSpot}
                army={army}
                busy={armyState.busy}
                onSend={async (units) => {
                  const r = await armyState.reclaim(reclaimSpot.lat, reclaimSpot.lng, units);
                  if (r?.ok) setReclaimSpot(null);
                  return r;
                }}
                onClose={() => setReclaimChoosing(false)}
              />
            )}
            {report && !camp && (
              <MarchReport march={report} camp={army?.camps.find((c) => c.id === report.campId) ?? null} onClose={closeReport} />
            )}

            {selected && selectedMine && (
              <MineCard
                key={selected.id}
                mine={selectedMine}
                siteId={selected.id}
                siteName={selected.name}
                owned={selected.owned}
                rulerLevel={economy.economy?.rulerLevel ?? 1}
                hero={economy.economy?.ruler?.hero}
                balances={economy.economy?.resources}
                level={mines.levels[selected.id] ?? 1}
                onEconomy={economy.set}
                onLevel={(level) => mines.raise(selected.id, level)}
                onClose={() => setSelected(null)}
              />
            )}

            {selected && !selectedMine && (
              <View style={styles.card}>
                <View style={styles.siteCardRow}>
                  <View style={styles.flex}>
                    <Text style={styles.siteName}>{selected.name ?? (selected.owned ? 'Unnamed' : 'Something under the Mist')}</Text>
                    <Text style={styles.siteType}>
                      {selected.type}
                      {selected.kind === 'mine' ? ' · mine' : ''}
                      {selected.owned ? '' : ' · walk closer to reveal it'}
                    </Text>
                  </View>
                  <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => setSelected(null)} hitSlop={12}>
                    <Text style={styles.close}>✕</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {offer && (
              <CacheCard
                offer={offer}
                place={cachePlace(offer, detoursState.detours?.source ?? null)}
                onClose={() => setSelectedOffer(null)}
                lure={
                  powers && powers.mageGuildLevel >= rules.spells.lure.mageGuildLevel && !powers.lureCastToday && offer.offRouteM > 30
                    ? { label: `🧲 Lure it closer · ${formatResources(rules.spells.lure.cost)}`, onPress: () => lureOffer(offer.id) }
                    : null
                }
              />
            )}

            {mystery && !selected && !offer && !camp && (
              <MysteryCard at={[mystery.lng, mystery.lat]} onClose={() => setSelectedMystery(null)} />
            )}

            {intro.mode === 'waiting' && permission !== null && !canShowLocation && (
              <RevealAsk
                denied={permission === 'foreground-denied'}
                onAllow={() => {
                  if (permission === 'foreground-denied') openSettings().catch((e: unknown) => setError(message(e)));
                  else requestForeground().then(setPermission, (e: unknown) => setError(message(e)));
                }}
                onNotNow={finishMapReveal}
              />
            )}

            {newsUp && <NewsCard item={newsUp} rulerLevel={economy.economy?.rulerLevel ?? 1} onClose={news.dismiss} />}

            {showLevelUp && levelUps.up && <LevelUpCard {...levelUps.up} ruler={ruler ?? null} onClose={levelUps.dismiss} />}

            {dialog && <DialogCard dialog={dialog} onClose={() => setDialog(null)} />}

            {prompt && (
              <View style={styles.card}>
                <Text style={styles.cardText}>{PROMPTS[prompt].text}</Text>
                <View style={styles.cardActions}>
                  <Pressable accessibilityRole="button" onPress={() => setPrompt(null)} style={styles.cardSecondary}>
                    <Text style={styles.cardSecondaryText}>Not now</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" onPress={onPromptAction} style={styles.cardPrimary}>
                    <Text style={styles.buttonText}>{PROMPTS[prompt].action}</Text>
                  </Pressable>
                </View>
              </View>
            )}

            {mapError && (
              <Text style={styles.error} numberOfLines={2}>
                {mapError}
              </Text>
            )}

            {(error || land.error) && (
              <Text style={styles.error} numberOfLines={2}>
                {error ?? `Territory: ${land.error}`}
              </Text>
            )}

            {detoursState.error && !debug.fakeTerritory && (
              <Text style={styles.error} numberOfLines={2}>
                {`Detours: ${detoursState.error}`}
              </Text>
            )}

            {sitesState.error && !debug.fakeTerritory && (
              <Text style={styles.error} numberOfLines={2}>
                {`Sites: ${sitesState.error}`}
              </Text>
            )}

            {/* Just above the walk bar: whose map it is, and a column of map buttons: the compass, a Recenter button once you've moved off (its place kept, so the compass never jumps), and the Castle button that flies home. */}
            <View style={styles.controls} pointerEvents="box-none">
              <Text
                style={styles.attribution}
                onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>
                © OpenFreeMap © OpenMapTiles © OpenStreetMap contributors
              </Text>
              <View style={styles.mapButtons} pointerEvents="box-none">
                <MapCompass ref={compassRef} onPress={() => void cameraRef.current?.setStop({ bearing: 0, duration: 400 })} />
                <View style={styles.recenterSlot} pointerEvents="box-none">
                  {!cam.follow && canShowLocation && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Recenter on my location"
                      onPress={cam.recenter}
                      hitSlop={6}
                      style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
                      <View style={styles.recenterRing} />
                      <View style={[styles.recenterTick, styles.recenterTickV, { top: 4 }]} />
                      <View style={[styles.recenterTick, styles.recenterTickV, { bottom: 4 }]} />
                      <View style={[styles.recenterTick, styles.recenterTickH, { left: 4 }]} />
                      <View style={[styles.recenterTick, styles.recenterTickH, { right: 4 }]} />
                      <View style={styles.recenterDot} />
                    </Pressable>
                  )}
                </View>
                {home && !fakeOn && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Go to my castle"
                    onPress={() => cam.flyTo([home.lng, home.lat])}
                    hitSlop={6}
                    style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
                    <Image source={CASTLE_ICON} style={styles.castleIcon} />
                  </Pressable>
                )}
              </View>
            </View>

            <WalkBar
              tracking={tracking}
              onToggleTracking={toggleTracking}
              open={barOpen}
              onOpen={setBarOpen}
              today={economy.economy?.today ?? null}
              week={economy.economy?.week}
              offers={offers}
              onOffer={(id) => {
                setBarOpen(false);
                setSelected(null);
                setSelectedCamp(null);
                setSelectedOffer(id);
              }}
              camps={army?.camps ?? []}
              onCamp={(id) => {
                setBarOpen(false);
                setSelected(null);
                setSelectedOffer(null);
                setSelectedCamp(id);
              }}
              actions={walkActions}
              pointShoe={tutorialStep?.id === 'walk'}
            />
          </View>
        </SafeAreaView>
      </Animated.View>

      {intro.mode === 'playing' && (
        <RevealOverlay caption={revealCaption || null} last={intro.phase === 'mines'} onSkip={intro.finish} onDone={intro.finish} />
      )}
    </View>
  );
}

/** The top bar plus the button row under it, in dp below the safe area. */
const HUD_HEIGHT = 150;
/** The Recenter and Castle buttons' size, in dp. */
const RECENTER = 40;
const CASTLE_ICON = require('@/assets/ui/icon-castle.png');

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: MAP_BACKGROUND },
  map: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' },
  topRow: { paddingTop: 8, gap: 8 },
  statusText: { flexShrink: 1, color: UI.text, fontSize: 13, fontWeight: '600' },
  aimPill: { borderWidth: 1, borderColor: UI.goldLine, paddingVertical: 6 },
  cancel: { color: UI.cream, fontSize: 14, fontWeight: '800', paddingLeft: 4 },
  mapButtons: { alignItems: 'center', gap: 8 },
  recenterSlot: { width: RECENTER, height: RECENTER },
  // A crosshair in a gold-rimmed navy disc, like the compass above it.
  recenter: {
    width: RECENTER,
    height: RECENTER,
    borderRadius: RECENTER / 2,
    backgroundColor: UI.panel,
    borderWidth: 2,
    borderColor: UI.gold,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  recenterPressed: { opacity: 0.8, transform: [{ scale: 0.94 }] },
  recenterRing: { position: 'absolute', width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: UI.cream },
  recenterTick: { position: 'absolute', backgroundColor: UI.cream, borderRadius: 1 },
  recenterTickV: { width: 2, height: 7 },
  recenterTickH: { width: 7, height: 2 },
  recenterDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: UI.gold },
  castleIcon: { width: 26, height: 26 },
  roundButtonOn: { backgroundColor: UI.action, borderColor: UI.goldLine },
  middle: { flex: 1, paddingHorizontal: 12, paddingTop: 8, gap: 8 },
  loadingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: UI.panel,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  bottom: { paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  flex: { flex: 1 },
  siteCardRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  siteName: { color: UI.cream, fontFamily: FONT.title, fontSize: 18, fontWeight: '700' },
  siteType: { color: UI.muted, fontSize: 14, marginTop: 2 },
  close: { color: UI.muted, fontSize: 18 },
  controls: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  card: { backgroundColor: UI.ink, borderRadius: RADIUS.card, borderWidth: 1, borderColor: UI.line, padding: 16, gap: 12 },
  cardText: { color: UI.text, fontSize: 15, lineHeight: 21 },
  cardActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 8 },
  cardPrimary: { backgroundColor: UI.action, borderWidth: 1.5, borderColor: UI.goldLine, borderRadius: RADIUS.button, paddingHorizontal: 16, paddingVertical: 10 },
  cardSecondary: { borderRadius: RADIUS.button, borderWidth: 1, borderColor: UI.line, paddingHorizontal: 16, paddingVertical: 10 },
  cardSecondaryText: { color: UI.cream, fontSize: 16, fontWeight: '600' },
  error: { color: '#fff', backgroundColor: UI.ember, borderRadius: 8, padding: 8, fontSize: 13 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  attribution: {
    flex: 1,
    marginBottom: 6,
    fontSize: 9,
    color: 'rgba(255,255,255,0.75)',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 2,
  },
});
