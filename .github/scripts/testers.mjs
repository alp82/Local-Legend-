// Keeps the Friends external TestFlight group on the newest Apple build: adds the build to the
// group and submits it to Beta App Review. Later builds of an approved version usually pass in minutes.
import { createPrivateKey, sign } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const API = 'https://api.appstoreconnect.apple.com';
export const GROUP = 'Friends';

// builds: newest first, each { id, processingState, expired, inGroup, reviewState }.
export function next(builds) {
  const build = builds.find(b => !b.expired);
  if (!build) return { action: 'none' };
  if (build.processingState === 'PROCESSING') return { action: 'wait', build };
  if (build.processingState !== 'VALID') throw new Error(`Apple build ${build.id} is ${build.processingState}`);
  if (build.reviewState === 'REJECTED') throw new Error(`Beta App Review rejected build ${build.id}`);
  const steps = [];
  if (!build.inGroup) steps.push('add');
  if (!build.reviewState) steps.push('submit');
  return steps.length ? { action: 'distribute', build, steps } : { action: 'current', build };
}

function token({ ASC_KEY_ID, ASC_ISSUER_ID, ASC_PRIVATE_KEY }) {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' })}.${b64({ iss: ASC_ISSUER_ID, iat: now, exp: now + 1200, aud: 'appstoreconnect-v1' })}`;
  const sig = sign('sha256', Buffer.from(body), { key: createPrivateKey(ASC_PRIVATE_KEY), dsaEncoding: 'ieee-p1363' });
  return `${body}.${sig.toString('base64url')}`;
}

async function distribute(appId, env, waitMinutes) {
  const auth = token(env);
  const asc = async (path, method = 'GET', data) => {
    const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${auth}`, 'Content-Type': 'application/json' },
      body: data && JSON.stringify({ data }) });
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
    return res.status === 204 ? null : res.json();
  };
  const groups = await asc(`/v1/apps/${appId}/betaGroups?limit=50`);
  const group = groups.data.find(g => g.attributes.name === GROUP && !g.attributes.isInternalGroup)?.id;
  if (!group) throw new Error(`No external TestFlight group named ${GROUP}`);

  const deadline = Date.now() + waitMinutes * 60_000;
  for (;;) {
    const res = await asc(`/v1/builds?filter[app]=${appId}&sort=-uploadedDate&limit=5&include=betaAppReviewSubmission,betaGroups`);
    const reviews = new Map((res.included ?? []).filter(i => i.type === 'betaAppReviewSubmissions')
      .map(i => [i.id, i.attributes.betaReviewState]));
    const builds = res.data.map(b => ({
      id: b.id, version: b.attributes.version, processingState: b.attributes.processingState, expired: b.attributes.expired,
      inGroup: (b.relationships.betaGroups?.data ?? []).some(g => g.id === group),
      reviewState: reviews.get(b.relationships.betaAppReviewSubmission?.data?.id) ?? null,
    }));
    const plan = next(builds);
    if (plan.action === 'wait' && Date.now() < deadline) {
      await new Promise(r => setTimeout(r, 60_000));
      continue;
    }
    if (plan.action !== 'distribute') {
      console.log(`${GROUP}: ${plan.action}${plan.build ? ` (build ${plan.build.version}, review ${plan.build.reviewState})` : ''}`);
      return;
    }
    const { id, version } = plan.build;
    if (plan.steps.includes('add')) {
      await asc(`/v1/betaGroups/${group}/relationships/builds`, 'POST', [{ type: 'builds', id }]);
    }
    if (plan.steps.includes('submit')) {
      await asc('/v1/betaAppReviewSubmissions', 'POST',
        { type: 'betaAppReviewSubmissions', relationships: { build: { data: { type: 'builds', id } } } });
    }
    console.log(`${GROUP}: build ${version} ${plan.steps.join(' + ')}`);
    return;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , appId, wait = '0'] = process.argv;
  if (!/^\d+$/.test(appId ?? '')) throw new Error('Usage: testers.mjs <numeric Apple app id> [wait minutes]');
  await distribute(appId, process.env, Number(wait));
}
