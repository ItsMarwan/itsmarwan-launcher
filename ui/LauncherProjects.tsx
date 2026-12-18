import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowLeft, ArrowRight, FolderOpen, Loader2, Map, Plus, RefreshCw, Search } from 'lucide-react';
import { ModalActions, ModalHeader, ModalShell } from '@/components/ui/Modal';
import { useAuth } from '@/context/AuthContext';
import { fetchAllCatalogItems } from '@/lib/catalog-client';
import { fetchLibrary } from '@/lib/library-cache';
import { SUBSCRIPTIONS_ENABLED } from '@/lib/subscriptions-flag';
import { apiFetch } from './shims/api';
import SiteImage from '@/components/SiteImage';
import type { SubscriptionLibraryItem } from '@/components/subscriptions/types';
import { useLauncherDownloads } from '@/context/LauncherDownloadsContext';
import DownloadProgressPanel from '@/components/DownloadProgressPanel';

type Asset = {id:string;title:string;thumbnail:string};
type InstalledAsset = {itemId:string;title:string;version:string;installedAt:number;fileCount:number;missingFiles:number};
export type Project = { id: string; name: string; layout: string; destination: string; location?: string; image?: string | null; lastUsed?: number };
const fallback = new URL('./assets/fallback-banner.png', import.meta.url).href;
function ProjectImage({project}: {project:Project}) {return <img src={project.image || fallback} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-105" onError={event=>{if(event.currentTarget.src!==fallback)event.currentTarget.src=fallback;}}/>;}
function ProjectCard({project,onClick}: {project:Project;onClick:()=>void}) {
  const downloads=useLauncherDownloads();
  const reduceMotion=useReducedMotion();
  const job=Object.values(downloads?.jobs??{}).filter(job=>job.action==='install'&&job.projectId===project.id).sort((a,b)=>b.runId-a.runId)[0];
  return <article data-project-card-wrapper={project.id} className="min-w-0"><button type="button" data-project-card={project.id} onClick={onClick} className="group relative aspect-video w-full overflow-hidden rounded-2xl border border-line text-left transition-colors hover:border-blue/60">
    <ProjectImage project={project}/><span className="absolute inset-0 bg-gradient-to-t from-black via-black/25 to-transparent"/>
    <span className="absolute inset-x-0 bottom-0 p-4"><span className="block truncate font-display text-lg text-white">{project.name}</span><span className="mt-0.5 block text-xs text-white/65">{project.lastUsed ? `Used ${new Date(project.lastUsed).toLocaleDateString()}` : 'UEFN project'}</span></span>
  </button><AnimatePresence initial={false}>{job&&<motion.div key={job.runId} data-project-progress={project.id} initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}} transition={{duration:reduceMotion?0:0.24}} className="overflow-hidden"><div className="pt-3"><DownloadProgressPanel compact progress={job.progress} launcher={{stage:job.stage,action:job.action,operationLoaded:job.operationLoaded,operationTotal:job.operationTotal,message:job.message,error:job.error}}/></div></motion.div>}</AnimatePresence></article>;
}
function InstalledAssets({items,loading,error}: {items:InstalledAsset[];loading:boolean;error:string}) {
  return <section data-project-installed className="mt-6 border-t border-line pt-5">
    <h3 className="font-display text-lg text-paper">Installed through the launcher</h3>
    <p className="mt-1 text-xs text-muted">Shows tracked installs whose files are still in this map. Assets added manually or with older launcher versions may not appear.</p>
    {loading?<p className="mt-4 flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="h-4 w-4 animate-spin"/>Checking installed assets…</p>:error?<p className="mt-4 text-sm text-red" role="alert">{error}</p>:items.length?<ul className="mt-4 grid gap-3 sm:grid-cols-2">{items.map(item=><li key={item.itemId} data-installed-asset={item.itemId} className="glass space-y-1 p-4"><p className="font-display text-paper">{item.title}</p><p className="text-xs text-muted">{item.version==='original'?'Original version':`Version ${item.version}`} · {item.fileCount} {item.fileCount===1?'file':'files'}</p><p className="text-xs text-muted2">Installed {new Date(item.installedAt).toLocaleString()}</p>{item.missingFiles>0&&<p className="text-xs text-amber">Some installed files have been removed.</p>}</li>)}</ul>:<p className="mt-4 text-sm text-muted">No tracked assets found in this map yet.</p>}
  </section>;
}
export default function LauncherProjects({open, root, projects, busy, onClose, onChoose, onRefresh, onOpen, onUse, onInstall}: {
  open:boolean;root:string|null;projects:Project[];busy:boolean;onClose:()=>void;onChoose:()=>void;onRefresh:()=>void;onOpen:()=>void;onUse:(project:Project)=>void;onInstall:(item:string,project:string)=>void;
}) {
  const {user}=useAuth();
  const downloads=useLauncherDownloads();
  const [selected,setSelected]=useState<string|null>(null);
  const [picking,setPicking]=useState(false);
  const [assets,setAssets]=useState<Asset[]>([]);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const [search,setSearch]=useState('');
  const [chosen,setChosen]=useState<Asset|null>(null);
  const [installed,setInstalled]=useState<InstalledAsset[]>([]);
  const [checkingInstalled,setCheckingInstalled]=useState(false);
  const [installedError,setInstalledError]=useState('');
  const project=projects.find(item=>item.id===selected);
  const lastInstall=Object.values(downloads?.jobs??{}).filter(job=>job.projectId===selected&&job.stage==='done').reduce((last,job)=>Math.max(last,job.runId),0);
  useEffect(()=>{
    if(!selected)return;
    let active=true;setCheckingInstalled(true);setInstalled([]);setInstalledError('');
    void invoke<InstalledAsset[]>('project_assets',{project:selected}).then(result=>{if(active)setInstalled(result);}).catch(error=>{if(active)setInstalledError(String(error));}).finally(()=>{if(active)setCheckingInstalled(false);});
    return()=>{active=false;};
  },[selected,lastInstall]);
  const sorted=[...projects].sort((a,b)=>(b.lastUsed??0)-(a.lastUsed??0)||a.name.localeCompare(b.name));
  const select=(project:Project)=>{setSelected(project.id);setPicking(false);setChosen(null);setError('');setSearch('');onUse(project);};
  const close=()=>{setSelected(null);setPicking(false);setChosen(null);onClose();};
  const pick=async()=>{
    if(!user)return;
    setPicking(true);setLoading(true);setError('');setChosen(null);setSearch('');
    try {
      const [catalog,library,subscription]=await Promise.all([fetchAllCatalogItems(),fetchLibrary(user.uid),SUBSCRIPTIONS_ENABLED?apiFetch<{items:SubscriptionLibraryItem[]}>('/api/subscriptions/library'):Promise.resolve(null)]);
      if(!library.ok)throw new Error(library.message||'Could not load your library.');
      const ids=new Set(library.licenses.filter(item=>item.status==='active'&&!item.gifted&&!item.locked).map(item=>item.itemId));
      for(const item of subscription?.data?.items??[])if(!item.locked&&!item.upcoming&&!item.outOfStock&&item.cooldownSeconds<=0)ids.add(item.id);
      setAssets(catalog.filter(item=>ids.has(item.id)&&!item.outOfStock).map(item=>({id:item.id,title:item.title,thumbnail:item.thumbnail})).sort((a,b)=>a.title.localeCompare(b.title)));
      if(subscription && !subscription.ok)setError('Subscription assets could not be checked. Your owned assets are shown.');
    }catch(error){setAssets([]);setError(String(error instanceof Error?error.message:error));}finally{setLoading(false);}
  };
  return <>
    <div className="mb-4 flex items-center justify-between gap-3"><div><h2 className="font-display text-xl text-paper">Your projects</h2><p className="mt-1 text-xs text-muted">Recently used first</p></div><button className="btn-glass btn-sm" onClick={onOpen}>View more <ArrowRight className="h-3.5 w-3.5"/></button></div>
    {sorted.length ? <div data-project-row className="grid grid-cols-4 gap-4">{sorted.slice(0,4).map(project=><ProjectCard key={project.id} project={project} onClick={()=>select(project)}/>)}</div>
      : <div className="glass flex flex-wrap items-center justify-between gap-4 p-5"><p className="text-sm text-muted">{root?'No UEFN projects found in your linked folder.':'Link your UEFN folder to see your islands here.'}</p><button className="btn-glass btn-sm" disabled={busy} onClick={onChoose}><FolderOpen className="h-4 w-4"/>{root?'Choose another folder':'Link projects folder'}</button></div>}
    <ModalShell open={open||Boolean(project)} onClose={close} labelledBy="launcher-projects-title" size="xl">
      <ModalHeader id="launcher-projects-title" tone="blue" icon={<Map className="h-5 w-5"/>} title={project?project.name:'Your UEFN projects'} subtitle={project?'Map details and assets':'All detected projects, from most recently used to oldest.'}/>
      {project ? <>
        <button className="mt-4 flex items-center gap-2 text-xs text-muted hover:text-paper" onClick={()=>{if(picking){setPicking(false);setChosen(null);}else{setSelected(null);onOpen();}}}><ArrowLeft className="h-3.5 w-3.5"/>{picking?'Back to map details':'All projects'}</button>
        <div className="mt-5 grid gap-6 md:grid-cols-[0.85fr_1.15fr]">
          <div><div className="relative aspect-video overflow-hidden rounded-2xl"><ProjectImage project={project}/></div><div className="mt-4 space-y-3 text-sm"><p className="text-blueBright">{project.layout}</p><p className="break-all text-muted"><span className="block text-xs text-muted2">Location</span>{project.location||project.id}</p><p className="break-all text-muted"><span className="block text-xs text-muted2">Assets install into</span>{project.destination}</p>{Boolean(project.lastUsed)&&<p className="text-xs text-muted">Last used: {new Date(project.lastUsed!).toLocaleString()}</p>}</div></div>
          <div>{!picking ? <div className="glass space-y-4 p-6"><h3 className="font-display text-xl">Add an asset to this island?</h3><p className="text-sm leading-relaxed text-muted">Choose an asset from your library. The launcher will download it if needed and add its files to this project's Content folder.</p><button className="btn-primary" disabled={busy} onClick={()=>void pick()}><Plus className="h-4 w-4"/>Choose an asset</button></div>
            : <div className="space-y-4"><h3 className="font-display text-xl">Choose an asset</h3>{chosen ? <div className="glass space-y-4 p-5"><p className="text-sm text-muted">Add <strong className="text-paper">{chosen.title}</strong> to <strong className="text-paper">{project.name}</strong>?</p><p className="text-xs text-muted">Files are extracted directly into the Content folder shown here. Existing files are protected from replacement.</p><div className="flex flex-wrap gap-2"><button className="btn-primary btn-sm" disabled={busy} onClick={()=>{onInstall(chosen.id,project.id);close();}}>Add asset to project</button><button className="btn-glass btn-sm" onClick={()=>setChosen(null)}>Choose another asset</button></div></div>
              : <><label className="relative block"><Search className="absolute left-3 top-3 h-4 w-4 text-muted2"/><input className="glass-input w-full pl-10" aria-label="Search assets to install" placeholder="Search your library…" value={search} onChange={event=>setSearch(event.target.value)}/></label>{loading?<p className="flex items-center gap-2 text-sm text-muted" role="status"><Loader2 className="h-4 w-4 animate-spin"/>Loading assets…</p>:<div className="max-h-[35vh] space-y-2 overflow-y-auto">{assets.filter(item=>item.title.toLowerCase().includes(search.toLowerCase())).map(item=><button key={item.id} data-project-asset={item.id} className="glass flex w-full items-center gap-3 p-3 text-left hover:border-blue/50" disabled={busy} onClick={()=>setChosen(item)}><SiteImage src={item.thumbnail} alt="" width={72} height={40} className="h-10 w-16 rounded-lg object-cover"/><span className="flex-1 text-sm text-paper">{item.title}</span><Plus className="h-4 w-4 text-blueBright"/></button>)}{!assets.length&&<p className="text-sm text-muted">No available assets in your library.</p>}</div>}</>}{error&&<p role="alert" className="text-sm text-red">{error}</p>}</div>}</div>
        </div>
        <InstalledAssets items={installed} loading={checkingInstalled} error={installedError}/>
      </> : <>
        {root&&<p className="mt-4 break-all text-xs text-muted">Linked folder: {root}</p>}
        <p className="mb-4 mt-5 text-sm text-muted">{sorted.length} {sorted.length===1?'project':'projects'} detected</p>
        <div className="grid max-h-[60vh] grid-cols-4 gap-4 overflow-y-auto pr-1">{sorted.map(project=><ProjectCard key={project.id} project={project} onClick={()=>select(project)}/>)}</div>
        {!sorted.length&&<p className="glass p-5 text-sm text-muted">Choose the folder containing your map folders, or a project folder itself. Projects need a .uefnproject file and a Content folder.</p>}
        <ModalActions><button className="btn-glass" disabled={busy} onClick={onChoose}><FolderOpen className="h-4 w-4"/>Change folder</button><button className="btn-glass" disabled={busy} onClick={onRefresh}><RefreshCw className="h-4 w-4"/>Rescan projects</button><button className="btn-primary" onClick={close}>Done</button></ModalActions>
      </>}
    </ModalShell>
  </>;
}
