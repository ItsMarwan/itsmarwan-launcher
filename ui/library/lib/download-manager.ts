import { apiUrl } from './api';

/** Open the registered Windows app with a site-issued, one-use ticket. */
export function sendToDownloadManager(downloadUrl: string, title: string, itemId?: string): void {
  const url = new URL(apiUrl(downloadUrl), window.location.origin).toString();
  window.location.href = itemId
    ? `itsmarwan-dm://asset?item=${encodeURIComponent(itemId)}`
    : `itsmarwan-dm://download?url=${encodeURIComponent(url)}&title=${encodeURIComponent(title)}`;
}
