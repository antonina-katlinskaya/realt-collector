'use strict';
// Exact, optional derived-history reader. Original CSV is always the fallback.
(function(root){
  const ROOT='https://raw.githubusercontent.com/antonina-katlinskaya/realt-collector/analytics-compact-v1/';
  const SOURCE='https://api.github.com/repos/antonina-katlinskaya/realt-collector/contents/data/snapshots?ref=main';
  const expected=["snapshot_at","agency","uuid","code","userUuid","contactName","contactEmail","contactPhone","is_central_only","agencyName","quarter","streetName","houseNumber","address","metroStationName","price","priceCurrency","pricePerM2","priceChangeDirection","priceChangeDate","areaTotal","rooms","storey","storeys","buildingYear","availableQuarter","paymentStatus","payment_label","customSorting","isObjectInRealtyDeal","has3dTour","hasVideo","createdAt","updatedAt","views","title","observed_at"];
  let manifestPromise=null;
  function decode(p){
    if(!p||p.v!==1||!Array.isArray(p.h)||!Array.isArray(p.d)||!Array.isArray(p.r))throw Error('Invalid compact history format');
    const h=p.h,d=p.d,states=[],out=[];
    if(h.some(x=>typeof x!=='string')||new Set(h).size!==h.length||d.some(x=>typeof x!=='string'))throw Error('Invalid compact history schema');
    const known=h.length===expected.length&&h.every((x,i)=>x===expected[i]);
    const validValue=i=>Number.isSafeInteger(i)&&i>=0&&i<d.length;
    for(const rec of p.r){
      if(!Array.isArray(rec)||!Number.isSafeInteger(rec[0])||rec[0]<0)throw Error('Invalid compact record');
      const i=rec[0];let state;
      if(Array.isArray(rec[1])){
        if(i!==states.length||rec.length!==2||rec[1].length!==h.length||!rec[1].every(validValue))throw Error('Invalid base record');
        state=rec[1].slice();states.push(state);
      }else{
        state=states[i];
        if(!state||rec.length%2!==1)throw Error('Invalid delta record');
        for(let j=1;j<rec.length;j+=2){
          const k=rec[j],v=rec[j+1];
          if(!Number.isSafeInteger(k)||k<0||k>=h.length||!validValue(v))throw Error('Invalid delta field');
          state[k]=v;
        }
      }
      const v=state.map(i=>d[i]);
      out.push(known?{snapshot_at:v[0],agency:v[1],uuid:v[2],code:v[3],userUuid:v[4],contactName:v[5],contactEmail:v[6],contactPhone:v[7],is_central_only:v[8],agencyName:v[9],quarter:v[10],streetName:v[11],houseNumber:v[12],address:v[13],metroStationName:v[14],price:v[15],priceCurrency:v[16],pricePerM2:v[17],priceChangeDirection:v[18],priceChangeDate:v[19],areaTotal:v[20],rooms:v[21],storey:v[22],storeys:v[23],buildingYear:v[24],availableQuarter:v[25],paymentStatus:v[26],payment_label:v[27],customSorting:v[28],isObjectInRealtyDeal:v[29],has3dTour:v[30],hasVideo:v[31],createdAt:v[32],updatedAt:v[33],views:v[34],title:v[35],observed_at:v[36]}:Object.fromEntries(h.map((k,j)=>[k,v[j]])));
    }
    return out;
  }
  async function getManifest(){
    if(!manifestPromise)manifestPromise=(async()=>{
      try{
        const opts={cache:'no-cache',signal:AbortSignal.timeout(10000)};
        const [m,s]=await Promise.all([fetch(ROOT+'manifest.json',opts),fetch(SOURCE,opts)]);
        if(!m.ok||!s.ok)return null;
        const manifest=await m.json(),source=await s.json();
        if(manifest.v!==1||!manifest.files||!Array.isArray(source))return null;
        const refs=new Map(source.filter(f=>f.type==='file').map(f=>[f.name,f.sha]));
        return {files:manifest.files,refs};
      }catch{return null;}
    })();
    return manifestPromise;
  }
  function reset(){manifestPromise=null;}
  async function getDay(day){
    try{
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!globalThis.crypto?.subtle||typeof DecompressionStream==='undefined')return null;
      const manifest=await getManifest(),meta=manifest?.files?.[day];
      if(!meta||meta.file!=='snapshots/'+day+'.delta.json.gz'||meta.sourceBlob!==manifest.refs.get(day+'.csv.gz')||!/^[a-f0-9]{64}$/.test(meta.sha256))return null;
      const response=await fetch(ROOT+meta.file+'?sha='+meta.sha256,{cache:'force-cache',signal:AbortSignal.timeout(20000)});
      if(!response.ok)return null;
      const bytes=await response.arrayBuffer();
      if(bytes.byteLength!==meta.compactBytes)return null;
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
      if(digest!==meta.sha256)return null;
      const text=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
      const rows=decode(JSON.parse(text));
      return rows.length===meta.rows?rows:null;
    }catch{return null;}
  }
  const api={decode,getDay,reset};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.RealtCompactHistory=api;
})(globalThis);
