'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Loader2, X } from 'lucide-react';
import { Tooltip } from '@/components/Tooltip';
import type { DownloadProgress } from '@/lib/download';
import type { LauncherJob } from '@/context/LauncherDownloadsContext';

function formatMb(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/** "740 KB/s" / "3.2 MB/s". */
function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond < 1024 * 1024) return `${Math.max(1, Math.round(bytesPerSecond / 1024))} KB/s`;
  return `${(bytesPerSecond / 1024 / 1024).toFixed(1)} MB/s`;
}

/** "about 20 s left" / "about 3 min left" / "about 1 h 10 min left" - rounded, an exact countdown only adds noise. */
function formatTimeLeft(seconds: number): string {
  if (seconds < 5) return 'almost done';
  if (seconds < 60) return `about ${Math.ceil(seconds / 5) * 5} s left`;
  if (seconds < 3600) return `about ${Math.ceil(seconds / 60)} min left`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.ceil((seconds % 3600) / 60);
  return `about ${hours} h${minutes ? ` ${minutes} min` : ''} left`;
}

/**
 * Where the browser most likely saved the file. A web page can't read the real folder, so unless the buyer
 * picked a spot in a save dialog this is the default Downloads folder for their OS.
 */
function guessSavedPath(fileName: string): string {
  const platform = typeof navigator !== 'undefined' ? `${navigator.platform} ${navigator.userAgent}` : '';
  return /win/i.test(platform) && !/darwin/i.test(platform) ? `%USERPROFILE%\Downloads\${fileName}` : `~/Downloads/${fileName}`;
}

/** "Downloaded here" - hover shows a tooltip, click copies the path (or just the file name if they chose the folder). */
function SavedHere({ fileName, viaPicker }: { fileName: string; viaPicker: boolean }) {
  const [copied, setCopied] = useState(false);
  const text = viaPicker ? fileName : guessSavedPath(fileName);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = document.createElement('textarea');
      area.value = text;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Tooltip content={copied ? 'Copied!' : viaPicker ? 'Click to copy file name' : `Click to copy path: ${text}`} placement="top">
      <button type="button" onClick={() => void copy()} className="font-medium text-paper underline decoration-dotted underline-offset-2 transition-colors hover:text-blueBright">
        Downloaded here
      </button>
    </Tooltip>
  );
}

type StepState = 'done' | 'active' | 'pending' | 'error';

interface Step {
  label: string;
  detail?: ReactNode;
  /** Extra content under the step (the bundle's asset checklist). */
  children?: ReactNode;
  state: StepState;
}

/**
 * What the buyer sees while a download is being built and saved: three clear steps
 * (prepare -> download -> finished) with the current one highlighted, plus one bar in the site's accent colour.
 */
export default function DownloadProgressPanel({ progress, bundleAssets, launcher, compact = false }: { progress: DownloadProgress; /** Titles of a bundle's assets: switches to the longer "gathering / bundling" steps. */ bundleAssets?: string[]; launcher?: Pick<LauncherJob, 'stage' | 'action' | 'operationLoaded' | 'operationTotal' | 'message' | 'error'>; compact?: boolean }) {
  const { phase, loaded, total } = progress;
  const gatherTick = useGatherTick(phase, bundleAssets?.length ?? 0);

  // The downloader measures speed over the last few seconds and works out the time left itself. Older callers
  // that don't send those get a rough estimate from the average since the transfer started.
  const startedAt = useDownloadStart(phase);
  const seconds = startedAt ? (Date.now() - startedAt) / 1000 : 0;
  const averageSpeed = seconds > 1 ? (loaded - (progress.resumedFrom ?? 0)) / seconds : 0;
  const bytesPerSecond = progress.bytesPerSecond ?? (averageSpeed > 0 ? averageSpeed : null);
  const secondsLeft =
    progress.secondsLeft !== undefined ? progress.secondsLeft : total && bytesPerSecond ? (total - loaded) / bytesPerSecond : null;

  const done = phase === 'done';
  const downloading = phase === 'downloading';
  const viaBrowser = done && Boolean(progress.viaBrowser);
  const operationProgress = launcher && ['exporting','installing'].includes(launcher.stage) && launcher.operationTotal ? Math.min(100, Math.floor(((launcher.operationLoaded ?? 0) / launcher.operationTotal) * 100)) : null;
  const knownPercent = operationProgress ?? (viaBrowser ? null : done ? 100 : downloading && total ? Math.min(100, Math.floor((loaded / total) * 100)) : null);

  const downloadDetail = downloading
    ? progress.resuming
      ? `Connection dropped at ${formatMb(loaded)}${total ? ` of ${formatMb(total)}` : ''} MB. Reconnecting and continuing from there…`
      : [
          total ? `${formatMb(loaded)} of ${formatMb(total)} MB` : `${formatMb(loaded)} MB so far`,
          bytesPerSecond ? formatSpeed(bytesPerSecond) : null,
          secondsLeft !== null && total ? formatTimeLeft(secondsLeft) : null,
          progress.resumedFrom ? `continued from ${formatMb(progress.resumedFrom)} MB` : null,
        ]
          .filter(Boolean)
          .join(' · ')
    : done
      ? viaBrowser
        ? `${total ? `${formatMb(total)} MB · ` : ''}your browser is downloading it now (see its downloads bar for progress).`
        : progress.fromLocalCopy
          ? `${formatMb(loaded)} MB · this version was already saved on this device, so it didn't need downloading again.`
          : `${formatMb(loaded)} MB saved`
      : undefined;

  const singleSteps: Step[] = [
    {
      label: 'Preparing your file',
      detail: !downloading && !done ? 'Packaging and securing it. This can take a minute.' : undefined,
      state: downloading || done ? 'done' : 'active',
    },
    {
      label: 'Downloading',
      detail: downloadDetail,
      state: done ? 'done' : downloading ? 'active' : 'pending',
    },
    {
      label: 'Finished',
      detail: done ? (
        viaBrowser ? (
          <>When your browser finishes, use the password on this card to open it.</>
        ) : (
          <>
            <SavedHere fileName={progress.fileName ?? 'download.zip'} viaPicker={Boolean(progress.viaPicker)} />. Use the password on this card to open it.
          </>
        )
      ) : undefined,
      state: done ? 'done' : 'pending',
    },
  ];

  // Bundles: the server gathers each asset, watermarks it and packs one protected zip before the first byte
  // is sent. The steps below name the assets in the order the server reads them; while the request is still
  // running the highlighted asset advances on a timer (the server answers in one go, so this is the order it
  // works in, not a live feed).
  const assetTitles = bundleAssets ?? [];
  const assetCount = assetTitles.length;
  const prepared = downloading || done;
  const verifying = !prepared && gatherTick === 0;
  const gatheringIndex = !prepared && gatherTick >= 1 && gatherTick <= assetCount ? gatherTick - 1 : -1;
  const bundling = !prepared && gatherTick > assetCount;
  const gatherDone = prepared || bundling;

  const bundleSteps: Step[] = [
    {
      label: 'Checking your license',
      detail: verifying ? 'Making sure this bundle is yours and still active.' : undefined,
      state: verifying ? 'active' : 'done',
    },
    {
      label: 'Gathering assets',
      detail: gatheringIndex >= 0 ? `Retrieving ${assetTitles[gatheringIndex]} (${gatheringIndex + 1} of ${assetCount})` : gatherDone ? `Collected ${assetCount} asset${assetCount === 1 ? '' : 's'}` : undefined,
      state: gatherDone ? 'done' : verifying ? 'pending' : 'active',
      children: (
        <ul className="mt-2 space-y-1">
          {assetTitles.map((title, i) => {
            const assetDone = gatherDone || (gatheringIndex >= 0 && i < gatheringIndex);
            const assetActive = i === gatheringIndex;
            return (
              <li key={`${title}-${i}`} className="flex items-center gap-2 text-xs">
                <span
                  aria-hidden="true"
                  className={['flex h-4 w-4 shrink-0 items-center justify-center rounded-full border', assetDone ? 'border-blue bg-blue text-white' : assetActive ? 'border-blue bg-blueDim text-blueBright' : 'border-line bg-white/[0.04] text-muted2'].join(' ')}
                >
                  {assetDone ? <Check className="h-2.5 w-2.5" /> : assetActive ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : null}
                </span>
                <span className={['min-w-0 truncate', assetDone ? 'text-muted' : assetActive ? 'text-paper' : 'text-muted2'].join(' ')}>{title}</span>
              </li>
            );
          })}
        </ul>
      ),
    },
    {
      label: 'Bundling and securing',
      detail: bundling ? 'Watermarking each asset and packing everything into one password-protected zip. This can take a minute.' : undefined,
      state: prepared ? 'done' : bundling ? 'active' : 'pending',
    },
    singleSteps[1],
    singleSteps[2],
  ];

  const launcherStages = ['preparing','downloading','unlocking',launcher?.action === 'export' ? 'exporting' : 'installing','done'];
  const currentStage = launcher ? Math.max(0, launcherStages.indexOf(launcher.stage)) : 0;
  const launcherSteps: Step[] = launcherStages.map((stage, index) => {
    const active = index === currentStage && !done;
    const labels: Record<string,string> = {verifying:'Checking your license',picking:'Choose save location',preparing:'Preparing your file',downloading:'Downloading',unlocking:'Unlocking your file',exporting:'Saving ZIP',installing:'Installing into UEFN',done:'Finished'};
    const details: Record<string,ReactNode> = {
      verifying:'Checking your access to this asset.', picking:'Choose where to save your ZIP in the file dialog.',
      preparing:launcher?.stage === 'verifying' ? 'Checking your license before downloading.' : launcher?.stage === 'picking' ? 'Choose where to save your ZIP in the file dialog.' : 'Preparing your watermarked download. This can take a minute.',
      downloading:downloadDetail ?? (progress.fromLocalCopy ? 'Using the encrypted copy already cached on this PC.' : `${formatMb(loaded)} MB downloaded`),
      unlocking:'Unlocking your copy and preserving its watermark.',
      exporting:launcher?.operationTotal ? `${formatMb(launcher.operationLoaded ?? 0)} of ${formatMb(launcher.operationTotal)} MB saved` : 'Saving a normal ZIP without a password.',
      installing:launcher?.operationTotal ? `${launcher.operationLoaded ?? 0} of ${launcher.operationTotal} files installed` : 'Preparing files for your selected project.',
      done:launcher?.message,
    };
    return {label:labels[stage], state:done ? 'done' : active && launcher?.error ? 'error' : index < currentStage ? 'done' : active ? 'active' : 'pending', detail:active && launcher?.error ? launcher.error : active || (done && stage === 'done') || (index < currentStage && stage === 'downloading') ? details[stage] : undefined};
  });
  const steps = launcher ? launcherSteps : assetCount > 0 ? bundleSteps : singleSteps;
  const activeStepIndex = steps.findIndex((step) => step.state === 'active');
  const stepNumber = done ? steps.length : launcher?.error ? currentStage + 1 : activeStepIndex >= 0 ? activeStepIndex + 1 : 1;

  return (
    <div className="rounded-2xl border border-line bg-white/[0.03] p-4" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <div className="eyebrow">
          Step {stepNumber} of {steps.length}
        </div>
        {knownPercent !== null ? <div className="font-mono text-xs tabular-nums text-muted">{knownPercent}%</div> : null}
      </div>

      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
        <div
          className={['h-full rounded-full transition-[width] duration-300', launcher?.error ? 'bg-red' : 'bg-blue', knownPercent === null && !launcher?.error ? 'animate-pulse' : ''].join(' ')}
          style={{ width: knownPercent === null ? '35%' : `${knownPercent}%` }}
        />
      </div>

      <ol className="mt-4 space-y-0">
        {steps.map((step, index) => {
          if (compact && index !== stepNumber - 1) return null;
          const last = compact || index === steps.length - 1;
          return (
            <li key={step.label} className="relative flex gap-3 pb-4 last:pb-0" aria-current={step.state === 'active' ? 'step' : undefined}>
              {!last ? (
                <span
                  aria-hidden="true"
                  className={['absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-px', step.state === 'done' ? 'bg-blue/60' : 'bg-white/10'].join(' ')}
                />
              ) : null}
              <span
                aria-hidden="true"
                className={[
                  'relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-2xs font-semibold',
                  step.state === 'done'
                    ? 'border-blue bg-blue text-white'
                    : step.state === 'error' ? 'border-red bg-redDim text-red' : step.state === 'active'
                      ? 'border-blue bg-blueDim text-blueBright'
                      : 'border-line bg-white/[0.04] text-muted2',
                ].join(' ')}
              >
                {step.state === 'error' ? <X className="h-3.5 w-3.5"/> : step.state === 'done' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : step.state === 'active' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  index + 1
                )}
              </span>
              <div className="min-w-0 pt-0.5">
                <div className={['text-sm font-medium leading-5', step.state === 'pending' ? 'text-muted2' : 'text-paper'].join(' ')}>{step.label}</div>
                {step.detail ? <p className="mt-0.5 break-words text-xs leading-relaxed text-muted [overflow-wrap:anywhere]">{step.detail}</p> : null}
                {step.children}
              </div>
            </li>
          );
        })}
      </ol>

      {!done && !launcher?.error ? <p className="mt-3 border-t border-line pt-3 text-xs text-muted2">{launcher ? 'Please keep the launcher open until it finishes.' : 'Please keep this page open until it finishes.'}</p> : null}
    </div>
  );
}

/** When the transfer started (set once, the first render that sees `downloading`). */
function useDownloadStart(phase: DownloadProgress['phase']): number | null {
  const startedAt = useRef<number | null>(null);
  if (phase === 'downloading' && startedAt.current === null) startedAt.current = Date.now();
  return startedAt.current;
}

/**
 * Drives the bundle steps while the server is still building the zip: 0 = checking the license, 1..n = the
 * n assets in order, n + 1 = bundling (it stays there until the first byte arrives).
 */
function useGatherTick(phase: DownloadProgress['phase'], assetCount: number): number {
  const [tick, setTick] = useState(0);
  const active = phase === 'preparing' && assetCount > 0;

  useEffect(() => {
    if (!active) {
      setTick(0);
      return undefined;
    }
    const id = window.setInterval(() => setTick((current) => Math.min(current + 1, assetCount + 1)), 1400);
    return () => window.clearInterval(id);
  }, [active, assetCount]);

  return tick;
}
