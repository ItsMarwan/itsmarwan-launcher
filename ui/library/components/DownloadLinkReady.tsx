'use client';

import { useState } from 'react';
import { Check, Copy, Download, Loader2 } from 'lucide-react';

interface DownloadLinkReadyProps {
  secondsLeft: number;
  downloading: boolean;
  onDownload: () => void;
  onSendToManager?: () => void;
  /** Library card only: the zip password, so it can be copied right here (step 1) instead of hunting for it above. */
  password?: string;
  /** Library card only: show the 3-step guide (copy password, download, open the zip). */
  showSteps?: boolean;
  className?: string;
}

/**
 * Shown once a one-time download link has been generated. For a password-protected zip it spells the job out in
 * three numbered steps with the password copy button inside step 1, the countdown on the download button in
 * step 2, and what to do with the file in step 3. Otherwise it is just the download button.
 */
export default function DownloadLinkReady({ secondsLeft, downloading, onDownload, onSendToManager, password = '', showSteps = false, className = '' }: DownloadLinkReadyProps) {
  const [copied, setCopied] = useState(false);
  const urgent = secondsLeft <= 60;
  const clock = `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, '0')}`;
  const withPassword = showSteps && Boolean(password);

  const copyPassword = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const downloadButton = (
    <button
      type="button"
      disabled={downloading}
      onClick={onDownload}
      className="btn-primary btn-sm w-full"
    >
      {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
      Download now
      <span className={['font-mono tabular-nums', urgent ? 'text-red' : 'text-white/80'].join(' ')}>· {clock} left</span>
    </button>
  );

  if (!showSteps) {
    return <div className={className}>{downloadButton}</div>;
  }

  const stepBadge = (n: number) => (
    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blueDim/60 text-xs2 font-semibold text-blueBright">{n}</span>
  );

  return (
    <div className={['rounded-2xl border border-line bg-white/[0.03] p-3.5', className].join(' ')}>
      <ol className="space-y-3.5 text-xs leading-relaxed text-muted">
        {withPassword ? (
          <li className="flex items-start gap-2.5">
            {stepBadge(1)}
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-paper">Copy your password</div>
              <p>You&apos;ll need it to open the file.</p>
              <button
                type="button"
                onClick={() => void copyPassword()}
                className="btn-glass btn-sm mt-2"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-green" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy password'}
              </button>
            </div>
          </li>
        ) : null}
        <li className="flex items-start gap-2.5">
          {stepBadge(withPassword ? 2 : 1)}
          <div className="min-w-0 flex-1">
            <div className="mb-2 font-semibold text-paper">Download the file</div>
            {downloadButton}
            {onSendToManager ? <button type="button" disabled={downloading} onClick={onSendToManager} className="btn-glass btn-sm mt-2 w-full">Download via launcher</button> : null}
            {onSendToManager ? <a href="/launcher" className="mt-2 block text-center text-xs text-blueBright underline-offset-2 hover:underline">Get the Windows launcher</a> : null}
            <p className="mt-1.5">The link works once and for 5 minutes. If it runs out, just get a new one.</p>
          </div>
        </li>
        <li className="flex items-start gap-2.5">
          {stepBadge(withPassword ? 3 : 2)}
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-paper">Open the ZIP</div>
            <p>Use WinRAR or 7-Zip{withPassword ? ' and paste the password when asked' : ''}. Windows Explorer may not extract it correctly.</p>
          </div>
        </li>
      </ol>
    </div>
  );
}
