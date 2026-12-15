import { pathToFileURL } from 'node:url';

const seed = '62aa67abe5ff5a84d00fe2344f30dfe305aa4e7b';
const hash = /^[a-f0-9]{40}$/;

export function plan(android, ios, releases, now = Date.now()) {
  if (![android, ios].every(h => typeof h === 'string' && hash.test(h))) throw new Error('Invalid runtime fingerprint');
  const latest = releases.find(r => r.isLatest);
  const match = latest?.tagName.match(/^android-([a-f0-9]{40})-\d+-\d+$/);
  if (releases.length && !match) throw new Error('Latest release must be an Android preview');
  const previous = match?.[1];
  // The original Expo artifact expires on December 26. Allow time for the download.
  const canSeed = !previous && android === seed && now < Date.parse('2026-12-26T21:00:00Z');
  return {
    apk: previous === android ? 'reuse' : canSeed ? 'seed' : 'build',
  };
}

export function artifact(build, runtime, commit) {
  if (build.status !== 'FINISHED' || build.platform !== 'ANDROID' ||
      build.app?.id !== '8ba8847f-4b63-4d48-9570-d0be473a03fb' ||
      build.appIdentifier !== 'com.alperortac.locallegend' ||
      build.distribution !== 'INTERNAL' || build.buildProfile !== 'preview' ||
      build.updateChannel?.name !== 'preview' || build.runtime?.version !== runtime ||
      build.gitCommitHash !== commit || !hash.test(commit)) throw new Error('Unexpected EAS preview build');
  const url = new URL(build.artifacts.applicationArchiveUrl);
  if (url.origin !== 'https://expo.dev' || !url.pathname.endsWith('.apk')) throw new Error('Unexpected APK URL');
  return url.href;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { ANDROID, IOS, RELEASES } = process.env;
  const result = plan(ANDROID, IOS, JSON.parse(RELEASES));
  for (const [key, value] of Object.entries(result)) console.log(key + '=' + value);
}
