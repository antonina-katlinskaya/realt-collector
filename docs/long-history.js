'use strict';
// Exact columnar storage for long periods. Row objects exist only while being read.
// No source files, filters, or observation timestamps are changed.
(function(root){
 const FIELDS=["snapshot_at","agency","uuid","code","userUuid","contactName","contactEmail","contactPhone","is_central_only","agencyName","quarter","streetName","houseNumber","address","metroStationName","price","priceCurrency","pricePerM2","priceChangeDirection","priceChangeDate","areaTotal","rooms","storey","storeys","buildingYear","availableQuarter","paymentStatus","payment_label","customSorting","isObjectInRealtyDeal","has3dTour","hasVideo","createdAt","updatedAt","views","title","observed_at"];
 const DYNAMIC=["snapshot_at","views","observed_at","updatedAt","priceChangeDate"];
 const STABLE=FIELDS.filter(k=>!DYNAMIC.includes(k));
 const CHUNK=65536,SHIFT=16,MASK=CHUNK-1;
 // Exact adaptive integer columns: constants need no backing array; narrow
 // ranges use 8/16 bits and the full 32-bit range remains lossless.
 function sealColumn(src){
   let lo=0xffffffff,hi=0;
   for(const v of src){if(v<lo)lo=v;if(v>hi)hi=v;}
   if(lo===hi)return {base:lo,values:null};
   const width=hi-lo;
   if(width>=65536)return {base:0,values:src};
   const values=width<256?new Uint8Array(src.length):new Uint16Array(src.length);
   for(let i=0;i<src.length;i++)values[i]=src[i]-lo;
   return {base:lo,values};
 }
 const cell=(col,i)=>col.base+(col.values?col.values[i]:0);
 const columnBytes=col=>col.values?.byteLength||0;
 class IdRange{
   constructor(start,length){this.start=start;this.length=length;}
   *[Symbol.iterator](){for(let i=0;i<this.length;i++)yield this.start+i;}
 }
 function compactIds(ids){
   if(!ids.length)return ids;
   for(let i=1;i<ids.length;i++)if(ids[i]!==ids[0]+i)return ids;
   return new IdRange(ids[0],ids.length);
 }
 class StringPool {
   constructor(){this.ids=new Map();this.values=[];}
   add(v){let n=this.ids.get(v);if(n!==undefined)return n;n=this.values.length;this.ids.set(v,n);this.values.push(v);return n;}
   get(n){return this.values[n];}
 }
 class ViewPool extends StringPool {
   add(v){if(typeof v==="string"&&/^(0|[1-9]\\d{0,9})$/.test(v)){const n=Number(v);if(n<0x80000000)return n;}const i=super.add(v);if(i>=0x80000000)throw Error("View dictionary overflow");return (i+0x80000000)>>>0;}
   get(n){return n<0x80000000?String(n):super.get(n-0x80000000);}
 }
 class Row {
   constructor(store,id){this._store=store;this._id=id;}
   toHistoryObject(){return Object.fromEntries(FIELDS.map(k=>[k,this[k]]));}
 }
 for(const k of STABLE)Object.defineProperty(Row.prototype,k,{get(){return this._store.meta(this._id)[k];}});
 for(const [i,k] of DYNAMIC.entries())Object.defineProperty(Row.prototype,k,{get(){return this._store.pools[i].get(this._store.value(this._id,i+1));}});
 class Store {
   constructor(accept=()=>true){
     this.accept=accept;this.options={quarter:new Set(),rooms:new Set(),address:new Set()};
     this.count=0;this.blocks=[];this.metas=[];this.latest=new Map();this.metaStrings=new StringPool();this.pools=DYNAMIC.map(k=>k==="views"?new ViewPool():new StringPool());
   }
   value(id,col){const b=this.blocks[id>>>SHIFT],o=id&MASK;return b.cols?cell(b.cols[col],o):b[o*6+col];}
   seal(block){const raw=this.blocks[block];if(!raw||raw.cols)return;const cols=[];for(let c=0;c<6;c++){const a=new Uint32Array(CHUNK);for(let i=0;i<CHUNK;i++)a[i]=raw[i*6+c];cols.push(sealColumn(a));}this.blocks[block]={cols};}
   meta(id){return this.metas[this.value(id,0)];}
   row(id){return new Row(this,id);}
   add(raw){
     this.options.quarter.add(raw.quarter||'(не определён)');
     if(raw.rooms)this.options.rooms.add(raw.rooms);if(raw.address)this.options.address.add(raw.address);
     if(!this.accept(raw))return null;
     // Fail closed to avoid silently losing new schema fields.
     if(Object.keys(raw).length!==FIELDS.length||FIELDS.some(k=>!Object.hasOwn(raw,k)))throw Error('Unsupported history schema; legacy reader required');
     let metaId=this.latest.get(raw.uuid),meta=this.metas[metaId];
     if(!meta||STABLE.some(k=>meta[k]!==raw[k])){
       metaId=this.metas.length;meta=Object.fromEntries(STABLE.map(k=>[k,this.metaStrings.values[this.metaStrings.add(raw[k])]]));
       this.metas.push(Object.freeze(meta));this.latest.set(raw.uuid,metaId);
     }
     const id=this.count++;
     if(id>=0xffffffff)throw Error('History row capacity exceeded');
     const block=id>>>SHIFT,offset=(id&MASK)*6;
     if(!this.blocks[block]){if(block)this.seal(block-1);this.blocks[block]=new Uint32Array(CHUNK*6);}
     const arr=this.blocks[block];arr[offset]=metaId;
     for(let i=0;i<DYNAMIC.length;i++)arr[offset+i+1]=this.pools[i].add(raw[DYNAMIC[i]]);
     return id;
   }
   pack(raw){
     const start=this.count;
     for(const row of raw)this.add(row);
     return new IdRange(start,this.count-start);
   }
   bytes(){return this.blocks.reduce((n,b)=>n+(b.cols?b.cols.reduce((m,c)=>m+columnBytes(c),0):b.byteLength),0);}
 }
 class Snapshot {
   constructor(index,time){this.index=index;this.time=time;this.ids=index.snapshots.get(time);}
   get size(){return this.ids.length;}
   *values(){for(const id of this.ids)yield this.index.store.row(id);}
   *entries(){for(const id of this.ids)yield [this.index.store.meta(id).uuid,this.index.store.row(id)];}
   [Symbol.iterator](){return this.entries();}
   get(uuid){const id=this.index.lookup(this.time).get(uuid);return id===undefined?undefined:this.index.store.row(id);}
   has(uuid){return this.index.lookup(this.time).has(uuid);}
 }
 class Histories {
   constructor(index,positions,ids){this.index=index;this.positions=positions;this.ids=ids;}
   get size(){return this.positions.size;}
   first(id){const p=this.positions.get(id);return p?this.index.store.row(this.ids[p.start]):undefined;}
   has(id){return this.positions.has(id);}
   get(id){const p=this.positions.get(id);if(!p)return undefined;return Array.from(this.ids.subarray(p.start,p.end),n=>this.index.store.row(n));}
   *entries(){for(const [id,p] of this.positions)yield [id,Array.from(this.ids.subarray(p.start,p.end),n=>this.index.store.row(n))];}
   *values(){for(const [,h]of this.entries())yield h;}
   keys(){return this.positions.keys();}
   [Symbol.iterator](){return this.entries();}
 }
 function buildIndex(store,groups){
   // groups are re-iterable Uint32Arrays. Allocate exact per-snapshot arrays
   // directly, not one JS object/Map entry per observation.
   const counts=new Map();
   const timeOf=id=>store.pools[0].get(store.value(id,1));
   const validTimes=new Set(store.pools[0].values.filter(t=>t&&!Number.isNaN(Date.parse(t))));
   for(const g of groups)for(const id of g){
     const t=timeOf(id),uuid=store.meta(id).uuid;
     if(uuid&&validTimes.has(t))counts.set(t,(counts.get(t)||0)+1);
   }
   const times=[...counts.keys()].sort(),snapshots=new Map(),offsets=new Map();
   for(const t of times){snapshots.set(t,new Uint32Array(counts.get(t)));offsets.set(t,0);}
   for(const g of groups)for(const id of g){
     const t=timeOf(id),uuid=store.meta(id).uuid;
     if(!uuid||!snapshots.has(t))continue;
     const n=offsets.get(t);snapshots.get(t)[n]=id;offsets.set(t,n+1);
   }
   const positions=new Map();let total=0;
   for(const t of times){
     const src=snapshots.get(t),unique=new Map();
     // Same ordering and last-value-wins rule as the original Map index.
     for(const id of src)unique.set(store.meta(id).uuid,id);
     const ids=unique.size===src.length?src:Uint32Array.from(unique.values());
     snapshots.set(t,compactIds(ids));
     for(const id of ids){const uuid=store.meta(id).uuid;let p=positions.get(uuid);if(!p){p={count:0,start:0,end:0};positions.set(uuid,p);}p.count++;total++;}
   }
   let start=0;
   for(const p of positions.values()){p.start=start;p.end=start;start+=p.count;}
   const ids=new Uint32Array(total);
   for(const t of times)for(const id of snapshots.get(t)){const p=positions.get(store.meta(id).uuid);ids[p.end++]=id;}
   const cache=new Map(),index={times,snapshots,store,positions:new Map(times.map((t,i)=>[t,i])),total,packed:true};
   index.lookup=t=>{
     let v=cache.get(t);
     if(v){cache.delete(t);cache.set(t,v);return v;}
     v=new Map();for(const id of snapshots.get(t)||[])v.set(store.meta(id).uuid,id);
     cache.set(t,v);if(cache.size>3)cache.delete(cache.keys().next().value);return v;
   };
   index.byTime={get:t=>snapshots.has(t)?new Snapshot(index,t):undefined,has:t=>snapshots.has(t),size:times.length};
   index.histories=new Histories(index,positions,ids);
   index.createEvents=()=>new Events(index);
   index.bytes=()=>ids.byteLength+[...snapshots.values()].reduce((n,a)=>n+(a.byteLength||0),0);
   return index;
 }
 class EventBase {
   reduce(fn,initial){let n=0,v=initial,have=arguments.length>1;for(const e of this){if(!have){v=e;have=true;}else v=fn(v,e,n,this);n++;}if(!have)throw TypeError('Reduce of empty events');return v;}
   filter(fn){const out=[];let n=0;for(const e of this){if(fn(e,n++,this))out.push(e);}return out;}
   map(fn){const out=[];let n=0;for(const e of this)out.push(fn(e,n++,this));return out;}
   select(fn){return new SelectedEvents(this,fn);}
 }
 class Events extends EventBase {
   constructor(index){super();this.index=index;this.length=0;this.blocks=[];this.large=new Map();}
   push(e){
     if(e.row._store!==this.index.store||this.index.positions.get(e.end)!==this.index.positions.get(e.start)+1)throw Error('Invalid event row');
     const n=this.length++,b=n>>>SHIFT,o=n&MASK;
     if(!this.blocks[b]){if(b){const old=this.blocks[b-1];this.blocks[b-1]={packed:true,ids:sealColumn(old.ids),delta:sealColumn(old.delta),kind:old.kind};}this.blocks[b]={ids:new Uint32Array(CHUNK),delta:new Uint32Array(CHUNK),kind:new Uint8Array(CHUNK)};}
     const v=this.blocks[b];v.ids[o]=e.row._id;
     if(Number.isInteger(e.delta)&&e.delta>=0&&e.delta<0xffffffff)v.delta[o]=e.delta;
     else{v.delta[o]=0xffffffff;this.large.set(n,e.delta);}
     v.kind[o]=e.category==='paid'?1:e.category==='free'?2:3;
   }
   at(n){const v=this.blocks[n>>>SHIFT],o=n&MASK,row=this.index.store.row(v.packed?cell(v.ids,o):v.ids[o]),end=row.snapshot_at,pos=this.index.positions.get(end),delta=v.packed?cell(v.delta,o):v.delta[o];return {id:row.uuid,row,start:this.index.times[pos-1],end,delta:delta===0xffffffff?this.large.get(n):delta,category:v.kind[o]===1?'paid':v.kind[o]===2?'free':'unknown'};}
   *[Symbol.iterator](){for(let i=0;i<this.length;i++)yield this.at(i);}
   bytes(){return this.blocks.reduce((n,b)=>n+b.kind.byteLength+(b.packed?columnBytes(b.ids)+columnBytes(b.delta):b.ids.byteLength+b.delta.byteLength),0);}
 }
 class SelectedEvents extends EventBase {
   constructor(source,fn){super();this.source=source;this.bits=new Uint8Array(Math.ceil(source.length/8));this.length=0;let i=0;for(const e of source){if(fn(e,i,source)){this.bits[i>>>3]|=1<<(i&7);this.length++;}i++;}}
   *[Symbol.iterator](){if(this.source instanceof Events){for(let i=0;i<this.source.length;i++)if(this.bits[i>>>3]&(1<<(i&7)))yield this.source.at(i);return;}let i=0;for(const e of this.source){if(this.bits[i>>>3]&(1<<(i&7)))yield e;i++;}}
 }
 const api={Store,buildIndex,Row,Events,FIELDS};
 if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RealtLongHistory=api;
})(globalThis);
