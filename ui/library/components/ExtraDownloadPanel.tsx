'use client';

import { useEffect, useState } from 'react';
import { AlertTriangle, ChevronDown, KeyRound, Link2, Loader2, PackagePlus } from 'lucide-react';

import DownloadLinkReady from '@/components/DownloadLinkReady';
import DownloadProgressPanel from '@/components/DownloadProgressPanel';
import { downloadWithProgress, requestDownload, type DownloadProgress } from '@/lib/download';

interface ExtraDownloadPanelProps {
  itemId: string;
  itemTitle: string;
  label: string | null;
  /** Called with the zip password the server returns, so the card's password box updates immediately. */
  onPassword?: (password: string) => void;
  /** Called when the buyer opens the panel, so the "new extra" dot on the Library nav can clear. */
  onSeen?: () => void;
}

/**
 * The "additional download" a redemption code can attach to a license. It behaves exactly like the main
 * download on the card: ask the server for a one-time, IP-locked link, then stream it with progress. The
 * browser only ever sees our own /api/download/serve path - the link to the file behind it is never sent here.
 */
export default function ExtraDownloadPanel({ itemId, itemTitle, label, onPassword, onSeen }: ExtraDownloadPanelProps) {
  const [link, setLink] = useState<{ url: string; expiresAt: number; totalSeconds: number } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [pending, setPending] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  // Collapsed by default so the extra doesn't make the card taller than it needs to be.
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!link) return undefined;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [link]);

  const title = label?.trim() || 'Additional download';
  const secondsLeft = link ? Math.max(0, Math.round((link.expiresAt - now) / 1000)) : 0;
  const expired = Boolean(link) && secondsLeft <= 0;

  const generate = async () => {
    setPending(true);
    setError('');
    const result = await requestDownload(itemId, false, { extra: true });
    setPending(false);
    if (!result.ok || !result.downloadUrl) {
      setError(result.message ?? 'Unable to generate a download link.');
      return;
    }
    const totalSeconds = result.expiresInSeconds ?? 300;
    setLink({ url: result.downloadUrl, expiresAt: Date.now() + totalSeconds * 1000, totalSeconds });
    if (result.encryptedZipPassword) onPassword?.(result.encryptedZipPassword);
  };

  const download = async () => {
    if (!link || downloading) return;
    setDownloading(true);
    setError('');
    const current = link;
    setLink(null); // one-time link: a failed attempt needs a fresh one

    const fileName = `${(label?.trim() || `${itemTitle} extras`).replace(/\.zip$/i, '').replace(/[^\w.-]+/g, '_')}.zip`;
    const result = await downloadWithProgress(current.url, { fileName, onProgress: setProgress });
    if (!result.ok && result.message) setError(result.message);
    setDownloading(false);
    window.setTimeout(() => setProgress(null), result.ok ? 6000 : 0);
  };

  const linkLive = Boolean(link) && !expired;
  // What the collapsed header can say so nothing important is hidden while closed.
  const statusBadge = downloading ? 'Downloading' : linkLive ? 'Link ready' : error ? 'Error' : null;
  const panelId = `extra-download-${itemId}`;

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white/[0.03]">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => {
          if (!open) onSeen?.();
          setOpen((value) => !value);
        }}
        className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-blue/60"
      >
        <PackagePlus className="h-4 w-4 shrink-0 text-muted2" />
        <div className="min-w-0 flex-1">
          <div className="eyebrow">Included extra</div>
          <div className="truncate text-sm font-medium text-paper">{title}</div>
        </div>
        {statusBadge && !open ? (
          <span
            className={[
              'shrink-0 rounded-full border px-2 py-0.5 text-2xs font-semibold uppercase',
              error && !downloading && !linkLive ? 'border-red/40 text-red' : 'border-blue/40 bg-blueDim/60 text-blueBright',
            ].join(' ')}
          >
            {statusBadge}
          </span>
        ) : null}
        <ChevronDown className={['h-4 w-4 shrink-0 text-muted2 transition-transform duration-200', open ? 'rotate-180' : ''].join(' ')} />
      </button>

      {/* Grid-rows trick: animates height 0 -> auto without measuring. Content stays mounted so state survives. */}
      <div
        id={panelId}
        aria-hidden={!open}
        className={[
          'grid transition-[grid-template-rows,opacity,visibility] duration-300 ease-out',
          open ? 'visible grid-rows-[1fr] opacity-100' : 'invisible grid-rows-[0fr] opacity-0',
        ].join(' ')}
      >
        <div className="min-h-0 overflow-hidden">
          <div className="border-t border-line px-3.5 pb-3.5 pt-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-white/[0.04] px-2.5 py-1 text-xs2 leading-none text-muted">
              <KeyRound className="h-3 w-3 shrink-0 text-blueBright" aria-hidden="true" />
              Uses the same password as the original file
            </span>

            {link && !expired ? (
              <DownloadLinkReady className="mt-3" secondsLeft={secondsLeft} downloading={downloading} onDownload={() => void download()} />
            ) : (
              <button
                type="button"
                disabled={pending || downloading}
                onClick={() => void generate()}
                className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-white/[0.05] px-3 py-2.5 text-2xs font-semibold uppercase text-paper transition-colors hover:border-lineBright hover:text-blueBright disabled:opacity-60"
              >
                {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                {expired ? 'New link' : 'Generate link'}
              </button>
            )}

            {progress && progress.phase !== 'error' ? (
              <div className="mt-3">
                <DownloadProgressPanel progress={progress} />
              </div>
            ) : null}

            {error ? (
              <div className="mt-3 flex items-start gap-2 rounded-2xl border border-red/40 bg-redDim/60 px-3 py-2.5 text-xs text-red backdrop-blur-sm">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                {error}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}