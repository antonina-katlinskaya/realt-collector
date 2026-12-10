'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const {parseCSV,buildIndex,intervals,periodData,statusStart,promotionPeriods,promotionSummary} = require('../docs/dashboard.js');
const t1='2026-10-25T09:00:00Z', t2='2026-10-25T10:00:00Z', t3='2026-10-25T11:00:00Z';
const row=(uuid,snapshot_at,views,paymentStatus='0')=>({uuid,snapshot_at,views:String(views),paymentStatus,userUuid:'agent',title:'Квартира',price:'50000'});
test('promotion history splits when the listing is absent from an intervening snapshot',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),row('other',t2,1),row('a',t3,15,'2')]);
 const spans=promotionPeriods(idx,'2026-10-25','2026-10-25');
 assert.equal(spans.length,2);
 assert.equal(spans[1].reason,'missing');
 assert.equal(spans[1].last,t1);
 assert.equal(spans[1].next,t2);
 assert.equal(spans[0].reason,'latest');
});
test('selected dates retain the original promotion start and last confirmed paid snapshot',()=>{
 const before='2026-10-24T09:00:00Z';
 const idx=buildIndex([row('a',before,5,'2'),row('a',t1,10,'2'),row('a',t2,11,'0')]);
 const [span]=promotionPeriods(idx,'2026-10-25','2026-10-25');
 assert.equal(span.start,before);
 assert.equal(span.last,t1);
 assert.equal(span.next,t2);
 assert.equal(span.reason,'changed');
});
test('promotion history obeys exact bounds and promotion filters without joining different statuses',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),row('a',t2,13,'3'),row('a',t3,15,'2')]);
 const spans=promotionPeriods(idx,'2026-10-25','2026-10-25',r=>r.paymentStatus==='2',{start:Date.parse(t2),end:Date.parse(t3)});
 assert.equal(spans.length,1);
 assert.equal(spans[0].start,t3);
});
test('a paid period missing from the latest snapshot is not marked currently promoted',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),row('a',t2,13,'2'),row('other',t3,1)]);
 const [span]=promotionPeriods(idx,'2026-10-25','2026-10-25');
 assert.equal(span.reason,'missing');
 assert.equal(span.last,t2);
});
test('a change of employee splits promotion attribution',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),{...row('a',t2,13,'2'),userUuid:'second'}]);
 const spans=promotionPeriods(idx,'2026-10-25','2026-10-25');
 assert.equal(spans.length,2);
 assert.equal(spans[0].row.userUuid,'second');
 assert.equal(spans[1].row.userUuid,'agent');
});
test('CSV supports quoted commas and newlines',()=>{
  assert.deepEqual(parseCSV('a,b\n"hello, there","one\ntwo"\n'),[{a:'hello, there',b:'one\ntwo'}]);
});
test('view growth counts only comparable consecutive snapshots',()=>{
  const idx=buildIndex([row('a',t1,10),row('a',t2,15),row('a',t3,12)]);
  const events=intervals(idx,'2026-10-25','2026-10-25');
  assert.equal(events.length,1);
  assert.equal(events[0].delta,5);
});
test('promotion transitions are unknown rather than attributed to advertising',()=>{
  const idx=buildIndex([row('a',t1,10,'0'),row('a',t2,18,'2')]);
  assert.equal(intervals(idx,'2026-10-25','2026-10-25')[0].category,'unknown');
});
test('a baseline snapshot is not considered a new listing',()=>{
  const idx=buildIndex([row('a',t1,10),row('a',t2,15),row('b',t2,2)]);
  const m=periodData(idx,'2026-10-25','2026-10-25');
  assert.deepEqual(m.newly.map(x=>x.uuid),['b']);
});
test('unchanged promotion status starts at first available observation',()=>{
  const idx=buildIndex([row('a',t1,10,'2'),row('a',t2,15,'2')]);
  const st=statusStart(idx,idx.histories.get('a')[1]);
  assert.equal(st.time,t1);
  assert.equal(st.open,true);
});

const fs=require('node:fs');
test('five priority tabs exist and selected default is promotion',()=>{const html=fs.readFileSync(require('node:path').join(__dirname,'../docs/index.html'),'utf8');for(const label of ['Продвижение','Объявления за период','Сотрудники','Топ органика','Топ продвижение'])assert.ok(html.includes('>'+label+'</button>'),label);assert.match(html,/data-view="promotion" class="active"/);assert.match(html,/data-section="promotion"/);});

test('freshness uses the current Minsk hourly schedule',()=>{const {collectionFreshness}=require('../docs/dashboard.js');const now=Date.parse('2026-10-27T09:00:00Z');assert.equal(collectionFreshness('2026-10-27T08:30:00Z',now).stale,false);assert.equal(collectionFreshness('2026-10-26T16:32:00Z',now).stale,true);});

test('recovered counter values are not counted as new views',()=>{const idx=buildIndex([row('a',t1,100),row('a',t2,5),row('a',t3,101)]);const ev=intervals(idx,'2026-10-25','2026-10-25');assert.equal(ev.length,1);assert.equal(ev[0].delta,1);});

test('Kufar-style filters have one outer disclosure',()=>{const html=fs.readFileSync(require('node:path').join(__dirname,'../docs/index.html'),'utf8');assert.equal((html.match(/id="filterBox"/g)||[]).length,1);assert.equal((html.match(/class="panel filterbox"/g)||[]).length,0);assert.equal((html.match(/id="quick"/g)||[]).length,1);});

test('declining view counter excludes all of that listing from ranked growth without deleting raw data',()=>{
 const idx=buildIndex([row('stable',t1,10),row('stable',t2,14),row('stable',t3,17),row('unstable',t1,12),row('unstable',t2,33000),row('unstable',t3,9)]);
 const m=periodData(idx,'2026-10-25','2026-10-25');
 assert.equal(m.growth.get('stable'),7);
 assert.equal(m.growth.has('unstable'),false);
 assert.equal(m.unstableIds.has('unstable'),true);
 assert.ok(m.excludedEvents.some(e=>e.id==='unstable'&&e.delta===32988));
 assert.equal(idx.histories.get('unstable').length,3);
});

test('ranking excludes all pre-fix intervals but preserves raw history',()=>{
 const idx=buildIndex([row('a',t1,3),row('a',t2,30000),row('a',t3,4)]);
 const m=periodData(idx,'2026-10-25','2026-10-25',()=>true,null,'2026-10-25T10:30:00Z');
 assert.equal(m.events.length,0);
 assert.equal(m.excludedLegacyEvents,1);
 assert.equal(m.observed.length,1);
 assert.equal(idx.histories.get('a').length,3);
});

test('organic view renders gallery cards as well as table',()=>{
 const js=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/dashboard.js'),'utf8');
 const body=js.split('function renderWorks(m){')[1].split('\nfunction renderPlacements(m)')[0];
 assert.match(body,/renderGallery\(m(?:,sets)?\);/);
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/index.html'),'utf8');
 assert.match(html,/id="gallery"/);
 assert.match(html,/id="galleryOld"/);
 assert.match(js,/kufarStyleCard\(v\.r,/);
});


test('promotion summary counts an ad once across two promotion types on the same day',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),row('a',t2,12,'2'),row('a',t3,15,'3')]);
 const summary=promotionSummary(idx,periodData(idx,'2026-10-25','2026-10-25'));
 assert.equal(summary.ads.size,1);assert.equal(summary.adDays.size,1);
 assert.equal(summary.ads.get('a').views,2);assert.equal(summary.types.size,2);
 assert.equal(summary.agents.get('agent').days.size,1);
});
test('no comparable views remains missing rather than a measured zero',()=>{
 const idx=buildIndex([row('a',t1,10,'2')]);
 const summary=promotionSummary(idx,periodData(idx,'2026-10-25','2026-10-25'));
 assert.equal(summary.ads.get('a').measured,0);
 assert.equal(summary.events.length,0);assert.equal(summary.ads.size,1);
});
test('employee transfer does not credit the transfer interval as promotion performance',()=>{
 const idx=buildIndex([row('a',t1,10,'2'),{...row('a',t2,12,'2'),userUuid:'second'}]);
 const summary=promotionSummary(idx,periodData(idx,'2026-10-25','2026-10-25'));
 assert.equal(summary.events.length,0);assert.equal(summary.agents.get('second').measured,0);
});

test('automatic refresh ignores incomplete or stale snapshots',()=>{
 const {snapshotNeedsReload}=require('../docs/dashboard.js');
 const old='2026-11-08T18:07:00Z',next='2026-11-08T18:37:00Z';
 assert.equal(snapshotNeedsReload({complete:true,snapshot_at:next},old),true);
 assert.equal(snapshotNeedsReload({complete:true,snapshot_at:old},old),false);
 assert.equal(snapshotNeedsReload({complete:true,snapshot_at:old},next),false);
 assert.equal(snapshotNeedsReload({complete:false,snapshot_at:next},old),false);
 assert.equal(snapshotNeedsReload({complete:true,snapshot_at:'bad date'},old),false);
 assert.equal(snapshotNeedsReload({complete:true,snapshot_at:next},undefined),true);
});

test('dashboard checks for new data after returning to Opera and avoids full CSV polling',()=>{
 const js=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/dashboard.js'),'utf8');
 const html=require('node:fs').readFileSync(require('node:path').join(__dirname,'../docs/index.html'),'utf8');
 assert.match(js,/setInterval\(checkForUpdates,60000\)/);
 assert.match(js,/addEventListener\('visibilitychange'/);
 assert.match(js,/addEventListener\('focus',checkForUpdates\)/);
 assert.match(js,/addEventListener\('pageshow'/);
 assert.match(js,/collection_state\.json\?refresh=/);
 assert.doesNotMatch(js,/setInterval\(\(\)=>\{if\(!document\.hidden&&!\$\('refresh'\)\.disabled\)load\(\);\},300000\)/);
 assert.match(js,/quickPeriod='1'/);
 assert.match(html,/<button data-days="1" class="active">Сегодня<\/button>/);
 assert.match(html,/<script src="dashboard\.js\?v=[^\"]+" defer><\/script>/);
});

test('Demand header has seven periods and exactly three ranking choices',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../docs/index.html'),'utf8');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 assert.match(html,/data-view="demand">Спрос/);
 for(const id of ['today','yesterday','7','14','30','90','custom'])assert.ok(html.includes('data-demand-period="'+id+'"'),id);
 assert.doesNotMatch(html,/data-demand-period="daybefore"/);
 for(const id of ['all','free','paid'])assert.ok(html.includes('data-demand-mode="'+id+'"'),id);
 for(const id of ['total','price','area'])assert.ok(html.includes('data-demand-metric="'+id+'"'),id);
 assert.doesNotMatch(html,/data-demand-metric="average"/);
 assert.match(html,/id="demandPareto"/);
 assert.match(html,/class="demand-controls"/);
 assert.match(html,/demand-chart-fill/);
 assert.match(js,/function demandGroups\(m\)/);
 assert.match(js,/function demandPareto\(records\)/);
 assert.match(js,/function organicSets\(m\)/);
});

test('Demand group bins: exact area+price, currency-safe price intervals and area bands',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 const start=js.indexOf('// Independent date controls for the Demand tab.');
 const end=js.indexOf('function renderPlacements(m){',start);
 assert.ok(start>0&&end>start);
 const rows={},events=[];
 const add=(id,area,amount,currency,status,views,priorPrice=amount)=>{
  const r={uuid:id,areaTotal:String(area),price:String(amount),priceCurrency:currency,paymentStatus:status,views:String(views*2),createdAt:'2026-11-09T09:00:00Z'};
  rows[id]={...r,price:String(priorPrice)};
  events.push({id,start:'before',end:'after',row:r,delta:views,category:status==='0'?'free':status==='2'?'paid':'unknown'});
 };
 add('A',48.5,100000,'978','0',50);
 add('B',48.5,100000,'978','2',30);
 add('C',48.5,105000,'978','2',10);
 add('D',82,90000,'978','0',10);
 add('E',48.5,100000,'840','2',5);
 add('F',48.5,300000,'933','0',6);
 add('G',48.5,100000,'978','0',20,99000);
 add('H',48.5,100000,'978','transition',100);
 const ctx={Map,Set,Date,Number,String,Math,
  index:{byTime:new Map([['before',new Map(Object.entries(rows))]])},
  number:x=>x===''||x==null||!Number.isFinite(Number(x))?null:Number(x),
  fmt:x=>String(x),price:r=>String(r.price),esc:x=>String(x)};
 vm.createContext(ctx);vm.runInContext(js.slice(start,end),ctx);
 const evaluate=(metric,mode='all')=>{
  vm.runInContext("demandMetric='"+metric+"'; demandMode='"+mode+"';",ctx);
  return vm.runInContext('demandGroups',ctx)({events});
 };
 const exact=evaluate('total');
 assert.equal(exact.records.reduce((n,g)=>n+g.views,0),111);
 assert.equal(exact.records.length,5);
 assert.equal(exact.records[0].views,80);
 assert.equal(exact.records[0].count,2);
 assert.equal(exact.skipped.changed,1);
 assert.equal(exact.skipped.unknownStatus,1);
 assert.ok(exact.records.some(x=>x.currency==='840'&&x.views===5));
 const euro=evaluate('price');
 assert.equal(euro.records.length,4);
 assert.equal(euro.records[0].views,90); // 100k and 105k EUR share 100–120k price range
 assert.ok(euro.records.some(x=>x.currency==='933'&&x.views===6)); // no currency mixing
 assert.ok(euro.records.some(x=>x.currency==='840'&&x.views===5));
 const area=evaluate('area');
 assert.equal(area.records.length,2);
 assert.equal(area.records[0].low,45);
 assert.equal(area.records[0].high,50);
 assert.equal(area.records[0].views,121); // price change is still valid for AREA
 assert.equal(evaluate('total','free').records.reduce((n,g)=>n+g.views,0),66);
 assert.equal(evaluate('total','paid').records.reduce((n,g)=>n+g.views,0),45);
});

test('Pareto report identifies how many groups and unique listings create 80 percent of views',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 const start=js.indexOf('function demandPareto(records){'),end=js.indexOf('function renderDemand(){',start);
 assert.ok(start>0&&end>start);
 const ctx={Set,Math,Map};
 vm.createContext(ctx);vm.runInContext(js.slice(start,end),ctx);
 const records=[45,35,15,5].map((views,i)=>({views,items:new Map([[String(i),{}]])}));
 const p=vm.runInContext('demandPareto',ctx)(records);
 assert.equal(p.total,100);assert.equal(p.groups,2);assert.equal(p.ads,2);
 assert.equal(p.viewShare,80);assert.equal(p.groupShare,50);assert.equal(p.adShare,50);
 const noViews=vm.runInContext('demandPareto',ctx)([]);
 assert.equal(noViews.groups,0);assert.equal(noViews.total,0);
});


test('Demand navigation and layout: tab last, date and ranking share first row, legible labels and no cumulative column',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const html=fs.readFileSync(path.join(__dirname,'../docs/index.html'),'utf8');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 const nav=html.slice(html.indexOf('<nav id="views"'),html.indexOf('</nav>',html.indexOf('<nav id="views"')));
 assert.ok(nav.indexOf('data-view="leaders"')<nav.indexOf('data-view="demand"'),'Demand must follow Top promotion');
 assert.match(html,/id="demandControls"/);
 assert.match(html,/grid-template-areas:"period metric" "mode mode"/);
 assert.match(html,/#views>button\[data-view="demand"\]/);
 assert.match(html,/#views>button\[data-view="demand"\]\.active/);
 assert.match(html,/\.demand-chart-label\{font-size:15px\}/);
 const demand=js.slice(js.indexOf('// Independent date controls for the Demand tab.'),js.indexOf('function renderPlacements(m){'));
 assert.doesNotMatch(demand,/'Накоплено'/);
 assert.doesNotMatch(demand,/demand-chart-share/);
 assert.match(demand,/colspan="7"/);
 assert.match(demand,/class="cgrid demand-gallery-grid"/);
 assert.match(demand,/demandTop30\(g\)/);
 assert.match(demand,/data-demand-expand/);
 assert.match(demand,/aria-expanded/);
 assert.match(js,/if\(\['works','leaders','ads','demand'\]\.includes\(view\)&&!photoLoaded\)loadPhotos\(\)/);
 assert.match(js,/if\(activeView==='demand'\)renderDemand\(\)/);
});

test('Demand photo gallery ranks top 30 by measured growth, not lifetime views',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 const start=js.indexOf('function demandTop30(g){'),end=js.indexOf('function renderDemand(){',start);
 assert.ok(start>0&&end>start);
 const ctx={number:x=>Number(x),String};
 vm.createContext(ctx);vm.runInContext(js.slice(start,end),ctx);
 const items=new Map();
 for(let i=0;i<38;i++)items.set('item'+i,{row:{uuid:'item'+i,views:String(10000-i)},delta:i});
 const sorted=vm.runInContext('demandTop30',ctx)({items});
 assert.equal(sorted.length,30);
 assert.equal(sorted[0].delta,37);
 assert.equal(sorted.at(-1).delta,8);
 assert.equal(sorted.some(x=>x.delta===0),false);
});

test('Demand labels use lowercase до and от for open-ended bands',()=>{
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
 const js=fs.readFileSync(path.join(__dirname,'../docs/dashboard.js'),'utf8');
 const start=js.indexOf('function demandGroupLabel(g){'),end=js.indexOf('function demandGroups(m){',start);
 assert.ok(start>0&&end>start);
 const ctx={demandMetric:'area',fmt:x=>String(x),price:()=>'',Number};
 vm.createContext(ctx);vm.runInContext(js.slice(start,end),ctx);
 const fn=vm.runInContext('demandGroupLabel',ctx);
 assert.equal(fn({low:0,high:30}),'до 30 м²');
 assert.equal(fn({low:300,high:Infinity}),'от 300 м²');
 vm.runInContext("demandMetric='price'",ctx);
 assert.equal(fn({low:0,high:45000,currency:'978'}),'до 45 тыс. €');
});

 test('listing disappearance requires two consecutive snapshots and return cancels it',()=>{
 const stamps=['2026-11-29T09:10:00Z','2026-11-29T09:40:00Z','2026-11-29T10:10:00Z'];
 const make=(uuid,snapshot_at)=>({uuid,snapshot_at,views:'0',paymentStatus:'0'});
 const rows=stamps.map(t=>make('anchor',t)).concat([make('a',stamps[0]),make('b',stamps[0]),make('b',stamps[2])]);
 assert.deepEqual(periodData(buildIndex(rows.filter(r=>r.snapshot_at!==stamps[2])),'2026-11-29','2026-11-29').gone,[]);
 const gone=periodData(buildIndex(rows),'2026-11-29','2026-11-29').gone;
 assert.deepEqual(gone.map(r=>r.uuid),['a']);
 assert.equal(gone[0].goneAt,stamps[2]);
 });

test('memory compact rows preserve every original field and do not mutate archive data',()=>{
 const {createHistoryStore,copyHistoryRow}=require('../docs/dashboard.js');
 const columns="snapshot_at,agency,uuid,code,userUuid,contactName,contactEmail,contactPhone,is_central_only,agencyName,quarter,streetName,houseNumber,address,metroStationName,price,priceCurrency,pricePerM2,priceChangeDirection,priceChangeDate,areaTotal,rooms,storey,storeys,buildingYear,availableQuarter,paymentStatus,payment_label,customSorting,isObjectInRealtyDeal,has3dTour,hasVideo,createdAt,updatedAt,views,title,observed_at".split(',');
 const one=Object.fromEntries(columns.map(k=>[k,'']));
 Object.assign(one,{uuid:'a',snapshot_at:t1,views:'10',price:'50000',userUuid:'agent',paymentStatus:'2',title:'Квартира',address:'Минск',observed_at:t1});
 const raw=[one,{...one,snapshot_at:t2,views:'14',observed_at:t2},{...one,snapshot_at:t3,views:'16',price:'49000',observed_at:t3}];
 const store=createHistoryStore(),packed=store.pack(raw);
 assert.deepEqual(packed.map(r=>copyHistoryRow(r)),raw);
 assert.strictEqual(packed[0]._meta,packed[1]._meta);
 assert.notStrictEqual(packed[1]._meta,packed[2]._meta);
 const a=periodData(buildIndex(raw),'2026-10-25','2026-10-25'),b=periodData(buildIndex(packed),'2026-10-25','2026-10-25');
 assert.deepEqual(a.events.map(e=>[e.id,e.start,e.end,e.category,e.delta]),b.events.map(e=>[e.id,e.start,e.end,e.category,e.delta]));
 assert.deepEqual(a.changes.map(e=>e.changes),b.changes.map(e=>e.changes));
 assert.deepEqual(a.growth,b.growth);
 assert.deepEqual(packed.map(r=>copyHistoryRow(r)),raw);
 assert.deepEqual(createHistoryStore(()=>false).pack(raw),[]);
 assert.deepEqual(createHistoryStore().pack([{...one,extra:'preserved'}]),[{...one,extra:'preserved'}]);
});
