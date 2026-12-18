import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { AuthContext, type AuthContextValue, type MeProfile } from '@/context/AuthContext';
import { CurrencyProvider } from '@/context/CurrencyContext';
import LauncherLibrary from './LauncherLibrary';
import { apiFetch } from './shims/api';
import { ArrowRight, ExternalLink, Loader2, Monitor, X } from 'lucide-react';
import { LauncherAuthLayout } from '@/components/launcher/LauncherAuthLayout';
import { Callout, IconBadge } from '@/components/Callout';
import LauncherNavbar from './LauncherNavbar';
import LauncherProjects, { type Project } from './LauncherProjects';
import { LauncherDownloadsContext, type LauncherJob, type LauncherStage } from '@/context/LauncherDownloadsContext';
import './style.css';

const development = import.meta.env.DEV;
function trace(event: string) {
  if (development) { console.info(`[launcher] ${event}`); void invoke('diagnostic', {event}).catch(()=>{}); }
}
if (development) {
  window.addEventListener('error', () => trace('ui.error'));
  window.addEventListener('unhandledrejection', () => trace('ui.unhandled-rejection'));
}

// Shared library modules that use fetch are routed through Rust; credentials stay outside the webview.
const browserFetch = window.fetch.bind(window);
window.fetch = async (input, options) => {
  const url = String(input instanceof Request ? input.url : input);
  const parsed = new URL(url, 'https://api.itsmarwan.xyz');
  if (parsed.hostname === 'api.itsmarwan.xyz' || parsed.pathname.startsWith('/api/')) {
    let path = parsed.pathname + parsed.search;
    if (!path.startsWith('/api/')) path = '/api' + path;
    const response = await invoke<{status:number; body:any}>('api', { path, method: options?.method ?? 'GET', body: options?.body ? JSON.parse(String(options.body)) : null });
    return new Response(JSON.stringify(response.body), {status: response.status, headers: {'Content-Type':'application/json'}});
  }
  return browserFetch(input, options);
};

type Status = { signedIn: boolean; userId: string | null; projectRoot: string | null; folderPrompted: boolean };
function Launcher() {
  const [status, setStatus] = useState<Status | null>(null);
  const [profile, setProfile] = useState<MeProfile | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pairingCode,setPairingCode]=useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [connected, setConnected] = useState(false);
  const [expanded, setExpanded] = useState<Record<string,boolean>>({});
  const [jobs, setJobs] = useState<Record<string,LauncherJob>>({});
  const activeItem = useRef<string|null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const busy = Object.values(jobs).some(job=>job.busy);
  const [generation, setGeneration] = useState(0);
  const [readiness, setReadiness] = useState<{development:boolean; site?:string; ready?:boolean; checks?:Record<string,string>} | null>(null);
  const refresh = async () => {
    const state = await invoke<Status>('status'); setStatus(state);
    if (state.signedIn) {
      const me = await apiFetch<{profile:MeProfile}>('/api/me');
      if (me.ok && me.data) setProfile(me.data.profile);
      if (!me.ok && me.code === 'launcher_session_expired') { await invoke('logout'); setStatus(await invoke<Status>('status')); }
    }
    const projects = await invoke<Project[]>('list_projects'); setProjects(projects);
  };
  useEffect(() => {
    trace('ui.ready');
    void invoke<typeof readiness>('diagnose').then(result=>{setReadiness(result);if(development)console.info('[launcher] readiness', result);}).catch(e=>setError(String(e)));
    void refresh().catch(e => setError(String(e)));
    void invoke<string|null>('initial_asset').then(item => { if (item) setExpanded(current=>({...current,[item]:true})); });
    const open = (event: Event) => { void invoke('open_website', { path: String((event as CustomEvent).detail) }).catch(e => setError(String(e))); };
    const asset = (event: Event) => { const id=String((event as CustomEvent).detail); setExpanded(current=>({...current,[id]:true})); };
    window.addEventListener('launcher-open', open); window.addEventListener('launcher-asset', asset);
    const subscriptions = [listen<string>('pairing-code', event => setPairingCode(event.payload)), listen<string>('open-asset', event => setExpanded(current=>({...current,[event.payload]:true}))), listen('signed-in', () => { setConnected(true); void refresh().catch(e=>setError(String(e))); }), listen<{itemId:string; phase:LauncherStage|'cached'; loaded:number; total:number}>('asset-progress', event => {
      const update=event.payload;
      const id=update.itemId || activeItem.current;
      if(!id)return;
      setJobs(current=>{
        const job=current[id]; if(!job?.busy)return current;
        const transfer=update.phase==='downloading'||update.phase==='cached';
        return {...current,[id]:{...job,stage:update.phase==='cached'?'unlocking':update.phase,operationLoaded:update.loaded,operationTotal:update.total,progress:{...job.progress,phase:update.phase==='downloading'?'downloading':'preparing',...(transfer?{loaded:update.loaded,total:update.total||null,fromLocalCopy:update.phase==='cached'}:{})}}};
      });
    }), listen('library-refresh', () => { setGeneration(n=>n+1); void refresh(); })];
    return () => { window.removeEventListener('launcher-open', open); window.removeEventListener('launcher-asset', asset); subscriptions.forEach(p => p.then(unlisten => unlisten())); };
  }, []);
  const login = async () => { if(loggingIn)return; setPairingCode(''); trace('login.started'); setLoggingIn(true); setConnected(false); setError(''); try { await invoke('login'); await refresh(); setConnected(true); trace('login.completed'); } catch(e) { trace('login.failed'); setError(String(e)); } finally { setPairingCode(''); setLoggingIn(false); } };
  const choose = async () => { try { const selected=await invoke<string|null>('choose_projects'); await refresh(); if(selected)setProjectsOpen(true); } catch(e) { setError(String(e)); } };
  const useProject = (project: Project) => {
    setProjects(current=>current.map(item=>item.id===project.id?{...item,lastUsed:Date.now()}:item));
    void invoke('record_project_use',{project:project.id}).catch(e=>setError(String(e)));
  };
  const context: AuthContextValue = {
    user: status?.signedIn ? { uid: status.userId!, displayName: profile?.discordUsername ?? 'Your account', avatarUrl: profile?.discordAvatarUrl ?? undefined, isAdmin: false } : null,
    profile,
    signInWithDiscord: login, signInWithProvider: login, signOut: async () => {
      try {
        const acknowledged=await invoke<boolean>('logout');
        setError(acknowledged ? '' : 'Signed out locally. To revoke the remote session, open Account → Connections on the website.');
      } catch {
        setError('Could not save sign-out. Disconnect this launcher from Account → Connections on the website.');
      }
      setConnected(false); setProfile(null); setJobs({}); setExpanded({}); await refresh(); },
  };
  const action = async (item: string, action: 'export' | 'install', project?: string) => {
    if(activeItem.current)return;
    activeItem.current=item;
    setJobs(current=>({...current,[item]:{runId:Date.now(),action,projectId:project,stage:'verifying',busy:true,progress:{phase:'preparing',loaded:0,total:null}}}));
    try {
      const message=await invoke<string>('asset_action',{itemId:item,action,project:project??null});
      if(action==='install' && project){const used=projects.find(item=>item.id===project);if(used)useProject(used);}
      setJobs(current=>{
        if(message==='Export cancelled'){const next={...current};delete next[item];return next;}
        return {...current,[item]:{...current[item],stage:'done',busy:false,message,progress:{...current[item].progress,phase:'done'}}};
      });
    } catch(e) { setJobs(current=>({...current,[item]:{...current[item],busy:false,error:String(e),progress:{...current[item].progress,phase:'error'}}})); }
    finally { activeItem.current=null; }
  };
  return <AuthContext.Provider value={context}><LauncherDownloadsContext.Provider value={{expanded,jobs,projects,projectRoot:status?.projectRoot??null,busy,start:(item,mode,project)=>void action(item,mode,project),chooseProjects:()=>void choose(),close:item=>setExpanded(current=>({...current,[item]:false}))}}><CurrencyProvider>
    <div className="launcher-shell relative isolate min-h-screen">
      <div className="grain" aria-hidden="true"/>
      <div className="site-grid" aria-hidden="true"/>
      <LauncherNavbar busy={busy} onProjects={()=>status?.projectRoot ? setProjectsOpen(true) : void choose()} onRefresh={()=>{setGeneration(n=>n+1);void refresh();}}/>
      <main className="relative z-10 mx-auto max-w-[1440px] px-7 py-6">
      {development && <div className="mb-5 rounded-xl border border-blue/30 bg-blueDim p-4 text-sm"><strong>Development app</strong> · {readiness?.site ?? 'Checking local website…'}{readiness?.ready === false && <div role="alert" className="mt-2 text-amber">Setup required: {Object.entries(readiness.checks ?? {}).filter(([,value])=>!['ready','configured'].includes(value)).map(([name,value])=>`${name}: ${value}`).join(', ')}. See terminal logs.</div>}</div>}
      {error && <div className="mb-5 rounded-xl border border-red/30 bg-redDim p-4 text-sm text-red" role="alert">{error}</div>}
      {!status ? <p className="text-muted">Opening your launcher…</p> : !status.signedIn ? <LauncherAuthLayout>
        <IconBadge tone="info" icon={Monitor} size="lg" className="mb-5"/>
        <h2 className="font-display text-2xl text-paper">Sign in to your launcher</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">Sign in with your ItsMarwan account to access your library. Your browser will open to securely connect this app.</p>
        <button className="btn-primary mt-6 w-full" disabled={loggingIn} onClick={() => void login()}>{loggingIn ? <Loader2 className="h-4 w-4 animate-spin"/> : <ExternalLink className="h-4 w-4"/>}{loggingIn ? 'Waiting for website login…' : 'Login with ItsMarwan'}{!loggingIn && <ArrowRight className="ml-auto h-4 w-4"/>}</button>
        {loggingIn && <Callout tone="info" className="mt-4" fill live>{pairingCode ? <>Enter this code on the ItsMarwan website to connect this PC.<strong className="my-3 block text-center font-mono text-3xl tracking-[0.3em] text-paper">{pairingCode}</strong>It expires in five minutes. Never share this code.</> : 'Waiting for the website to start pairing…'}</Callout>}
      </LauncherAuthLayout> : <>
        {connected && <Callout tone="success" className="mb-6" fill live><div className="flex items-center justify-between gap-4"><div><strong>Successfully connected</strong><p className="mt-1 text-muted">Your ItsMarwan library is ready.</p></div><button aria-label="Dismiss connection confirmation" className="text-muted hover:text-paper" onClick={()=>setConnected(false)}><X className="h-4 w-4"/></button></div></Callout>}
        {!status.folderPrompted && <div className="glass mb-7 space-y-4 p-6"><h2 className="font-display text-xl">Locate your UEFN projects folder</h2><p className="text-sm text-muted">Choose the folder containing your maps to install assets directly. You can skip and export ZIPs instead.</p><div className="flex gap-3"><button className="btn-primary btn-sm" onClick={choose}>Locate folder</button><button className="btn-glass btn-sm" onClick={() => void invoke('skip_projects').then(refresh)}>Skip for now</button></div></div>}
        <LauncherLibrary key={`${status.userId}:${generation}`} projects={<LauncherProjects open={projectsOpen} root={status.projectRoot} projects={projects} busy={busy} onClose={()=>setProjectsOpen(false)} onOpen={()=>setProjectsOpen(true)} onChoose={()=>void choose()} onRefresh={()=>void refresh().catch(e=>setError(String(e)))} onUse={useProject} onInstall={(item,project)=>{setExpanded(current=>({...current,[item]:true}));void action(item,'install',project);}}/>}/>
        <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-xs text-muted"><span>License verification lasts one hour. An online key check is required for every ZIP export or project install.</span><div className="flex items-center gap-4"><button className="hover:text-paper" disabled={busy} onClick={()=>status?.projectRoot ? setProjectsOpen(true) : void choose()}>Your UEFN projects</button><button className="hover:text-paper" disabled={busy} onClick={() => void invoke('clear_cache').then(()=>setNotice('Download cache cleared.')).catch(e=>setError(String(e)))}>Clear download cache</button></div></footer>
        {notice && <p className="mt-3 text-sm text-green" role="status">{notice}</p>}
      </>}
      </main>
    </div>
  </CurrencyProvider></LauncherDownloadsContext.Provider></AuthContext.Provider>;
}
createRoot(document.getElementById('root')!).render(<Launcher/>);
