export interface DownloadProgress { phase: 'preparing' | 'downloading' | 'done' | 'error'; loaded: number; total: number | null; message?: string; fileName?: string; bytesPerSecond?: number | null; secondsLeft?: number | null; resuming?: boolean; resumedFrom?: number; viaPicker?: boolean; viaBrowser?: boolean; fromLocalCopy?: boolean }
export async function requestDownload(itemId: string, _free = false, options: { extra?: boolean; assetId?: string } = {}) {
  if (options.extra || options.assetId) return { ok: false, message: 'Download the full asset or bundle in the launcher.' };
  window.dispatchEvent(new CustomEvent('launcher-asset', { detail: itemId }));
  return { ok: false, code: 'cancelled', message: '', downloadUrl: undefined as string | undefined, encryptedZipPassword: null as string | null, expiresInSeconds: 300 };
}
export async function downloadWithProgress(_url: string, _opts: { fileName?: string; onProgress: (progress: DownloadProgress) => void }): Promise<{ok: boolean; message?: string}> { return { ok: false, message: 'Choose an asset in your launcher library.' }; }
export function startDownload() {}
