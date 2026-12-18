# ItsMarwan Launcher

Windows desktop client for the ItsMarwan UEFN library. Browse licensed assets, save a ZIP or install into a linked island. The app supports both Content and Plugins/<project>/Content layouts.

## Build on Windows x64

Use Rust with the MSVC toolchain, Visual Studio C++ Build Tools, WebView2 and Node.js 22.12 or newer. Run these commands from the repository root.

```powershell
npm ci
npm run check
npm test
npm run test:ui
npm run build
```

The UI tests use a simulated account and projects. They use Chrome by default. Set LAUNCHER_TEST_BROWSER to the path of a compatible browser to override that choice. The first MSI build may download WiX. Find the installer in target/release/bundle/msi.

## Development

Run `npm run dev` to open the Tauri debug application with Vite hot reload. Debug login expects a separately running compatible HTTP service at http://localhost:3000. ITSMARWAN_DEV_SITE_URL can point to a different loopback port. The fixture tests and release build work without that service.

Release builds contact the ItsMarwan service. Start sign-in in the launcher, then enter the six-digit code from your PC in the browser. You can skip project linking to use ZIP downloads only.

## Source layout

- src contains Rust commands, project discovery, archive processing and Windows session storage.
- ui contains the React app, its local library components, theme and assets.
- capabilities contains the WebView permissions.
- scripts/ui-smoke.mjs tests the compiled interface without a live account.

No server signing key, database credentials or website checkout are needed. See SECURITY.md for the trust model and LICENSE for distribution status.

## License

The launcher source code and documentation are available under the [MIT License](LICENSE). Keep the copyright and permission notice with copies and substantial portions of the software, including commercial forks.

The MIT grant excludes the artwork in `ui/assets/`, including the ItsMarwan logo, icons and fallback banner. All rights to that artwork are reserved. Replace it with your own artwork before distributing a fork unless you have separate permission. No trademark rights are granted.

Bundled fonts have [their own licenses](ui/fonts/licenses/). Dependencies retain their respective licenses. This repository grants no rights to the hosted service, backend code or marketplace downloads. Each downloaded asset remains subject to its own license.
