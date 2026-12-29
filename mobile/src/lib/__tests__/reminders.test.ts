import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { reminderOpens, reminderState, shouldAskReminders, syncReminders, turnOffReminders, turnOnReminders } from '../reminders';

const mockKv = new Map<string, string>();
jest.mock('../db', () => ({
  getKv: (k: string) => mockKv.get(k) ?? null,
  setKv: (k: string, v: string | null) => (v === null ? mockKv.delete(k) : mockKv.set(k, v)),
}));

/** One picture is missing: its reminder still comes. */
jest.mock('../reminderArt', () => ({ reminderPicture: async (name: string) => (name === 'chest' ? undefined : `file:///reminders/${name}.jpg`) }));

/** The pretend phone: what it allows, what's planned, and what's showing. */
let mockStatus = 'granted';
let mockAnswer = 'granted';
let mockAsked = 0;
const mockPlanned = new Set<string>();
const mockPictures = new Map<string, string | undefined>();
const mockShowing = new Set<string>();
const mockPermission = () => ({ granted: mockStatus === 'granted', status: mockStatus, canAskAgain: mockStatus === 'undetermined' });
const mockSlow = () => new Promise((resolve) => setTimeout(resolve, 1));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: () => {},
  setNotificationChannelAsync: async () => null,
  getPermissionsAsync: async () => mockPermission(),
  requestPermissionsAsync: async () => {
    mockAsked += 1;
    mockStatus = mockAnswer;
    return mockPermission();
  },
  scheduleNotificationAsync: async (r: { identifier: string; content: { image?: string } }) => {
    await mockSlow();
    mockPictures.set(r.identifier, r.content.image);
    mockPlanned.add(r.identifier);
  },
  getAllScheduledNotificationsAsync: async () => [...mockPlanned].map((identifier) => ({ identifier })),
  cancelScheduledNotificationAsync: async (id: string) => {
    await mockSlow();
    mockPlanned.delete(id);
  },
  getPresentedNotificationsAsync: async () => [...mockShowing].map((identifier) => ({ request: { identifier } })),
  dismissNotificationAsync: async (id: string) => mockShowing.delete(id),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 5 },
  IosAuthorizationStatus: { PROVISIONAL: 3 },
}));

const facts = { bosses: null, canRaid: true };

beforeEach(async () => {
  mockKv.clear();
  mockStatus = 'granted';
  mockAnswer = 'granted';
  mockAsked = 0;
  mockPlanned.clear();
  mockShowing.clear();
  await syncReminders(facts);
});

describe('syncReminders', () => {
  it('takes back what’s out of date, and leaves the walk’s own notification alone', async () => {
    const planned = [...mockPlanned];
    expect(planned.length).toBeGreaterThan(3);
    mockPlanned.add('reminder-boss-2020-01-04').add('walk-tracking');
    mockShowing.add('reminder-walk-2020-01-01').add('walk-tracking');
    await syncReminders(facts);
    expect([...mockPlanned].sort()).toEqual([...planned, 'walk-tracking'].sort());
    expect([...mockShowing]).toEqual(['walk-tracking']);
  });

  it('leaves none behind when they’re switched off while it plans', async () => {
    const planning = syncReminders(facts);
    await Promise.all([planning, turnOffReminders()]);
    expect(mockPlanned.size).toBe(0);
    await syncReminders(facts);
    expect(mockPlanned.size).toBe(0);
    await expect(reminderState()).resolves.toBe('off');
  });

  it('puts a picture on each, and does without one it can’t get', () => {
    const pictures = [...mockPlanned].map((id) => mockPictures.get(id));
    expect(pictures).toContain('file:///reminders/boss.jpg');
    expect(pictures).toContain('file:///reminders/lair.jpg');
    expect(pictures.every((p) => p === undefined || p.startsWith('file:///reminders/'))).toBe(true);
  });

  it('plans none without the phone’s permission', async () => {
    mockStatus = 'denied';
    await syncReminders(facts);
    expect(mockPlanned.size).toBe(0);
    await expect(reminderState()).resolves.toBe('blocked');
  });
});

describe('asking', () => {
  it('asks on the map only somebody who hasn’t answered, and once', async () => {
    await expect(shouldAskReminders()).resolves.toBe(false);
    mockStatus = 'undetermined';
    await expect(shouldAskReminders()).resolves.toBe(true);
    await expect(turnOnReminders()).resolves.toBe('on');
    expect(mockAsked).toBe(1);
    mockStatus = 'undetermined';
    await expect(shouldAskReminders()).resolves.toBe(false);
  });

  it('says when the phone was told no', async () => {
    mockStatus = 'undetermined';
    mockAnswer = 'denied';
    await expect(turnOnReminders()).resolves.toBe('blocked');
  });
});

describe('reminderOpens', () => {
  it('knows its own notifications', () => {
    const tapped = (identifier: string, opens?: string) => ({ notification: { request: { identifier, content: { data: { opens } } } } }) as never;
    expect(reminderOpens(tapped('reminder-boss-2026-12-26', 'boss'))).toBe('boss');
    expect(reminderOpens(tapped('reminder-walk-2026-12-30', 'activity'))).toBe('activity');
    expect(reminderOpens(tapped('walk-tracking', 'boss'))).toBeNull();
  });
});
