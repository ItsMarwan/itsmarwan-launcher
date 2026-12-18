const searchParams = new URLSearchParams();
export const useSearchParams = () => searchParams;
export const usePathname = () => '/library';
export const useRouter = () => ({ push: (url: string) => window.dispatchEvent(new CustomEvent('launcher-open', { detail: url })), replace: () => {}, refresh: () => window.location.reload(), prefetch: () => {} });
