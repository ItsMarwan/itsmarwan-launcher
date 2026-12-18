// Currency preferences apply to this WebView profile only.
export function readSharedPref(name: string) { return localStorage.getItem(name); }
export function writeSharedPref(name: string, value: string) { localStorage.setItem(name, value); }
