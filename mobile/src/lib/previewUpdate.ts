const latest = 'https://github.com/alp82/Local-Legend-/releases/latest/download';
export const previewApk = latest + '/Local-Legend.apk';

export async function needsPreviewApk(installed: string, signal: AbortSignal) {
  const response = await fetch(latest + '/runtime.txt', { signal });
  if (!response.ok) return false;
  const runtime = (await response.text()).trim();
  return /^[a-f0-9]{40}$/.test(runtime) && runtime !== installed;
}
