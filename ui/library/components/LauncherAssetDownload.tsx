'use client';

import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Download, FolderOpen, X } from 'lucide-react';
import { useLauncherDownloads } from '@/context/LauncherDownloadsContext';
import DownloadProgressPanel from '@/components/DownloadProgressPanel';
import { Select } from '@/components/ui/Select';
import Link from 'next/link';
import { DiscordIcon } from '@/components/storefront/DiscordIcon';

/** Subscribe only the trigger to expansion changes, keeping the whole library out of progress updates. */
export function LauncherDownloadTrigger({itemId,children}: {itemId:string;children:ReactNode}) {
  const downloads = useLauncherDownloads();
  return downloads?.expanded[itemId] ? null : children;
}

export default function LauncherAssetDownload({ itemId, discordUrl }: { itemId: string; discordUrl?: string }) {
  const downloads = useLauncherDownloads();
  const [project, setProject] = useState('');
  const reduceMotion = useReducedMotion();
  if (!downloads) return null;
  const job = downloads.jobs[itemId];
  const selectedId = job?.busy && job.projectId ? job.projectId : project || job?.projectId || '';
  const selected = downloads.projects.find(item => item.id === selectedId);
  return <AnimatePresence initial={false}>{downloads.expanded[itemId] && <motion.div key={itemId} data-launcher-expansion initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduceMotion?0:0.24,ease:[0.16,1,0.3,1]}} className="overflow-hidden"><section data-launcher-download={itemId} className="mt-3 space-y-3 border-t border-line pt-4" aria-label="Launcher download">
    <div className="flex items-center justify-between gap-2"><h3 className="eyebrow">Download manager</h3><button type="button" aria-label="Hide download manager" className="text-muted hover:text-paper disabled:opacity-40" disabled={job?.busy} onClick={() => downloads.close(itemId)}><X className="h-3.5 w-3.5"/></button></div>
    <div className="space-y-2">
      <button type="button" className="btn-primary btn-sm w-full" disabled={downloads.busy} onClick={() => downloads.start(itemId, 'export')}><Download className="h-3.5 w-3.5"/>Download ZIP only</button>
      <p className="text-xs leading-relaxed text-muted">Save the ZIP on your PC to use or extract yourself. This does not add it to a UEFN project.</p>
    </div>
    <div className="space-y-2 border-t border-line pt-3">
      <p className="text-xs font-semibold text-paper">Add directly to a UEFN project</p>
      <p className="text-xs leading-relaxed text-muted">Choose your map and the launcher will extract the asset files into its Content folder for you.</p>
    {downloads.projectRoot ? <>
      <Select portal ariaLabel="UEFN project" value={selectedId} onChange={setProject} disabled={downloads.busy} placeholder="Select a UEFN project…" options={downloads.projects.map(item => ({value:item.id,label:item.name,description:item.layout}))}/>
      {selected && <p className="break-all text-xs text-muted">{selected.destination}</p>}
      <button type="button" className="btn-glass btn-sm w-full" disabled={downloads.busy || !selected} onClick={() => downloads.start(itemId, 'install', selectedId)}><FolderOpen className="h-3.5 w-3.5"/>Add to UEFN project</button>
      {downloads.projects.length === 0 && <p className="text-xs text-muted">No UEFN projects found. <button className="text-blueBright hover:underline" onClick={downloads.chooseProjects}>Choose another folder</button></p>}
    </> : <button type="button" className="btn-glass btn-sm w-full" disabled={downloads.busy} onClick={downloads.chooseProjects}><FolderOpen className="h-3.5 w-3.5"/>Locate UEFN projects</button>}
    </div>
    {discordUrl && <Link href={discordUrl} prefetch={false} className="btn-glass btn-sm w-full"><DiscordIcon className="h-3.5 w-3.5"/>Open Discord channel</Link>}
    {job && <DownloadProgressPanel key={job.runId} progress={job.progress} launcher={{ stage:job.stage, action:job.action, operationLoaded:job.operationLoaded, operationTotal:job.operationTotal, message:job.message, error:job.error }}/>}
  </section></motion.div>}</AnimatePresence>;
}
