import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Image from '@/components/SiteImage';
import { useAuth } from '@/context/AuthContext';
import { UserBadges } from '@/components/UserBadges';
import { ChevronDown, ExternalLink, FolderOpen, Home, LogOut, RefreshCw, UserRound } from 'lucide-react';
import { isTauri } from '@tauri-apps/api/core';
import WindowControls from './WindowControls';
import logo from './assets/logo.png';

/** The site's floating navbar, reduced to the launcher destinations. */
export default function LauncherNavbar({ busy, onProjects, onRefresh }: { busy:boolean; onProjects:()=>void; onRefresh:()=>void }) {
  const customFrame = isTauri();
  const { user, profile, signOut, signInWithDiscord } = useAuth();
  const [open,setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    const outside=(event:MouseEvent)=>{if(!menu.current?.contains(event.target as Node))setOpen(false);};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setOpen(false);trigger.current?.focus();}};
    document.addEventListener('mousedown',outside);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('mousedown',outside);document.removeEventListener('keydown',escape);};
  },[open]);
  return <header className={customFrame ? "sticky top-0 z-40 w-full select-none" : "sticky top-0 z-40 w-full px-3 sm:px-4 lg:px-6"} aria-label="Launcher navigation">
    <div className={customFrame ? "relative" : "relative mx-auto max-w-7xl"}>
      <div aria-hidden className={customFrame ? "absolute inset-0 -z-10 border-b border-frame bg-surface/90 backdrop-blur-xl" : "absolute inset-0 -z-10 overflow-hidden rounded-b-[1.5rem] border-x border-b border-frame bg-surface backdrop-blur-md transition-[background-color,box-shadow] duration-300"}/>
      <div data-tauri-drag-region={customFrame ? "" : undefined} className={customFrame ? "flex items-center gap-4 pl-5 pr-3 py-2" : "flex items-center gap-4 px-4 py-2.5 sm:px-6 lg:px-8"}>
        <Link href="/" prefetch={false} className="group flex items-center gap-2.5" aria-label="Open ItsMarwan shop">
          <Image src={logo} alt="ItsMarwan" width={36} height={36} priority className="h-9 w-9 rounded-lg object-cover transition-transform duration-300 ease-out group-hover:scale-105"/>
        </Link>
        <nav className="flex items-center gap-0.5 rounded-full border border-line bg-surface2/60 p-1" aria-label="Website">
          <Link href="/" prefetch={false} className="relative flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium text-muted transition-colors hover:bg-white/[0.04] hover:text-paper" aria-label="Open website home"><Home className="h-3.5 w-3.5"/>Home</Link>
        </nav>
        {customFrame && <div aria-hidden data-tauri-drag-region="" className="flex-1 self-stretch"/>}
        <div className="relative ml-auto" ref={menu}>
          {user ? <>
            <button ref={trigger} type="button" onClick={()=>setOpen(value=>!value)} aria-haspopup="menu" aria-expanded={open} aria-controls="launcher-account-menu" aria-label="Account menu" className="relative flex items-center gap-2 rounded-full border border-line bg-surface2 py-1 pl-1 pr-3 text-xs text-muted transition-colors hover:border-lineBright hover:text-paper">
              {user.avatarUrl ? <Image src={user.avatarUrl} alt={`${user.displayName} avatar`} width={24} height={24} className="h-6 w-6 rounded-full object-cover"/> : <span className="flex h-6 w-6 items-center justify-center rounded-full bg-surface3 font-mono text-2xs text-paper">{user.displayName.slice(0,2)}</span>}
              <span translate="no" className="max-w-[9rem] truncate">{user.displayName}</span><UserBadges badges={profile?.badges} size="xs"/><ChevronDown className="h-3.5 w-3.5"/>
            </button>
            {open && <div id="launcher-account-menu" role="menu" className="absolute right-0 top-full z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-line bg-surface py-1 shadow-lift backdrop-blur-xl">
              <Link role="menuitem" href="/account" prefetch={false} onClick={()=>setOpen(false)} className="flex items-center gap-3 px-4 py-3 text-sm text-muted transition-colors hover:bg-white/[0.08] hover:text-paper"><UserRound className="h-4 w-4"/>Account on website<ExternalLink className="ml-auto h-3 w-3"/></Link>
              <button role="menuitem" type="button" disabled={busy} onClick={()=>{setOpen(false);onProjects();}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-muted transition-colors hover:bg-white/[0.08] hover:text-paper disabled:opacity-40"><FolderOpen className="h-4 w-4"/>UEFN projects folder</button>
              <button role="menuitem" type="button" disabled={busy} onClick={()=>{setOpen(false);onRefresh();}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-muted transition-colors hover:bg-white/[0.08] hover:text-paper disabled:opacity-40"><RefreshCw className="h-4 w-4"/>Refresh library</button>
              <div className="my-1 border-t border-line"/>
              <button role="menuitem" type="button" disabled={busy} onClick={()=>{setOpen(false);void signOut();}} className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-muted transition-colors hover:bg-white/[0.08] hover:text-paper disabled:opacity-40"><LogOut className="h-4 w-4"/>Sign out</button>
            </div>}
          </> : <button type="button" onClick={()=>void signInWithDiscord()} className="btn-primary btn-sm"><UserRound className="h-3.5 w-3.5"/>Login</button>}
        </div>
        {customFrame && <WindowControls/>}
      </div>
    </div>
  </header>;
}
