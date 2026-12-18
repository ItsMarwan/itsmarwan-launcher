import type { ReactNode } from 'react';
import { Download, Library, Lock, ShieldCheck } from 'lucide-react';

/** Website sign-in layout shared by browser connection and desktop launcher. */
export function LauncherAuthLayout({ children }: { children: ReactNode }) {
  return <div className="mx-auto grid min-h-[70vh] max-w-6xl items-center gap-12 py-6 lg:grid-cols-[1.05fr_0.95fr] lg:gap-20 lg:py-12">
    <div className="order-2 lg:order-1">
      <h1 className="font-display text-4xl leading-tight text-paper sm:text-5xl">Your library.<br/><span className="text-blueBright">Ready to launch.</span></h1>
      <p className="mt-4 max-w-md text-base leading-relaxed text-muted">Your ItsMarwan assets, ready to download and add to your UEFN projects. Connect your account to bring your library into the launcher.</p>
      <ul className="mt-8 space-y-5">
        {[
          { icon: Library, title: 'All your assets in one place', body: 'Purchases, free claims, gifts and subscription downloads.' },
          { icon: Download, title: 'Download your way', body: 'Save a ZIP or add the files straight to your UEFN project.' },
          { icon: ShieldCheck, title: 'Connected to your account', body: 'Your licenses and library stay linked to your ItsMarwan account.' },
        ].map(({icon: Icon, title, body}) => <li key={title} className="flex items-start gap-4">
          <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blueDim/60 text-blueBright"><Icon className="h-5 w-5" aria-hidden/></span>
          <span><span className="block font-display text-lg text-paper">{title}</span><span className="mt-0.5 block text-sm leading-relaxed text-muted">{body}</span></span>
        </li>)}
      </ul>
      <p className="mt-8 flex items-center gap-1.5 text-xs text-muted2"><Lock className="h-3 w-3 shrink-0" aria-hidden/>Sign in securely on the website. Your password never touches the launcher.</p>
    </div>
    <div className="order-1 mx-auto w-full max-w-md lg:order-2">{children}</div>
  </div>;
}
