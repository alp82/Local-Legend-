import { describe, expect, it, jest } from '@jest/globals';

import { CELL_ZOOM, cellXY } from '../geo';
import { cellCenter } from '../home';

// Jest hoists these above the imports.
jest.mock('../supabase', () => ({ supabase: null, supabaseConfigError: 'test' }));
jest.mock('../playerState', () => ({ ensureSession: async () => {} }));

describe('cellCenter', () => {
  it('is inside the cell it came from', () => {
    for (const [lng, lat] of [
      [-73.5545, 45.5035],
      [13.405, 52.52],
      [151.2093, -33.8688],
    ]) {
      const { x, y } = cellXY(lng, lat);
      const cell = x * 2 ** CELL_ZOOM + y;
      const c = cellCenter(cell);
      expect(cellXY(c.lng, c.lat)).toEqual({ x, y });
      // A zoom-21 cell is under 20 m across, so its center is close to any point in it.
      expect(Math.abs(c.lng - lng)).toBeLessThan(0.0002);
      expect(Math.abs(c.lat - lat)).toBeLessThan(0.0002);
    }
  });
});
