// Where an invite link leads. Apart from index.ts so it can be tested without a server.

/** The app's own link scheme (`scheme` in mobile/app.json). */
const APP = 'locallegend://friend/';
/** Invite codes, as private.invite_alphabet() makes them: 8 characters, no 0/O or 1/I/L. */
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;

/** The app link for an invite link's path (`/friend/K7QM4XRP`), or null when it holds no code. */
export function appLink(pathname: string): string | null {
  const last = pathname.split('/').filter(Boolean).pop() ?? '';
  let code: string;
  try {
    code = decodeURIComponent(last).replace(/[\s-]/g, '').toUpperCase();
  } catch {
    return null;
  }
  return CODE.test(code) ? APP + code : null;
}
