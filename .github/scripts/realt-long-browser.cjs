'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const {execFileSync}=require('node:child_process');
const pinned=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
const root='https://antonina-katlinskaya.github.io/realt-collector/';
const candidate={
 'index.html':fs.readFileSync('tests/long-history-candidate-index.html','utf8'),
 'dashboard.js':fs.readFileSync('tests/long-history-candidate-dashboard.cjs','utf8'),
 'long-history.js':fs.readFileSync('docs/long-history.js','utf8')
};
const baseline={'index.html':fs.readFileSync('docs/index.html','utf8'),'dashboard.js':fs.readFileSync('docs/dashboard.js','utf8')};
async function run(browser,files,packed){
 const context=await browser.newContext({viewport:{width:1440,height:1000}}),p=await context.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(String(e.message).slice(0,200)));
 p.on('crash',()=>errors.push('browser crash'));
 await p.route('**/*',r=>{
   const q=r.request(),u=new URL(q.url());
   if(q.resourceType()==='image'||!['antonina-katlinskaya.github.io','raw.githubusercontent.com','api.github.com'].includes(u.hostname))return r.abort();
   if(u.hostname==='antonina-katlinskaya.github.io'){
      const name=u.pathname.split('/').at(-1)||'index.html';
      if(files[name])return r.fulfill({status:200,contentType:name.endsWith('.html')?'text/html; charset=utf-8':'application/javascript; charset=utf-8',body:files[name]});
   }
   if(u.hostname==='raw.githubusercontent.com'&&u.pathname.startsWith('/antonina-katlinskaya/realt-collector/main/')){
     u.pathname=u.pathname.replace('/realt-collector/main/','/realt-collector/'+pinned+'/');
     return r.continue({url:u.href});
   }
   if(u.hostname==='api.github.com'&&u.pathname.endsWith('/contents/data/snapshots')&&u.searchParams.get('ref')==='main'){
     u.searchParams.set('ref',pinned);return r.continue({url:u.href});
   }
   return r.continue();
 });
 try{
   await p.goto(root+'?longhistory='+(packed?'1':'0'),{waitUntil:'domcontentloaded',timeout:45000});
   await p.waitForFunction(()=>{const s=document.getElementById('status')?.textContent||'';return !document.getElementById('refresh')?.disabled&&/Состояние объявлений на/.test(s);},{},{timeout:120000});
   await p.locator('[data-view="employees"]').click();
   const cdp=await context.newCDPSession(p),results=[];
   for(const period of ['7','30','90']){
     const start=Date.now();
     await p.locator('[data-days="'+period+'"]').click({timeout:180000});
     await p.waitForFunction(()=>{const s=document.getElementById('status')?.textContent||'';return !/Загружаю|Загружаем/.test(s)&&/Состояние объявлений на|Часть архива|Не удалось/.test(s);},{},{timeout:240000});
     const status=await p.locator('#status').textContent();assert.match(status,/Состояние объявлений на/);assert.doesNotMatch(status,/Часть архива|Не удалось/);
     // Explicitly compare displayed analytic totals, not photos or presentation timing.
     const data=await p.evaluate(()=>({status:document.getElementById('status').textContent,coverage:document.getElementById('coverage').textContent,kpis:document.getElementById('cards').textContent,leaders:document.getElementById('leaderViews').textContent,employees:document.getElementById('employeeHighlights').textContent}));
     await cdp.send('HeapProfiler.collectGarbage');const m=await cdp.send('Runtime.getHeapUsage');
     results.push({period,data});console.log(JSON.stringify({candidate:packed,period,seconds:(Date.now()-start)/1000,heapMiB:+(m.usedSize/1048576).toFixed(1),backingMiB:+((m.backingStorageSize||0)/1048576).toFixed(1)}));
     assert.ok(m.usedSize<220*1048576);
   }
   if(packed){
     const full=results.at(-1).data;
     for(const period of ['180','365','all']){
       await p.locator('[data-days="'+period+'"]').click({timeout:180000});
       await p.waitForFunction(()=>/Состояние объявлений на/.test(document.getElementById('status')?.textContent||'')&&!/Загружаю|Загружаем/.test(document.getElementById('status')?.textContent||''),{},{timeout:240000});
       const shown=await p.evaluate(()=>({status:document.getElementById('status').textContent,coverage:document.getElementById('coverage').textContent,kpis:document.getElementById('cards').textContent,leaders:document.getElementById('leaderViews').textContent,employees:document.getElementById('employeeHighlights').textContent}));
       assert.deepEqual(shown,full,'All available history must match the 90-day selection until 90 real days have accumulated');
       console.log(JSON.stringify({candidate:true,period,verified:true,availableHistoryExact:true}));
     }
   }
   for(const view of ['promotion','ads','demand','leaders','works','employees']){
     const button=p.locator('[data-view="'+view+'"]');if(!await button.count())continue;
     await button.click({timeout:180000});await p.waitForTimeout(800);
     assert.deepEqual(errors,[]);
     console.log(JSON.stringify({candidate:packed,view,verified:true}));
   }
   assert.deepEqual(errors,[]);return results;
 }finally{await context.close();}
}
(async()=>{const browser=await chromium.launch({args:['--js-flags=--max-old-space-size=256 --expose-gc','--enable-precise-memory-info']});try{
 const before=await run(browser,baseline,false),after=await run(browser,candidate,true);
 // Both tests use live source data; if a new collection lands between them,
 // do not accept a mismatched comparison.
 assert.deepEqual(after,before);
 console.log(JSON.stringify({verified:true,browser:true,periods:3,analyticDisplayExact:true}));
}finally{await browser.close();}})().catch(e=>{console.error(e.message);process.exitCode=1;});
