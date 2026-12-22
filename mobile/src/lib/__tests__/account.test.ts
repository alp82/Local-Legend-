import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { accountEmail, addEmail, confirmEmail, openKingdom, readCodeDigits, readEmail, sendSignInCode, signOut, WALK_ON, WALK_WAITING } from '../account';

type Answer = { data: unknown; error: unknown };
const mockUpdateUser = jest.fn<(p: unknown) => Promise<Answer>>();
const mockVerify = jest.fn<(p: unknown) => Promise<Answer>>();
const mockSend = jest.fn<(p: unknown) => Promise<Answer>>();
const mockSignOut = jest.fn<(p: unknown) => Promise<Answer>>();
const mockRefresh = jest.fn<() => Promise<Answer>>();
jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      updateUser: (p: unknown) => mockUpdateUser(p),
      verifyOtp: (p: unknown) => mockVerify(p),
      signInWithOtp: (p: unknown) => mockSend(p),
      signOut: (p: unknown) => mockSignOut(p),
      refreshSession: () => mockRefresh(),
    },
  },
  supabaseConfigError: null,
}));

let mockUser: Record<string, unknown> = {};
jest.mock('../playerState', () => ({ ensureSession: async () => mockUser }));

/** What happened, in order. */
const mockLog: string[] = [];
/** Whether a walk is waiting for the server, each time it's asked; the last answer stays. */
let mockWaiting: boolean[] = [];
let mockTracking: string | null = null;
jest.mock('../db', () => ({
  getKv: () => mockTracking,
  walksWaiting: () => (mockWaiting.length > 1 ? mockWaiting.shift() : mockWaiting[0]),
  forgetPlayer: () => mockLog.push('forget'),
}));
jest.mock('../queue', () => ({ uploadNow: async () => mockLog.push('upload') }));
jest.mock('../reminders', () => ({ cancelReminders: async () => mockLog.push('cancel') }));
jest.mock('expo', () => ({ reloadAppAsync: async () => mockLog.push('reload') }));

const ok: Answer = { data: {}, error: null };
const failed = (code: string): Answer => ({ data: { user: null }, error: Object.assign(new Error(`server: ${code}`), { code }) });

beforeEach(() => {
  for (const m of [mockUpdateUser, mockVerify, mockSend, mockSignOut, mockRefresh]) m.mockReset();
  mockVerify.mockImplementation(async () => {
    mockLog.push('verify');
    return ok;
  });
  mockSignOut.mockImplementation(async () => {
    mockLog.push('signOut');
    return ok;
  });
  mockSend.mockResolvedValue(ok);
  mockRefresh.mockResolvedValue(ok);
  mockUser = { id: 'p1', is_anonymous: true };
  mockLog.length = 0;
  mockWaiting = [false];
  mockTracking = null;
});

describe('what the player types', () => {
  it('takes an address with spaces and capitals, and turns down half of one', () => {
    expect(readEmail('  Name@Example.com ')).toBe('name@example.com');
    for (const bad of ['', 'name', 'name@', 'name@example', 'na me@example.com', '@example.com', 'a@b.c']) expect(readEmail(bad)).toBeNull();
  });

  it('reads the digits of a pasted code', () => {
    expect(readCodeDigits('123 456')).toBe('123456');
    expect(readCodeDigits('Your code: 0123456789')).toBe('012345');
  });
});

describe('accountEmail', () => {
  it('is null until the address is theirs', async () => {
    await expect(accountEmail()).resolves.toBeNull();
    mockUser = { id: 'p1', is_anonymous: false, email: 'name@example.com' };
    await expect(accountEmail()).resolves.toBe('name@example.com');
  });
});

describe('saving the kingdom to an address', () => {
  it('sends a code to the address, for the account on this phone', async () => {
    mockUpdateUser.mockResolvedValue({ data: { user: { id: 'p1', email: '', new_email: 'name@example.com' } }, error: null });
    await expect(addEmail('name@example.com')).resolves.toBe('sent');
    await confirmEmail('name@example.com', '123456');
    expect(mockVerify).toHaveBeenCalledWith({ email: 'name@example.com', token: '123456', type: 'email_change' });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    // The same account: nothing on the phone goes.
    expect(mockLog).toEqual(['verify']);
  });

  it('needs no code where the server asks for none', async () => {
    mockUpdateUser.mockResolvedValue({ data: { user: { id: 'p1', email: 'name@example.com' } }, error: null });
    await expect(addEmail('name@example.com')).resolves.toBe('added');
  });

  it('says when the address already has a kingdom', async () => {
    mockUpdateUser.mockResolvedValue(failed('email_exists'));
    await expect(addEmail('name@example.com')).resolves.toBe('taken');
  });

  it('puts what went wrong in words for the player, and passes on what it has none for', async () => {
    mockUpdateUser.mockResolvedValue(failed('email_address_not_authorized'));
    await expect(addEmail('name@example.com')).rejects.toThrow('We can’t send emails yet');
    mockVerify.mockResolvedValue(failed('otp_expired'));
    await expect(confirmEmail('name@example.com', '000000')).rejects.toThrow('That code is wrong or too old');
    mockUpdateUser.mockResolvedValue(failed('something_new'));
    await expect(addEmail('name@example.com')).rejects.toThrow('server: something_new');
  });
});

describe('opening another kingdom', () => {
  it('never makes a new account for the address', async () => {
    await sendSignInCode('name@example.com');
    expect(mockSend).toHaveBeenCalledWith({ email: 'name@example.com', options: { shouldCreateUser: false } });
  });

  it('hands in the walks first, and forgets the other player after', async () => {
    await openKingdom('name@example.com', '123456');
    expect(mockVerify).toHaveBeenCalledWith({ email: 'name@example.com', token: '123456', type: 'email' });
    expect(mockLog).toEqual(['upload', 'verify', 'forget', 'cancel', 'reload']);
  });

  it('tries the upload again when points came in during it', async () => {
    mockWaiting = [true, false];
    await openKingdom('name@example.com', '123456');
    expect(mockLog).toEqual(['upload', 'upload', 'verify', 'forget', 'cancel', 'reload']);
  });

  it('forgets nothing with a wrong code, a walk on, or walks the server doesn’t have', async () => {
    mockVerify.mockResolvedValue(failed('otp_expired'));
    await expect(openKingdom('name@example.com', '000000')).rejects.toThrow('That code is wrong');
    mockTracking = '1';
    await expect(openKingdom('name@example.com', '123456')).rejects.toThrow(WALK_ON);
    await expect(signOut()).rejects.toThrow(WALK_ON);
    mockTracking = null;
    mockWaiting = [true];
    await expect(signOut()).rejects.toThrow(WALK_WAITING);
    expect(mockLog).not.toContain('forget');
    expect(mockSignOut).not.toHaveBeenCalled();
  });
});

describe('signOut', () => {
  it('signs only this phone out, and starts again', async () => {
    await signOut();
    expect(mockSignOut).toHaveBeenCalledWith({ scope: 'local' });
    expect(mockLog).toEqual(['upload', 'signOut', 'forget', 'cancel', 'reload']);
  });
});
