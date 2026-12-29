import { Camera, type CameraRef, Map, NativeUserLocation } from '@maplibre/maplibre-react-native';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Image, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  BossLayer,
  CampsLayer,
  DetoursLayer,
  FogLayer,
  FriendsLayer,
  GridLayer,
  HomeLayer,
  mineIcon,
  MistFrontLayer,
  MysteryLayer,
  ParchmentLayer,
  PowersLayer,
  ReclaimLayer,
  RevealLayer,
  SitesLayer,
  TerritoryLayer,
  TrackLayer,
} from '@/components/map-layers';
import { BossHere, BossWindows } from '@/components/boss-windows';
import { type Dialog, DialogCard } from '@/components/dialog-card';
import { FriendCard } from '@/components/friend-card';
import { FriendsGlyph } from '@/components/friends-glyph';
import { LegendMapLayer } from '@/components/legend-map-layer';
import { LevelUpCard } from '@/components/level-up-card';
import { MapCompass, type MapCompassRef } from '@/components/map-compass';
import { MapPanel } from '@/components/map-panel';
import { MysteryCard, RevealOverlay, StartAsk, StartPicker } from '@/components/map-reveal';
import { PerfReadout, type PerfStats } from '@/components/perf-readout';
import { GameHud } from '@/components/game-hud';
import { HeroMapMarker } from '@/components/hero-map-marker';
import { MapStats, WalkBar } from '@/components/walk-bar';
import { MineCard } from '@/components/mine-card';
import { NewsCard } from '@/components/news-card';
import { CacheCard } from '@/components/cache-card';
import { CampCard } from '@/components/camp-card';
import { CastleCard } from '@/components/castle-card';
import { MarchReport } from '@/components/march-report';
import { ReclaimCard, ReclaimPanel } from '@/components/reclaim-card';
import { ScoutSendPopup } from '@/components/scouts';
import { ASK_REMINDERS, remindersAsked } from '@/lib/reminders';
import { previewReclaim, type ReclaimPreview } from '@/lib/armyApi';
import { useArmy } from '@/hooks/use-army';
import { campsJson, cellsJson, marchJson, marchPhase } from '@/lib/army';
import { mineForSite } from '@/lib/mines';
import { UI } from '@/components/theme';
import { Chip, ErrorNote } from '@/components/ui';
import { useBosses, useMinute } from '@/hooks/use-bosses';
import { useDetours } from '@/hooks/use-detours';
import { useEconomy } from '@/hooks/use-economy';
import { useBuildingLevels } from '@/hooks/use-building-levels';
import { useFriends } from '@/hooks/use-friends';
import { useHome } from '@/hooks/use-home';
import { useLand } from '@/hooks/use-land';
import { useLevelUps } from '@/hooks/use-level-ups';
import { markMapReady, useLoading } from '@/hooks/use-loading';
import { useLook } from '@/hooks/use-look';
import { useMapAsk } from '@/hooks/use-map-ask';
import { useMineLevels } from '@/hooks/use-mine-levels';
import { useReminders } from '@/hooks/use-reminders';
import { useScouts } from '@/hooks/use-scouts';
import { useSettled } from '@/hooks/use-settled';
import { useReportTutorial, useTutorialAsk, useTutorialStep } from '@/hooks/use-tutorial';
import { useLegendMap, useLegendMapStart } from '@/hooks/use-legend-map';
import { useFollowCamera } from '@/hooks/use-follow-camera';
import { useFirstMines } from '@/hooks/use-first-mines';
import { putOffMapReveal, startMapReveal, useMapReveal, useMapRevealStatus, usePlayerPosition } from '@/hooks/use-map-reveal';
import { useHeroLook, useRuler } from '@/hooks/use-ruler';
import { useNews } from '@/hooks/use-news';
import { usePowers } from '@/hooks/use-powers';
import { aimDialog, castDialog, CASTLE_AIM, castleMovedDialog, moveCastleDialog, spellDialog } from '@/lib/powerDialogs';
import { MAP_POWER_TEXT, type MapPower, mapPowers, zonesJson } from '@/lib/powers';
import { castSpell } from '@/lib/powersApi';
import { artTier, formatResources } from '@/lib/kingdom';
import { rules } from '@/lib/rules.generated';
import { scoutsOut } from '@/lib/scouts';
import { useSites } from '@/hooks/use-sites';
import { setStartPlace, useStartPlace } from '@/hooks/use-start-place';
import { bossJson, BOSSES, bossNews, bossShown, bossStatus, bossWhen, distanceText, NEXT_BOSS, spotName } from '@/lib/bosses';
import { getKv, onQueueEvent, setKv } from '@/lib/db';
import { cachePlace, detoursJson } from '@/lib/detours';
import type { DetourOffer } from '@/lib/detoursApi';
import { useDebugSettings } from '@/lib/debugSettings';
import { errorText, NO_CONNECTION } from '@/lib/errors';
import { fakeWorld, type FakeWorld } from '@/lib/fakeTerritory';
import { celebrate } from '@/lib/feedback';
import { friendsCastlesJson, friendsLandJson } from '@/lib/friends';
import { walkStripM } from '@/lib/freshLand';
import { buildFog, cellGridLines, geometryStats } from '@/lib/geo';
import { hiddenMines, LOOKING_CAPTION, mysteryJson, NO_MINES_CAPTION, REVEAL_CAPTIONS } from '@/lib/mapReveal';
import { buildMistBands } from '@/lib/mistBands';
import { pendingTrack } from '@/lib/queue';
import type { BBox, Site } from '@/lib/sitesApi';
import type { LngLat } from '@/lib/startPlace';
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
  turnOnLocation,
  type PermissionState,
} from '@/lib/tracking';

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const MAP_BACKGROUND = '#f2efe9';
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const EMPTY_JSON = JSON.stringify(EMPTY);
const GRID_MIN_ZOOM = 17;

const IOS = Platform.OS === 'ios';

/** What the shoe says while the phone keeps walks from being recorded. Only that needs location. */
const PROMPTS: Record<Exclude<PermissionState, 'granted'>, { title: string; text: string; action: string }> = {
  'foreground-ask': {
    title: 'Turn on location for walks',
    text: 'The game needs it to see which streets you walk. Everything else works without it.',
    action: 'Turn on',
  },
  'foreground-denied': {
    title: 'Turn on location for walks',
    text: 'You can do that in your phone’s settings. Everything else works without it.',
    action: 'Open settings',
  },
  'background-ask': {
    title: 'Record with your phone locked',
    text: `On the next screen, choose “${IOS ? 'Change to Always Allow' : 'Allow all the time'}”, so you can keep your phone in your pocket.`,
    action: 'Continue',
  },
  'background-denied': {
    title: 'One more step to record walks',
    text: IOS ? 'In Settings, tap Location and choose “Always”.' : 'In settings, tap Permissions, then Location, and choose “Allow all the time”.',
    action: 'Open settings',
  },
};

/** What didn't load, by name; without a connection the reason alone, as everything fails the same way. */
function problem(name: string, error: string | null | undefined): string | null {
  return error && error !== NO_CONNECTION ? `${name}: ${error}` : (error ?? null);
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

/**
 * The sites on the player's land as map features; the icon (a mine's at its level) and label are
 * worked out here. One still under the Mist shows only as a "?" (hiddenMines in lib/mapReveal.ts).
 */
function sitesJson(sites: Site[], mines: MineLevels): string {
  return JSON.stringify({
    type: 'FeatureCollection',
    features: sites.filter((s) => MAP_SITE_KINDS.has(s.kind) && s.visibility === 'owned').map((s) => {
      const painted = s.kind === 'mine' ? mineIcon(s.subtype, mines[s.id]) : null;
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
          label: s.name ?? '',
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

type SelectedSite = { id: string; name: string | null; type: string; kind: string; subtype: string };

export default function MapScreen() {
  const cameraRef = useRef<CameraRef>(null);
  const compassRef = useRef<MapCompassRef>(null);
  /** The map's bearing, for the hero to face the right way on a turned map. */
  const bearingRef = useRef(0);
  const getBearing = useCallback(() => bearingRef.current, []);
  const [mapError, setMapError] = useState<string | null>(null);
  const [track, setTrack] = useState(pendingTrack);
  const [tracking, setTracking] = useState(isTrackingWanted);
  const [permission, setPermission] = useState<PermissionState | null>(null);
  const [prompt, setPrompt] = useState<Exclude<PermissionState, 'granted'> | null>(null);
  /** The phone's own questions as a walk starts. */
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<{ bounds: BBox; zoom: number; center: LngLat } | null>(null);
  const [selected, setSelected] = useState<SelectedSite | null>(null);
  const [selectedOffer, setSelectedOffer] = useState<number | null>(null);
  /** A tapped "?" mark: the hidden mine's id. */
  const [selectedMystery, setSelectedMystery] = useState<string | null>(null);
  /** A tapped friend's castle: the friend's id. */
  const [selectedFriend, setSelectedFriend] = useState<string | null>(null);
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

  // Wards and Scry patches; a new Scry patch reloads the sites it reveals.
  const powersState = usePowers(!debug.fakeTerritory);
  const powers = powersState.powers;
  const zonesData = useMemo(() => zonesJson(powers), [powers]);
  // The real home; the fake realm (debug) has none. Moving it changes which mines show, too.
  const { home, moves: castleMoves, move: moveHome } = useHome((territory?.totalCells ?? 0) > 0);
  const castleAt = useMemo((): LngLat | null => (home ? [home.lng, home.lat] : null), [home]);
  const sitesState = useSites(view, `${territory?.totalCells ?? 'none'}:${powers?.scries.length ?? 0}:${castleMoves}`, !debug.fakeTerritory);
  const sites = fakeOn ? fake.sites : sitesState.sites;
  // The player's upgraded mines, drawn at their level.
  const mines = useMineLevels();
  const sitesData = useMemo(() => sitesJson(sites, mines.levels), [sites, mines.levels]);

  // Friends' kingdoms, as they stood today (docs/friends.md).
  const { look: myLook } = useLook();
  const { friends: hall } = useFriends(!debug.fakeTerritory);
  const friends = useMemo(() => (fakeOn ? [] : (hall?.friends ?? [])), [fakeOn, hall]);
  const friendsLand = useMemo(() => friendsLandJson(friends, myLook.color), [friends, myLook.color]);
  const friendsCastles = useMemo(() => friendsCastlesJson(friends, myLook.color), [friends, myLook.color]);
  const friend = friends.find((f) => f.id === selectedFriend) ?? null;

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
  /** The weekend boss's card is open. */
  const [bossOpen, setBossOpen] = useState(false);
  /** The weekends whose boss was announced, on Thursday as it showed itself and as it came: once each. */
  const [bossTold, setBossTold] = useState(() => ({ coming: getKv('boss.shown'), here: getKv('boss.told') }));
  // Reclaiming land: the Reclaim button turns the next tap into a spot to reclaim around.
  const [reclaimMode, setReclaimMode] = useState(false);
  const [reclaimSpot, setReclaimSpot] = useState<ReclaimPreview | null>(null);
  const [reclaimChoosing, setReclaimChoosing] = useState(false);
  const reclaimData = useMemo(() => cellsJson(reclaimSpot?.cells ?? []), [reclaimSpot]);
  // Scry or Ward, aimed with the next tap; and the castle, to move it there.
  const magicChoices = fakeOn ? [] : mapPowers(powers);
  const [magic, setMagic] = useState<MapPower | 'castle' | null>(null);
  /** The next tap on the map picks a spot. */
  const aiming = reclaimMode || magic !== null;
  // The castle's panel: scouts, reclaiming, spells and moving it. The scouts load as it opens.
  const [castleOpen, setCastleOpen] = useState(false);
  const scoutsState = useScouts(castleOpen, economy.set);
  /** The compass to send a scout is asked for. */
  const [scouting, setScouting] = useState(false);
  // The walk bar at the bottom: closed, or open on today's walk, detours and lairs.
  const [barOpen, setBarOpen] = useState(false);
  /** The Mage Guild sent the player to pick a detour to Lure: a tap in the list opens its card. */
  const [luring, setLuring] = useState(false);
  /** Asking before a spell, and what came of it. */
  const [dialog, setDialog] = useState<Dialog | null>(null);

  // The first steps (docs/tutorial.md): the map ticks off the first land and the first raid,
  // points at the shoe, and opens the lairs when the step's button asks.
  const tutorialStep = useTutorialStep();
  const hasLand = !fakeOn && (territory?.totalCells ?? 0) > 0;
  const raided = !!army && (army.march?.kind === 'camp' || army.camps.some((c) => c.defeated));
  useReportTutorial({ hasLand, raided }, `${hasLand}-${raided}`);
  useTutorialAsk('map', () => {
    clearSelection();
    setBarOpen(true);
  });

  // From the Kingdom: aim a spell, move the castle, or pick a detour to Lure. From the
  // Friends screen: show a friend's kingdom.
  useMapAsk((ask) => {
    clearSelection();
    setReclaimMode(false);
    setReclaimSpot(null);
    if (ask === 'boss' || ask === 'activity') {
      // A tapped reminder. The boss's card waits for the boss to load.
      setMagic(null);
      setBossOpen(ask === 'boss');
      setBarOpen(ask === 'activity');
      setLuring(false);
      return;
    }
    setMagic(ask === 'detours' || typeof ask === 'object' ? null : ask);
    setBarOpen(ask === 'detours');
    setLuring(ask === 'detours');
    if (typeof ask === 'object') {
      setSelectedFriend(ask.friend);
      const castle = friends.find((f) => f.id === ask.friend)?.kingdom?.castle;
      if (castle) cam.flyTo(castle);
    }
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
          label: fakeOn ? 'FAKE land' : 'real land',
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

  /** Asks before casting Scry or Ward at a tapped point. */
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
        label: `Cast ${rules.spells[power].name}`,
        run: async () => {
          const r = await castSpell(power, { lat, lng });
          powersState.set(r.powers);
          economy.set(r.economy);
          if (r.ok) celebrate('deed');
          return castDialog(r);
        },
      },
    });
  }

  /** Asks before moving the castle to a tapped spot, then shows it standing there. */
  function aimCastle(lat: number, lng: number) {
    setDialog({
      ...moveCastleDialog(),
      confirm: {
        label: 'Move it here',
        run: async () => {
          const r = await moveHome(lat, lng);
          if (r.ok) {
            celebrate('build');
            detoursState.reload();
            cam.flyTo([r.lng, r.lat]);
          }
          return castleMovedDialog(r);
        },
      },
    });
  }

  /** Lure: pulls the open detour closer, then reloads the detours to show where it moved. */
  function lureOffer(id: number) {
    if (!powers) return;
    const card = spellDialog('lure', powers, economy.economy?.resources);
    setSelectedOffer(null);
    // One card at a time: the spell's opens once the detour's has gone.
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

  /** Closes whatever was tapped, so one card shows at a time. */
  function clearSelection() {
    setSelected(null);
    setSelectedOffer(null);
    setSelectedCamp(null);
    setSelectedMystery(null);
    setSelectedFriend(null);
    setCastleOpen(false);
    setScouting(false);
    setBossOpen(false);
  }

  /** The boss's card, over its place on the map. */
  function openBoss() {
    clearSelection();
    setBarOpen(false);
    setBossOpen(true);
    if (bosses?.spot) cam.flyTo([bosses.spot.lng, bosses.spot.lat]);
  }

  function bossSeen(news: 'coming' | 'here') {
    if (!bosses) return;
    setBossTold((told) => ({ ...told, [news]: bosses.weekend }));
    setKv(news === 'here' ? 'boss.told' : 'boss.shown', bosses.weekend);
  }

  function openCastle() {
    clearSelection();
    setBarOpen(false);
    setReclaimSpot(null);
    setCastleOpen(true);
  }

  /** From the castle's panel: the next tap on the map picks where. */
  function aim(at: MapPower | 'castle' | 'reclaim') {
    clearSelection();
    setReclaimMode(at === 'reclaim');
    setMagic(at === 'reclaim' ? null : at);
  }

  function onOfferPress(feature: GeoJSON.Feature) {
    clearSelection();
    setSelectedOffer(Number(feature.properties?.id));
  }

  function onCampPress(feature: GeoJSON.Feature) {
    clearSelection();
    setSelectedCamp(Number(feature.properties?.id));
  }

  /** A scout's report brings a find, and the lairs they found show on the map. */
  function newsSeen() {
    if (news.item?.kind === 'scout') {
      economy.reload();
      armyState.reload();
    }
    news.dismiss();
  }

  function closeReport() {
    if (!report) return;
    setReportSeen(report.id);
    setKv('army.reportSeen', report.id);
  }

  function onSitePress(feature: GeoJSON.Feature) {
    const p = feature.properties ?? {};
    clearSelection();
    setSelected({
      id: String(p.id ?? ''),
      name: typeof p.name === 'string' ? p.name : null,
      type: String(p.type ?? ''),
      kind: String(p.kind ?? ''),
      subtype: String(p.subtype ?? ''),
    });
  }

  async function continueFlow(state: PermissionState) {
    setPermission(state);
    if (state !== 'granted') {
      setPrompt(state);
      return;
    }
    setPrompt(null);
    setStarting(true);
    try {
      // Off for the whole phone, and the player would rather leave it off: no walk, and no nagging.
      if (!(await turnOnLocation())) {
        setStarting(false);
        return;
      }
      await requestNotifications();
      await startTracking();
      setTracking(true);
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
    setStarting(false);
  }

  async function onPromptAction() {
    try {
      if (prompt === 'foreground-ask') await continueFlow(await requestForeground());
      else if (prompt === 'background-ask') await continueFlow(await requestBackground());
      else await openSettings();
    } catch (e) {
      setError(errorText(e));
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
      setError(errorText(e));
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
  const look = useHeroLook();
  const onMap = usePathname() === '/';
  const picked = useStartPlace();
  const gps = usePlayerPosition(canShowLocation && !debug.fakeTerritory);
  // Without location: the place they picked to start, or their castle.
  const away = permission !== null && (!canShowLocation || gps.lost);
  const position = gps.at ?? (away ? (picked ?? castleAt) : null);
  // The weekend's boss (docs/bosses.md), around the castle, or where a player without one is.
  const bossState = useBosses(onMap && !debug.fakeTerritory, position);
  const bosses = fakeOn ? null : bossState.bosses;
  const minute = useMinute();
  const bossData = useMemo(() => bossJson(bosses, minute), [bosses, minute]);
  const boss = bosses && bossStatus(bosses, minute);
  const bossSpot = bosses?.spot;
  // From Thursday on. Before that nobody's told which boss is next, so its card stays shut too.
  const bossOut = bosses && bossShown(bosses, minute) ? bosses : null;
  const bossUp = bossOpen && (!bosses || !!bossOut);
  const bossRow = bossOut && {
    name: BOSSES[bossOut.boss].name,
    line:
      boss === 'won' || boss === 'lost'
        ? NEXT_BOSS
        : [bossWhen(bossOut, minute), bossSpot && `${spotName(bossSpot)}, ${distanceText(bossSpot.distanceM)} from home`].filter(Boolean).join(' · '),
    tag: boss === 'won' ? 'Beaten' : boss === 'lost' ? 'Got away' : boss === 'here' ? 'Here now' : 'Soon',
    tone: boss === 'here' ? ('here' as const) : boss === 'won' ? ('won' as const) : ('calm' as const),
  };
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
  // The loading screen is still up: nothing opens underneath it.
  const loading = useLoading().up;
  const intro = useMapReveal({ due: !!ruler && onMap && !loading && !debug.fakeTerritory, busy: !!prompt || starting, at: position, cameraRef, mines: firstMines.mines });
  // No location, and no place picked yet: ask where to start, once. After a Not now, a button on
  // the map does it. Not with land: that's where they are.
  const noStart = !!ruler && onMap && !debug.fakeTerritory && away && position === null && (intro.mode === 'waiting' || territory?.totalCells === 0);
  const [pickMode, setPickMode] = useState(false);
  const picking = pickMode && noStart;
  const askedStart = useMapRevealStatus() === 'later';
  const startAsk = noStart && !askedStart && !picking && !prompt;
  function pickStart() {
    if (!view) return;
    setPickMode(false);
    setStartPlace(view.center);
    // Their first look at their own streets, even if they once skipped it.
    startMapReveal();
  }
  // Every mine under the Mist is a "?", theirs or a new player's first ones.
  const marks = useMemo(() => (intro.marks ? hiddenMines(firstMines.mines, sites) : []), [intro.marks, firstMines.mines, sites]);
  const mysteryData = useMemo(() => mysteryJson(marks), [marks]);
  const mystery = marks.find((m) => m.id === selectedMystery) ?? null;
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
  const hudOff = intro.mode === 'playing' || picking;
  useEffect(() => {
    Animated.timing(hud, { toValue: hudOff ? 0 : 1, duration: hudOff ? 300 : 600, useNativeDriver: true }).start();
  }, [hud, hudOff]);

  const cam = useFollowCamera(cameraRef, canShowLocation, intro.holdCamera, castleAt ?? picked);
  // A new Ruler level, congratulated once every other card has had its turn.
  const levelUps = useLevelUps(debug.fakeTerritory ? undefined : economy.economy?.rulerLevel);
  const newsUp = news.item && !loading && !offer && !selected && !camp && !report && !mystery && !friend && !castleOpen && !bossUp && !dialog ? news.item : null;
  const showLevelUp = useSettled(
    !!levelUps.up && !loading && onMap && !hudOff && !news.item && !offer && !selected && !camp && !report && !mystery && !friend && !castleOpen && !bossUp && !dialog && !reclaimSpot && !prompt && !startAsk,
  );
  // Who the boss is, on Thursday, and that it's here, on the weekend: said once each, after everything
  // else, and not in the first steps.
  const bossSays = bosses && bossNews(bosses, minute);
  const showBoss = useSettled(
    !!bossSays && !loading && bosses?.weekend !== bossTold[bossSays] && !!bossSpot && hasLand && !tutorialStep && onMap && !hudOff && !levelUps.up && !news.item && !offer && !selected && !camp && !report && !mystery && !friend && !castleOpen && !bossUp && !dialog && !reclaimSpot && !prompt && !startAsk && !aiming && !barOpen,
  );
  // Reminders, at most two a week (docs/reminders.md): planned from what's known after the first
  // steps, and offered once, when nothing else is on the map.
  const reminders = useReminders(
    hasLand && !tutorialStep && army
      ? {
          bosses,
          canRaid: army.camps.some((c) => !c.defeated) && [army.garrison, army.away].some((t) => Object.values(t ?? {}).some((n) => n > 0)),
        }
      : null,
  );
  const showReminders = useSettled(
    reminders.ask && !loading && !showBoss && !tracking && onMap && !hudOff && !levelUps.up && !news.item && !offer && !selected && !camp && !report && !mystery && !friend && !castleOpen && !bossUp && !dialog && !reclaimSpot && !prompt && !startAsk && !aiming && !barOpen,
    2000,
  );
  const selectedMine = selected?.kind === 'mine' ? mineForSite(selected.subtype) : null;
  // The map's own controls sit just below the top bar and the button row.
  const insets = useSafeAreaInsets();
  const belowHud = insets.top + HUD_HEIGHT;
  // The map zooms out and pans freely. Zoomed out past the painting (LEGEND_MAP_MIN_ZOOM), the
  // realm is parchment under the Mist and no tiles are asked for; the server paints only near the
  // player's own ground, so far-off land stays parchment too.
  const [initialViewState] = useState(() => cam.initialViewState);

  const castleUp = castleOpen && !!home && !fakeOn && !prompt;

  const real = !debug.fakeTerritory;
  const problems = [
    mapError,
    error ?? problem('Your land', land.error),
    problem('Your kingdom', economy.error),
    real ? problem('Detours', detoursState.error) : null,
    real ? problem('Mines', sitesState.error) : null,
    castleOpen ? problem('Scouts', scoutsState.error) : null,
    real ? problem('Weekend boss', bossState.error) : null,
  ].filter((text, at, all): text is string => text !== null && all.indexOf(text) === at);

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
        onDidFinishLoadingMap={() => {
          setMapError(null);
          markMapReady();
        }}
        onDidFailLoadingMap={() => {
          setMapError('The map failed to load. Check your internet connection.');
          markMapReady();
        }}
        onRegionWillChange={cam.onRegionWillChange}
        onRegionIsChanging={(e) => {
          bearingRef.current = e.nativeEvent.bearing;
          compassRef.current?.setBearing(e.nativeEvent.bearing);
        }}
        onRegionDidChange={(e) => {
          bearingRef.current = e.nativeEvent.bearing;
          compassRef.current?.setBearing(e.nativeEvent.bearing);
          cam.onRegionDidChange(e);
          setView({ bounds: e.nativeEvent.bounds, zoom: e.nativeEvent.zoom, center: e.nativeEvent.center });
        }}
        onPress={(e) => {
          clearSelection();
          if (magic && 'lngLat' in e.nativeEvent) {
            const [lng, lat] = e.nativeEvent.lngLat;
            setMagic(null);
            if (magic === 'castle') aimCastle(lat, lng);
            else aimMagic(magic, lat, lng);
          } else if (reclaimMode && 'lngLat' in e.nativeEvent) {
            const [lng, lat] = e.nativeEvent.lngLat;
            setReclaimMode(false);
            previewReclaim(lat, lng).then(setReclaimSpot, (err) => setError(errorText(err)));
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
          data={intro.curtain ? intro.curtain.mist : intro.noMist || picking ? EMPTY_JSON : prepared.fogJson}
          bands={intro.mode === 'off' && !picking ? prepared.bandsJson : EMPTY_JSON}
          level={debug.mist}
        />
        <MistFrontLayer data={intro.curtain?.front ?? EMPTY_JSON} level={debug.mist} />
        <RevealLayer data={revealJson} level={debug.mist} />
        <TerritoryLayer data={prepared.claimedJson} color={myLook.color} />
        <FriendsLayer
          land={intro.mode === 'off' ? friendsLand : EMPTY_JSON}
          castles={intro.mode === 'off' ? friendsCastles : EMPTY_JSON}
          onPress={(f) => {
            clearSelection();
            setSelectedFriend(String(f.properties?.id ?? ''));
          }}
        />
        <GridLayer data={gridJson} />
        {home && !fakeOn && <HomeLayer lng={home.lng} lat={home.lat} look={artTier(buildings.keep ?? 1, rules.buildings.keep.maxLevel)} color={myLook.color} emblem={myLook.emblem} onPress={aiming ? undefined : openCastle} />}
        <SitesLayer data={sitesData} color={myLook.color} onPress={onSitePress} />
        <MysteryLayer
          data={mysteryData}
          onPress={(f) => {
            clearSelection();
            setSelectedMystery(String(f.properties?.id ?? ''));
          }}
        />
        <DetoursLayer data={detoursData} onPress={onOfferPress} />
        <PowersLayer data={zonesData} />
        <ReclaimLayer data={reclaimData} />
        <CampsLayer data={campsData} army={marchData} onPress={onCampPress} />
        <BossLayer data={intro.mode === 'off' && !picking ? bossData : EMPTY_JSON} onPress={openBoss} />
        <TrackLayer data={trackJson} trail={myLook.trail} />
        {canShowLocation && debug.gpsDot && <NativeUserLocation />}
        {canShowLocation && (
          <HeroMapMarker getBearing={getBearing} look={look} height={debug.heroSize} compassWidth={debug.compassSize} />
        )}
      </Map>

      <Animated.View style={[StyleSheet.absoluteFill, { opacity: hud }]} pointerEvents={hudOff ? 'none' : 'box-none'}>
        <SafeAreaView style={styles.overlay} edges={['top', 'left', 'right']} pointerEvents="box-none">
          <GameHud economy={economy.economy} />

          <View style={styles.topRow} pointerEvents="box-none">
            <MapStats
              todayKm={economy.economy ? economy.economy.today.usualKm + economy.economy.today.newGroundKm : null}
              landM2={debug.fakeTerritory && !fake ? null : shown ? shown.areaM2 : 0}
            />
            {fakeOn && (
              <Chip text={`FAKE land · ${shown?.totalCells ?? 0} cells`} style={styles.debugChip} />
            )}
            {debug.fakeTerritory && !fake && (
              <Chip text="Generating fake land…" style={styles.debugChip} />
            )}
          </View>

          <View style={barOpen ? styles.middleOpen : styles.middle} pointerEvents="box-none">
            {economy.economy && economy.economy.pendingTerrainKm > 0 && (
              <Chip busy text="Adding up your walk…" />
            )}
            {sitesState.loading && !debug.fakeTerritory && (
              <Chip busy text="Looking for mines…" />
            )}
            {legendMap.tiles && legendMap.visible && legendMap.pendingOnScreen > 0 && (
              <Chip busy text="Painting the map…" />
            )}
            {magic && (
              <Chip
                wrap
                cancels
                text={magic === 'castle' ? CASTLE_AIM : MAP_POWER_TEXT[magic].aim}
                onPress={() => setMagic(null)}
                accessibilityHint="Cancels"
              />
            )}
            {reclaimMode && (
              <Chip
                wrap
                cancels
                text="Tap land the Mist took, or Mist surrounded by your land"
                onPress={() => setReclaimMode(false)}
                accessibilityHint="Cancels"
              />
            )}
            {out && outPhase && outPhase.until && (
              <Chip
                icon={SWORDS_ICON}
                onPress={out.campId === null ? undefined : () => setSelectedCamp(out.campId)}
                accessibilityHint="Opens the lair"
                text={`${outPhase.status === 'marching' ? (out.kind === 'reclaim' ? 'Army on its way to your land' : 'Army on its way to the lair') : 'Army on its way home'} · ${Math.max(1, Math.ceil((Date.parse(outPhase.until) - armyState.now) / 60_000))} min`}
              />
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
              <MapPanel
                title={selected.name ?? 'Unnamed'}
                line={`${selected.type}${selected.kind === 'mine' ? ' · mine' : ''}`}
                onClose={() => setSelected(null)}
              />
            )}

            {offer && (
              <CacheCard
                offer={offer}
                place={cachePlace(offer, detoursState.detours?.source ?? null)}
                onClose={() => setSelectedOffer(null)}
                lure={
                  powers && powers.mageGuildLevel >= rules.spells.lure.mageGuildLevel && !powers.lureCastToday && offer.offRouteM > 30
                    ? { label: `Lure it closer · ${formatResources(rules.spells.lure.cost)}`, onPress: () => lureOffer(offer.id) }
                    : null
                }
              />
            )}

            {mystery && !selected && !offer && !camp && (
              <MysteryCard at={[mystery.lng, mystery.lat]} onClose={() => setSelectedMystery(null)} />
            )}

            {friend && !selected && !offer && !camp && !mystery && <FriendCard friend={friend} onClose={() => setSelectedFriend(null)} />}

            {castleUp && (
              <CastleCard
                line={scoutsOut(scoutsState.scouts) ?? undefined}
                scouting={scouting && !scoutsState.scouts && !scoutsState.error}
                powers={magicChoices}
                onScout={
                  (buildings.watchtower ?? 0) > 0 || (scoutsState.scouts?.total ?? 0) > 0
                    ? () => {
                        if (scoutsState.error) scoutsState.reload();
                        setScouting(true);
                      }
                    : undefined
                }
                onReclaim={army ? () => aim('reclaim') : undefined}
                onPower={aim}
                onMove={() => aim('castle')}
                onClose={clearSelection}
              />
            )}
            {castleUp && scouting && scoutsState.scouts && (
              <ScoutSendPopup
                scouts={scoutsState.scouts}
                gold={economy.economy?.resources.gold ?? 0}
                busy={scoutsState.busy}
                onSend={async (direction) => {
                  const why = await scoutsState.send(direction);
                  if (!why) {
                    setScouting(false);
                    // It knows when they're due back, to show the report then.
                    news.reload();
                  }
                  return why;
                }}
                onClose={() => setScouting(false)}
              />
            )}

            {bossUp && bosses && (
              <BossWindows
                bosses={bosses}
                canLocate={canShowLocation}
                onEconomy={economy.set}
                onFought={() => {
                  bossSeen('here');
                  armyState.reload();
                }}
                onClose={clearSelection}
              />
            )}
            {showBoss && bosses && bossSays && (
              <BossHere
                key={bossSays}
                bosses={bosses}
                news={bossSays}
                onShow={openBoss}
                onClose={() => bossSeen(bossSays)}
              />
            )}

            {startAsk && <StartAsk onPick={() => setPickMode(true)} onLater={putOffMapReveal} />}

            {newsUp && <NewsCard item={newsUp} rulerLevel={economy.economy?.rulerLevel ?? 1} onClose={newsSeen} />}

            {showLevelUp && levelUps.up && <LevelUpCard {...levelUps.up} ruler={ruler ?? null} onClose={levelUps.dismiss} />}

            {dialog && <DialogCard dialog={dialog} onClose={() => setDialog(null)} />}

            {showReminders && (
              <DialogCard
                dialog={ASK_REMINDERS}
                onClose={() => {
                  remindersAsked();
                  reminders.asked();
                }}
              />
            )}

            {prompt && (
              <MapPanel
                title={PROMPTS[prompt].title}
                text={PROMPTS[prompt].text}
                actions={[
                  { label: 'Not now', kind: 'secondary', onPress: () => setPrompt(null) },
                  { label: PROMPTS[prompt].action, onPress: () => void onPromptAction() },
                ]}
              />
            )}

            {problems.map((text) => (
              <ErrorNote key={text} lines={2}>
                {text}
              </ErrorNote>
            ))}

            {/* Just above the walk bar: whose map it is, and a column of map buttons: the compass, a Recenter button once you've moved off (its place kept, so the compass never jumps), the Castle button that flies home and opens the castle's panel (or the flag to pick where to start), and the way to the Friends. The open bar and the castle's panel take their room; they stay mounted, so the compass keeps its bearing. */}
            <View style={styles.controls} pointerEvents="box-none">
              <Text
                style={styles.attribution}
                onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>
                © OpenFreeMap © OpenMapTiles © OpenStreetMap contributors
              </Text>
              <View style={[styles.mapButtons, (barOpen || castleUp) && styles.away]} pointerEvents={barOpen || castleUp ? 'none' : 'box-none'}>
                <MapCompass ref={compassRef} onPress={() => void cameraRef.current?.setStop({ bearing: 0, duration: 400 })} />
                <View style={styles.recenterSlot} pointerEvents="box-none">
                  {!cam.follow && canShowLocation && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Recenter on my location"
                      onPress={() => void turnOnLocation().then((on) => on && cam.recenter())}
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
                    accessibilityHint="Shows what your castle can do"
                    onPress={() => {
                      cam.flyTo([home.lng, home.lat]);
                      if (!aiming) openCastle();
                    }}
                    hitSlop={6}
                    style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
                    <Image source={CASTLE_ICON} style={styles.castleIcon} />
                  </Pressable>
                )}
                {noStart && askedStart && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Pick where to start"
                    onPress={() => setPickMode(true)}
                    hitSlop={6}
                    style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
                    <Image source={FLAG_ICON} style={styles.castleIcon} />
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Friends"
                  accessibilityHint="Shows your friends and lets you invite more"
                  onPress={() => router.push('/friends')}
                  hitSlop={6}
                  style={({ pressed }) => [styles.recenter, pressed && styles.recenterPressed]}>
                  <FriendsGlyph size={22} />
                </Pressable>
              </View>
            </View>

            <WalkBar
              tracking={tracking}
              onToggleTracking={toggleTracking}
              open={barOpen}
              onOpen={(open) => {
                setBarOpen(open);
                setCastleOpen(false);
                setLuring(false);
              }}
              today={economy.economy?.today ?? null}
              week={economy.economy?.week}
              offers={offers}
              onOffer={(o) => {
                setBarOpen(false);
                setLuring(false);
                clearSelection();
                // The card covers the map, so show where the chest is; a tap on it opens the card.
                if (luring) setSelectedOffer(o.id);
                else cam.flyTo([o.lng, o.lat]);
              }}
              camps={army?.camps ?? []}
              boss={bossRow}
              onBoss={openBoss}
              onCamp={(id) => {
                setBarOpen(false);
                clearSelection();
                setSelectedCamp(id);
              }}
              pointShoe={tutorialStep?.id === 'walk'}
            />
          </View>
        </SafeAreaView>
      </Animated.View>

      {picking && view && (
        <StartPicker
          zoom={view.zoom}
          onStart={pickStart}
          onZoom={(zoom) => cameraRef.current?.easeTo({ center: view.center, zoom, duration: 900, easing: 'ease' })}
          onBack={() => setPickMode(false)}
        />
      )}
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
const FLAG_ICON = require('@/assets/ui/icon-flag.png');
const SWORDS_ICON = require('@/assets/ui/icon-swords.png');

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: MAP_BACKGROUND },
  map: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, justifyContent: 'space-between' },
  topRow: { paddingTop: 8, gap: 8 },
  debugChip: { marginLeft: 12 },
  mapButtons: { alignItems: 'center', gap: 8 },
  // Faded out where they stand, taking no room.
  away: { position: 'absolute', right: 0, bottom: 0, opacity: 0 },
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
  middle: { flex: 1, paddingHorizontal: 12, paddingTop: 8, gap: 8 },
  // Over the open walk bar: its chips keep their room, and the bar gets the rest.
  middleOpen: { flexGrow: 1, paddingHorizontal: 12, paddingTop: 8, gap: 8 },
  // Never past the tab bar: the open walk bar shrinks to fit.
  bottom: { flexShrink: 1, paddingHorizontal: 12, paddingBottom: 12, gap: 10 },
  controls: { flexDirection: 'row', alignItems: 'flex-end', gap: 10 },
  attribution: {
    flex: 1,
    marginBottom: 6,
    fontSize: 9,
    color: 'rgba(255,255,255,0.75)',
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 2,
  },
});
