import { getCurrentWindow } from '@tauri-apps/api/window';
import { Copy, Minus, Square, X } from 'lucide-react';
import { useEffect, useState } from 'react';

export default function WindowControls() {
  const [maximized, setMaximized] = useState(false);
  const appWindow = getCurrentWindow();

  useEffect(() => {
    const current = getCurrentWindow();
    const sync = async () => setMaximized(await current.isMaximized());
    void sync();
    const listener = current.onResized(sync);
    return () => { void listener.then(stop => stop()); };
  }, []);

  const toggle = maximized ? 'Restore down' : 'Maximize';
  const control = 'grid h-9 w-10 place-items-center rounded-lg text-muted transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-blue';
  return (
    <div role="group" aria-label="Window controls" className="flex items-center gap-0.5 border-l border-line pl-3">
      <button type="button" aria-label="Minimize" title="Minimize" className={control + ' hover:bg-white/10'} onClick={() => void appWindow.minimize()}>
        <Minus size={16}/>
      </button>
      <button type="button" aria-label={toggle} title={toggle} className={control + ' hover:bg-white/10'} onClick={() => void appWindow.toggleMaximize()}>
        {maximized ? <Copy size={14}/> : <Square size={13}/>}
      </button>
      <button type="button" aria-label="Close launcher" title="Close" className={control + ' hover:bg-[#c42b1c]'} onClick={() => void appWindow.close()}>
        <X size={17}/>
      </button>
    </div>
  );
}
