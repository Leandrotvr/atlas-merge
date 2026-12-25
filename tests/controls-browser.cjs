const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const http=require('node:http');
const {chromium}=require('playwright');
const root=path.join(__dirname,'../www');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2','.png':'image/png','.webmanifest':'application/manifest+json'};
const server=http.createServer((q,r)=>{const u=new URL(q.url,'http://localhost'); const file=path.join(root,u.pathname==='/'?'index.html':u.pathname); fs.readFile(file,(e,d)=>{if(e){r.writeHead(404);return r.end();}r.writeHead(200,{'Content-Type':mime[path.extname(file)]||'text/plain'}); r.end(d);});});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const addr='http://127.0.0.1:'+server.address().port+'/';
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox','--disable-dev-shm-usage']});
 const errors=[];
 const track=p=>p.on('pageerror',e=>errors.push(String(e)));
 const p=await browser.newPage({viewport:{width:1280,height:720}});
 track(p);
 await p.addInitScript(()=>{window.__noStar=true;window.Capacitor={
   isNativePlatform:()=>true,
   Plugins:{AtlasDevice:{info:async()=>({television:true})}, AdMob:{initialize:()=>{ window.adInitialized=true; return Promise.resolve();}}}
 };});
 await p.goto(addr+'?tv');
 await p.waitForFunction(()=>document.activeElement.closest('#langPick'));
 await p.keyboard.press('ArrowDown');
 assert(await p.locator('#langPick button:focus').count());
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>!document.querySelector('#langPick') && document.activeElement.matches('.cell'));
 assert.equal(await p.locator('#bAd').isVisible(),false);
 assert.equal(await p.evaluate(()=>Boolean(window.adInitialized)),false);
 assert.equal(await p.evaluate(()=>document.querySelector('.boardwrap').getBoundingClientRect().bottom<=innerHeight),true);
 assert.equal(await p.evaluate(()=>document.querySelector('.actions').getBoundingClientRect().right<=innerWidth),true);
 await p.locator('.cell[data-i="2"]').focus(); await p.keyboard.press('Enter');
 await p.waitForFunction(()=>document.querySelector('.cell[data-i="2"]').getAttribute('aria-pressed')==='true');
 await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowDown');
 assert.equal(await p.locator('.cell:focus').getAttribute('data-i'),'5');
 await p.keyboard.press('Enter');
 await p.waitForFunction(()=>document.querySelector('.cell[data-i="5"] small')?.textContent==='2');
 // New player coach Dialog may open after the first merge. Resolve it using remote only.
 for(let i=0;i<5 && await p.locator('#dlg').isVisible();i++) await p.keyboard.press('Escape');
 await p.evaluate(()=>window.atlasControl('AtlasMenu'));
 await p.waitForFunction(()=>document.activeElement.closest('#pMenu'));
 await p.keyboard.press('Escape');
 assert.equal(await p.locator('#pMenu').isVisible(),false);
 const mob=await browser.newPage({viewport:{width:360,height:800},isMobile:true,hasTouch:true});track(mob);
 await mob.goto(addr);
 await mob.locator('#langPick button').first().tap();
 await mob.locator('.cell[data-i="2"]').tap(); await mob.locator('.cell[data-i="5"]').tap();
 await mob.waitForFunction(()=>document.querySelector('.cell[data-i="5"] small')?.textContent==='2');
 assert.equal(await mob.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);
 await p.screenshot({path:path.join(__dirname,'../atlas-tv-smoke.png')});
 console.log('OK: TV language/focus, grid cruceta/OK merge, menu/back, safe layout, AdMob not initialized; mobile touch merge; no browser errors.');
 await browser.close();
})().then(()=>server.close(),e=>{console.error(e);process.exit(1);});
