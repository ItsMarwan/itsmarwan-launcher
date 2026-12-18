// Renders the bundled launcher with an in-memory IPC fixture, never a real account/session.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
const dist = process.env.LAUNCHER_TEST_DIST || fileURLToPath(new URL('../dist/', import.meta.url));
const server = http.createServer(async (req, res) => {
  const name = req.url?.split('?')[0] || '/';
  const file = path.resolve(dist, '.' + (name === '/' ? '/index.html' : name));
  if (!file.startsWith(path.resolve(dist) + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const bytes = await fs.readFile(file);
    res.setHeader('Content-Type', file.endsWith('.js') ? 'application/javascript' : file.endsWith('.css') ? 'text/css' : file.endsWith('.woff2') ? 'font/woff2' : 'text/html');
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
const development = process.argv.includes('--dev');
if (!development) await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await puppeteer.launch({executablePath:process.env.LAUNCHER_TEST_BROWSER || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
  const page = await browser.newPage();
  await page.setViewport({width:1240,height:860});
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.evaluateOnNewDocument(() => {
    let signedIn = location.search.includes('signedin=1');
    const hasProjects = location.search.includes('projects=1');
    let callback = 0;
    const handlers = {};
    const emit = (event,payload) => handlers[event]?.({event,id:1,payload});
    window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {unregisterListener(){}};
    window.__TAURI_INTERNALS__ = {
      transformCallback(fn) { const id=++callback; window[`_${id}`]=fn; return id; },
      async invoke(command, args) {
        if (command === 'plugin:event|listen') { handlers[args.event]=window[`_${args.handler}`];return 1; }
        if (command === 'status') return {signedIn,userId:signedIn?'fixture-user':null,folderPrompted:true,projectRoot:hasProjects?'E:\\UEFNprojects':null};
        if (command === 'list_projects') return hasProjects?Array.from({length:6},(_,index)=>({id:index===0?'fixture-map':`fixture-map-${index}`,name:index===0?'Test island':`Island ${index+1}`,layout:index===1?'Legacy plugin Content':'Project Content',location:`E:\\UEFNprojects\\Island${index}`,destination:`E:\\UEFNprojects\\Island${index}\\Content`,lastUsed:JSON.parse(localStorage.getItem('fixture-project-usage')||'{}')[index===0?'fixture-map':`fixture-map-${index}`]||Date.now()-(index+1)*60000})):[];
        if (command === 'record_project_use') {const usage=JSON.parse(localStorage.getItem('fixture-project-usage')||'{}');usage[args.project]=Date.now();localStorage.setItem('fixture-project-usage',JSON.stringify(usage));return;}
        if (command === 'project_assets') return JSON.parse(localStorage.getItem('fixture-installed-assets')||'{}')[args.project]||[];
        if (command === 'initial_asset') return null;
        if (command === 'login') {
          emit('pairing-code','123456');
          await new Promise(resolve=>setTimeout(resolve,450));
          signedIn=true;
          emit('signed-in',null);
          return;
        }
        if (command === 'open_website') { window.__openedURL=args.path;return; }
        if (command === 'asset_action') {
          for(const [phase,loaded,total] of [['preparing',0,0],['downloading',50,100],['unlocking',0,0],[args.action==='install'?'installing':'exporting',7,21]]) {
            await new Promise(resolve=>setTimeout(resolve,250));
            emit('asset-progress',{itemId:args.itemId,phase,loaded,total});
          }
          await new Promise(resolve=>setTimeout(resolve,250));
          if(args.action==='install') {
            if(location.search.includes('failinstall=1'))throw new Error('Fixture install rejected');
            const history=JSON.parse(localStorage.getItem('fixture-installed-assets')||'{}');
            history[args.project]=[...(history[args.project]||[]).filter(item=>item.itemId!==args.itemId),{itemId:args.itemId,title:`Watermarked asset preview ${Number(args.itemId.split('-').pop())+1}`,version:'original',installedAt:Date.now(),fileCount:21,missingFiles:0}];
            localStorage.setItem('fixture-installed-assets',JSON.stringify(history));
          }
          return args.action==='install'?'Installed 21 files into E:\\UEFNprojects\\testisland\\Content':'Saved E:\\Downloads\\fixture.zip';
        }
        if (command === 'api') {
          if(args.path === '/api/me') return {status:200,body:{ok:true,profile:{discordUsername:'Preview account',discordAvatarUrl:null,hasDiscord:false,sessionStrength:'full',notificationPreferences:{emailEnabled:true,discordDmEnabled:true}}}};
          if(args.path === '/api/library') return {status:200,body:{ok:true,licenses:Array.from({length:8},(_,index)=>({id:`fixture-license-${index}`,itemId:`fixture-asset-${index}`,itemTitle:`Watermarked asset preview ${index+1}`,userId:'fixture-user',status:'active',amount:12,currency:'USD',source:'manual',acquisition:'granted',createdAt:'2026-12-01T00:00:00Z',hasReviewed:false,locked:false}))}};
          if(args.path === '/api/catalog') return {status:200,body:{ok:true,items:Array.from({length:8},(_,index)=>({id:`fixture-asset-${index}`,title:`Watermarked asset preview ${index+1}`,price:12,currency:'USD',category:'systems',description:'UI preview fixture.',thumbnail:'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="600" height="340"%3E%3Crect width="600" height="340" fill="%230d2040"/%3E%3C/svg%3E',isFree:index===1,...(index===1?{discordFree:{enabled:true,postUrl:'https://discord.com/channels/123456789012345678/234567890123456789/345678901234567890',messageUrl:'https://discord.com/channels/123456789012345678/234567890123456789/345678901234567890'}}:{})}))}};
          if(args.path.startsWith('/api/item-availability')) return {status:200,body:{ok:true,available:true}};
          if(args.path.startsWith('/api/subscriptions')) return {status:200,body:{ok:true,subscription:null,items:[],usage:null}};
          return {status:200,body:{ok:true}};
        }
        return 1;
      }
    };
  });
  const base = development ? 'http://localhost:1420' : `http://127.0.0.1:${server.address().port}`;
  await page.goto(base);
  await page.waitForFunction(() => document.body.innerText.includes('Sign in to your launcher'));
  const grid=await page.$eval('.site-grid',node=>({height:node.getBoundingClientRect().height,background:getComputedStyle(node).backgroundImage}));
  if(grid.height<500||!grid.background.includes('radial-gradient')||!grid.background.includes('linear-gradient'))throw new Error('Site grid and top glow are missing');
  for(const button of await page.$$('button'))if((await button.evaluate(node=>node.textContent))?.includes('Login with ItsMarwan')){await button.click();break;}
  await page.waitForFunction(()=>document.body.innerText.includes('Waiting for website login'));
  await page.waitForFunction(()=>document.body.innerText.includes('Successfully connected'));
  await page.waitForFunction(()=>document.body.innerText.includes('Watermarked asset preview'));
  await page.click('button[aria-label="Dismiss connection confirmation"]');
  if((await page.evaluate(()=>document.body.innerText)).includes('Successfully connected'))throw new Error('Connection confirmation did not dismiss');
  console.log('Launcher sign-in passed: shared site layout, grid and glow, browser waiting state, successful connection and library.');
  await page.goto(base+'/?signedin=1');
  await page.waitForFunction(() => document.body.innerText.includes('Watermarked asset preview'));
  const home=await page.$('header a[aria-label="Open website home"]');
  if(!home)throw new Error('Website Home button missing from launcher navbar');
  await home.click();
  await page.waitForFunction(()=>window.__openedURL==='/');
  await page.waitForSelector('header button[aria-label="Account menu"]');
  await page.waitForFunction(()=>{const logo=document.querySelector('header img[alt="ItsMarwan"]');return logo?.complete&&logo.naturalWidth>0;});
  const buttonsBeforeMenu=await page.$$eval('header button',buttons=>buttons.map(button=>button.getAttribute('aria-label')));
  if(buttonsBeforeMenu.length!==1||buttonsBeforeMenu[0]!=='Account menu')throw new Error('Launcher navbar has extra top-level controls');
  await page.click('header button[aria-label="Account menu"]');
  await page.waitForSelector('[role="menu"]');
  if(!(await page.$eval('[role="menu"]',node=>node.textContent)).includes('UEFN projects folder'))throw new Error('Project settings missing from account menu');
  await page.keyboard.press('Escape');
  console.log('Navbar passed: bundled shop logo, website Home button, account pill and custom account menu.');
  if(await page.$('a[href*="?rate="]'))throw new Error('Rating prompts must not show in the launcher');
  if((await page.evaluate(()=>document.body.innerText)).includes('Connect Discord'))throw new Error('Discord banner must not show in the launcher');
  if (development) {
    for (const [width, expected] of [[860,2],[1240,3],[1440,3]]) {
      await page.setViewport({width,height:900});
      const columns = await page.$eval('[data-library-grid]', grid=>getComputedStyle(grid).gridTemplateColumns.split(' ').length);
      if (columns!==expected) throw new Error(`At ${width}px expected ${expected} columns, got ${columns}`);
      const clipped = await page.$$eval('[data-library-grid] > article', cards=>cards.some(card=>Array.from(card.querySelectorAll('button')).some(button=>button.getBoundingClientRect().right > card.getBoundingClientRect().right + 1)));
      if (clipped) throw new Error(`Grid actions overflow at ${width}px`);
      console.log(`Library grid: ${width}px → ${columns} columns, actions fit.`);
    }
  }
  const buttons = await page.$$('button');
  let clicked = false;
  for (const button of buttons) {
    if ((await button.evaluate(node=>node.textContent))?.trim()==='Download') { await button.click(); clicked = true; break; }
  }
  if (!clicked) throw new Error('Launcher download button missing');
  await page.waitForFunction(() => document.body.innerText.includes('Download ZIP only'));
  if(await page.$eval('#license-fixture-license-0',node=>Array.from(node.querySelectorAll('button')).some(button=>button.textContent.trim()==='Download')))throw new Error('Download button must disappear after opening its manager');
  await page.waitForFunction(()=>document.querySelector('#license-fixture-license-0 [data-launcher-expansion]')?.getBoundingClientRect().height>50);
  await page.click('#license-fixture-license-0 button[aria-label="Hide download manager"]');
  await page.waitForSelector('#license-fixture-license-0 [data-launcher-download]',{hidden:true});
  await page.click('#license-fixture-license-0 button.btn-primary');
  await page.waitForSelector('#license-fixture-license-0 [data-launcher-download]');
  await page.waitForFunction(() => document.body.innerText.includes('Locate UEFN projects'));
  if(await page.$('[role="dialog"][aria-label="Download via launcher"]'))throw new Error('Download popup must not be rendered');
  if(!await page.$('[data-library-grid] article [data-launcher-download]'))throw new Error('Download manager is not under its asset card');
  await page.waitForFunction(()=>document.querySelector('[data-launcher-expansion]')?.getBoundingClientRect().height>100);
  await new Promise(resolve=>setTimeout(resolve,300));
  const saveButtons=await page.$$('button');
  for(const button of saveButtons)if((await button.evaluate(node=>node.textContent))?.includes('Download ZIP only')){await button.click();break;}
  await page.waitForFunction(()=>document.querySelector('[data-launcher-download] [role="status"]')?.textContent.includes('Preparing your file'));
  await page.waitForFunction(()=>document.querySelector('[data-launcher-download] [role="status"]')?.textContent.includes('50%'));
  await page.waitForFunction(()=>document.body.innerText.includes('Saved E:'));
  if(await page.$('progress'))throw new Error('Native progress bar must not be rendered');
  console.log('Inline ZIP progress passed: preparing, transfer, saving and completion use the site panel.');
  await page.goto(base+'/?signedin=1&projects=1');
  await page.waitForFunction(()=>document.body.innerText.includes('Watermarked asset preview'));
  const clickText=async text=>{await page.waitForFunction(text=>Array.from(document.querySelectorAll('button')).some(node=>node.textContent.trim()===text&&!node.disabled),{},text);await page.evaluate(text=>Array.from(document.querySelectorAll('button')).find(node=>node.textContent.trim()===text&&!node.disabled).click(),text);};
  const order=()=>page.$$eval('[data-launcher-section]',nodes=>nodes.slice().sort((a,b)=>Number(a.style.order)-Number(b.style.order)).map(node=>node.dataset.launcherSection).join(','));
  if(await order()!=='projects,licenses,subscription')throw new Error('Default section order is incorrect');
  await clickText('Arrange layout');await page.waitForSelector('[data-layout-row]');
  await page.click('button[aria-label="Move Subscription up"]');await page.click('button[aria-label="Move Subscription up"]');await clickText('Done');
  await page.waitForSelector('[role="dialog"][aria-labelledby="launcher-layout-title"]',{hidden:true});
  if(await order()!=='subscription,projects,licenses')throw new Error('Layout reordering failed');
  await page.reload();await page.waitForSelector('[data-project-row]');
  if(await order()!=='subscription,projects,licenses')throw new Error('Layout was not saved');
  await clickText('Arrange layout');await clickText('Reset layout');await clickText('Done');
  await page.waitForSelector('[role="dialog"][aria-labelledby="launcher-layout-title"]',{hidden:true});
  const columns=await page.$eval('[data-project-row]',node=>getComputedStyle(node).gridTemplateColumns.split(' ').length);
  if(columns!==4||(await page.$$('[data-project-row] [data-project-card]')).length!==4)throw new Error('Project preview must be one row of four cards');
  if(process.env.LAUNCHER_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.LAUNCHER_SCREENSHOT_DIR,'launcher-project-row.png')});
  await clickText('View more');await page.waitForSelector('[role="dialog"][aria-labelledby="launcher-projects-title"]');
  if((await page.$$('[role="dialog"] [data-project-card]')).length!==6)throw new Error('Full project gallery is incomplete');
  const width=await page.$eval('[role="dialog"][aria-labelledby="launcher-projects-title"]',node=>node.getBoundingClientRect().width);
  if(width<990)throw new Error('Project gallery did not get the larger modal');
  if(process.env.LAUNCHER_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.LAUNCHER_SCREENSHOT_DIR,'launcher-project-gallery.png')});
  await page.click('[role="dialog"] [data-project-card="fixture-map-5"]');
  await page.waitForFunction(()=>document.body.innerText.includes('Add an asset to this island?'));
  await page.waitForFunction(()=>{const image=document.querySelector('[role="dialog"] img');return image?.complete&&image.naturalWidth>0;});
  const details=await page.$eval('[role="dialog"]',node=>node.textContent);
  if(!details.includes('Location')||!details.includes('Assets install into'))throw new Error('Map details missing');
  await clickText('Choose an asset');await page.waitForSelector('[data-project-asset="fixture-asset-0"]');
  await page.click('[data-project-asset="fixture-asset-0"]');await clickText('Add asset to project');
  await page.waitForSelector('[data-project-progress="fixture-map-5"]');
  await page.waitForFunction(()=>document.querySelector('[data-project-progress="fixture-map-5"]')?.textContent.includes('Preparing your file'));
  await page.waitForFunction(()=>document.querySelector('[data-project-progress="fixture-map-5"]')?.textContent.includes('50%'));
  await page.waitForFunction(()=>document.querySelector('[data-project-progress="fixture-map-5"]')?.textContent.includes('7 of 21 files installed'));
  await page.waitForFunction(()=>document.body.innerText.includes('Installed 21 files into E:'));
  if(process.env.LAUNCHER_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.LAUNCHER_SCREENSHOT_DIR,'launcher-project-progress.png')});
  if(!(await page.$eval('[data-project-progress="fixture-map-5"]',node=>node.scrollWidth<=node.clientWidth+1)))throw new Error('Project progress overflows its card');
  if(await page.$eval('[data-project-row] [data-project-card]',node=>node.dataset.projectCard)!=='fixture-map-5')throw new Error('Recently used island did not move first');
  await page.reload();await page.waitForSelector('[data-project-row]');
  if(await page.$eval('[data-project-row] [data-project-card]',node=>node.dataset.projectCard)!=='fixture-map-5')throw new Error('Project recency was not restored');
  await page.click('[data-project-row] [data-project-card="fixture-map-5"]');
  await page.waitForSelector('[data-installed-asset="fixture-asset-0"]');
  const installed=await page.$eval('[data-installed-asset="fixture-asset-0"]',node=>node.textContent);
  if(!installed.includes('Watermarked asset preview 1')||!installed.includes('21 files'))throw new Error('Installed assets were not restored in map details');
  if(process.env.LAUNCHER_SCREENSHOT_DIR)await page.screenshot({path:path.join(process.env.LAUNCHER_SCREENSHOT_DIR,'launcher-installed-assets.png')});
  await page.keyboard.press('Escape');await page.waitForSelector('[role="dialog"][aria-labelledby="launcher-projects-title"]',{hidden:true});
  console.log('Projects/layout passed: four overlay cards, large gallery, map details, asset install, recent-first ordering and saved arrangement.');
  for(const button of await page.$$('button'))if((await button.evaluate(node=>node.textContent))?.trim()==='Download'){await button.click();break;}
  await page.waitForSelector('[role="combobox"][aria-label="UEFN project"]');
  await page.click('[role="combobox"][aria-label="UEFN project"]');
  await page.waitForSelector('[role="listbox"] [role="option"]');
  await page.click('[role="listbox"] [role="option"]');
  if(await page.$('[data-launcher-download] select'))throw new Error('Native project select must not be rendered');
  for(const button of await page.$$('button'))if((await button.evaluate(node=>node.textContent))?.includes('Add to UEFN project')){await button.click();break;}
  await page.waitForFunction(()=>document.body.innerText.includes('7 of 21 files installed'));
  await page.waitForFunction(()=>document.body.innerText.includes('Installed 21 files into E:'));
  console.log('Custom site project selector and inline installation progress passed.');
  await page.click('#license-fixture-license-1 button.btn-primary');
  await page.waitForSelector('[data-launcher-download="fixture-asset-1"]');
  const discordCard=await page.$('[data-launcher-download="fixture-asset-1"]');
  if(!(await discordCard.evaluate(node=>node.textContent)).includes('Download ZIP only'))throw new Error('Discord asset did not get normal ZIP controls');
  await page.click('[data-launcher-download="fixture-asset-1"] a[href^="https://discord.com/channels/"]');
  await page.waitForFunction(()=>window.__openedURL?.startsWith('https://discord.com/channels/'));
  console.log('Discord assets use normal ZIP/project controls with an optional channel link; banners stay hidden.');
  await page.goto(base+'/?signedin=1&projects=1&failinstall=1');await page.waitForSelector('[data-project-row]');
  await page.click('[data-project-row] [data-project-card="fixture-map-5"]');
  await clickText('Choose an asset');await page.waitForSelector('[data-project-asset="fixture-asset-1"]');
  await page.click('[data-project-asset="fixture-asset-1"]');await clickText('Add asset to project');
  await page.waitForFunction(()=>document.querySelector('[data-project-progress="fixture-map-5"]')?.textContent.includes('Fixture install rejected'));
  await page.click('[data-project-row] [data-project-card="fixture-map-5"]');await page.waitForSelector('[data-installed-asset="fixture-asset-0"]');
  if(await page.$('[data-installed-asset="fixture-asset-1"]'))throw new Error('Failed installation was added to installed assets');
  console.log('Project progress and history passed: preparing, transfer, installation, completion/error, durable installed list and no history entry for failed installs.');
  if (errors.length) throw new Error(errors.join('\n'));
  console.log('UI smoke check passed: login, shared library, three-column grid, inline download manager and custom controls.');
} finally { await browser?.close(); server.close(); }
