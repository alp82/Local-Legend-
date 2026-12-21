// What the kingdom card shows, how it's kept, and that it really comes out as a picture.
// Run with: deno test --allow-read --allow-env supabase/functions/

import { assert, assertEquals, assertMatch, assertNotEquals } from 'jsr:@std/assert@1';

import { acres, CARD_H, CARD_W, type CardData, cardSvg, drawableName, escapeXml, placeLand } from './card.ts';
import { cardFont, renderCard } from './render.ts';
import { type Bucket, cardFile, cardLink } from './store.ts';

/** A square area `size` degrees wide, its south-west corner at [lng, lat]. */
const square = (lng: number, lat: number, size: number) => ({
  type: 'Feature',
  properties: null,
  geometry: { type: 'Polygon', coordinates: [[[lng, lat], [lng + size, lat], [lng + size, lat + size], [lng, lat + size], [lng, lat]] as [number, number][]] },
});
const ada: CardData = {
  code: 'K7QM4XRP',
  name: 'Ada',
  kingdom: {
    hero: 'warden',
    rulerLevel: 17,
    keepLevel: 5,
    areaM2: 676378,
    castle: [19.935, 50.057],
    outline: { features: [square(19.93, 50.05, 0.01), square(19.945, 50.05, 0.002)] },
  },
};
const words = (svg: string) => [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]);
/** Everything in the SVG but the embedded pictures. */
const drawn = (svg: string) => svg.replace(/base64,[^"]*/g, '');

Deno.test('the card says who invites, how far they are, and the code', async () => {
  assertEquals(words(cardSvg(ada, await cardFont())), [
    'SNEAKERS &#38; SWORDS',
    'Ada',
    'the Warden',
    '167 acres claimed on foot',
    'Ruler Lv 17  ·  Keep Lv 5',
    'JOIN MY KINGDOM',
    'K7QM-4XRP',
    'Enter it under Friends in the app',
  ]);
});

Deno.test('nothing on the card says where the land is', async () => {
  const svg = drawn(cardSvg(ada, await cardFont()));
  assert(!svg.includes('19.9'), 'no longitude');
  assert(!svg.includes('50.0'), 'no latitude');
  // The same land in another town draws the same card.
  const moved: CardData = {
    ...ada,
    kingdom: { ...ada.kingdom!, castle: [20.935, 50.057], outline: { features: [square(20.93, 50.05, 0.01), square(20.945, 50.05, 0.002)] } },
  };
  assertEquals(drawn(cardSvg(moved, await cardFont())), svg);
});

Deno.test('a hidden kingdom shows the invite and nothing of the kingdom', async () => {
  const svg = cardSvg({ ...ada, kingdom: null }, await cardFont());
  assertEquals(words(svg), ['SNEAKERS &#38; SWORDS', 'Ada', 'JOIN MY KINGDOM', 'K7QM-4XRP', 'Enter it under Friends in the app']);
});

Deno.test('a player without land gets a castle and no shape', async () => {
  const svg = cardSvg({ ...ada, name: null, kingdom: { hero: null, rulerLevel: 1, keepLevel: 1, areaM2: 0, castle: null, outline: { features: [] } } }, await cardFont());
  assertEquals(words(svg).slice(1, 4), ['A new Ruler', 'A kingdom about to begin', 'Ruler Lv 1  ·  Keep Lv 1']);
});

Deno.test('names keep the letters the font has, and can’t break the picture', async () => {
  const font = await cardFont();
  assertEquals(drawableName('Łucja & Żółć', font), 'Łucja & Żółć');
  assertEquals(drawableName('Владимир', font), 'Владимир');
  assertEquals(drawableName('Ada 🗡️ Bold', font), 'Ada Bold');
  for (const none of [null, '', '🗡️', '太郎', '...']) assertEquals(drawableName(none, font), null);
  assertEquals(escapeXml(`<a href="x">&'`), '&#60;a href=&#34;x&#34;&#62;&#38;&#39;');
  assert(!cardSvg({ ...ada, name: '</text><image/>' }, font).includes('</text><image'));
});

Deno.test('long names are made to fit', async () => {
  const font = await cardFont();
  const size = (name: string) => Number(/font-size="([\d.]+)"[^>]*>[^<]*<\/text>/.exec(cardSvg({ ...ada, name }, font).split('SWORDS</text>')[1])![1]);
  assertEquals(size('Ada'), 54);
  const long = 'Maximiliana-Aleksandra W';
  assert(font.width(long, size(long)) <= 377, 'fits its column');
});

Deno.test('the land fills its room, castle inside, and far-off areas stay off', () => {
  const land = placeLand(ada.kingdom!.outline, [19.935, 50.057])!;
  assertEquals(land.areas.length, 2, 'an area next door is on it');
  const xs = land.areas.flat(2).map((p) => p[0]);
  const ys = land.areas.flat(2).map((p) => p[1]);
  assert(Math.min(...xs) >= 91 && Math.max(...xs) <= 685 && Math.min(...ys) >= 103 && Math.max(...ys) <= 541, 'inside its room');
  assert(land.castle[0] > Math.min(...xs) && land.castle[0] < Math.max(...xs));
  assert(land.castle[1] < 322, 'north is up: a castle in the north of the land is in the top half');
  const holiday = { features: [...ada.kingdom!.outline.features, square(14.4, 50.08, 0.004)] };
  assertEquals(placeLand(holiday, [19.935, 50.057]), land, 'a walk in another city changes nothing');
  assertEquals(placeLand({ features: [] }, [0, 0]), null);
});

Deno.test('areas read as in the app', () => {
  assertEquals([4046.86, 20234, 676378, 5e6].map(acres), ['1 acre', '5 acres', '167 acres', '1,236 acres']);
});

Deno.test('the card comes out as a 1200 × 630 PNG', async () => {
  for (const data of [ada, { ...ada, kingdom: null }]) {
    const png = await renderCard(data);
    assertEquals([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
    const view = new DataView(png.buffer, png.byteOffset);
    assertEquals([view.getUint32(16), view.getUint32(20)], [CARD_W, CARD_H]);
    assert(png.length < 2 ** 21, 'under the bucket’s limit');
  }
});

/** A bucket in memory. */
function memoryBucket() {
  const files = new Map<string, Uint8Array>();
  const bucket: Bucket = {
    createSignedUrl: (path) => Promise.resolve(files.has(path) ? { data: { signedUrl: `signed:${path}` }, error: null } : { data: null, error: { message: 'Object not found' } }),
    upload: (path, body) => Promise.resolve((files.set(path, body), { data: {}, error: null })),
    list: (folder) => Promise.resolve({ data: [...files.keys()].filter((f) => f.startsWith(folder + '/')).map((f) => ({ name: f.slice(folder.length + 1) })), error: null }),
    remove: (paths) => Promise.resolve((paths.forEach((p) => files.delete(p)), { data: {}, error: null })),
  };
  return { files, bucket };
}

Deno.test('a card is drawn once, and again only when something on it changes', async () => {
  const { files, bucket } = memoryBucket();
  let drawings = 0;
  const draw = () => Promise.resolve(new Uint8Array([++drawings]));
  const first = await cardLink(bucket, 'a', ada, draw);
  assertEquals(await cardLink(bucket, 'a', structuredClone(ada), draw), first);
  assertEquals(drawings, 1);
  await cardLink(bucket, 'b', ada, draw);

  // A new invite code: the old picture is gone, and only this player's.
  const next = await cardLink(bucket, 'a', { ...ada, code: 'AB2CD3EF' }, draw);
  assertNotEquals(next, first);
  assertEquals(drawings, 3);
  assertEquals(files.size, 2);
  assert(!files.has(first.slice('signed:'.length)));
  assertMatch(await cardFile(ada), /^[0-9a-f]{40}\.png$/);
});

Deno.test('leftovers that won’t delete don’t stop an invite; a failed store does', async () => {
  const { bucket } = memoryBucket();
  const draw = () => Promise.resolve(new Uint8Array([1]));
  await cardLink(bucket, 'a', ada, draw);
  const stuck: Bucket = { ...bucket, remove: () => Promise.resolve({ data: null, error: { message: 'no' } }) };
  assertMatch(await cardLink(stuck, 'a', { ...ada, code: 'AB2CD3EF' }, draw), /^signed:a\//);
  const full: Bucket = { ...bucket, upload: () => Promise.resolve({ data: null, error: { message: 'full' } }) };
  const failed = await cardLink(full, 'a', { ...ada, code: 'ZZ2CD3EF' }, draw).then(() => null, (e: Error) => e.message);
  assertEquals(failed, 'store card: full');
});
