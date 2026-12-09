'use strict';
// A separate, lossless read model. Source CSVs and collector are never modified.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {parseCSV}=require('../../docs/dashboard.js');
const sha256=b=>crypto.createHash('sha256').update(b).digest('hex');
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim();
function encode(rows){
  if(!rows.length)return {v:1,h:[],d:[],r:[]};
  const h=Object.keys(rows[0]),d=[],lookup=new Map(),refs=new Map(),states=[],r=[];
  const intern=v=>{if(lookup.has(v))return lookup.get(v);const i=d.length;lookup.set(v,i);d.push(v);return i;};
  for(const row of rows){
    assert.deepEqual(Object.keys(row),h);
    const values=h.map(k=>intern(row[k]));
    let i=refs.get(row.uuid);
    if(i===undefined){i=states.length;refs.set(row.uuid,i);states.push(values);r.push([i,values]);continue;}
    const old=states[i],changes=[];
    for(let k=0;k<h.length;k++)if(values[k]!==old[k])changes.push(k,values[k]);
    states[i]=values;
    r.push([i,...changes]);
  }
  return {v:1,h,d,r};
}
// Compare the actual compressed readback to every original row, in original order.
function verify(bytes,rows){
  const p=JSON.parse(zlib.gunzipSync(bytes).toString('utf8'));
  assert.equal(p.v,1);assert.equal(p.r.length,rows.length);
  const states=[];
  for(let n=0;n<p.r.length;n++){
    const rec=p.r[n],i=rec[0];let state;
    if(Array.isArray(rec[1])){assert.equal(i,states.length);state=rec[1].slice();states.push(state);}
    else {state=states[i];assert.ok(state);assert.equal(rec.length%2,1);for(let j=1;j<rec.length;j+=2)state[rec[j]]=rec[j+1];}
    assert.deepEqual(p.h,Object.keys(rows[n]));
    assert.equal(state.length,p.h.length);
    for(let k=0;k<p.h.length;k++)assert.equal(p.d[state[k]],rows[n][p.h[k]]);
  }
}
function main(){
  const target=process.argv[2];if(!target||!fs.existsSync(target))throw Error('Missing isolated output directory');
  const source='data/snapshots',manifestPath=path.join(target,'manifest.json'),output=path.join(target,'snapshots');
  fs.mkdirSync(output,{recursive:true});
  const old=fs.existsSync(manifestPath)?JSON.parse(fs.readFileSync(manifestPath,'utf8')):{v:1,files:{}};
  assert.equal(old.v,1);assert.ok(old.files);
  const cutoff=new Date(Date.now()+3*3600000-86400000).toISOString().slice(0,10);
  const files=fs.readdirSync(source).filter(n=>/^\d{4}-\d{2}-\d{2}\.csv\.gz$/.test(n)&&n.slice(0,10)<cutoff).sort();
  const available=new Set(files.map(n=>n.slice(0,10)));
  // Never silently remove a previously verified date from the compact branch.
  for(const day of Object.keys(old.files))assert.ok(available.has(day),'Previously archived source missing: '+day);
  const next={};let changed=0,original=0,compact=0,rowsTotal=0;
  for(const name of files){
    const day=name.slice(0,10),src=source+'/'+name,sourceBlob=git('rev-parse','HEAD:'+src);
    const destName=day+'.delta.json.gz',dest=path.join(output,destName),prior=old.files[day];
    if(prior?.sourceBlob===sourceBlob&&fs.existsSync(dest)&&sha256(fs.readFileSync(dest))===prior.sha256){next[day]=prior;}
    else{
      const data=fs.readFileSync(src),rows=parseCSV(zlib.gunzipSync(data).toString('utf8'));
      const encoded=zlib.gzipSync(JSON.stringify(encode(rows)),{level:6});
      fs.writeFileSync(dest+'.tmp',encoded);
      const readback=fs.readFileSync(dest+'.tmp');verify(readback,rows);
      fs.renameSync(dest+'.tmp',dest);
      next[day]={file:'snapshots/'+destName,sourceBlob,sourceSha256:sha256(data),sha256:sha256(readback),rows:rows.length,originalBytes:data.length,compactBytes:readback.length};
      changed++;
      console.log(JSON.stringify({day,rows:rows.length,originalBytes:data.length,compactBytes:readback.length,exact:true}));
    }
    const p=next[day];original+=p.originalBytes;compact+=p.compactBytes;rowsTotal+=p.rows;
    if(global.gc)global.gc();
  }
  if(changed||!fs.existsSync(manifestPath)){
    const manifest={v:1,sourceCommit:git('rev-parse','HEAD'),generatedAt:new Date().toISOString(),files:next};
    fs.writeFileSync(manifestPath+'.tmp',JSON.stringify(manifest,null,2)+'\n');
    fs.renameSync(manifestPath+'.tmp',manifestPath);
  }
  console.log(JSON.stringify({days:files.length,changed,rows:rowsTotal,originalBytes:original,compactBytes:compact,savedPercent:original?+((1-compact/original)*100).toFixed(1):0,sourceModified:false}));
}
if(require.main===module)main();
module.exports={encode,verify};
