'use strict';
// Presentation only: read the collector's files without altering them.
function parseCSV(text) {
  const result=[], pool=new Map();
  let headers=null, row=[], field='', quoted=false, known=false, line=0;
  const expected=["snapshot_at","agency","uuid","code","userUuid","contactName","contactEmail","contactPhone","is_central_only","agencyName","quarter","streetName","houseNumber","address","metroStationName","price","priceCurrency","pricePerM2","priceChangeDirection","priceChangeDate","areaTotal","rooms","storey","storeys","buildingYear","availableQuarter","paymentStatus","payment_label","customSorting","isObjectInRealtyDeal","has3dTour","hasVideo","createdAt","updatedAt","views","title","observed_at"];
  const intern=v=>{const old=pool.get(v);if(old!==undefined)return old;pool.set(v,v);return v;};
  const finish=()=>{
    if(!row.some(x=>x!=='')){row=[];return;}
    if(headers===null){headers=row;known=headers.length===expected.length&&headers.every((x,i)=>x===expected[i]);}
    else{
      line++;
      if(row.length!==headers.length)throw Error('Неверное число колонок CSV: строка '+(line+1));
      const v=row.map(intern);
      result.push(known?{snapshot_at:v[0],agency:v[1],uuid:v[2],code:v[3],userUuid:v[4],contactName:v[5],contactEmail:v[6],contactPhone:v[7],is_central_only:v[8],agencyName:v[9],quarter:v[10],streetName:v[11],houseNumber:v[12],address:v[13],metroStationName:v[14],price:v[15],priceCurrency:v[16],pricePerM2:v[17],priceChangeDirection:v[18],priceChangeDate:v[19],areaTotal:v[20],rooms:v[21],storey:v[22],storeys:v[23],buildingYear:v[24],availableQuarter:v[25],paymentStatus:v[26],payment_label:v[27],customSorting:v[28],isObjectInRealtyDeal:v[29],has3dTour:v[30],hasVideo:v[31],createdAt:v[32],updatedAt:v[33],views:v[34],title:v[35],observed_at:v[36]}:Object.fromEntries(headers.map((h,j)=>[h,v[j]])));
    }
    row=[];
  };
  text=text.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
    else if(c===','&&!quoted){row.push(field);field='';}
    else if((c==='\n'||c==='\r')&&!quoted){if(c==='\r'&&text[i+1]==='\n')i++;row.push(field);field='';finish();}
    else field+=c;
  }
  if(quoted)throw Error('Незавершённое поле CSV');
  if(field||row.length){row.push(field);if(headers!==null&&!row.some(x=>x!=='')){line++;if(row.length!==headers.length)throw Error('Неверное число колонок CSV: строка '+(line+1));const v=row.map(intern);result.push(known?{snapshot_at:v[0],agency:v[1],uuid:v[2],code:v[3],userUuid:v[4],contactName:v[5],contactEmail:v[6],contactPhone:v[7],is_central_only:v[8],agencyName:v[9],quarter:v[10],streetName:v[11],houseNumber:v[12],address:v[13],metroStationName:v[14],price:v[15],priceCurrency:v[16],pricePerM2:v[17],priceChangeDirection:v[18],priceChangeDate:v[19],areaTotal:v[20],rooms:v[21],storey:v[22],storeys:v[23],buildingYear:v[24],availableQuarter:v[25],paymentStatus:v[26],payment_label:v[27],customSorting:v[28],isObjectInRealtyDeal:v[29],has3dTour:v[30],hasVideo:v[31],createdAt:v[32],updatedAt:v[33],views:v[34],title:v[35],observed_at:v[36]}:Object.fromEntries(headers.map((h,j)=>[h,v[j]])));}else finish();}
  return result;
}
// Shared immutable listing metadata; each observation stores only varying fields.
// Source CSV and all 37 values remain exact. Explicit copies are used where
// presentation code needs a regular enumerable object.
const HISTORY_FIELDS=["snapshot_at","agency","uuid","code","userUuid","contactName","contactEmail","contactPhone","is_central_only","agencyName","quarter","streetName","houseNumber","address","metroStationName","price","priceCurrency","pricePerM2","priceChangeDirection","priceChangeDate","areaTotal","rooms","storey","storeys","buildingYear","availableQuarter","paymentStatus","payment_label","customSorting","isObjectInRealtyDeal","has3dTour","hasVideo","createdAt","updatedAt","views","title","observed_at"];
const HISTORY_DYNAMIC=["snapshot_at","views","observed_at","updatedAt","priceChangeDate"];
const HISTORY_STABLE=["agency","uuid","code","userUuid","contactName","contactEmail","contactPhone","is_central_only","agencyName","quarter","streetName","houseNumber","address","metroStationName","price","priceCurrency","pricePerM2","priceChangeDirection","areaTotal","rooms","storey","storeys","buildingYear","availableQuarter","paymentStatus","payment_label","customSorting","isObjectInRealtyDeal","has3dTour","hasVideo","createdAt","title"];
class HistoryRow {
  constructor(meta,source,pool){
    this._meta=meta;
    this.snapshot_at=pool(source.snapshot_at);
    this.views=pool(source.views);
    this.observed_at=source.observed_at;
    this.updatedAt=pool(source.updatedAt);
    this.priceChangeDate=pool(source.priceChangeDate);
  }
}
for(const key of HISTORY_STABLE)Object.defineProperty(HistoryRow.prototype,key,{get(){return this._meta[key];}});
function copyHistoryRow(row,overrides={}){
  if(typeof row.toHistoryObject==='function')return Object.assign(row.toHistoryObject(),overrides);
  return row instanceof HistoryRow?Object.assign(Object.fromEntries(HISTORY_FIELDS.map(k=>[k,row[k]])),overrides):{...row,...overrides};
}
function createHistoryStore(accept=()=>true){
  const metadata=new Map(),strings=new Map();
  const options={quarter:new Set(),rooms:new Set(),address:new Set()};
  const pool=v=>{
    if(typeof v!=='string')return v;
    const existing=strings.get(v);
    if(existing!==undefined)return existing;
    strings.set(v,v);return v;
  };
  function add(raw){
    options.quarter.add(raw.quarter||'(не определён)');
    if(raw.rooms)options.rooms.add(raw.rooms);
    if(raw.address)options.address.add(raw.address);
    if(!accept(raw))return null;
    // Do not lose fields in an unexpected historic schema.
    if(Object.keys(raw).length!==HISTORY_FIELDS.length||HISTORY_FIELDS.some(k=>!Object.hasOwn(raw,k)))return raw;
    let meta=metadata.get(raw.uuid);
    if(!meta||HISTORY_STABLE.some(k=>meta[k]!==raw[k])){
      meta=Object.freeze(Object.fromEntries(HISTORY_STABLE.map(k=>[k,pool(raw[k])])));
      metadata.set(meta.uuid,meta);
    }
    return new HistoryRow(meta,raw,pool);
  }
  return {add,options,pack:raw=>{const out=[];for(const row of raw){const item=add(row);if(item)out.push(item);}return out;}};
}
const number=x=>x===''||x==null||!Number.isFinite(Number(x))?null:Number(x);
const paid=r=>[2,3,4].includes(number(r.paymentStatus));
const free=r=>number(r.paymentStatus)===0;
const HOUR_FMT=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Minsk',hour:'2-digit',hourCycle:'h23'}),DAY_FMT=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Minsk',year:'numeric',month:'2-digit',day:'2-digit'}),DAY_CACHE=new Map();
const day=t=>{let v=DAY_CACHE.get(t);if(v===undefined){v=DAY_FMT.format(new Date(t));DAY_CACHE.set(t,v);}return v;};
function buildIndex(rows) {
  const byTime=new Map(),histories=new Map();
  for(const r of rows){if(!r.uuid||!r.snapshot_at||Number.isNaN(Date.parse(r.snapshot_at)))continue;if(!byTime.has(r.snapshot_at))byTime.set(r.snapshot_at,new Map());byTime.get(r.snapshot_at).set(r.uuid,r);}
  const times=[...byTime.keys()].sort();
  for(const t of times)for(const r of byTime.get(t).values()){if(!histories.has(r.uuid))histories.set(r.uuid,[]);histories.get(r.uuid).push(r);}
  return {times,byTime,histories};
}
function* iterateIntervals(index,from,to) {
  const highs=new Map();
  if(!index.times.length)return;
  for(const r of index.byTime.get(index.times[0]).values()){const v=number(r.views);if(v!==null)highs.set(r.uuid,v);}
  for(let i=1;i<index.times.length;i++){
    const a=index.times[i-1],b=index.times[i],inside=day(a)>=from&&day(b)<=to;
    const prev=index.byTime.get(a),cur=index.byTime.get(b);
    for(const [id,r] of cur){
      const vb=number(r.views),priorHigh=highs.get(id);
      if(vb!==null)highs.set(id,priorHigh===undefined?vb:Math.max(priorHigh,vb));
      const p=prev.get(id);if(!p||!inside)continue;
      const va=number(p.views);if(va===null||vb===null||vb<va)continue;
      // Previously observed visits must not be counted again after a counter reset.
      const delta=Math.max(0,vb-Math.max(va,priorHigh===undefined?va:priorHigh));
      const category=p.paymentStatus===r.paymentStatus&&paid(p)?'paid':free(p)&&free(r)?'free':'unknown';
      yield {id,row:r,start:a,end:b,delta,category};
    }
  }
}
function intervals(index,from,to){return Array.from(iterateIntervals(index,from,to));}
function statusStart(index,r){const h=index.histories.get(r.uuid)||[];let i=h.findIndex(x=>x.snapshot_at===r.snapshot_at);if(i<0)return {time:r.snapshot_at,open:true};const startIndex=i,pos=index.positions||new Map(index.times.map((t,n)=>[t,n]));while(i>0&&h[i-1].paymentStatus===r.paymentStatus&&pos.get(h[i].snapshot_at)===pos.get(h[i-1].snapshot_at)+1)i--;return {time:h[i].snapshot_at,open:i===0,startIndex};}
function weekday(t){return (new Date(day(t)+'T12:00:00Z').getUTCDay()+6)%7;}
function changesBetween(index,from,to,accept=()=>true){
 const result=[],fields={price:'Цена',priceCurrency:'Валюта',title:'Заголовок',paymentStatus:'Продвижение',areaTotal:'Площадь',rooms:'Комнатность',storey:'Этаж',storeys:'Этажность',address:'Адрес',createdAt:'Дата публикации'};
 for(let i=1;i<index.times.length;i++){const a=index.times[i-1],b=index.times[i];if(day(b)<from||day(b)>to)continue;const prev=index.byTime.get(a),cur=index.byTime.get(b);for(const [id,r]of cur){const p=prev.get(id);if(!p||!accept(r,b))continue;const changes=Object.entries(fields).filter(([k])=>p[k]!==''&&p[k]!=null&&r[k]!==''&&r[k]!=null&&p[k]!==r[k]).map(([key,name])=>({key,name,old:p[key],new:r[key]}));if(changes.length)result.push({id,row:r,start:a,end:b,changes});}}
 return result;
}
function periodData(index,from,to,accept=()=>true,bounds=null,trustedFrom=null,selectDate=()=>true){
 const inside=t=>selectDate(t)&&day(t)>=from&&day(t)<=to&&(!bounds||(Date.parse(t)>=bounds.start&&Date.parse(t)<=bounds.end));
 const available=index.times.filter(inside),end=available.at(-1),current=end?[...index.byTime.get(end).values()].filter(r=>accept(r,end)):[];
 const observed=new Map();for(const t of available)for(const [id,r] of index.byTime.get(t))if(accept(r,t))observed.set(id,r);
 const lastValues=new Map(),unstableIds=new Set();
 for(const t of available.filter(t=>!trustedFrom||t>=trustedFrom))for(const [id,r] of index.byTime.get(t)){const v=number(r.views),prev=lastValues.get(id);if(v!==null){if(prev!==undefined&&v<prev)unstableIds.add(id);lastValues.set(id,v);}}
 const events=index.createEvents?index.createEvents():[],excludedEvents=index.createEvents?index.createEvents():[],growth=new Map();let excludedLegacyEvents=0;
 for(const e of iterateIntervals(index,from,to)){
   if(!inside(e.start)||!inside(e.end)||!accept(e.row,e.end))continue;
   if(trustedFrom&&e.start<trustedFrom){excludedLegacyEvents++;continue;}
   if(unstableIds.has(e.id)){excludedEvents.push(e);continue;}
   events.push(e);growth.set(e.id,(growth.get(e.id)||0)+e.delta);
 }
 const newly=[...observed.values()].filter(r=>{const first=index.histories.first?index.histories.first(r.uuid):index.histories.get(r.uuid)[0];return first.snapshot_at!==index.times[0]&&inside(first.snapshot_at)&&accept(first,first.snapshot_at);});
 const currentIds=new Set(current.map(r=>r.uuid)),gone=new Map();
 for(let i=2;i<index.times.length;i++){const a=index.times[i-2],b=index.times[i-1],c=index.times[i];if(!inside(c))continue;for(const [id,r]of index.byTime.get(a))if(!index.byTime.get(b).has(id)&&!index.byTime.get(c).has(id)&&!currentIds.has(id)&&accept(r,c))gone.set(id,copyHistoryRow(r,{goneAt:c}));}
 for(const [id,r]of gone)if(!observed.has(id))observed.set(id,r);
 const changes=changesBetween(index,from,to,(r,t)=>inside(t)&&accept(r,t));
 return {from,to,end,selectDate,snapshotCount:available.length,current,observed:[...observed.values()],events,unstableIds,excludedEvents,excludedLegacyEvents,growth,newly,gone:[...gone.values()],changes};
}

const verifiedSpecialCampaigns={
'2d3ce4c0-dc17-11f1-944f-490f455d63c4':['4272673','кабинет Realt'],
'21abdd70-d6a7-11f1-a46c-87fe997ab043':['4268596','сообщение пользователя'],
'c03a4070-d68a-11f1-afbe-b9db0c310dee':['4268272','сообщение пользователя'],
'b61f1250-d2b1-11f1-ac48-d357b614dc5d':['4265953','сообщение пользователя'],
'2bb71970-cf71-11f1-b56d-fddc6cf67616':['4263821','сообщение пользователя']};
function promotionName(row,index){
 const fallback=({'0':'Бесплатно','2':'Выделение','3':'Поднятие (тип по публичному API не уточнён)','4':'Спецпредложение'})[String(row.paymentStatus)]||'Статус '+row.paymentStatus;
 const evidence=verifiedSpecialCampaigns[row.uuid];
 if(!evidence||String(row.code)!==evidence[0]||Number(row.paymentStatus)!==3||row.snapshot_at<'2026-11-10T08:37:15Z')return fallback;
 const hist=index.histories.get(row.uuid)||[];
 let i=hist.findIndex(x=>x.snapshot_at===row.snapshot_at);
 if(i<0)return fallback;
 const positions=new Map(index.times.map((t,j)=>[t,j]));
 while(i>0&&Number(hist[i-1].paymentStatus)===3&&positions.get(hist[i].snapshot_at)===positions.get(hist[i-1].snapshot_at)+1)i--;
 return hist[i].snapshot_at==='2026-11-10T08:37:15Z'?'Спецпредложение ('+evidence[1]+')':fallback;
}
function promotionActivations(index,from,to,accept=()=>true,bounds=null){
 const out=[];
 for(let i=1;i<index.times.length;i++){
 const beforeTime=index.times[i-1],afterTime=index.times[i];
 if(day(afterTime)<from||day(afterTime)>to||(bounds&&(Date.parse(afterTime)<bounds.start||Date.parse(afterTime)>bounds.end)))continue;
 const before=index.byTime.get(beforeTime),after=index.byTime.get(afterTime);
 for(const [id,row] of after){const previous=before.get(id);
 if(previous&&previous.userUuid===row.userUuid&&!paid(previous)&&paid(row)&&accept(row,afterTime))
 out.push({row,from:beforeTime,to:afterTime});}
 }
 return out.sort((a,b)=>b.to.localeCompare(a.to));
}

function promotionPeriods(index,from,to,accept=()=>true,bounds=null){
 const spans=[],positions=new Map(index.times.map((t,i)=>[t,i]));
 const inside=t=>day(t)>=from&&day(t)<=to&&(!bounds||(Date.parse(t)>=bounds.start&&Date.parse(t)<=bounds.end));
 for(const [id,history] of index.histories){
  let span=null;
  const finish=(next,reason)=>{if(!span)return;span.next=next;span.reason=reason;if(span.selected)spans.push(span);span=null;};
  for(const row of history){
   if(span){
    const adjacent=positions.get(row.snapshot_at)===positions.get(span.last)+1;
    if(!adjacent)finish(index.times[positions.get(span.last)+1],'missing');
    else if(row.paymentStatus!==span.status||row.userUuid!==span.row.userUuid)finish(row.snapshot_at,'changed');
   }
   if(!paid(row))continue;
   if(!span)span={id,row,start:row.snapshot_at,last:row.snapshot_at,status:row.paymentStatus,selected:false};
   span.last=row.snapshot_at;
   if(inside(row.snapshot_at)&&accept(row,row.snapshot_at)){span.row=row;span.selected=true;}
  }
  if(span){const next=index.times[positions.get(span.last)+1];finish(next||null,next?'missing':'latest');}
 }
 return spans.sort((a,b)=>b.start.localeCompare(a.start));
}
function paidGrowthAfter(events,activations){
 const groups=new Map(),totals=new Map();
 for(const a of activations){const x={sum:0,count:0,after:a.to};totals.set(a,x);if(!groups.has(a.row.uuid))groups.set(a.row.uuid,[]);groups.get(a.row.uuid).push(x);}
 if(!groups.size)return totals;
 for(const e of events){if(e.category!=='paid')continue;const list=groups.get(e.id);if(list)for(const x of list)if(e.start>=x.after){x.count++;x.sum+=e.delta;}}
 return totals;
}
function promotionSummary(index,m,accept=()=>true,bounds=null){
 const spans=promotionPeriods(index,m.from,m.to,accept,bounds),ads=new Map(),agents=new Map(),types=new Map(),adDays=new Set();
 const inside=t=>day(t)>=m.from&&day(t)<=m.to&&(!bounds||(Date.parse(t)>=bounds.start&&Date.parse(t)<=bounds.end));
 for(const t of index.times.filter(inside))for(const row of index.byTime.get(t).values()){
  if(!paid(row)||!accept(row,t))continue;
  const key=row.uuid+'|'+day(t),status=String(row.paymentStatus);
  adDays.add(key);
  if(!ads.has(row.uuid))ads.set(row.uuid,{row,days:new Set(),statuses:new Set(),first:t,last:t,views:0,measured:0});
  const ad=ads.get(row.uuid);ad.row=row;ad.days.add(day(t));ad.statuses.add(status);ad.last=t;
  if(!agents.has(row.userUuid))agents.set(row.userUuid,{row,ids:new Set(),days:new Set(),views:0,measured:0});
  const agent=agents.get(row.userUuid);agent.ids.add(row.uuid);agent.days.add(key);
  if(!types.has(status))types.set(status,new Map());
  const group=types.get(status);
  if(!group.has(row.userUuid))group.set(row.userUuid,{row,ids:new Set(),days:new Set(),views:0,measured:0});
  group.get(row.userUuid).ids.add(row.uuid);group.get(row.userUuid).days.add(key);
 }
 const matchPaid=e=>e.category==='paid'&&index.byTime.get(e.start)?.get(e.id)?.userUuid===e.row.userUuid&&ads.has(e.id);
 const events=m.events.select?m.events.select(matchPaid):m.events.filter(matchPaid);
 for(const e of events){for(const entry of [ads.get(e.id),agents.get(e.row.userUuid),types.get(String(e.row.paymentStatus))?.get(e.row.userUuid)])if(entry){entry.views+=e.delta;entry.measured++;}}
 const latest=index.times.at(-1),active=latest?[...index.byTime.get(latest).values()].filter(r=>paid(r)&&accept(r,latest,true)):[];
 return {spans,ads,agents,types,adDays,events,active};
}
function collectionFreshness(last,now=Date.now()){
 const grace=15*60*1000,d=new Date(now),midnight=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate());
 const slots=[];for(const base of [midnight-86400000,midnight]){
  for(let hour=5;hour<=20;hour++)for(const minute of [0,30])slots.push(base+(hour*60+minute)*60000);
  slots.push(base+21*3600000); // final 00:00 Minsk snapshot
 }
 const due=slots.filter(t=>t+grace<=now),expected=due.length?Math.max(...due):midnight-86400000+21*3600000;
 return {expected,stale:!Number.isFinite(Date.parse(last))||Date.parse(last)<expected};
}
function snapshotNeedsReload(state,loadedSnapshot) {
 if(!state||state.complete!==true||typeof state.snapshot_at!=='string')return false;
 const next=Date.parse(state.snapshot_at),last=Date.parse(loadedSnapshot||'');
 return Number.isFinite(next)&&(!Number.isFinite(last)||next>last);
}
if(typeof module!=='undefined')module.exports={parseCSV,createHistoryStore,copyHistoryRow,buildIndex,intervals,statusStart,day,weekday,changesBetween,periodData,promotionPeriods,promotionSummary,promotionActivations,paidGrowthAfter,promotionName,collectionFreshness,snapshotNeedsReload};
if(typeof document!=='undefined'){
const ROOT='https://raw.githubusercontent.com/antonina-katlinskaya/realt-collector/main/data/';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>x==null?'—':Number(x).toLocaleString('ru-RU');
const DATE_FMT=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Minsk',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const date=t=>DATE_FMT.format(new Date(t));
const price=r=>fmt(number(r.price))+' '+({'978':'€','840':'$','933':'BYN'}[r.priceCurrency]||esc(r.priceCurrency));
const label=r=>r.payment_label||({'0':'Бесплатно','2':'Выделение','3':'Поднятие','4':'Спецпредложение'}[r.paymentStatus]||'Статус '+r.paymentStatus);
const known={'i.s.barashenko':'Ирина Барашенко','e.v.boriskina':'Елена Борискина','v.n.khatkovskaya':'Вероника Хатковская','zh.a.vakulenchik':'Жанна Вакуленчик','t.a.leshukevich':'Татьяна Лешукевич'};
const knownById={'77ff7ab0-6e68-11ee-818e-0935d63487ea':'Ирина Барашенко','ff985560-a80d-11f0-bfef-45b6701187ce':'Елена Борискина','d6a0a26a-26a6-11ec-ae6c-dee111c4eff3':'Вероника Хатковская','25ad48c4-facc-4b01-a773-0bb74a2d4fbc':'Жанна Вакуленчик','a5680ed0-1934-11f1-a39a-edcdb45c550f':'Татьяна Лешукевич','cd9285f2-3506-4986-af06-7749b55924e7':'Елена Довгун',
  '0e864780-6dfd-11f0-931a-236519b12548':'Рената Добринец',
  '53504f40-a386-11ec-beec-b72528b8f1cb':'Анастасия Биянова',
  '531e68cd-7e87-11ec-ad48-dee111c4eff3':'Юлия Русина',
  '72d50308-480a-11ef-9475-36151b799575':'Бир Бай',
  '4e8505e0-c222-11ec-bd7c-83ed5d8015b5':'Дарья Иванова',
  '5f3a9050-b4b1-11f0-a915-7b17e0ec0a88':'Анна Зенкевич',
  '4ee9d2a0-1e11-11f1-b3a0-e766e2742c97':'Екатерина Матеюнас',
  '750be340-cf0a-11ee-a145-7b28109f3934':'Ольга Михальченко',
  '86c15360-43be-11f1-85ac-914dfc1e3c07':'Валерий Калина'
};
function agentName(r){const email=(r.contactEmail||'').split('@')[0];return knownById[r.userUuid]||known[email]||(r.contactName?.trim()||(r.agency==='tvoya_stolitsa'?'Твоя столица':r.agency==='bir_bay'?'Бир Бай':r.agencyName)||'Без имени');}
function employeeBadge(r){return '<span class="employee-name">'+esc(agentName(r))+'</span>';}
const isOwnAdvert=r=>r?.userUuid==='ff985560-a80d-11f0-bfef-45b6701187ce'||String(r?.contactEmail||'').trim().toLowerCase()==='e.v.boriskina@minsk.etagi.com';
const LONG_HISTORY=new URLSearchParams(location.search).get('longhistory')!=='0'&&!!globalThis.RealtLongHistory;
document.documentElement.dataset.historyStorage=LONG_HISTORY?'packed':'legacy';
const newHistoryStore=accept=>LONG_HISTORY?new globalThis.RealtLongHistory.Store(accept):createHistoryStore(accept);
let index,baseRows=[],historyStore=newHistoryStore(),seen=null,seenPromise=null,selectedTab='published',page=0,currentModel=null,loadSeq=0,developerIds=new Set();
const ARCHIVE_START='2026-10-05',archiveRows=new Map(),archiveMissing=new Set();let archiveRequestSeq=0,archiveBusy=null,archiveQueued=null;
function* storedHistory(){yield* baseRows;for(const d of [...archiveRows.keys()].sort())yield* archiveRows.get(d);}
function invalidateModel(){cachedModelIndex=null;cachedModelValue=null;cachedModelKey='';currentModel=null;promoSummary=null;adGroupPages=[0,0,0];}
function rebuildHistoryIndex(){invalidateModel();index=null;index=LONG_HISTORY?globalThis.RealtLongHistory.buildIndex(historyStore,[baseRows,...[...archiveRows.keys()].sort().map(d=>archiveRows.get(d))]):buildIndex(storedHistory());}
let preciseBounds=null,activeView='promotion',hiddenAgents=new Set(),chosenInterval=null,photos=new Map(),photoLoaded=false,photoDate=null;
const retainedSnapshots={"2026-11-06":["5d8f4c835793c61b37fd3142ccb9516ddd2640da","f8a4c279c6a7c950e240c5aea7fb14fb701bff0c","42aff4e321dd9a2b88fd20cdb31fc449aa86626c","9d35856ae3475e3a4889d634623d8f7aac766b44","4819156ca0a6a4e4439b44eaefc85a105307d353","d867e6f937bab651a8f56ea65dccd7ccea542684","15e862c2ee58440f79e27c8f739485e1739bf4ee"],"2026-11-07":["02a88a596243e58a726ddb8132a03697ac6aaeec","4f753467283d34f9a22745498c064756240d3dbb","4ebede65c02f0d12a04b81537fc45032a20e88f8","7dece2d4c6796105bdcd001643e7922b5b3be867","21159eb4d0355d5c7b476b3c8116c9c97b5acf09","40ab4a01806412f7ac41908951443a673248dc91","0d87bfdeb587f7dfd6ca7f3b81e0437ef54db7c7","f81017376946ed1392dc651ea9c33bc273a9ae74"]};
async function readRetainedDay(d){
 const rows=[];
 for(const ref of retainedSnapshots[d]){
   const response=await fetch(ROOT.replace('/main/', '/'+ref+'/')+'snapshots.csv');
   if(!response.ok)throw Error('Сохранённый снимок: HTTP '+response.status);
   rows.push(...parseCSV(await response.text()).filter(r=>day(r.snapshot_at)===d));
 }
 return rows;
}
async function restoreArchiveRange(fromOverride=null,toOverride=null){
 // Only one archive request may allocate decoded history at a time.
 // A new period supersedes pending work, rather than starting another decoder.
 const request={from:fromOverride||$('from').value,to:toOverride||$('to').value};
 archiveQueued=request;
 ++archiveRequestSeq;
 if(archiveBusy)return archiveBusy;
 archiveBusy=(async()=>{
   try{while(archiveQueued){const next=archiveQueued;archiveQueued=null;await restoreArchiveRangeOnce(next.from,next.to,archiveRequestSeq);}}
   finally{archiveBusy=null;}
 })();
 return archiveBusy;
}
async function restoreArchiveRangeOnce(fromOverride,toOverride,seq){
 if(!index)return;
 const from=fromOverride,to=toOverride,last=day(index.times.at(-1)),generation=loadSeq,store=historyStore;
 if(!from||!to||from>to)return;
 const dates=[];for(let t=Date.parse((from>ARCHIVE_START?from:ARCHIVE_START)+'T12:00:00Z'),end=Date.parse((to<last?to:last)+'T12:00:00Z');t<=end;t+=86400000){const d=new Date(t).toISOString().slice(0,10);if(!archiveRows.has(d)&&!archiveMissing.has(d))dates.push(d);}
 if(!dates.length){if(seq===archiveRequestSeq&&generation===loadSeq){rebuildHistoryIndex();render();}return;}
 invalidateModel();$('status').hidden=false;
 $('status').textContent='Загружаю сохранённую историю за '+dates.length+' дн. Без неё рейтинг за период неполный…';
 const failures=[];let next=0;
 async function worker(){while(next<dates.length&&seq===archiveRequestSeq&&generation===loadSeq){const d=dates[next++];try{
 const compact=await globalThis.RealtCompactHistory?.getDay(d);
 if(generation!==loadSeq||seq!==archiveRequestSeq)return;
 if(compact!==null&&compact!==undefined){archiveRows.set(d,store.pack(compact));continue;}
 const response=await fetch(ROOT+'snapshots/'+d+'.csv.gz',{cache:'no-cache'});
 if(generation!==loadSeq||seq!==archiveRequestSeq)return;
 if(response.status===404){if(retainedSnapshots[d]){const raw=await readRetainedDay(d);if(generation!==loadSeq||seq!==archiveRequestSeq)return;archiveRows.set(d,store.pack(raw));}else archiveMissing.add(d);continue;}if(!response.ok)throw Error('HTTP '+response.status);
 if(typeof DecompressionStream==='undefined')throw Error('Нужен браузер с поддержкой gzip');
 const content=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).text();
 if(generation!==loadSeq||seq!==archiveRequestSeq)return;
 archiveRows.set(d,store.pack(parseCSV(content)));
 }catch(e){failures.push(d+': '+e.message);}}}
 await worker();
 if(generation!==loadSeq||seq!==archiveRequestSeq)return;
 rebuildHistoryIndex();
 if(seq===archiveRequestSeq){populateUnified(new Map([...index.histories.values()].filter(a=>a.length).map(a=>[a.at(-1).userUuid,a.at(-1)])));render();if(failures.length)$('status').textContent='Часть архива не загрузилась: '+failures.join('; ');}
}
let autoCheckBusy=false,lastAutoCheckStarted=0,lastAutoCheckSucceeded=0,lastAutoCheckError='',loadedCoverage=null;
function updateFreshness(){
  const last=index?.times.at(-1);if(!last)return;
  const checked=lastAutoCheckError?' · автопроверка недоступна':lastAutoCheckSucceeded
   ?' · проверено '+new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Minsk',hour:'2-digit',minute:'2-digit'}).format(lastAutoCheckSucceeded):'';
  const state=collectionFreshness(last);
  const coverage=loadedCoverage?.stamp===last?' · Счётчики: '+fmt(loadedCoverage.measured)+' из '+fmt(loadedCoverage.total):'';
  $('freshness').textContent='Последний снимок: '+date(last)+coverage+checked;
  $('freshness').title=lastAutoCheckError||'Автоматическая проверка доступности новых снимков';
  const warning=$('freshnessWarning');warning.hidden=!state.stale&&!lastAutoCheckError&&!(loadedCoverage?.stamp===last&&loadedCoverage.measured<loadedCoverage.total);
  warning.textContent=(state.stale?'Данные не обновились по расписанию. Последний снимок: '+date(last)+'. Ожидался сбор от '+date(state.expected)+'. Показаны сохранённые данные. ':'')+(lastAutoCheckError?lastAutoCheckError+'. ':'')+(loadedCoverage?.stamp===last&&loadedCoverage.measured<loadedCoverage.total?'Не получено счётчиков: '+fmt(loadedCoverage.total-loadedCoverage.measured)+'. Неизвестные значения не считаются нулями.':'');
}
const checks=id=>new Set([...$(id).querySelectorAll('input:checked')].map(x=>x.value));
function matches(r,t=r.snapshot_at,ignorePromo=false){const multi=checks('multiAgents'),area=number(r.areaTotal),lo=number($('areaMin').value),hi=number($('areaMax').value);
return (!$('agent').value||r.userUuid===$('agent').value)&&(!multi.size||multi.has(r.userUuid))&&(!$('quarter').value||(r.quarter||'(не определён)')===$('quarter').value)&&(!$('company').value||r.agency===$('company').value)&&(!$('rooms').value||($('rooms').value==='4+'?Number(r.rooms)>=4:r.rooms===$('rooms').value))&&(!$('house').value||r.address===$('house').value)&&(lo===null||(area!==null&&area>=lo))&&(hi===null||(area!==null&&area<=hi))&&(!$('search').value||[r.title,r.address,r.code,agentName(r)].join(' ').toLowerCase().includes($('search').value.toLowerCase()))&&(ignorePromo||promoMatch(r));}
function createMatcher(opts={}){
 const multi=checks('multiAgents'),selectedDate=opts.ignoreSelectedDays?(()=>true):selectedDates();
 const agent=$('agent').value,quarter=$('quarter').value,company=$('company').value,rooms=$('rooms').value,house=$('house').value;
 const lo=number($('areaMin').value),hi=number($('areaMax').value),search=$('search').value.toLowerCase(),promo=opts.ignorePromoSelection?'':$('promo').value;
 return (r,t=r.snapshot_at,ignorePromo=false)=>{
  const area=number(r.areaTotal);
  if(employeeLink&&r.userUuid!==employeeLink||agent&&r.userUuid!==agent||multi.size&&!multi.has(r.userUuid))return false;
  if(!selectedDate(t))return false;
  if(quarter&&(r.quarter||'(не определён)')!==quarter||company&&r.agency!==company||rooms&&(rooms==='4+'?Number(r.rooms)<4:r.rooms!==rooms)||house&&r.address!==house)return false;
  if(lo!==null&&(area===null||area<lo)||hi!==null&&(area===null||area>hi))return false;
  if(search&&![r.title,r.address,r.code,agentName(r)].join(' ').toLowerCase().includes(search))return false;
  return ignorePromo||!promo||(promo==='paid'?paid(r):promo==='other'?![0,2,3,4].includes(number(r.paymentStatus)):r.paymentStatus===promo);
 };
}
function promoMatch(r){const p=$('promo').value;return !p||(p==='paid'?paid(r):p==='other'?![0,2,3,4].includes(number(r.paymentStatus)):r.paymentStatus===p);}
let cachedModelIndex=null,cachedModelKey='',cachedModelValue=null;
function comparePublication(a,b,sort){
 const dateA=Date.parse(a.createdAt),dateB=Date.parse(b.createdAt);
 const knownA=Number.isFinite(dateA),knownB=Number.isFinite(dateB);
 if(!knownA||!knownB)return Number(knownB)-Number(knownA);
 if(sort==='duration'){
  const age=(row,created)=>Math.max(0,(Date.parse(row.snapshot_at)||created)-created);
  return age(b,dateB)-age(a,dateA)||dateA-dateB;
 }
 return sort==='oldest'?dateA-dateB:dateB-dateA;
}
function listingStatus(r){
 const last=index?.times?.at(-1),prev=index?.times?.at(-2);
 if(last&&index.byTime.get(last)?.has(r.uuid))return 'active';
 if(last&&prev&&index.byTime.get(last)&&index.byTime.get(prev)&&!index.byTime.get(prev).has(r.uuid)&&(index.histories.get(r.uuid)||[]).some(x=>x.snapshot_at<prev))return 'removed';
 return 'unknown';
}
function compareListing(a,b,sort,m){
 const asc=$('sortDirection')?.dataset.asc==='1';
 if(sort==='duration'||sort==='oldest')return comparePublication(a,b,sort)*(asc?-1:1);
 const val=r=>sort==='growth'?(m.growth.get(r.uuid)??null):sort==='views'?number(r.views):sort==='price'?number(r.price):sort==='area'?number(r.areaTotal):sort==='raised'?null:(Number.isFinite(Date.parse(r.createdAt))?Date.parse(r.createdAt):null);
 const x=val(a),y=val(b);
 if(x===null||y===null)return Number(x===null)-Number(y===null);
 if(sort==='price'&&a.priceCurrency!==b.priceCurrency)return String(a.priceCurrency).localeCompare(String(b.priceCurrency));
 return (asc?x-y:y-x)||String(a.uuid).localeCompare(String(b.uuid));
}
function filteredAds(m){
 const status=$('adStatus')?.value||'all';
 return m.observed.filter(r=>status==='all'||listingStatus(r)===status).slice().sort((a,b)=>compareListing(a,b,$('sort').value,m));
}
function model(){
 const fields=['from','to','agent','promo','quarter','company','rooms','house','areaMin','areaMax','search','sort'];
 const key=JSON.stringify([fields.map(id=>$(id).value),[...checks('multiAgents')].sort(),selectedTab,preciseBounds,[...recentDays].sort()]);
 if(cachedModelIndex===index&&cachedModelKey===key&&cachedModelValue)return cachedModelValue;
 invalidateModel();
 const m=periodData(index,$('from').value,$('to').value,createMatcher(),preciseBounds,'2026-10-27T11:41:00Z',selectedDates());
 let listing=selectedTab==='published'?m.observed.filter(r=>r.createdAt&&day(r.createdAt)>=m.from&&day(r.createdAt)<=m.to&&m.selectDate(r.createdAt)):selectedTab==='paid'?m.current.filter(paid):selectedTab==='new'?m.newly:selectedTab==='gone'?m.gone:selectedTab==='period'?m.observed:m.current;
 listing=listing.slice().sort((a,b)=>compareListing(a,b,$('sort').value,m));
 cachedModelIndex=index;cachedModelKey=key;cachedModelValue={...m,listing};return cachedModelValue;
}
function svgBars(groups){
  if(!groups.length)return '<div class="empty">Нужны хотя бы два обхода внутри выбранного периода.<br>Общий счётчик уже доступен в таблице.</div>';
  const W=760,H=280,left=52,bottom=235,top=15,palette={paid:'#147b73',free:'#396cc1',unknown:'#b67b25'};
  const max=Math.max(1,...groups.map(g=>g.paid+g.free+g.unknown)),step=(W-left-14)/groups.length;
  let s=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Прирост просмотров между обходами">`;
  for(let i=0;i<=4;i++){const y=bottom-(bottom-top)*i/4;s+=`<line x1="${left}" y1="${y}" x2="${W}" y2="${y}" stroke="#e3eaf1"/><text x="${left-8}" y="${y+4}" text-anchor="end" font-size="11" fill="#62758a">${fmt(Math.round(max*i/4))}</text>`;}
  groups.forEach((g,i)=>{let y=bottom;const x=left+i*step+step*.2;for(const cat of ['free','paid','unknown']){const h=g[cat]/max*(bottom-top);y-=h;s+=`<rect x="${x}" y="${y}" width="${Math.max(2,step*.6)}" height="${h}" rx="2" fill="${palette[cat]}"><title>${esc(g.title)} · ${cat==='paid'?'при продвижении':cat==='free'?'без продвижения':'неясный статус'}: ${g[cat]}</title></rect>`;}
    if(groups.length<16||i%Math.ceil(groups.length/12)===0)s+=`<text x="${x+step*.3}" y="${bottom+20}" text-anchor="middle" font-size="10" fill="#62758a">${esc(g.label)}</text>`;
  });return s+'</svg>';
}
function render(){if(!index||archiveBusy&&archiveQueued)return;$('status').hidden=['promotion','competitors'].includes(activeView);updateEmployeeSummary();const m=model();currentModel=m;renderPeriodLeaders(m);$('backEmployees').hidden=!employeeLink;$('employeeAds').hidden=!employeeLink;$('employeeAdsTitle').hidden=!employeeLink;document.querySelector('[data-section="ads"]').classList.toggle('employee-ads-view',!!employeeLink);if(employeeLink){const employee=m.observed[0]||index.histories.values().next().value?.find(r=>r.userUuid===employeeLink);$('employeeAdsTitle').textContent=(employee?agentName(employee)+' · ':'')+m.from+' — '+m.to;}
  if(m.from>m.to){$('status').textContent='Дата начала должна быть раньше даты окончания.';return;}
  const comparable=m.events.length>0,delta=m.events.reduce((s,e)=>s+e.delta,0),advertised=m.current.filter(paid).length;
  const activations=m.changes.filter(c=>c.changes.some(x=>x.key==='paymentStatus'&&![2,3,4].includes(number(x.old))&&[2,3,4].includes(number(x.new)))).length;
  const bumps=m.changes.filter(c=>c.changes.some(x=>x.key==='paymentStatus'&&number(x.new)===3&&number(x.old)!==3)).length;
  $('cards').innerHTML=[['Прирост просмотров',comparable?delta:null,'за сопоставимые интервалы'],['Объявлений сейчас',m.current.length,'на последнем снимке выбранного периода'],['В продвижении',advertised,'по последнему снимку периода'],['Новых замечено',m.newly.length,'с момента первого наблюдения'],['Включений продвижения',activations,'наблюдаемые смены статуса'],['Включений поднятия',bumps,'наблюдаемые переходы на статус'],['Открытия номера','—','Realt не предоставляет эти данные']].map(([title,value,note])=>`<div class="card"><strong>${value===null?'—':(typeof value==='number'?fmt(value):value)}</strong><div class="kpi-label">${title}</div><span>${note}</span></div>`).join('');
  $('status').textContent=m.end?'Состояние объявлений на '+date(m.end)+' · '+m.snapshotCount+' снимков в выбранных днях · доступная история с '+date(index.times[0]):'Нет снимков за выбранные дни · доступная история с '+date(index.times[0]);
  const countTimes=m.snapshotCount;
  $('coverage').textContent=countTimes<2?'Пока в выбранном периоде меньше двух снимков. Прирост, длительность продвижения и время активности начнут уточняться с новыми обходами.':`${countTimes} снимков в выбранном периоде. Прирост за полностью покрытые интервалы: ${fmt(delta)}. При продвижении: ${fmt(totalEvents(m.events,'paid'))}; без продвижения: ${fmt(totalEvents(m.events,'free'))}; при смене / неизвестном статусе: ${fmt(totalEvents(m.events,'unknown'))}.`;
  if(m.excludedLegacyEvents){$('coverage').textContent+=` До исправления привязки просмотров к UUID исключено ${fmt(m.excludedLegacyEvents)} исторических интервалов. Для рейтингов нужны два новых достоверных обхода после 27.10.2026, 14:41 Минск.`;}
  if(m.unstableIds.size){const excludedTotal=m.excludedEvents.reduce((sum,e)=>sum+e.delta,0);$('coverage').textContent+=` ⚠ У ${fmt(m.unstableIds.size)} объявлений счётчик просмотров снижался между обходами; их положительные скачки (+${fmt(excludedTotal)}) исключены из рейтингов и итогового прироста. Исходные значения сохранены в истории.`;}
  const currentTotal=m.current.reduce((sum,r)=>sum+(number(r.views)||0),0);
  if(delta>currentTotal*2&&currentTotal>0){$('coverage').textContent+=' ⚠ Это сумма наблюдаемых приращений по историческим объявлениям, а не число уникальных покупателей. В архиве обнаружены аномально большие скачки счётчиков: источник и причина пока не подтверждены; нельзя трактовать их как доказанную эффективность рекламы.';}
  const groups=new Map();if(activeView==='overview')for(const e of m.events){const k=e.end;if(!groups.has(k))groups.set(k,{paid:0,free:0,unknown:0,title:date(e.start)+' → '+date(e.end),label:date(e.end).slice(0,5)+' '+date(e.end).slice(-5)});groups.get(k)[e.category]+=e.delta;}
  if(activeView==='overview'){$('traffic').innerHTML=svgBars([...groups.values()]);renderRanking(m);}
  if(activeView==='ads')renderTable(m);
  if(activeView!=='ads')renderUnified(m);
}
function renderRanking(m){const agents=new Map();for(const r of m.current){const id=r.userUuid;if(!agents.has(id))agents.set(id,{id,name:agentName(r),phone:r.contactPhone,count:0,paid:0,views:0,growth:0});const a=agents.get(id);a.count++;a.paid+=paid(r)?1:0;a.views+=number(r.views)||0;}
  for(const e of m.events){if(agents.has(e.row.userUuid))agents.get(e.row.userUuid).growth+=e.delta;}
  const key=$('rank').value;if(key==='growth'&&!m.events.length){$('ranking').innerHTML='<div class="empty">Для сравнения прироста нужны два снимка.</div>';return;}
  const list=[...agents.values()].sort((a,b)=>b[key]-a[key]).slice(0,10),max=Math.max(1,...list.map(a=>a[key]));
  $('ranking').innerHTML=list.map(a=>`<div class="barrow"><button data-agent="${esc(a.id)}" title="${esc(a.phone)}"><span class="employee-name">${esc(a.name)}</span></button><div class="bartrack"><div class="bar" style="width:${a[key]/max*100}%"></div></div><b>${fmt(a[key])}</b></div>`).join('')||'<div class="empty">Нет объявлений по выбранным фильтрам</div>';
}
let photoDates={};
document.addEventListener('error',event=>{
 const img=event.target;
 if(!img.matches?.('img[data-photo-id]'))return;
 const next=Number(img.dataset.photoIndex||0)+1;
 const fallback=photos.get(img.dataset.photoId)?.[next];
 if(fallback){img.dataset.photoIndex=String(next);img.src=fallback;}
 else{const placeholder=document.createElement('div');placeholder.className='noimg photo-retry';placeholder.innerHTML='<span>Фото недоступно</span><button type="button" data-photo-retry="'+esc(img.dataset.photoId)+'">Повторить загрузку</button>';img.replaceWith(placeholder);}
},true);
function kufarStyleCard(r,primary,subline,secondary){
 const latestSnapshot=index?.times?.at(-1);
 const absentInLatest=!!(latestSnapshot && index?.byTime?.get(latestSnapshot) && !index.byTime.get(latestSnapshot).has(r.uuid));
 const previousSnapshot=index?.times?.at(-2);
 const confirmedAbsent=absentInLatest&&previousSnapshot&&
   !index.byTime.get(previousSnapshot).has(r.uuid)&&
   (index.histories.get(r.uuid)||[]).some(x=>x.snapshot_at<previousSnapshot);
 const removalMark=confirmedAbsent?' <span class="card-removed-label">Нет в двух последних снимках</span>':
   absentInLatest?' <span class="card-removed-label">Нет в последнем снимке — проверяется</span>':'';
 const removalClass=(confirmedAbsent?' acard-removed':'')+(isOwnAdvert(r)?' acard-own':'');
 const ownTag=isOwnAdvert(r)?'<span class="own-tag">СВОЁ</span>':'';
 const p=photos.get(r.uuid)||[],image=p.length?`<img loading="lazy" decoding="async" referrerpolicy="no-referrer" data-photo-id="${esc(r.uuid)}" data-photo-index="0" src="${esc(p[0])}" alt="Фото объявления ${esc(r.code)}">`:'<div class="noimg">Нет фотографии</div>';
 return `<article class="acard${removalClass}" data-detail="${esc(r.uuid)}" role="button" tabindex="0">${image}<div class="ab">
  <div class="at">${ownTag}${esc(r.title||r.address||'Объявление')}${removalMark}</div>
  <div class="am">${esc(r.address||'Адрес не указан')}</div>
  <div class="aw"><span class="card-agent-name">${esc(agentName(r))}</span> · ${esc(r.rooms||'?')}K · ${esc(r.areaTotal||'?')} м² · ${price(r)}</div>
  <div class="ad8">${secondary||''}${p.length&&photoDates[r.uuid]&&photoDates[r.uuid]!==photoDate?' · Фото из снимка '+date(photoDates[r.uuid]):''}</div>
  <div class="amet"><span><b>${primary}</b></span><span>${subline||''}</span></div>
 </div></article>`;
}
let adGroupPages=[0,0,0];
const AD_GROUP_PAGE_SIZE=60;
function renderTable(m){
 if(!m)return;
 if(activeView==='ads'){
   const groups=[[],[],[]];
   const observed=filteredAds(m);
   $('employeeAds').hidden=false;
   $('adCards').hidden=true;
   for(const r of observed){
     if(!r.createdAt||!Number.isFinite(Date.parse(r.createdAt))){groups[2].push(r);continue;}
     const published=day(r.createdAt);
     if(published<m.from)groups[1].push(r);
     else if(published<=m.to&&m.selectDate(r.createdAt))groups[0].push(r);
   }
   $('publishedCount').textContent=' · '+fmt(groups.reduce((n,g)=>n+g.length,0));
   const headings=['Объявления, размещённые в выбранном периоде','Объявления, размещённые до выбранного периода','Объявления без даты публикации'];
   $('employeeAds').innerHTML=groups.map((group,i)=>{
     if(i===2&&!group.length)return '';
     const count=group.length,total=Math.max(1,Math.ceil(count/AD_GROUP_PAGE_SIZE));
     const p=adGroupPages[i]=Math.min(adGroupPages[i]||0,total-1),start=p*AD_GROUP_PAGE_SIZE;
     const nav=total>1?'<div class="notice" style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:8px 0"><button type="button" data-ad-group-page="'+i+':'+(p-1)+'" '+(p===0?'disabled':'')+'>← Назад</button><span>Показаны '+fmt(start+1)+'–'+fmt(Math.min(start+AD_GROUP_PAGE_SIZE,count))+' из '+fmt(count)+' · стр. '+(p+1)+'/'+total+'</span><button type="button" data-ad-group-page="'+i+':'+(p+1)+'" '+(p+1===total?'disabled':'')+'>Далее →</button></div>':'';
     return `<section data-ad-group="${i}"><h3>${headings[i]} · ${fmt(count)}</h3>${nav}<div class="cgrid">${group.slice(start,start+AD_GROUP_PAGE_SIZE).map(r=>kufarStyleCard(r,m.growth.has(r.uuid)?fmt(m.growth.get(r.uuid))+' просм. за период':'Нет данных за период','',i===2?'Дата размещения неизвестна':'Размещено '+date(r.createdAt))).join('')||empty('Нет объявлений в этом блоке')}</div>${nav}</section>`;
   }).join('');
   return;
 }
 const size=40;page=Math.min(page,Math.max(0,Math.ceil(m.listing.length/size)-1));const part=m.listing.slice(page*size,(page+1)*size);
  $('listings').innerHTML=part.map(r=>{const st=statusStart(index,r),dv=m.growth.get(r.uuid);return `<tr><td>${employeeBadge(r)}<br><small>${esc(r.contactPhone)}</small></td><td class="title">${photos.has(r.uuid)?`<img loading="lazy" class="listing-thumb" src="${esc(photos.get(r.uuid)[0])}" alt="Фото объявления ${esc(r.code)}">`:''}<a href="https://realt.by/sale-flats/object/${encodeURIComponent(r.code)}/" target="_blank" rel="noopener">${esc(r.address||r.title)} ↗</a><br><small>${esc(r.code)} · ${esc(r.areaTotal)} м² · ${esc(r.storey)}/${esc(r.storeys)} эт. · ${esc(r.quarter||'дом не распознан')}</small>${r.goneAt?'<br><small>Отсутствует с '+date(r.goneAt)+'</small>':''}</td><td>${price(r)}</td><td><span class="badge ${paid(r)?'promo':''}">${esc(label(r))}</span></td><td>${date(st.time)}<br><small>${st.open?'Начало неизвестно':'Смена замечена между обходами'}</small></td><td>${fmt(number(r.views))}</td><td>${fmt(dv)}</td><td><button data-detail="${esc(r.uuid)}">История</button></td></tr>`;}).join('')||'<tr><td colspan="8" class="empty">Нет объявлений по выбранным фильтрам</td></tr>';
  $('adCards').innerHTML=part.map(r=>{
   const seen=r.createdAt?'Размещено '+date(r.createdAt):'Дата размещения неизвестна';
   return kufarStyleCard(r,fmt(number(r.views))+' просм.','',seen+' · '+esc(label(r)));
  }).join('')||empty('Объявления по выбранным фильтрам отсутствуют.');
  if($('publishedCount'))$('publishedCount').textContent='· '+fmt(m.listing.length);
  $('rowcount').textContent=`${m.listing.length? page*size+1:0}–${Math.min((page+1)*size,m.listing.length)} из ${fmt(m.listing.length)}`;$('prev').disabled=page===0;$('next').disabled=(page+1)*size>=m.listing.length;
}
async function load(){const seq=++loadSeq;++archiveRequestSeq;archiveQueued=null;$('refresh').disabled=true;if(archiveBusy)await archiveBusy.catch(()=>{});if(seq!==loadSeq)return;$('status').textContent='Загружаем снимки…';try{
const stamp=Date.now();
const [manifestResponse,response]=await Promise.all([
 fetch(ROOT+'developer_manifest.json?refresh='+stamp,{cache:'no-store',signal:AbortSignal.timeout(45000)}),
 fetch(ROOT+'snapshots.csv?refresh='+stamp,{cache:'no-store',signal:AbortSignal.timeout(90000)})]);
if(!manifestResponse.ok)throw Error('Нет проверенного списка объявлений от застройщика: HTTP '+manifestResponse.status);
if(!response.ok)throw Error('HTTP '+response.status);
const [developerManifest,text]=await Promise.all([manifestResponse.json(),response.text()]);
if(seq!==loadSeq)return;
if(![1,2].includes(developerManifest.rule_version)||!Array.isArray(developerManifest.ids))throw Error('Неизвестная версия отбора новостроек');
const rawBase=parseCSV(text);
let newest='',total=0,measured=0;
for(const r of rawBase){if(r.snapshot_at>newest){newest=r.snapshot_at;total=measured=0;}if(r.snapshot_at===newest){total++;if(number(r.views)!==null&&number(r.views)>=0)measured++;}}
if(!newest||!Number.isFinite(Date.parse(newest))||Date.parse(newest)!==Date.parse(developerManifest.snapshot_at)||Date.parse(newest)<Date.parse(index?.times.at(-1)||''))throw Error('Несогласованный или устаревший снимок; прежние данные сохранены');
loadedCoverage={stamp:newest,total,measured};
archiveRows.clear();archiveMissing.clear();baseRows=[];invalidateModel();index=null;developerIds=new Set(developerManifest.ids);historyStore=newHistoryStore(r=>developerIds.has(r.uuid));globalThis.RealtCompactHistory?.reset();
// Exact evidence-backed recovery: 4265953 is the new-build campaign of
// 10 Nov (building year 2027) omitted by the conservative title-only detector.
// This exception does not change the collector, archive, or broad resale filter.
if(rawBase.some(r=>r.uuid==='b61f1250-d2b1-11f1-ac48-d357b614dc5d'&&r.code==='4265953'&&r.agency==='etazhi'&&Number(r.buildingYear)===2027))
  developerIds.add('b61f1250-d2b1-11f1-ac48-d357b614dc5d');
baseRows=historyStore.pack(rawBase);rawBase.length=0;rebuildHistoryIndex();if(!index.times.length)throw Error('Снимки пока отсутствуют');const last=index.times.at(-1);updateFreshness();
  const agents=new Map();for(const t of index.times)for(const r of index.byTime.get(t).values())agents.set(r.userUuid,r);
  const prevAgent=$('agent').value,prevQuarter=$('quarter').value;
  $('agent').innerHTML='<option value="">Все агенты</option>'+[...agents.values()].sort((a,b)=>agentName(a).localeCompare(agentName(b),'ru')).map(r=>`<option value="${esc(r.userUuid)}">${esc(agentName(r))} · ${esc(r.contactPhone||r.userUuid.slice(0,8))}</option>`).join('');$('agent').value=prevAgent;
  $('quarter').innerHTML='<option value="">Все</option>'+[...historyStore.options.quarter].sort().map(q=>`<option>${esc(q)}</option>`).join('');$('quarter').value=prevQuarter;
  if(!$('from').value)$('from').value=day(index.times[0]);if(!$('to').value)$('to').value=day(last);applyQuickPeriod();seen=null;seenPromise=null;populateUnified(agents);await restoreArchiveRange();if(photoDate&&photoDate!==last)photoLoaded=false;render();if(['ads','works','leaders','demand'].includes(activeView)&&!photoLoaded)loadPhotos();
}catch(e){$('status').hidden=false;$('status').textContent='Не удалось загрузить данные: '+e.message+'. Автоматическая повторная попытка через минуту.';}finally{$('refresh').disabled=false;}}
function detailChart(h){if(!h.length)return '';const vals=h.filter(r=>number(r.views)!==null);if(!vals.length)return '<div class="empty">Счётчики не получены</div>';const W=740,H=210,min=0,max=Math.max(1,...vals.map(r=>Number(r.views)));const x=i=>48+(W-75)*i/Math.max(1,vals.length-1),y=v=>170-v/max*140;let s=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Общий счётчик просмотров объявления"><line x1="48" y1="170" x2="${W-15}" y2="170" stroke="#dce4ed"/><text x="40" y="30" text-anchor="end" font-size="11">${fmt(max)}</text><polyline points="${vals.map((r,i)=>x(i)+','+y(Number(r.views))).join(' ')}" fill="none" stroke="#396cc1" stroke-width="3"/>`;
  vals.forEach((r,i)=>{s+=`<circle cx="${x(i)}" cy="${y(Number(r.views))}" r="5" fill="${paid(r)?'#147b73':'#396cc1'}"><title>${date(r.snapshot_at)} · ${r.views} просмотров · ${esc(label(r))}</title></circle>`;if(vals.length<12||i%Math.ceil(vals.length/10)===0)s+=`<text x="${x(i)}" y="195" text-anchor="middle" font-size="10">${date(r.snapshot_at).slice(0,5)}</text>`;});return s+'</svg>';}
let lastFocused=null,detailSeq=0;
async function showDetail(id){if(!index||!currentModel)return;const token=++detailSeq,h=index.histories.get(id)||[],r=h.filter(x=>day(x.snapshot_at)<=currentModel.to).at(-1);if(!r)return;const st=statusStart(index,r),duration=(Date.parse(r.snapshot_at)-Date.parse(st.time))/3600000;
  lastFocused=document.activeElement;$('drawer').hidden=false;$('close').focus();
  $('detail').innerHTML=`<div class="eyebrow">ОБЪЯВЛЕНИЕ ${esc(r.code)}</div><h2 id="detailtitle">${esc(r.title)}</h2><p>${employeeBadge(r)} · ${esc(r.address)} · ${esc(r.areaTotal)} м²</p><a href="https://realt.by/sale-flats/object/${encodeURIComponent(r.code)}/" target="_blank" rel="noopener">Открыть объявление на Realt ↗</a><div class="detailgrid"><div class="card">Цена<strong>${price(r)}</strong></div><div class="card">Продвижение<strong>${esc(promotionName(r,index))}</strong></div><div class="card">Общий счётчик<strong>${fmt(number(r.views))}</strong></div></div><div class="notice">Текущий статус наблюдается с ${date(st.time)}. ${st.open?'Дата его начала до первого наблюдения неизвестна.':'Переход замечен между двумя обходами.'} Покрытый наблюдениями промежуток: ${fmt(Math.round(duration*10)/10)} ч. Непрерывность между обходами не гарантирована.</div><section class="panel"><h3>История общего счётчика</h3>${detailChart(h.filter(x=>day(x.snapshot_at)<=currentModel.to))}</section><section class="panel"><h3>Наблюдения по объявлению</h3><div class="tablewrap"><table><thead><tr><th>Начало сбора</th><th>Продвижение</th><th>Цена</th><th>Просмотры</th><th>Прирост</th></tr></thead><tbody>${h.filter(x=>day(x.snapshot_at)<=currentModel.to).map((x,i)=>{const p=h[i-1],a=number(x.views),b=p?number(p.views):null;return `<tr><td>${date(x.snapshot_at)}</td><td>${esc(label(x))}</td><td>${price(x)}</td><td>${fmt(a)}</td><td>${p&&a!==null&&b!==null&&a>=b?fmt(a-b):'—'}</td></tr>`;}).join('')}</tbody></table></div></section><section class="panel"><h3>Исходные исторические значения API</h3><p class="muted">Опорная дата запроса и возвращённое значение. Это не точное время визита клиента и не подтверждённая разбивка по дням.</p><div id="historyraw">Загружаем…</div></section>`;
  detailExtras(id);
  try{if(!seenPromise)seenPromise=fetch(ROOT+'listings_seen.json?refresh='+Date.now(),{cache:'no-store'}).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.json();});seen=await seenPromise;if(token!==detailSeq||$('drawer').hidden)return;const hist=seen[id]?.history_views||{};$('historyraw').innerHTML=Object.keys(hist).length?'<table><thead><tr><th>Опорная дата</th><th>Значение API</th></tr></thead><tbody>'+Object.entries(hist).sort().map(([d,v])=>`<tr><td>${esc(d)}</td><td>${fmt(v)}</td></tr>`).join('')+'</tbody></table>':'Исторические значения отсутствуют';}catch(e){seenPromise=null;if(token===detailSeq)$('historyraw').textContent='История пока недоступна: '+e.message;}
}
function closeDetail(){$('drawer').hidden=true;detailSeq++;lastFocused?.focus();}
for(const id of ['from','to','agent','promo','quarter','sort','rank','rooms','company','house','areaMin','areaMax'])$(id).addEventListener('change',()=>{if(id==='from'||id==='to'){recentDays.clear();linkedDays.clear();quickPeriod='custom';applyQuickPeriod();}if(id==='agent')for(const x of $('multiAgents').querySelectorAll('input'))x.checked=false;page=0;if(id==='from'||id==='to')restoreArchiveRange();else render();});let searchRenderTimer=null;
$('adStatus')?.addEventListener('change',()=>{page=0;render();});
$('sortDirection')?.addEventListener('click',()=>{const b=$('sortDirection');b.dataset.asc=b.dataset.asc==='1'?'0':'1';b.textContent=b.dataset.asc==='1'?'↑ меньше':'↓ больше';cachedModelKey='';page=0;render();});
$('search').addEventListener('input',()=>{page=0;clearTimeout(searchRenderTimer);searchRenderTimer=setTimeout(()=>render(),180);});
const recentOffsets={'1':0,yesterday:1,dayBefore:2};
let recentDays=new Set(),quickPeriod='1';
const linkedParams=new URLSearchParams(location.search);
let employeeLink=linkedParams.get('employee');
let linkedDays=new Set();
function employeeAdsUrl(id,m){
 const params=new URLSearchParams({employee:id,from:m.from,to:m.to});
 for(const key of recentDays)params.append('date',shiftedDay(recentOffsets[key]));
 return location.pathname+'?'+params;
}
function shiftedDay(offset){return new Date(Date.parse(day(new Date())+'T12:00:00Z')-offset*86400000).toISOString().slice(0,10);}
function applyQuickPeriod(){
 const buttons=[...$('quick').querySelectorAll('[data-days]')];
 const active=buttons.filter(b=>recentDays.size?recentDays.has(b.dataset.days):b.dataset.days===quickPeriod);
 for(const b of buttons){b.classList.toggle('active',active.includes(b));b.setAttribute('aria-pressed',String(active.includes(b)));}
 $('filtersSummaryPeriod').textContent=active.map(b=>b.textContent.trim()).join(' + ');
 $('customDates').hidden=quickPeriod!=='custom'||recentDays.size>0;
 preciseBounds=null;
 if(recentDays.size){
   const offsets=[...recentDays].map(key=>recentOffsets[key]);
   $('from').value=shiftedDay(Math.max(...offsets));$('to').value=shiftedDay(Math.min(...offsets));
 }else if(quickPeriod==='all'){
   $('from').value=ARCHIVE_START;$('to').value=shiftedDay(0);
 }else if(quickPeriod!=='custom'){
   $('from').value=shiftedDay(Number(quickPeriod)-1);$('to').value=shiftedDay(0);
 }
}
function selectedDates(){
 const dates=linkedDays.size?linkedDays:new Set([...recentDays].map(key=>shiftedDay(recentOffsets[key])));
 return t=>!dates.size||dates.has(day(t));
}
$('quick').addEventListener('click',e=>{
 const b=e.target.closest('[data-days]');if(!b||!index)return;
 const key=b.dataset.days;
 linkedDays.clear();
 if(Object.hasOwn(recentOffsets,key)){
   recentDays=new Set([key]);
 }else{recentDays.clear();quickPeriod=key;}
 applyQuickPeriod();page=0;restoreArchiveRange();
});
$('tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(!b)return;selectedTab=b.dataset.tab;for(const x of $('tabs').querySelectorAll('button'))x.classList.toggle('active',x===b);page=0;render();});
$('ranking').addEventListener('click',e=>{const b=e.target.closest('[data-agent]');if(b){$('agent').value=b.dataset.agent;for(const x of $('multiAgents').querySelectorAll('input'))x.checked=false;page=0;render();}});
$('listings').addEventListener('click',e=>{const b=e.target.closest('[data-detail]');if(b)showDetail(b.dataset.detail);});$('close').onclick=closeDetail;$('drawer').onclick=e=>{if(e.target===$('drawer'))closeDetail();};document.addEventListener('keydown',e=>{if(e.key==='Escape')closeDetail();if(e.key==='Tab'&&!$('drawer').hidden){const els=[...$('drawer').querySelectorAll('button,a[href],input,select,summary')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}}});
$('prev').onclick=()=>{page--;render();};$('next').onclick=()=>{page++;render();};$('refresh').onclick=load;
$('export').onclick=()=>{if(!currentModel)return;const keys=['agent','code','address','price','currency','promotion','views','views_delta','url'];const quote=x=>'"'+String(x??'').replace(/"/g,'""')+'"';const csv='\uFEFF'+[keys,...currentModel.listing.map(r=>[agentName(r),r.code,r.address,r.price,r.priceCurrency,label(r),r.views,currentModel.growth.get(r.uuid)??'', 'https://realt.by/sale-flats/object/'+r.code+'/'])].map(r=>r.map(quote).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='realt-'+currentModel.from+'_'+currentModel.to+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);};
const urlFor=r=>'https://realt.by/sale-flats/object/'+encodeURIComponent(r.code)+'/';
const adLink=r=>`<a href="${urlFor(r)}" target="_blank" rel="noopener">${esc(r.address||r.title)} ↗</a><br><small>№ ${esc(r.code)} · ${esc(r.areaTotal)} м² · ${esc(r.rooms)} комн.</small>`;
const detailButton=r=>`<button data-detail="${esc(r.uuid)}">История</button>`;
const totalEvents=(events,category=null)=>events.reduce((s,e)=>s+(!category||e.category===category?e.delta:0),0);
const categoryName={paid:'При продвижении',free:'Бесплатно на обоих обходах',unknown:'Смена / неизвестный статус'};
const empty=message=>`<div class="empty">${message}</div>`;
function makeTable(headers,body){return '<div class="tablewrap"><table><thead><tr>'+headers.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+ (body.length?body.join(''):`<tr><td colspan="${headers.length}" class="empty">Нет подходящих наблюдений</td></tr>` )+'</tbody></table></div>';}
function populateUnified(agents){
 const selected=checks('multiAgents');$('multiAgents').innerHTML=[...agents.values()].sort((a,b)=>agentName(a).localeCompare(agentName(b),'ru')).map(r=>`<label><input type="checkbox" value="${esc(r.userUuid)}" ${selected.has(r.userUuid)?'checked':''}><span>${esc(agentName(r))}</span></label>`).join('');
 for(const [id,key]of [['rooms','rooms'],['house','address']]){const old=$(id).value;$(id).innerHTML='<option value="">Все</option>'+[...historyStore.options[key]].sort((a,b)=>a.localeCompare(b,'ru',{numeric:true})).map(v=>`<option value="${esc(v)}">${esc(v)}</option>`).join('');$(id).value=old;}
 if(!$('rooms').querySelector('option[value="4+"]'))$('rooms').insertAdjacentHTML('beforeend','<option value="4+">4+</option>');
 renderCompanyChips();updateEmployeeSummary();
}
function changesHTML(changes){return changes.slice().reverse().slice(0,120).map(c=>`<div class="changes"><div><b>${employeeBadge(c.row)}</b> · ${adLink(c.row)}</div><small>${date(c.start)} → ${date(c.end)}</small><ul>${c.changes.map(x=>`<li>${esc(x.name)}: ${esc(x.key==='paymentStatus'?label({paymentStatus:x.old}):x.old)} → ${esc(x.key==='paymentStatus'?promotionName(copyHistoryRow(c.row,{paymentStatus:x.new}),index):x.new)}</li>`).join('')}</ul>${detailButton(c.row)}</div>`).join('')||empty('Нужны два соседних снимка с изменениями. Исходная загрузка не считается действием агента.');}
function renderDaily(m){
 const groups=new Map();for(const t of index.times.filter(t=>day(t)>=m.from&&day(t)<=m.to)){const d=day(t);if(!groups.has(d))groups.set(d,{snapshots:0,newly:0,views:null});groups.get(d).snapshots++;}
 for(const e of m.events){const g=groups.get(day(e.end));if(g)g.views=(g.views||0)+e.delta;}
 for(const r of m.newly){const d=day(index.histories.get(r.uuid)[0].snapshot_at);if(groups.has(d))groups.get(d).newly++;}
 $('dailyTable').innerHTML=makeTable(['Дата конца замера','Снимков','Впервые замечены после базового','Прирост'],[...groups].map(([d,g])=>`<tr><td>${d}</td><td>${g.snapshots}</td><td>${g.newly}</td><td>${fmt(g.views)}</td></tr>`));
}

let blockedArchive=null;
function acceptBlockedArchive(items){
 if(!items||typeof items!=='object'||Array.isArray(items))return;
 const current=new Map((blockedArchive||[]).map(x=>[x.id,x]));
 for(const x of Object.values(items)){
  if(!x||!/^\d{4,12}$/.test(String(x.id||'')))continue;
  const id=String(x.id),old=current.get(id)||{};
  current.set(id,{id,employeeEmail:String(x.employeeEmail||old.employeeEmail||'').trim().toLowerCase(),
   firstDetectedAt:String(old.firstDetectedAt||x.firstDetectedAt||''),
   detectionType:String(old.detectionType||x.detectionType||'')});
 }
 blockedArchive=[...current.values()];
 if(index&&activeView==='employees')render();
}
window.addEventListener('message',e=>{
 if(e.source!==window||e.origin!==location.origin||e.data?.type!=='REALT_BLOCKED_JOURNAL_RESPONSE')return;
 acceptBlockedArchive(e.data.items);
});
function requestBlockedArchive(){
 window.postMessage({type:'REALT_BLOCKED_JOURNAL_REQUEST'},location.origin);
 const token=localStorage.getItem('realt_blocked_read_token');
 if(token)fetch('https://realt-blocked-private.katlinskaya-antonina.workers.dev/data',
  {headers:{Authorization:'Bearer '+token},cache:'no-store'})
  .then(r=>r.ok?r.json():null).then(j=>{if(j?.data?.items)acceptBlockedArchive(j.data.items);}).catch(()=>{});
}
window.addEventListener('focus',requestBlockedArchive);
setInterval(()=>{if(!document.hidden)requestBlockedArchive();},300000);
function blockedByEmployee(m,agents){
 const result=new Map();if(!blockedArchive?.length)return result;
 const lookup=new Map();
 for(const history of index.histories.values()){const row=history.at(-1);if(row?.code)lookup.set(String(row.code),row);}
 const byId=new Map(agents.map(a=>[a.row.userUuid,a]));
 const byEmail=new Map();for(const a of agents){const email=String(a.row.contactEmail||'').trim().toLowerCase();if(email)byEmail.set(email,a);}
 for(const a of agents)result.set(a.row.userUuid,{new:0,old:0,total:0,unknown:0});
 for(const item of blockedArchive){
  // The initial import is an archive, not evidence of a block in this period.
  if(item.detectionType==='initial_baseline'||!item.firstDetectedAt||Number.isNaN(Date.parse(item.firstDetectedAt)))continue;
  const detected=day(item.firstDetectedAt);
  if(detected<m.from||detected>m.to||!m.selectDate(item.firstDetectedAt))continue;
  const matched=lookup.get(item.id);
  let agent=matched?byId.get(matched.userUuid):null;
  if(!agent&&item.employeeEmail)agent=byEmail.get(item.employeeEmail);
  if(!agent&&item.employeeEmail){
   const matchedName=known[item.employeeEmail.split('@')[0]];
   if(matchedName){const candidates=agents.filter(a=>agentName(a.row)===matchedName);if(candidates.length===1)agent=candidates[0];}
  }
  if(!agent)continue;
  const entry=result.get(agent.row.userUuid);entry.total++;
  const placed=matched?.createdAt&&!Number.isNaN(Date.parse(matched.createdAt))?day(matched.createdAt):null;
  if(!placed)entry.unknown++;
  else if(placed>=m.from&&placed<=m.to&&m.selectDate(matched.createdAt))entry.new++;
  else if(placed<m.from)entry.old++;
  else entry.unknown++;
 }
 return result;
}

function agentsFor(m){const out=new Map();const publication=r=>{if(!r.createdAt||Number.isNaN(Date.parse(r.createdAt)))return 'unknown';const d=day(r.createdAt);return d<m.from?'old':d<=m.to&&m.selectDate(r.createdAt)?'new':'unknown';};const ensure=r=>{if(!out.has(r.userUuid))out.set(r.userUuid,{row:r,current:0,paid:0,observed:new Set(),delta:0,deltaNew:0,deltaOld:0,deltaUnknown:0,published:new Set(),changes:0,newly:0,total:0});return out.get(r.userUuid);};for(const r of m.current){const a=ensure(r);a.current++;a.paid+=paid(r)?1:0;a.total+=number(r.views)||0;}for(const r of m.observed){const a=ensure(r);a.observed.add(r.uuid);if(publication(r)==='new')a.published.add(r.uuid);}for(const e of m.events){const a=ensure(e.row);a.delta+=e.delta;const k=publication(e.row);if(k==='new')a.deltaNew+=e.delta;else if(k==='old')a.deltaOld+=e.delta;else a.deltaUnknown+=e.delta;}for(const c of m.changes)ensure(c.row).changes++;for(const r of m.newly)ensure(r).newly++;return [...out.values()].sort((a,b)=>b.delta-a.delta||b.current-a.current);}
function renderPeriodLeaders(m){
 const agents=agentsFor(m);
 const cards=[
  {id:'leaderPublished',metric:a=>a.published.size,ready:true,empty:'Нет подтверждённых размещений за выбранный период'},
  {id:'leaderViews',metric:a=>a.delta,ready:m.events.length>0,empty:'Для просмотров нужны два сопоставимых снимка'}
 ];
 for(const card of cards){
  const top=card.ready?agents.filter(a=>card.metric(a)>0).sort((a,b)=>card.metric(b)-card.metric(a)||agentName(a.row).localeCompare(agentName(b.row),'ru')).slice(0,3):[];
  $(card.id).innerHTML=top.length?top.map((a,i)=>'<div class="period-leaders-row"><button type="button" data-inline-employee="'+esc(a.row.userUuid)+'">'+['🥇','🥈','🥉'][i]+' '+esc(agentName(a.row))+'</button><b>'+fmt(card.metric(a))+'</b></div>').join(''):'<div class="muted" style="font-size:12px">'+card.empty+'</div>';
 }
}
function renderUnified(m){
 if(activeView==='overview'){renderDaily(m);$('changesFeed').innerHTML=changesHTML(m.changes);}
 if(activeView==='leaders'){
 const promoted=new Map();for(const e of m.events){if(e.category!=='paid')continue;const v=promoted.get(e.id)||{row:e.row,delta:0};v.delta+=e.delta;v.row=e.row;promoted.set(e.id,v);}const sort=$('promotedSort').value;const list=[...promoted.values()].sort((a,b)=>sort==='views'?b.delta-a.delta:comparePublication(a.row,b.row,sort));
 $('leadersTable').innerHTML=list.length?makeTable(['Место','Агент','Объявление','Прирост','Всего просмотров страницы',''],list.slice(0,Number($('promotedLimit').value)||30).map((v,i)=>`<tr><td>${i+1}</td><td>${employeeBadge(v.row)}</td><td class="wrap">${adLink(v.row)}</td><td>+${fmt(v.delta)}</td><td>${fmt(number(v.row.views))}</td><td>${detailButton(v.row)}</td></tr>`)):empty('Нет сопоставимых интервалов с платным продвижением за выбранный период.');
 renderPromotedGallery(m);
 }
 if(activeView==='employees'){
 $('employeeChanges').innerHTML=changesHTML(m.changes);
 const agents=agentsFor(m);const maxDelta=Math.max(1,...agents.map(a=>a.delta));$('employeeHighlights').innerHTML=agents.slice(0,18).map(a=>`<article class="employee-highlight"><button data-select-agent="${esc(a.row.userUuid)}">${employeeBadge(a.row)}</button><div class="big">${m.events.length?'+'+fmt(a.delta):'—'}</div><div class="track"><span style="width:${Math.max(0,a.delta)/maxDelta*100}%"></span></div><small>${fmt(a.current)} активных · ${fmt(a.paid)} с продвижением</small></article>`).join('');const rankedAgents=agents.slice().sort((a,b)=>b.deltaNew-a.deltaNew||b.published.size-a.published.size||b.current-a.current);
 const medals=['🥇','🥈','🥉'];
 const blocked=blockedByEmployee(m,agents);
 const metrics=['current','published','deltaNew','deltaOld','paid','changes'];
 const value=(agent,key)=>key==='published'?agent.published.size:agent[key];
 const best=metrics.map(key=>Math.max(0,...agents.map(agent=>value(agent,key))));
 const cell=(agent,key,index)=>{
   const n=value(agent,key);
   const measured=!key.startsWith('delta')||m.events.length>0;
   return `<td class="num${measured&&n>0&&n===best[index]?' employee-best':''}">${measured?fmt(n):'—'}</td>`;
 };

 const blockedCell=(agent,key)=>{
  const v=blocked.get(agent.row.userUuid);
  if(!blockedArchive?.length)return '<td class="num blocked-value" title="Подтверждённый журнал блокировок ещё не загружен; ноль показывать нельзя">—</td>';
  if(!v)return '<td class="num blocked-value" title="Сотрудник не подтверждён в журнале">—</td>';
  if(key!=='total'&&v.unknown>0)return '<td class="num blocked-value" title="Есть блокировки без подтверждённой даты размещения">'+(v[key]?fmt(v[key])+'+':'—')+'</td>';
  return '<td class="num blocked-value" title="По доступному журналу: впервые обнаружено за период; первоначальный архив исключён">'+fmt(v[key])+'</td>';
 };
 $('employeeTable').innerHTML='<div class="tbl-wrap emp"><table class="kufar-employee-table"><thead><tr class="grp"><th rowspan="2" scope="col">Сотрудник</th><th rowspan="2" scope="col">Объявлений<br>сейчас</th><th colspan="3" scope="colgroup">Размещены<br>за период</th><th colspan="2" scope="colgroup">Размещены<br>ранее</th><th colspan="3" scope="colgroup">Все объявления</th></tr><tr><th scope="col">Размещено</th><th scope="col">Блокировок</th><th scope="col">Просмотры</th><th scope="col">Просмотры</th><th scope="col">Блокировок</th><th scope="col">Блокировок<br>за период</th><th scope="col">В рекламе</th><th scope="col">Изменений</th></tr></thead><tbody>'+
 rankedAgents.map((a,i)=>`<tr class="employee-row-link${a.published.size?'':' employee-inactive'}" data-employee="${esc(a.row.userUuid)}" ${a.published.size?'':'hidden'}><th scope="row"><button type="button" data-employee="${esc(a.row.userUuid)}">${a.deltaNew>0&&medals[i]?`<strong>${medals[i]} ${employeeBadge(a.row)}</strong>`:employeeBadge(a.row)}</button></th>${cell(a,'current',0)}${cell(a,'published',1)}${blockedCell(a,'new')}${cell(a,'deltaNew',2)}${cell(a,'deltaOld',3)}${blockedCell(a,'old')}${blockedCell(a,'total')}${cell(a,'paid',4)}${cell(a,'changes',5)}</tr>`).join('')+'</tbody></table></div>'+(rankedAgents.some(a=>!a.published.size)?'<button type="button" class="employee-show-more" id="toggleInactiveEmployees" aria-expanded="false">▶ Показать остальных сотрудников без размещений ('+fmt(rankedAgents.filter(a=>!a.published.size).length)+')</button>':'');

 }
 if(activeView==='promotion')renderPromotions(m);
 if(activeView==='works')renderWorks(m);
 if(activeView==='demand')renderDemand();
 if(activeView==='placements')renderPlacements(m);
 if(activeView==='hours')renderInterval(m);
 const baseline=m.newly.length===0&&index.times.length===1?' Базовый снимок содержит уже существовавшие объявления; он не считается массовой новой публикацией.':'';
 if(activeView==='overview')$('coverage').textContent+=baseline;
}
let promoEmployee='',promoHiddenLines=new Set(),promoSummary=null;
const promoColors=['#2563eb','#f16a49','#209d8c','#8b45f9','#e79d00','#e53568','#00a1ad','#b0a000'];
const PROMO_DATE_FMT=new Intl.DateTimeFormat('ru-RU',{timeZone:'Europe/Minsk',day:'2-digit',month:'2-digit'});
const promoShortDate=t=>PROMO_DATE_FMT.format(new Date(t));
function liveAgentCard(id,items){
 return `<article class="promo-agent"><div class="promo-agent-head"><button data-select-agent="${esc(id)}">${employeeBadge(items[0])}</button><span>${items.length} в рекламе</span></div>${items.map(r=>{
  const st=statusStart(index,r),h=index.histories.get(r.uuid)||[];
  const days=new Set(h.filter(x=>x.snapshot_at>=st.time&&x.snapshot_at<=r.snapshot_at).map(x=>day(x.snapshot_at))).size;
  return `<div class="promo-ad"><a href="${urlFor(r)}" target="_blank" rel="noopener">${esc(r.address||r.title)}</a><div class="promo-ad-footer"><small>${esc(r.areaTotal)} м² · ${price(r)}</small><span class="promo-status type-${esc(r.paymentStatus)}">${esc(promotionName(r,index))} · ${days} дн. наблюдения</span></div></div>`;
 }).join('')}</article>`;
}
function renderPromoChart(summary){
 const events=summary.events,groups=new Map(),names=new Map();
 for(const e of events){const id=e.row.userUuid,d=day(e.end);names.set(id,agentName(e.row));if(!groups.has(d))groups.set(d,new Map());const group=groups.get(d);group.set(id,(group.get(id)||0)+e.delta);}
 const ids=[...names.keys()],dates=[...groups.keys()].sort(),visible=ids.filter(id=>!promoHiddenLines.has(id));
 $('promoChartLegend').innerHTML=ids.map((id,i)=>`<button data-promo-line="${esc(id)}" aria-pressed="${!promoHiddenLines.has(id)}" style="opacity:${promoHiddenLines.has(id)?'.4':'1'}"><i style="background:${promoColors[i%promoColors.length]}"></i><span class="employee-name">${esc(names.get(id))}</span></button>`).join('');
 const W=1000,H=300,left=45,right=980,bottom=260,top=20;
 const max=visible.reduce((n,id)=>{for(const d of dates)n=Math.max(n,groups.get(d).get(id)||0);return n;},1),step=Math.max(1,Math.ceil(max/4));
 const ceiling=step*4,y=v=>bottom-(bottom-top)*v/ceiling,x=i=>left+i*(right-left)/Math.max(1,dates.length-1);
 let svg=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Прирост просмотров при рекламе по сотрудникам">`;
 for(let i=0;i<=4;i++){const value=i*step,yy=y(value);svg+=`<line x1="${left}" y1="${yy}" x2="${right}" y2="${yy}" stroke="#e3e1db"/><text x="35" y="${yy+4}" text-anchor="end" fill="#7c8797" font-size="11">${fmt(value)}</text>`;}
 if(dates.length===1){
  const slot=(right-left)/Math.max(1,visible.length);
  visible.forEach((id,i)=>{if(!groups.get(dates[0]).has(id))return;const v=groups.get(dates[0]).get(id),color=promoColors[ids.indexOf(id)%promoColors.length],xx=left+i*slot+slot*.2;svg+=`<rect x="${xx}" y="${y(v)}" width="${Math.min(70,slot*.6)}" height="${bottom-y(v)}" rx="3" fill="${color}"><title>${esc(names.get(id))} · ${promoShortDate(dates[0]+'T12:00:00Z')} · +${fmt(v)}</title></rect>`;});
  svg+=`<text x="${W/2}" y="285" text-anchor="middle" font-size="11" fill="#334155">${promoShortDate(dates[0]+'T12:00:00Z')}</text>`;
 }else{
  for(const id of visible){const color=promoColors[ids.indexOf(id)%promoColors.length];let path='',connected=false;dates.forEach((d,i)=>{if(!groups.get(d).has(id)){connected=false;return;}const v=groups.get(d).get(id);path+=(connected?' L':' M')+x(i)+' '+y(v);connected=true;});svg+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;dates.forEach((d,i)=>{if(!groups.get(d).has(id))return;const v=groups.get(d).get(id);svg+=`<circle cx="${x(i)}" cy="${y(v)}" r="4" fill="${color}" stroke="#fcfcfb"><title>${esc(names.get(id))} · дата замера ${promoShortDate(d+'T12:00:00Z')} · +${fmt(v)}</title></circle>`;});}
  dates.forEach((d,i)=>{if(dates.length<12||i%Math.ceil(dates.length/12)===0)svg+=`<text x="${x(i)}" y="285" text-anchor="middle" fill="#334155" font-size="11">${promoShortDate(d+'T12:00:00Z')}</text>`;});
 }
 $('promoDailyChart').innerHTML=svg+'</svg>';
}
function renderPromoAds(summary){
 if(promoEmployee&&!summary.agents.has(promoEmployee))promoEmployee='';
 const agents=[...summary.agents].sort((a,b)=>agentName(a[1].row).localeCompare(agentName(b[1].row),'ru'));
 $('promoEmployeeChips').innerHTML=summary.ads.size?`<button data-promo-agent="" class="${promoEmployee?'':'active'}">Все</button>`+agents.map(([id,a])=>`<button data-promo-agent="${esc(id)}" class="${promoEmployee===id?'active':''}">${esc(agentName(a.row))}</button>`).join(''):'';
 $('promoCount').textContent='· '+summary.ads.size;
 const ads=[...summary.ads.values()].filter(a=>!promoEmployee||a.row.userUuid===promoEmployee).sort((a,b)=>agentName(a.row).localeCompare(agentName(b.row),'ru')||b.views-a.views||a.row.uuid.localeCompare(b.row.uuid));
 $('promoPeriods').innerHTML=ads.length?makeTable(['Сотрудник','Объявление','Реклама / даты','Дней¹','Просмотры','Цена',''],ads.map(a=>`<tr><td>${employeeBadge(a.row)}</td><td class="wrap">${adLink(a.row)}</td><td>${[...a.statuses].map(status=>esc(promotionName(copyHistoryRow(a.row,{paymentStatus:status}),index))).join(', ')}<br><small>${promoShortDate(a.first)}–${promoShortDate(a.last)}</small></td><td>${a.days.size}</td><td>${a.measured?fmt(a.views):'—'}</td><td class="nowrap">${price(a.row)}</td><td>${detailButton(a.row)}</td></tr>`)):'<div class="promo-empty">За выбранный период продвижение не замечено.</div>';
}
function renderPromotions(m){
 const matcher=createMatcher(),summary=promotionSummary(index,m,matcher,preciseBounds);promoSummary=summary;
 const total=totalEvents(summary.events),kpis=[['Объявлений в продвижении',summary.ads.size,'за выбранный период'],['Просмотры при рекламе',summary.events.length?total:null,'прирост за выбранный период'],['Сейчас в рекламе',summary.active.length,'по последнему обходу']];
 $('promoOverviewKpi').innerHTML=kpis.map(([title,value,note])=>`<div class="card"><strong>${fmt(value)}</strong><div class="kpi-label">${title}</div><span>${note}</span></div>`).join('');
 $('promoLastSeen').textContent='последний обход '+promoShortDate(index.times.at(-1))+' '+date(index.times.at(-1)).slice(-5);
 const activations=promotionActivations(index,m.from,m.to,matcher,preciseBounds);
 const shownActivations=activations.slice(0,100),activationGrowth=paidGrowthAfter(m.events,shownActivations);
 $('promoActivationCount').textContent='· '+activations.length;
 $('promoActivationRows').innerHTML=activations.length?makeTable(['Сотрудник','Объявление','Продвижение','Просмотры всего','Прирост при рекламе','Включение замечено'],shownActivations.map(e=>{
 const latest=index.histories.get(e.row.uuid)?.at(-1)||e.row;
 const measured=activationGrowth.get(e),increase=measured.count?measured.sum:null;
 return `<tr><td>${employeeBadge(latest)}</td><td class="wrap">${adLink(latest)}</td><td>${esc(promotionName(latest,index))}</td><td>${fmt(number(latest.views))}</td><td>${increase===null?'Пока нет замера':'+'+fmt(increase)}</td><td>${date(e.from)} — ${date(e.to)}</td></tr>`;
 })):'<div class="promo-empty">Новых включений платной рекламы за период не обнаружено.</div>';
 const active=new Map();for(const r of summary.active){if(!active.has(r.userUuid))active.set(r.userUuid,[]);active.get(r.userUuid).push(r);}
 $('livePromo').innerHTML=[...active].sort((a,b)=>b[1].length-a[1].length).map(([id,ads])=>liveAgentCard(id,ads)).join('')||'<div class="promo-empty">На последнем обходе рекламы нет.</div>';
 const ranked=[...summary.agents.values()].filter(a=>a.measured).sort((a,b)=>b.views-a.views||b.ids.size-a.ids.size);
 $('promoResultPanel').hidden=!ranked.length;
 $('promoResults').innerHTML=ranked.slice(0,3).map((a,i)=>`<article class="promo-place"><small>${['🥇','🥈','🥉'][i]} ${i+1} место</small><div class="name">${employeeBadge(a.row)}</div><strong>${fmt(a.views)}</strong><span class="muted">просмотров</span><div class="secondary-stat"><span>${a.ids.size}<small>объявлений</small></span><span>${a.days.size}<small>объявл.-дней¹</small></span></div></article>`).join('');
 $('promoTypesPanel').hidden=!summary.types.size;
 $('promoTypes').innerHTML=[...summary.types].sort((a,b)=>Number(a[0])-Number(b[0])).map(([status,byAgent])=>{
  const list=[...byAgent.values()].sort((a,b)=>b.views-a.views||b.ids.size-a.ids.size),measured=list.some(a=>a.measured);
  return `<h3>${esc(status==='3'?'Код 3: поднятие или спецпредложение':label({paymentStatus:status}))}</h3>`+makeTable(['Сотрудник','Объявлений','Объявл.-дней¹','Просмотры'],list.map((a,i)=>`<tr class="${measured&&i===0&&a.measured?'leader-row':''}"><td>${employeeBadge(a.row)}</td><td>${a.ids.size}</td><td>${a.days.size}</td><td>${a.measured?fmt(a.views):'—'}</td></tr>`));
 }).join('');
 $('promoChartPanel').hidden=!summary.events.length;if(summary.events.length)renderPromoChart(summary);
 renderPromoAds(summary);
}
const palette=['#396cc1','#d97558','#147b73','#885ac5','#b67b25','#ba4b86','#1a899e','#5e728a'];
function renderTrend(m){const names=new Map();for(const e of m.events)names.set(e.row.userUuid,agentName(e.row));const ids=[...names.keys()];
 $('agentLegend').innerHTML=ids.map((id,i)=>`<button data-line="${esc(id)}" aria-pressed="${!hiddenAgents.has(id)}" style="opacity:${hiddenAgents.has(id)?'.4':'1'}"><i class="dot" style="background:${palette[i%palette.length]}"></i><span class="employee-name">${esc(names.get(id))}</span></button>`).join('');
 if(!ids.length){$('agentTrend').innerHTML=empty('Для динамики нужны минимум два снимка внутри периода.');return;}
 const timeSet=new Set(),values=new Map();for(const id of ids)values.set(id,new Map());for(const e of m.events){timeSet.add(e.end);const v=values.get(e.row.userUuid);v.set(e.end,(v.get(e.end)||0)+e.delta);}const times=[...timeSet];
 const visible=ids.filter(id=>!hiddenAgents.has(id)),W=1000,H=300,left=55,bottom=250,max=visible.reduce((n,id)=>{for(const v of values.get(id).values())n=Math.max(n,v);return n;},1),x=i=>left+i*(W-left-30)/Math.max(1,times.length-1),y=v=>bottom-v/max*220;
 let svg=`<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Прирост просмотров по агентам">`;for(let i=0;i<=4;i++){const yy=y(max*i/4);svg+=`<line x1="${left}" y1="${yy}" x2="980" y2="${yy}" stroke="#e3eaf1"/><text x="45" y="${yy+4}" text-anchor="end" font-size="12">${fmt(Math.round(max*i/4))}</text>`;}
 for(const id of visible){const color=palette[ids.indexOf(id)%palette.length],v=values.get(id);let path='',connected=false;times.forEach((t,i)=>{if(!v.has(t)){connected=false;return;}path+=(connected?' L':' M')+x(i)+' '+y(v.get(t));connected=true;});svg+=`<path d="${path}" fill="none" stroke="${color}" stroke-width="2"/>`;times.forEach((t,i)=>{if(!v.has(t))return;svg+=`<circle cx="${x(i)}" cy="${y(v.get(t)||0)}" r="4" fill="${color}"><title>${esc(names.get(id))} · конец интервала ${date(t)} · +${v.get(t)||0}</title></circle>`;});}
 times.forEach((t,i)=>{if(times.length<12||i%Math.ceil(times.length/10)===0)svg+=`<text x="${x(i)}" y="280" text-anchor="middle" font-size="11">${date(t).slice(0,5)} ${date(t).slice(-5)}</text>`;});$('agentTrend').innerHTML=svg+'</svg>';
}

function organicSets(m){
 const entries=new Map();
 // Only a verified pair with free status at both ends counts towards organics.
 for(const e of m.events){
  if(e.category!=='free')continue;
  let v=entries.get(e.id);
  if(!v){v={r:e.row,delta:0,hours:0,measured:true};entries.set(e.id,v);}
  v.delta+=e.delta;
  v.hours+=(Date.parse(e.end)-Date.parse(e.start))/3600000;
  v.r=e.row;
 }
 // Show cards with no verified interval too, but never manufacture their growth.
 for(const r of m.observed){
  if(!free(r)||entries.has(r.uuid))continue;
  entries.set(r.uuid,{r,delta:null,hours:null,measured:false});
 }
 const newer=[],older=[];
 for(const v of entries.values()){
  const stamp=Date.parse(v.r.createdAt||'');
  if(!Number.isFinite(stamp))continue;
  const published=day(v.r.createdAt);
  if(published<m.from)older.push(v);
  else if(published<=m.to&&m.selectDate(v.r.createdAt))newer.push(v);
 }
 const sort=$('organicSort').value;
 const sorter=(a,b)=>{
  if(sort!=='views')return comparePublication(a.r,b.r,sort);
  return (b.delta===null?-1:b.delta)-(a.delta===null?-1:a.delta)
   ||(number(b.r.views)||0)-(number(a.r.views)||0)
   || comparePublication(a.r,b.r,'recent');
 };
 const limit=Number($('organicLimit').value)||30;
 return {newAds:newer.sort(sorter).slice(0,limit),oldAds:older.sort(sorter).slice(0,limit),newTotal:newer.length,oldTotal:older.length};
}
function renderWorks(m){
 const sets=organicSets(m);
 const makeRank=(items)=>items.length?makeTable(
  ['№','Сотрудник','Объявление','Прирост за период','Всего просмотров','Без рекламы, часов',''],
  items.map((v,i)=>'<tr><td>'+(i+1)+'</td><td>'+employeeBadge(v.r)+'</td><td class="wrap">'+adLink(v.r)+'</td><td>'+(v.delta===null?'—':'+'+fmt(v.delta))+'</td><td>'+fmt(number(v.r.views))+'</td><td>'+(v.hours===null?'—':fmt(Math.round(v.hours*10)/10))+'</td><td>'+detailButton(v.r)+'</td></tr>')
 ):empty('Нет подходящих объявлений с датой публикации.');
 $('organicTable').innerHTML='<h3>Размещены в выбранном периоде</h3>'+makeRank(sets.newAds)
   +'<h3>Размещены до выбранного периода</h3>'+makeRank(sets.oldAds);
 $('wordsTable').innerHTML='';
 renderGallery(m,sets);
}


// Independent date controls for the Demand tab. Other views keep their current filters.
// Ranges reflect observed Realt distribution: areas cluster near 30–80 m²,
// and EUR prices near 45–140k. Upper bounds are EXCLUSIVE.
let demandPeriod='today',demandMode='all',demandMetric='total',demandVisible=40,demandExpandedKey=null;
const DEMAND_AREA_EDGES=[0,30,35,40,45,50,55,60,65,70,75,80,90,100,120,140,160,180,200,250,300,Infinity];
const DEMAND_PRICE_EDGES=[0,45000,50000,55000,60000,65000,70000,80000,90000,100000,120000,140000,160000,180000,200000,250000,300000,400000,500000,750000,Infinity];
// BYN is kept separate from EUR and USD, with 3x broader brackets.
const DEMAND_BYN_EDGES=DEMAND_PRICE_EDGES.map(v=>v===Infinity?v:v*3);
function demandDates(){
 const today=shiftedDay(0);
 if(demandPeriod==='custom')return {from:$('demandFrom').value||shiftedDay(4),to:$('demandTo').value||today};
 const span={'today':1,'yesterday':1,'7':7,'14':14,'30':30,'90':90}[demandPeriod]||1;
 const back=demandPeriod==='yesterday'?1:0;
 return {from:shiftedDay(back+span-1),to:shiftedDay(back)};
}
function demandBand(n,edges){
 if(!Number.isFinite(n)||n<0)return null;
 for(let i=0;i<edges.length-1;i++)if(n>=edges[i]&&n<edges[i+1])return {low:edges[i],high:edges[i+1]};
 return null;
}
function demandGroupDescriptor(area,cost,currency){
 if(demandMetric==='total')return {key:'exact|'+area+'|'+cost+'|'+currency,area,price:cost,currency,low:null,high:null};
 if(demandMetric==='area'){
  const band=demandBand(area,DEMAND_AREA_EDGES);
  return band&&{key:'area|'+band.low,area:null,price:null,currency:null,...band};
 }
 const band=demandBand(cost,currency==='933'?DEMAND_BYN_EDGES:DEMAND_PRICE_EDGES);
 return band&&{key:'price|'+currency+'|'+band.low,area:null,price:null,currency,...band};
}
function demandGroupLabel(g){
 if(demandMetric==='total')return g.area.toLocaleString('ru-RU',{maximumFractionDigits:5})+' м² · '+price({price:g.price,priceCurrency:g.currency});
 if(demandMetric==='area')return (g.low===0?'до '+fmt(g.high):g.high===Infinity?'от '+fmt(g.low):fmt(g.low)+'–'+fmt(g.high))+' м²';
 const cur=({'978':'€','840':'$','933':'BYN'}[g.currency]||g.currency);
 const k=n=>fmt(n/1000);
 return (g.low===0?'до '+k(g.high):g.high===Infinity?'от '+k(g.low):k(g.low)+'–'+k(g.high))+' тыс. '+cur;
}
function demandGroups(m){
 const groups=new Map(),skipped={changed:0,missing:0,unknownStatus:0};
 for(const e of m.events){
  // Unknown transition intervals are not assigned to paid or organic, so All = Paid + Organic.
  if(e.category!=='paid'&&e.category!=='free'){skipped.unknownStatus++;continue;}
  if(demandMode==='free'&&e.category!=='free'||demandMode==='paid'&&e.category!=='paid')continue;
  const before=index.byTime.get(e.start)?.get(e.id),after=e.row;
  const area=number(after.areaTotal),cost=number(after.price),currency=String(after.priceCurrency||'');
  const needArea=demandMetric!=='price',needPrice=demandMetric!=='area';
  if(!before||(needArea&&(area===null||area<=0))||(needPrice&&(cost===null||cost<=0||!currency))){skipped.missing++;continue;}
  const stableArea=number(before.areaTotal)===area;
  const stablePrice=number(before.price)===cost&&String(before.priceCurrency||'')===currency;
  // Do not discard a price-change interval when ranking AREA only: its area remained known.
  if((needArea&&!stableArea)||(needPrice&&!stablePrice)){skipped.changed++;continue;}
  const d=demandGroupDescriptor(area,cost,currency);
  if(!d){skipped.missing++;continue;}
  let g=groups.get(d.key);
  if(!g){g={...d,views:0,items:new Map(),intervals:0};groups.set(d.key,g);}
  g.views+=e.delta;g.intervals++;
  const prev=g.items.get(e.id);
  if(prev){prev.delta+=e.delta;prev.row=after;}
  else g.items.set(e.id,{row:after,delta:e.delta});
 }
 const records=[...groups.values()].map(g=>({...g,count:g.items.size,avg:g.items.size?g.views/g.items.size:0}))
   .sort((a,b)=>b.views-a.views||b.count-a.count||String(a.key).localeCompare(String(b.key),'ru'));
 return {records,skipped};
}
function demandPareto(records){
 const total=records.reduce((sum,g)=>sum+g.views,0);
 const allAds=new Set(records.flatMap(g=>[...g.items.keys()]));
 const selected=new Set();
 let used=0,views=0;
 if(total>0)for(const g of records){
  if(views>=total*.8)break;
  used++;views+=g.views;for(const id of g.items.keys())selected.add(id);
 }
 return {total,allAds:allAds.size,groups:used,ads:selected.size,
  viewShare:total?100*views/total:0,groupShare:records.length?100*used/records.length:0,
  adShare:allAds.size?100*selected.size/allAds.size:0};
}
function demandTop30(g){
 return [...g.items.values()].sort((a,b)=>b.delta-a.delta
  ||(number(b.row.views)||0)-(number(a.row.views)||0)
  ||String(a.row.code||a.row.uuid||'').localeCompare(String(b.row.code||b.row.uuid||''),'ru')
 ).slice(0,30);
}
function renderDemand(){
 if(!index)return;
 const {from,to}=demandDates();
 $('demandCustom').hidden=demandPeriod!=='custom';
 $('demandControls').classList.toggle('has-custom',demandPeriod==='custom');
 for(const [id,attr,value] of [['demandPeriods','demandPeriod',demandPeriod],['demandModes','demandMode',demandMode],['demandMetrics','demandMetric',demandMetric]]){
  for(const b of $(id).querySelectorAll('button')){
   const active=b.dataset[attr]===value;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
  }
 }
 if(from>to){
  $('demandNotice').textContent='Начало периода не может быть позже его окончания.';
  for(const id of ['demandChart','demandKpis','demandTable','demandPareto'])$(id).innerHTML='';
  $('demandMore').hidden=true;return;
 }
 const m=periodData(index,from,to,createMatcher({ignoreSelectedDays:true,ignorePromoSelection:true}),null,'2026-10-27T11:41:00Z',()=>true);
 const {records,skipped}=demandGroups(m),pareto=demandPareto(records);
 const percent=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:1});
 const titles={total:['Интерес по точной площади и цене','Сочетания площади и цены'],price:['Интерес по диапазонам стоимости','Диапазоны стоимости'],area:['Интерес по диапазонам площади','Диапазоны площади']};
 $('demandChartTitle').textContent=titles[demandMetric][0];
 $('demandTableTitle').textContent='Подробная таблица · '+titles[demandMetric][1].toLowerCase();
 const why=m.snapshotCount<2?'Для расчёта нужны хотя бы два замера. ':'';
 $('demandNotice').textContent='Период: '+from+' — '+to+' · снимков: '+m.snapshotCount+' · только сопоставимые интервалы. '+why
  +(skipped.changed?' Исключены изменения параметров группы: '+skipped.changed+'.':'')
  +(skipped.missing?' Нет необходимой площади/цены: '+skipped.missing+'.':'')
  +(skipped.unknownStatus?' Неопределённый статус продвижения: '+skipped.unknownStatus+'.':'')
  +(m.unstableIds.size?' Сбросы счётчиков исключены: '+m.unstableIds.size+'.':'');
 const kpis=[
  [fmt(pareto.total),'Просмотры за период','Измеренный прирост'],
  [fmt(pareto.allAds),'Объявлений','С проверенным приростом'],
  [fmt(records.length),'Групп предложений',demandMetric==='total'?'Точная площадь + цена':'Укрупнённые диапазоны'],
  [pareto.total?percent(pareto.viewShare)+'%':'—','Группы, дающие 80%',pareto.total?fmt(pareto.groups)+' из '+fmt(records.length)+' · '+fmt(pareto.ads)+' объявлений':'Пока нет прироста']
 ];
 $('demandKpis').innerHTML=kpis.map(v=>'<div class="demand-kpi"><strong>'+v[0]+'</strong><div class="demand-kpi-description"><div class="demand-kpi-title">'+v[1]+'</div><span>'+v[2]+'</span></div></div>').join('');
 $('demandPareto').textContent=pareto.total?
  '80% просмотров обеспечивают '+fmt(pareto.groups)+' из '+fmt(records.length)+' групп ('+percent(pareto.groupShare)+'%) · '+fmt(pareto.ads)+' из '+fmt(pareto.allAds)+' объявлений ('+percent(pareto.adShare)+'%)':
  'Недостаточно подтверждённых просмотров для расчёта 80/20';
 const max=Math.max(1,...records.slice(0,12).map(g=>g.views));
 const rgb=(i)=>{const f=Math.min(i,11)/11;return 'rgb('+Math.round(146+58*f)+','+Math.round(190+36*f)+','+Math.round(215+24*f)+')';};
 const heading='<div class="demand-chart-head"><span>Группа</span><span>Просмотры по группам</span><span style="text-align:right">Просм.</span></div>';
 $('demandChart').innerHTML=records.length?heading+records.slice(0,12).map((g,i)=>{
  const width=Math.max(0,100*g.views/max);
  return '<div class="demand-chart-row '+(i<pareto.groups?'pareto-focus':'')+'"><div class="demand-chart-label">'+esc(demandGroupLabel(g))+'<small>'+fmt(g.count)+' объявлений · '+percent(pareto.total?100*g.views/pareto.total:0)+'% просмотров</small></div><div class="demand-chart-track"><div class="demand-chart-fill" style="width:'+width.toFixed(2)+'%;background:'+rgb(i)+'"></div></div><div class="demand-chart-val">'+fmt(g.views)+'</div></div>';
 }).join('')+'<div class="demand-chart-foot">Показаны первые '+fmt(Math.min(12,records.length))+' из '+fmt(records.length)+' групп. Голубым оттенком выделена доля спроса; в таблице доступны остальные группы.</div>':
 empty('Нет подтверждённых приростов за этот период и выбранный тип объявлений.');
 const groupRows=records.slice(0,demandVisible).flatMap((g,i)=>{
  const fraction=pareto.total?100*g.views/pareto.total:0;
  const isExpanded=demandExpandedKey===g.key;
  const toggle='<button type="button" class="demand-expand-btn" data-demand-expand="'+esc(g.key)+'" aria-expanded="'+String(isExpanded)+'" aria-controls="demandGalleryRow">'
   +(isExpanded?'Свернуть фотографии':'Топ-'+fmt(Math.min(30,g.count))+' с фото')
   +' <span aria-hidden="true">'+(isExpanded?'▴':'▾')+'</span></button>';
  const row='<tr><td>'+(i+1)+'</td><td><strong>'+esc(demandGroupLabel(g))+'</strong></td><td>'+fmt(g.count)+'</td><td><strong>+'+fmt(g.views)+'</strong></td><td>'+percent(fraction)+'%</td><td>'+percent(g.avg)+'</td><td>'+toggle+'</td></tr>';
  if(!isExpanded)return [row];
  const top=demandTop30(g);
  const cards=top.map(v=>kufarStyleCard(v.row,
   '+'+fmt(v.delta)+' просм. за период',
   'Всего: '+fmt(number(v.row.views))+' просмотров',
   (v.row.createdAt?'Размещено '+date(v.row.createdAt):'Дата размещения неизвестна')
  )).join('');
  const gallery='<tr class="demand-gallery-row" id="demandGalleryRow"><td colspan="7">'
   +'<div class="demand-gallery-heading"><strong>'+esc(demandGroupLabel(g))+' · топ-'+fmt(top.length)+'</strong>'
   +'<span>Показаны объявления с наибольшим измеренным приростом за период · всего в группе '+fmt(g.count)+'.'
   +(photoLoaded?'':' Фотографии загружаются из сохранённого снимка.')+'</span></div>'
   +'<div class="cgrid demand-gallery-grid">'+cards+'</div></td></tr>';
  return [row,gallery];
 });
 $('demandTable').innerHTML=records.length?makeTable(
  ['№','Группа','Объявлений','Просмотры','Доля','На объявление','Фото и объявления'],groupRows):
  empty('Нет подтверждённых интервалов для подробной таблицы.');
 $('demandMore').hidden=records.length<=demandVisible;
 $('demandMore').textContent='Показать ещё ('+fmt(Math.min(40,records.length-demandVisible))+' из '+fmt(records.length-demandVisible)+' оставшихся)';
}

function renderPlacements(m){const items=m.observed.filter(r=>r.createdAt&&!Number.isNaN(Date.parse(r.createdAt))&&day(r.createdAt)>=m.from&&day(r.createdAt)<=m.to&&m.selectDate(r.createdAt)&&(!preciseBounds||(Date.parse(r.createdAt)>=preciseBounds.start&&Date.parse(r.createdAt)<=preciseBounds.end))),groups=new Map();for(const r of items){const key=r.rooms+'|'+r.areaTotal;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r);}
 $('placementGroups').innerHTML=[...groups.values()].sort((a,b)=>b.length-a.length).map(a=>`<details class="notice"><summary><b>${esc(a[0].rooms)} комн. · ${esc(a[0].areaTotal)} м²</b> — ${a.length} объявлений</summary><div class="placeitems">${a.map(r=>`<div class="placeitem">${adLink(r)}<br>${employeeBadge(r)}<br><small>Размещено ${date(r.createdAt)} · ${price(r)}</small><br>${detailButton(r)}</div>`).join('')}</div></details>`).join('')||empty('В наблюдавшихся объявлениях нет дат публикации внутри этого периода.');
 const heat=Array.from({length:7},()=>Array(24).fill(0));for(const r of items){const h=Number(HOUR_FMT.format(new Date(r.createdAt)));heat[weekday(r.createdAt)][h]++;}const max=Math.max(1,...heat.flat());$('publicationHeat').innerHTML='<div class="tablewrap"><table class="heat"><thead><tr><th></th>'+Array.from({length:24},(_,h)=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map((d,i)=>'<tr><th>'+d+'</th>'+heat[i].map(v=>`<td style="background:rgba(20,123,115,${.04+.5*v/max})">${v||'·'}</td>`).join('')+'</tr>').join('')+'</tbody></table></div>';
}
function renderInterval(m){const groups=new Map();for(const e of m.events){let g=groups.get(e.end);if(!g){g={start:e.start,delta:0};groups.set(e.end,g);}g.delta+=e.delta;}const times=[...groups.keys()];if(!times.length){$('intervalButtons').innerHTML='';$('intervalDetail').innerHTML=empty('Сейчас доступен один снимок. После следующего появятся интервалы и списки объявлений с приростом.');return;}
 if(!times.includes(chosenInterval))chosenInterval=times.at(-1);$('intervalButtons').innerHTML=times.map(t=>{const es=groups.get(t);return `<button class="intervalpick ${t===chosenInterval?'active':''}" data-interval="${esc(t)}">${date(es.start)} → ${date(t)}<br><b>+${fmt(es.delta)} просмотров</b></button>`;}).join('');
 const ev=m.events.filter(e=>e.end===chosenInterval).sort((a,b)=>b.delta-a.delta);$('intervalDetail').innerHTML=makeTable(['Агент','Объявление','Начало → конец','Прирост','Статус интервала',''],ev.slice(0,100).map(e=>`<tr><td>${employeeBadge(e.row)}</td><td class="wrap">${adLink(e.row)}</td><td>${date(e.start)}<br>${date(e.end)}</td><td>+${fmt(e.delta)}</td><td>${categoryName[e.category]}</td><td>${detailButton(e.row)}</td></tr>`));
}

function renderGallery(m,sets=organicSets(m)){
 const card=(v)=>kufarStyleCard(v.r,
  v.delta===null?'— · нет двух замеров':'+'+fmt(v.delta)+' просм. за период',
  'Всего: '+fmt(number(v.r.views))+' просмотров',
  'Бесплатно · '+(v.r.createdAt?'размещено '+date(v.r.createdAt):'дата неизвестна'));
 $('organicNewLimit').textContent='Топ-'+(Number($('organicLimit').value)||30);
 $('organicOldLimit').textContent='Топ-'+(Number($('organicLimit').value)||30);
 $('organicNewCount').textContent='· '+fmt(sets.newTotal);
 $('organicOldCount').textContent='· '+fmt(sets.oldTotal);
 $('gallery').innerHTML=sets.newAds.map(card).join('')||empty('Нет новых органических объявлений с подтверждённой датой публикации.');
 $('galleryOld').innerHTML=sets.oldAds.map(card).join('')||empty('Нет ранее опубликованных органических объявлений для выбранного периода.');
}

function renderPromotedGallery(m){
 const promoted=new Map();
 for(const e of m.events){
  if(e.category!=='paid')continue;
  const entry=promoted.get(e.id)||{row:e.row,delta:0};
  entry.delta+=e.delta;entry.row=e.row;promoted.set(e.id,entry);
 }
 const filter=createMatcher(),historical=new Map();
 for(const [id,history] of index.histories){
  const paidRows=history.filter(r=>paid(r)&&day(r.snapshot_at)>=m.from&&day(r.snapshot_at)<=m.to&&filter(r,r.snapshot_at,true));
  if(!paidRows.length)continue;
  const recent=paidRows.at(-1),latest=history.at(-1);
  historical.set(id,{row:latest||recent,first:paidRows[0].snapshot_at,last:recent.snapshot_at,kind:promotionName(recent,index)});
 }
 // Newly activated paid ads are always visible even before there are two
 // consecutive paid observations. They are NOT ranked by an invented growth.
 const filterActivation=createMatcher();
 const newlyActivated=promotionActivations(index,m.from,m.to,filterActivation,preciseBounds)
   .filter(e=>historical.has(e.row.uuid));
 const newIds=new Set(newlyActivated.map(e=>e.row.uuid));
 const confirmed=[...promoted.values()].filter(v=>v.delta>0).sort((a,b)=>b.delta-a.delta);
 const fallback=confirmed.length===0;
 const ranked=fallback?[...historical.values()].sort((a,b)=>String(b.last).localeCompare(String(a.last))).map(x=>({...x,delta:null})):confirmed.map(x=>({...x,...historical.get(x.row.uuid)}));
 const sort=$('promotedSort').value;
 if(sort!=='views')ranked.sort((a,b)=>comparePublication(a.row,b.row,sort));
 const total=ranked.length;
 const rooms=new Map();
 for(const v of ranked){
  const r=v.row,k=String(r.rooms||'?');
  const g=rooms.get(k)||{count:0,delta:0,measured:0};
  g.count++;if(v.delta!==null&&v.delta!==undefined){g.delta+=v.delta;g.measured++;}
  rooms.set(k,g);
 }
 const roomTable=makeTable(['Комнат','Объявлений','Проверенный прирост'],[...rooms].sort((a,b)=>Number(a[0])-Number(b[0])).map(([n,v])=>`<tr><td>${esc(n)}</td><td>${v.count}</td><td>${v.measured?'+'+fmt(v.delta):'—'}</td></tr>`));
 const limit=Number($('promotedLimit').value)||30;
 const items=ranked.slice(0,limit);
 const introduction=fallback?
 `<p class="muted">За период замечено ${fmt(total)} объявлений с платным статусом. Пока нет достаточных проверенных интервалов для рейтинга по эффективности. Ниже — история рекламы, начиная с недавно замеченных; это НЕ рейтинг по просмотрам.</p>`:
 `<p class="muted">ТОП-${Math.min(limit,total)} по достоверному приросту просмотров в платных интервалах. Открытия номера Realt не предоставляет.</p>`;
 // Display immediately observable figures, without postponing a card until
 // a second paid snapshot exists. Count only intervals where both samples
 // are paid; transitions from free to paid stay visibly unallocated.
 const shownNew=newlyActivated.slice(0,40),newGrowth=paidGrowthAfter(m.events,shownNew);
 const newCards=shownNew.map(e=>{
   const latest=historical.get(e.row.uuid)?.row||e.row;
   const measured=newGrowth.get(e),growth=measured.count?measured.sum:null;
   const totalViews=number(latest.views);
   return kufarStyleCard(latest,
     growth===null?'Прирост при рекламе: пока не измерен':'Прирост при рекламе: +'+fmt(growth),
     'Просмотры всего: '+(totalViews===null?'—':fmt(totalViews))+(growth===null?' · включение уже зафиксировано':' · подтверждено между платными замерами'),
     'Включение между '+date(e.from)+' и '+date(e.to)+' · '+esc(promotionName(latest,index))
   );
 }).join('');
 const pendingHeading=newlyActivated.length?'<h3>Новые включения продвижения · '+fmt(newlyActivated.length)+'</h3><p class="muted">Количество просмотров показывается сразу с первого платного снимка. Прирост уточняется по следующим обходам; просмотры в интервале переключения тарифа не приписываются рекламе.</p><div class="cgrid">'+newCards+'</div>':'';
 $('promotedGallery').innerHTML=introduction+
 '<div class="cgrid">'+items.map(v=>kufarStyleCard(v.row,
  v.delta===null?'Прирост: —':'+'+fmt(v.delta)+' просм.',
  v.delta===null?'Достоверного прироста ещё нет':'При продвижении',
  (v.first?'Реклама с '+date(v.first)+' до '+date(v.last):'Наблюдаемая реклама')+' · '+esc(v.kind||label(v.row))
 )).join('')+'</div>'+(items.length?'':empty('Не найдено подходящих объявлений с продвижением.'))+'<details><summary>Новые включения продвижения · '+fmt(newlyActivated.length)+'</summary>'+pendingHeading+'</details><details><summary>По комнатности</summary>'+roomTable+'</details>';

}

let photoPending=null;
async function loadPhotos(){if(!currentModel)return;if(photoPending)return photoPending;photoPending=loadPhotosOnce().finally(()=>{photoPending=null;});return photoPending;}
async function loadPhotosOnce(){if(photoLoaded){if(activeView==='ads')renderTable(currentModel);else if(activeView==='leaders')renderPromotedGallery(currentModel);else if(activeView==='demand')renderDemand();else renderGallery(currentModel);return;}$('photoStatus').textContent='Загружаем обложки объявлений…';try{
 const manifestResponse=await fetch(ROOT+'photo_manifest.json?refresh='+Date.now(),{cache:'no-store'});
 if(manifestResponse.ok){
  const manifest=await manifestResponse.json();
  photos=new Map(Object.entries(manifest.images||{}).filter(([,images])=>Array.isArray(images)&&images.length&&images.every(u=>typeof u==='string'&&u.startsWith('https://'))));
  photoDate=manifest.snapshot_at;photoDates=manifest.dates||{};photoLoaded=true;
  if(currentModel){
    if(activeView==='ads')renderTable(currentModel);
    if(activeView==='leaders')renderPromotedGallery(currentModel);
    if(activeView==='works')renderGallery(currentModel);
    if(activeView==='demand')renderDemand();
  }
  $('photoStatus').textContent=collectionFreshness(photoDate).stale
   ? '⚠ Ссылки на фотографии устарели: снимок от '+date(photoDate)+'. Изображения и объявления не подтверждены свежим обходом Realt.'
   : 'Фотографии получены из свежего снимка Realt от '+date(photoDate)+'.';
  return;
 }
 const listResponse=await fetch('https://api.github.com/repos/antonina-katlinskaya/realt-collector/contents/data/raw');if(!listResponse.ok)throw Error('Список снимков: HTTP '+listResponse.status);const files=await listResponse.json();const end=currentModel.end||index.times.at(-1),stamp=new Date(end).toISOString().slice(0,16).replace('T','_').replace(':','-');const candidates=files.filter(f=>f.type==='file'&&/\.json(?:\.gz)?$/.test(f.name)&&f.name.slice(0,16)<=stamp).sort((a,b)=>b.name.localeCompare(a.name));if(!candidates.length)throw Error('Нет сырого снимка в выбранном периоде');const file=candidates[0];const response=await fetch(file.download_url);if(!response.ok)throw Error('Сырой снимок: HTTP '+response.status);let raw;if(file.name.endsWith('.gz')){if(typeof DecompressionStream==='undefined')throw Error('Браузер не поддерживает распаковку gzip');const decoded=response.body.pipeThrough(new DecompressionStream('gzip'));raw=await new Response(decoded).json();}else raw=await response.json();photos=new Map((raw.minsk_mir_objects||[]).map(o=>[o.uuid,(o.images||[]).filter(u=>typeof u==='string'&&/^https:\/\//.test(u))]).filter(([,images])=>images.length));photoDate=raw.snapshot_at;photoLoaded=true;if(activeView==='leaders')renderPromotedGallery(currentModel);if(activeView==='ads')renderTable(currentModel);$('photoStatus').textContent=(collectionFreshness(photoDate).stale?'⚠ Фото из устаревшего снимка '+date(photoDate)+'. Актуальность не подтверждена. ':'Фотографии из сохранённого снимка '+date(photoDate)+'. ')+'В рейтинге учитываются только наблюдаемые интервалы.';if(activeView==='demand')renderDemand();else if(activeView==='works')renderGallery(currentModel);
 }catch(e){$('photoStatus').textContent='Не удалось загрузить фотографии: '+e.message;}finally{}}
function detailExtras(id){
 if(!currentModel)return;
 const ev=currentModel.events.filter(e=>e.id===id),changes=currentModel.changes.filter(c=>c.id===id);
 const split=['paid','free','unknown'].map(cat=>{const es=ev.filter(e=>e.category===cat);return `<div class="card"><div>${categoryName[cat]}</div><strong>${es.length?'+'+fmt(totalEvents(es)):'—'}</strong><small>${es.length} сопоставимых интервалов</small></div>`;}).join('');
 const html=`<section class="panel"><h3>Прирост за выбранный период</h3><div class="detailgrid">${split}</div><p class="muted tiny">Пусто означает отсутствие сопоставимого интервала. Нули появляются только при двух полученных одинаковых счётчиках.</p>${makeTable(['Начало','Конец','Прирост','Статус'],ev.map(e=>`<tr><td>${date(e.start)}</td><td>${date(e.end)}</td><td>+${fmt(e.delta)}</td><td>${categoryName[e.category]}</td></tr>`))}<h3>Изменения за период</h3>${changesHTML(changes).replace(/<button data-detail="[^"]+">История<\/button>/g,'')}</section>`;
 $('detail').insertAdjacentHTML('beforeend',html);
}
$('employeeAds').addEventListener('click',e=>{const b=e.target.closest('[data-ad-group-page]');if(!b||b.disabled||!currentModel)return;const [group,next]=b.dataset.adGroupPage.split(':').map(Number);if(!Number.isInteger(group)||group<0||group>2||!Number.isInteger(next)||next<0)return;adGroupPages[group]=next;renderTable(currentModel);$('employeeAds').querySelector('[data-ad-group="'+group+'"]')?.scrollIntoView({block:'start'});});
function activateView(view){if(view!=='ads'&&employeeLink){employeeLink=null;$('agent').value='';cachedModelKey='';} $('methods').hidden=view==='promotion';const changed=activeView!==view;activeView=view;for(const x of document.querySelectorAll('[data-section]'))x.hidden=x.dataset.section!==view;for(const b of $('views').querySelectorAll('button'))b.classList.toggle('active',b.dataset.view===view);if(changed&&index){render();if(view==='demand'){const d=demandDates();restoreArchiveRange(d.from,d.to);}if(['works','leaders','ads','demand'].includes(view)&&!photoLoaded)loadPhotos();}}
for(const id of ['organicSort','promotedSort'])$(id).addEventListener('change',render);
$('organicLimit').addEventListener('change',()=>{if(index)render();});
$('promotedLimit').addEventListener('change',()=>{if(index)render();});

$('demandPeriods').onclick=e=>{
 const button=e.target.closest('[data-demand-period]');if(!button)return;
 demandPeriod=button.dataset.demandPeriod;demandVisible=40;demandExpandedKey=null;
 if(demandPeriod==='custom'){if(!$('demandFrom').value)$('demandFrom').value=shiftedDay(4);if(!$('demandTo').value)$('demandTo').value=shiftedDay(0);}
 renderDemand();const d=demandDates();restoreArchiveRange(d.from,d.to);
};
for(const name of ['demandFrom','demandTo'])$(name).addEventListener('change',()=>{
 if(demandPeriod!=='custom')return;
 demandVisible=40;demandExpandedKey=null;renderDemand();const d=demandDates();restoreArchiveRange(d.from,d.to);
});
$('demandModes').onclick=e=>{const b=e.target.closest('[data-demand-mode]');if(!b)return;demandMode=b.dataset.demandMode;demandVisible=40;demandExpandedKey=null;renderDemand();};
$('demandMetrics').onclick=e=>{const b=e.target.closest('[data-demand-metric]');if(!b)return;demandMetric=b.dataset.demandMetric;demandVisible=40;demandExpandedKey=null;renderDemand();};
$('demandTable').addEventListener('click',e=>{
 const button=e.target.closest('button[data-demand-expand]');if(!button)return;
 const key=button.dataset.demandExpand;
 demandExpandedKey=demandExpandedKey===key?null:key;
 renderDemand();
 const same=[...$('demandTable').querySelectorAll('button[data-demand-expand]')].find(x=>x.dataset.demandExpand===key);
 if(same)same.focus({preventScroll:true});
});
$('demandMore').onclick=()=>{demandVisible+=40;renderDemand();};

$('views').onclick=e=>{const b=e.target.closest('[data-view]');if(b)activateView(b.dataset.view);};
$('multiAgents').onchange=()=>{$('agent').value='';page=0;render();};
$('reset').onclick=()=>{for(const id of ['agent','promo','quarter','company','rooms','house','areaMin','areaMax','search'])$(id).value='';for(const x of document.querySelectorAll('#multiAgents input'))x.checked=false;page=0;render();};

$('intervalButtons').onclick=e=>{const b=e.target.closest('[data-interval]');if(b){chosenInterval=b.dataset.interval;renderInterval(currentModel);}};

for(const id of ['areaMin','areaMax'])$(id).addEventListener('input',()=>{page=0;render();});
document.addEventListener('click',e=>{const retry=e.target.closest('[data-photo-retry]');if(retry){e.preventDefault();e.stopPropagation();const id=retry.dataset.photoRetry,url=photos.get(id)?.[0];if(!url)return;const img=document.createElement('img');img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.dataset.photoId=id;img.dataset.photoIndex='0';img.src=url;img.alt='Фото объявления';retry.closest('.photo-retry')?.replaceWith(img);return;}const b=e.target.closest('[data-detail]');if(b&&!b.closest('#listings')&&!b.closest('#drawer')&&!e.target.closest('a[href]'))showDetail(b.dataset.detail);const a=e.target.closest('[data-select-agent]');if(a){$('agent').value=a.dataset.selectAgent;for(const x of $('multiAgents').querySelectorAll('input'))x.checked=false;page=0;render();activateView('ads');}});

function updateEmployeeSummary(){
 const selected=checks('multiAgents'),single=$('agent').value;
 $('employeeSummary').textContent=selected.size?'Выбрано: '+selected.size:single?$('agent').selectedOptions[0]?.textContent.split(' · ')[0]||'Сотрудник':'Все сотрудники';
 for(const b of $('roomChips').querySelectorAll('button'))b.classList.toggle('active',b.dataset.rooms===$('rooms').value);
 for(const b of $('companyChips').querySelectorAll('button'))b.classList.toggle('active',b.dataset.company===$('company').value);
}
function renderCompanyChips(){
 const company=$('company'),selected=company.value;
 company.innerHTML='<option value="">Все</option><option value="etazhi">Этажи</option><option value="bir_bay">Бир Бай</option><option value="tvoya_stolitsa">Твоя столица</option>';
 company.value=selected;
 $('companyChips').innerHTML=[...$('company').options].map(o=>`<button data-company="${esc(o.value)}" class="${o.selected?'active':''}">${esc(o.value?(/ЭТАЖИ/i.test(o.textContent)?'Этажи':o.textContent):'Все')}</button>`).join('');
}
function closeEmployeeDropdown(){$('employeeDropdown').open=false;}
$('closeEmployees').onclick=()=>{closeEmployeeDropdown();$('employeeSummary').focus();};
$('clearEmployees').onclick=()=>{for(const x of $('multiAgents').querySelectorAll('input'))x.checked=false;$('agent').value='';page=0;render();};
$('employeeSearch').oninput=()=>{const term=$('employeeSearch').value.trim().toLocaleLowerCase('ru');for(const label of $('multiAgents').querySelectorAll('label'))label.hidden=!label.textContent.toLocaleLowerCase('ru').includes(term);};
$('employeeDropdown').addEventListener('toggle',()=>{if(!$('employeeDropdown').open){$('employeeSearch').value='';for(const label of $('multiAgents').querySelectorAll('label'))label.hidden=false;}});
$('filterBox').addEventListener('toggle',()=>{if(!$('filterBox').open)closeEmployeeDropdown();});
document.addEventListener('pointerdown',e=>{if(!$('employeeDropdown').contains(e.target))closeEmployeeDropdown();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('employeeDropdown').open){closeEmployeeDropdown();$('employeeSummary').focus();}});
$('companyChips').onclick=e=>{const b=e.target.closest('[data-company]');if(!b)return;$('company').value=b.dataset.company;$('company').dispatchEvent(new Event('change'));};
$('roomChips').onclick=e=>{const b=e.target.closest('[data-rooms]');if(!b)return;$('rooms').value=$('rooms').value===b.dataset.rooms?'':b.dataset.rooms;$('rooms').dispatchEvent(new Event('change'));};
$('promoEmployeeChips').onclick=e=>{const b=e.target.closest('[data-promo-agent]');if(!b)return;promoEmployee=b.dataset.promoAgent;if(promoSummary)renderPromoAds(promoSummary);};
$('promoChartLegend').onclick=e=>{const b=e.target.closest('[data-promo-line]');if(!b)return;const id=b.dataset.promoLine;if(promoHiddenLines.has(id))promoHiddenLines.delete(id);else promoHiddenLines.add(id);if(promoSummary)renderPromoChart(promoSummary);};

$('employeeTable').addEventListener('click',e=>{
 const toggle=e.target.closest('#toggleInactiveEmployees');
 if(toggle){const showing=toggle.getAttribute('aria-expanded')!=='true';toggle.setAttribute('aria-expanded',String(showing));for(const row of $('employeeTable').querySelectorAll('.employee-inactive'))row.hidden=!showing;toggle.textContent=(showing?'▼ Свернуть':'▶ Показать')+' остальных сотрудников без размещений ('+$('employeeTable').querySelectorAll('.employee-inactive').length+')';return;}
 const row=e.target.closest('[data-employee]');if(row)openEmployeeInline(row.dataset.employee);
});
$('periodLeaders').addEventListener('click',e=>{const b=e.target.closest('[data-inline-employee]');if(b)openEmployeeInline(b.dataset.inlineEmployee);});
function openEmployeeInline(id){if(!index||!id)return;employeeLink=id;$('agent').value=id;for(const x of $('multiAgents').querySelectorAll('input'))x.checked=false;cachedModelKey='';$('sort').value='growth';page=0;const previous=activeView;activateView('ads');if(previous==='ads')render();if(!photoLoaded)loadPhotos();}
$('backEmployees').onclick=()=>{employeeLink=null;$('agent').value='';cachedModelKey='';activateView('employees');};
if(employeeLink){
 $('sort').value='growth';
 const validDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')&&Number.isFinite(Date.parse(value));
 const from=linkedParams.get('from'),to=linkedParams.get('to');
 if(validDate(from)&&validDate(to)&&from<=to){
   $('from').value=from;$('to').value=to;quickPeriod='custom';
   linkedDays=new Set(linkedParams.getAll('date').filter(validDate));
 }
 document.querySelector('[data-section="ads"]').classList.add('employee-ads-view');
 $('employeeAds').hidden=false;$('employeeAdsTitle').hidden=false;
 applyQuickPeriod();
 activateView('ads');
 load().then(()=>{if(index&&!photoLoaded)loadPhotos();});
}else{
 applyQuickPeriod();
 activateView(location.hash==='#competitor-watch'?'competitors':location.hash==='#promotion'?'promotion':location.hash==='#top-promotion'?'leaders':'employees');
 load();
}
// Poll the tiny committed checkpoint, not the full historical CSV on every tick.
// Opera may pause background tabs: catch up immediately when a tab becomes visible.
async function checkForUpdates(){
 if(document.hidden||autoCheckBusy||$('refresh').disabled)return;
 const now=Date.now();
 if(now-lastAutoCheckStarted<15000)return; // deduplicate focus/pageshow/visibility events
 lastAutoCheckStarted=now;autoCheckBusy=true;
 try{
  const response=await fetch(ROOT+'collection_state.json?refresh='+now,{cache:'no-store'});
  if(!response.ok)throw Error('Проверка снимка: HTTP '+response.status);
  const state=await response.json();
  if(state.complete!==true)throw Error('Последний снимок ещё не завершён');
  if(snapshotNeedsReload(state,index?.times.at(-1))){
    await load();
    if(snapshotNeedsReload(state,index?.times.at(-1)))throw Error('Новый снимок опубликован, но страница не смогла его загрузить');
  }
  lastAutoCheckSucceeded=Date.now();lastAutoCheckError='';
 }catch(error){
  lastAutoCheckError='Ошибка автоматической проверки: '+(error?.message||String(error));
 }finally{autoCheckBusy=false;updateFreshness();}
}
requestBlockedArchive();
setInterval(updateFreshness,60000);
setInterval(checkForUpdates,60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkForUpdates();});
window.addEventListener('focus',checkForUpdates);
window.addEventListener('pageshow',()=>{if(!document.hidden)checkForUpdates();});
}



