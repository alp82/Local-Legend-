import { describe, expect, it } from '@jest/globals';

import { parsePlace, ROUGH_ZOOM, roughPlace, START_MIN_ZOOM, startStep } from '../startPlace';
import { TIME_ZONE_PLACES } from '../timeZonePlaces';

describe('roughPlace', () => {
  it('opens the map on the time zone’s city', () => {
    expect(roughPlace('Europe/Warsaw', -60)).toEqual([21, 52.3]);
    expect(roughPlace('America/Argentina/Buenos_Aires', 180)).toEqual(roughPlace('America/Buenos_Aires', 180));
  });

  it('knows the names older phones report', () => {
    expect(roughPlace('Europe/Kiev', -120)).toEqual(roughPlace('Europe/Kyiv', -120));
    expect(roughPlace('Asia/Calcutta', -330)).toEqual(roughPlace('Asia/Kolkata', -330));
  });

  it('falls back on the hour, west of Greenwich being behind', () => {
    expect(roughPlace(null, 300)).toEqual([-75, 30]);
    expect(roughPlace('UTC', 0)).toEqual([-0, 30]);
    expect(roughPlace('Mars/Base', -840)).toEqual([180, 30]);
  });

  it('has only places on the map', () => {
    for (const zones of Object.values(TIME_ZONE_PLACES)) {
      for (const place of Object.values(zones)) expect(parsePlace(JSON.stringify(place))).toEqual(place);
    }
  });
});

describe('parsePlace', () => {
  it('reads back a place, and nothing else', () => {
    expect(parsePlace('[21.01,52.23]')).toEqual([21.01, 52.23]);
    for (const raw of [null, '', '{', '[1]', '[1,2,3]', '["a","b"]', '[200,10]', '[10,89]']) expect(parsePlace(raw)).toBeNull();
  });
});

describe('startStep', () => {
  it('zooms in a few levels at a time until a neighborhood fills the screen', () => {
    let zoom = ROUGH_ZOOM;
    let taps = 0;
    for (let step = startStep(zoom); step.zoomTo !== null; step = startStep(zoom)) {
      expect(step.label).toBe('Zoom in');
      zoom = step.zoomTo;
      taps += 1;
    }
    expect(zoom).toBeGreaterThanOrEqual(START_MIN_ZOOM);
    expect(taps).toBeLessThanOrEqual(3);
    expect(startStep(zoom).label).toBe('Start here');
  });
});
