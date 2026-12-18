import { useCallback, useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, LayoutDashboard } from 'lucide-react';
import { LibraryHeader, LibraryPageClient } from '@/components/LibraryPageClient';
import { ModalActions, ModalHeader, ModalShell } from '@/components/ui/Modal';
import { SUBSCRIPTIONS_ENABLED } from '@/lib/subscriptions-flag';
import { useAuth } from '@/context/AuthContext';
import type { ReactNode } from 'react';

type Section = 'projects' | 'licenses' | 'subscription';
const defaults: Section[] = ['projects', 'licenses', 'subscription'];
const labels = {projects:'Projects',licenses:'Licenses',subscription:'Subscription'};
export default function LauncherLibrary({projects}: {projects: ReactNode}) {
  const {user}=useAuth();
  const key=`launcher-layout-v1:${user?.uid}`;
  const [order,setOrder]=useState<Section[]>(()=>{
    try { const saved=JSON.parse(localStorage.getItem(key)||'null'); if(Array.isArray(saved)&&saved.length===3&&defaults.every(id=>saved.includes(id)))return saved; } catch {}
    return defaults;
  });
  const [arranging,setArranging]=useState(false);
  const [target,setTarget]=useState<HTMLDivElement|null>(null);
  const targetRef=useCallback((node:HTMLDivElement|null)=>setTarget(node),[]);
  const save=(next:Section[])=>{setOrder(next);try{localStorage.setItem(key,JSON.stringify(next));}catch{}};
  const move=(index:number,delta:number)=>{const next=[...order];[next[index],next[index+delta]]=[next[index+delta],next[index]];save(next);};
  return <>
    <LibraryHeader/>
    <div className="mb-6 mt-5 flex justify-end"><button className="btn-glass btn-sm" onClick={()=>setArranging(true)}><LayoutDashboard className="h-4 w-4"/>Arrange layout</button></div>
    <div className="flex flex-col gap-8" data-launcher-sections>
      <section data-launcher-section="projects" style={{order:order.indexOf('projects')}}>{projects}</section>
      <section data-launcher-section="licenses" style={{order:order.indexOf('licenses')}}><LibraryPageClient embedded withSubscription={SUBSCRIPTIONS_ENABLED} subscriptionTarget={target}/></section>
      {SUBSCRIPTIONS_ENABLED && <section data-launcher-section="subscription" style={{order:order.indexOf('subscription')}}><div ref={targetRef}/></section>}
    </div>
    <ModalShell open={arranging} onClose={()=>setArranging(false)} labelledBy="launcher-layout-title" size="md">
      <ModalHeader id="launcher-layout-title" title="Arrange your library" subtitle="Choose the order of your sections. Your layout is saved on this PC." tone="blue" icon={<LayoutDashboard className="h-5 w-5"/>}/>
      <div className="mt-6 space-y-3">{order.map((id,index)=><div key={id} data-layout-row={id} className="glass flex items-center gap-3 px-4 py-3"><GripVertical className="h-4 w-4 text-muted2"/><span className="flex-1 font-display text-paper">{labels[id]}</span><button aria-label={`Move ${labels[id]} up`} disabled={index===0} className="rounded-full p-2 text-muted hover:bg-white/10 disabled:opacity-25" onClick={()=>move(index,-1)}><ArrowUp className="h-4 w-4"/></button><button aria-label={`Move ${labels[id]} down`} disabled={index===order.length-1} className="rounded-full p-2 text-muted hover:bg-white/10 disabled:opacity-25" onClick={()=>move(index,1)}><ArrowDown className="h-4 w-4"/></button></div>)}</div>
      <ModalActions><button className="btn-glass" onClick={()=>save(defaults)}>Reset layout</button><button className="btn-primary" onClick={()=>setArranging(false)}>Done</button></ModalActions>
    </ModalShell>
  </>;
}
