'use strict';
const fs=require('node:fs'),zlib=require('node:zlib'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const before=require(process.env.REALT_LEGACY||'../../docs/dashboard.js'),after=require('../../docs/dashboard.js'),long=require('../../docs/long-history.js');
const ids=new Set(JSON.parse(fs.readFileSync('data/developer_manifest.json')).ids);
const dates=fs.readdirSync('data/snapshots').filter(x=>x.endsWith('.csv.gz')).sort();
const read=d=>before.parseCSV(zlib.gunzipSync(fs.readFileSync('data/snapshots/'+d)).toString()).filter(r=>ids.has(r.uuid));
const digest=iter=>{const h=crypto.createHash('sha256');let n=0;for(const e of iter){h.update(JSON.stringify([e.id,e.start,e.end,e.category,e.delta,e.row.userUuid,e.row.price,e.row.areaTotal]));n++;}return {n,sha256:h.digest('hex')};};
const row=r=>after.copyHistoryRow(r);
const normalize=m=>({current:m.current.map(row),observed:m.observed.map(row),growth:[...m.growth],newly:m.newly.map(row),gone:m.gone.map(row),events:digest(m.events),excluded:digest(m.excludedEvents),unstable:[...m.unstableIds],legacy:m.excludedLegacyEvents,changes:m.changes.map(c=>[c.id,c.start,c.end,c.changes,row(c.row)]),snapshotCount:m.snapshotCount,end:m.end});
const summary=m=>({spans:m.spans.map(s=>[s.id,s.start,s.last,s.next,s.reason,s.status,row(s.row)]),ads:[...m.ads].map(([id,a])=>[id,row(a.row),[...a.days],[...a.statuses],a.first,a.last,a.views,a.measured]),agents:[...m.agents].map(([id,a])=>[id,row(a.row),[...a.ids],[...a.days],a.views,a.measured]),types:[...m.types].map(([status,g])=>[status,[...g].map(([id,a])=>[id,row(a.row),[...a.ids],[...a.days],a.views,a.measured])]),adDays:[...m.adDays],events:digest(m.events),active:m.active.map(row)});
function parity(){
 const ds=dates.slice(-3),raw=ds.flatMap(read),store=new long.Store(),groups=[store.pack(raw)];
 assert.ok(raw.length>0);
 for(let i=0;i<raw.length;i++)assert.deepEqual(row(store.row(i)),raw[i]);
 // Exercise duplicate snapshot precedence and arbitrary input order.
 const dup={...raw[0],views:'123456789'};raw.push(dup);groups.push(store.pack([dup]));
 const old=before.buildIndex(raw),next=long.buildIndex(store,groups);
 // Both finalized compressed chunks and the writable tail must roundtrip.
 for(let i=0;i<raw.length;i++)assert.deepEqual(row(store.row(i)),raw[i]);
 assert.deepEqual(next.times,old.times);
 assert.equal(next.total,[...old.byTime.values()].reduce((s,m)=>s+m.size,0));
 for(const t of old.times){const a=old.byTime.get(t),b=next.byTime.get(t);assert.deepEqual([...b].map(([id,r])=>[id,row(r)]),[...a]);}
 for(const [id,h] of old.histories)assert.deepEqual(next.histories.get(id).map(row),h);
 const from=ds[0].slice(0,10),to=ds.at(-1).slice(0,10);
 const sample=raw.find(r=>r.rooms&&r.userUuid);
 const filters=[()=>true,r=>r.rooms===sample.rooms,r=>r.userUuid===sample.userUuid,r=>['2','3','4'].includes(r.paymentStatus),r=>Number(r.areaTotal)>=45];
 for(const accept of filters){
   const a=before.periodData(old,from,to,accept),b=after.periodData(next,from,to,accept);
   assert.deepEqual(normalize(a),normalize(b));
   assert.deepEqual(summary(before.promotionSummary(old,a,accept)),summary(after.promotionSummary(next,b,accept)));
   const activations=after.promotionActivations(next,from,to,accept).slice(0,100),totals=after.paidGrowthAfter(b.events,activations);
   for(const e of activations){const original=a.events.filter(v=>v.id===e.row.uuid&&v.category==="paid"&&v.start>=e.to);assert.equal(totals.get(e).count,original.length);assert.equal(totals.get(e).sum,original.reduce((n,v)=>n+v.delta,0));}
 }
 console.log(JSON.stringify({verified:true,realRows:raw.length,days:ds.length,filters:filters.length,all37FieldsExact:true,duplicatePrecedenceExact:true,analyticsExact:true}));
}
const mem=()=>{global.gc?.();const m=process.memoryUsage();return Object.fromEntries(['heapUsed','rss','arrayBuffers','external'].map(k=>[k+'MiB',+(m[k]/1048576).toFixed(1)]));};
function stress(days,dense=false){
 let sample=read(dates.at(-1));
 if(dense){for(const d of dates.slice(-7)){const candidate=read(d);if(candidate.length>sample.length)sample=candidate;}}
 assert.ok(sample.length>10000);
 const store=new long.Store(),groups=[],start=Date.now();
 // Local synthetic load: exact real daily row structure repeated with shifted
 // dates and monotonic inter-day view offsets. No synthetic row is published.
 const dateCache=new Map();
 for(let d=0;d<days;d++){
   dateCache.clear();const shift=v=>{
     if(!v)return v;if(dateCache.has(v))return dateCache.get(v);
     const t=Date.parse(v);const result=Number.isFinite(t)?new Date(t+d*86400000).toISOString():v;
     dateCache.set(v,result);return result;
   };
   const rows=sample.map((r)=>({...r,uuid:dense&&r.uuid.charCodeAt(0)%4===0?r.uuid+'-sim-'+Math.floor(d/30):r.uuid,snapshot_at:shift(r.snapshot_at),observed_at:shift(r.observed_at),views:r.views===''?'':String(Number(r.views)+d*100000)}));
   groups.push(store.pack(rows));
   if((d+1)%90===0)console.log(JSON.stringify({stage:'packed',days:d+1,rows:store.count,mem:mem(),seconds:(Date.now()-start)/1000}));
 }
 const index=long.buildIndex(store,groups);const indexed=mem();
 const from=after.day(index.times[0]),to=after.day(index.times.at(-1));
 const m=after.periodData(index,from,to);
 assert.equal(m.snapshotCount,index.times.length);
 const measured=mem(),eventDigest=digest(m.events);
 const promotion=after.promotionSummary(index,m),activation=after.promotionActivations(index,from,to).slice(0,100),growth=after.paidGrowthAfter(m.events,activation);
 const withPromotion=mem();
 assert.ok(m.current.length&&m.snapshotCount>days&&m.events.length+m.excludedEvents.length>0);
 console.log(JSON.stringify({verified:true,synthetic:true,dense,days,rows:store.count,snapshots:index.times.length,events:m.events.length,excluded:m.excludedEvents.length,observed:m.observed.length,packedBytes:store.bytes(),indexBytes:index.bytes(),eventBytes:m.events.bytes()+m.excludedEvents.bytes(),indexed,measured,withPromotion,promotionAds:promotion.ads.size,promotionEvents:promotion.events.length,activationGrowth: growth.size,eventDigest,seconds:(Date.now()-start)/1000}));
}
if(process.argv[2]==='parity')parity();else stress(Number(process.argv[2]),process.argv[3]==='dense');
