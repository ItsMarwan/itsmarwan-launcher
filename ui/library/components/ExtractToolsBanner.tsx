'use client';

import { useCallback, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Archive, ExternalLink, X } from 'lucide-react';

/** localStorage flag: set the first time this browser starts an asset download. */
export const FIRST_DOWNLOAD_STORAGE_KEY = 'firstDownloadNoticeSeen';

/** True exactly once per browser: the first call returns true and remembers it, later calls return false. */
export function claimFirstDownloadNotice(): boolean {
  try {
    if (window.localStorage.getItem(FIRST_DOWNLOAD_STORAGE_KEY)) return false;
    window.localStorage.setItem(FIRST_DOWNLOAD_STORAGE_KEY, '1');
  } catch {
    /* storage blocked (private mode): show it for this page view */
  }
  return true;
}

/**
 * Drives the "you need WinRAR or 7-Zip" banner.
 * Call `trigger()` when a download starts: the first time on this device it opens the banner,
 * every later time it does nothing. The banner then stays until the user closes it.
 */
export function useFirstDownloadNotice() {
  const [show, setShow] = useState(false);

  const trigger = useCallback(() => {
    if (claimFirstDownloadNotice()) setShow(true);
  }, []);

  const dismiss = useCallback(() => setShow(false), []);

  return { show, trigger, dismiss };
}

/**
 * The banner itself. Drop it inside the asset's card / download area; it renders in normal flow,
 * so put it right under (or over, with `className="absolute inset-x-3 bottom-3"`) the download button.
 */
export function ExtractToolsBanner({
  open,
  onClose,
  className = '',
}: {
  open: boolean;
  onClose: () => void;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          role="status"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 8, scale: 0.98 }}
          transition={{ duration: 0.2 }}
          className={`relative z-10 flex items-start gap-3 rounded-2xl border border-amber/40 bg-amber/10 p-3.5 pr-10 text-left backdrop-blur-sm ${className}`}
        >
          <Archive className="mt-0.5 h-5 w-5 shrink-0 text-amber" aria-hidden="true" />
          <div className="min-w-0 text-xs leading-relaxed text-muted">
            <p className="font-semibold text-paper">Heads up before you open the file</p>
            <p className="mt-1">
              You need <span className="font-semibold text-paper">WinRAR</span> or <span className="font-semibold text-paper">7-Zip</span> to extract this download, otherwise Windows will say
              &ldquo;Windows cannot complete the extraction&rdquo;.
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a
                href="https://www.win-rar.com/download.html"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-white/[0.03] px-3 py-1 text-xs2 font-semibold text-paper transition-colors hover:border-lineBright hover:text-blueBright"
              >
                Get WinRAR <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
              <a
                href="https://www.7-zip.org/download.html"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-line bg-white/[0.03] px-3 py-1 text-xs2 font-semibold text-paper transition-colors hover:border-lineBright hover:text-blueBright"
              >
                Get 7-Zip <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Dismiss"
            className="absolute right-2 top-2 rounded-md p-1 text-muted2 transition-colors hover:bg-white/[0.08] hover:text-paper"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
