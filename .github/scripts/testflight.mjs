import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const day = 86_400_000;
const hash = /^[a-f0-9]{40}$/;
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;

export function verifyBuild(build, runtime, commit) {
  if (!hash.test(runtime) || !hash.test(commit) || !uuid.test(build.id) ||
      build.app?.id !== '8ba8847f-4b63-4d48-9570-d0be473a03fb' ||
      build.platform !== 'IOS' || build.appIdentifier !== 'com.alperortac.locallegend' ||
      build.distribution !== 'STORE' || build.buildProfile !== 'testflight' ||
      build.updateChannel?.name !== 'preview' || build.status !== 'FINISHED' ||
      build.gitCommitHash !== commit || build.runtime?.version !== runtime) {
    throw new Error('Unexpected iOS build. Refusing to upload.');
  }
  return build.id;
}

// Apple reports the upload date. The EAS artifact expiration is unrelated to TestFlight expiry.
export function plan(ios, builds, runtime, commit, event, now = Date.now()) {
  if (!hash.test(runtime) || !hash.test(commit) || !/^\d+$/.test(ios?.ascAppIdentifier) ||
      !Array.isArray(ios.testFlightBuilds) || !Array.isArray(builds)) throw new Error('Invalid TestFlight metadata');
  const current = ios.testFlightBuilds[0]; // eas submit:status sorts by upload date descending
  if (current) {
    const uploaded = Date.parse(current.uploadedDate);
    if (!Number.isFinite(uploaded)) throw new Error('Missing TestFlight upload date');
    if (current.processingState === 'PROCESSING') return 'wait';
    if (current.processingState !== 'VALID' || !hash.test(current.runtimeVersion)) {
      throw new Error('Inspect the latest Apple build and its EAS submission before rebuilding.');
    }
    if (current.runtimeVersion === runtime && !current.expired && now - uploaded < 80 * day) return 'current';
  }

  const latest = builds[0];
  if (latest && !['FINISHED', 'ERRORED', 'CANCELED'].includes(latest.status)) return 'wait';
  // A scheduled check must never repeatedly spend build credits after an error.
  if (event === 'schedule' && (!current || runtime !== current.runtimeVersion ||
      (latest && latest.id !== current.easBuildId))) return 'deferred';

  if (latest?.gitCommitHash === commit && latest.status === 'FINISHED' &&
      latest.id !== current?.easBuildId && latest.message === 'Local Legend TestFlight CI' &&
      Date.parse(latest.expirationDate) > now) {
    return verifyBuild(latest, runtime, commit);
  }
  return 'build';
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { IOS_RUNTIME, GITHUB_SHA, GITHUB_EVENT_NAME } = process.env;
  const json = file => JSON.parse(readFileSync(file, 'utf8'));
  const [, , file, history] = process.argv;
  if (history) {
    const { ios } = json(file);
    const action = plan(ios, json(history), IOS_RUNTIME, GITHUB_SHA, GITHUB_EVENT_NAME);
    console.log('action=' + action);
    console.log('asc_id=' + ios.ascAppIdentifier);
  } else {
    console.log(verifyBuild(json(file), IOS_RUNTIME, GITHUB_SHA));
  }
}
