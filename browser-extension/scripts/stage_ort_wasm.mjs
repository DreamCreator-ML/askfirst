// Stage a pre-existing trusted onnxruntime-web package. Node built-ins only;
// no downloads, no running package code, no browser/API calls.
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  realpathSync, renameSync, rmSync, writeFileSync
} from 'node:fs';
import {createHash} from 'node:crypto';
import {basename, dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const ENTRY='ort.wasm.min.mjs';
const PACKAGE='onnxruntime-web';
const MANIFEST='ort-assets.sha256';
const GLUE=/^ort-wasm-[a-z0-9][a-z0-9.-]*\.mjs$/u;
const MANAGED=/^ort-wasm-[a-z0-9][a-z0-9.-]*\.(?:mjs|wasm)$/u;
const wasmHeader=Buffer.from([0,97,115,109,1,0,0,0]);
const root=fileURLToPath(new URL('../',import.meta.url));
const hash=b=>createHash('sha256').update(b).digest('hex');
function plainFile(path){
  const s=lstatSync(path);
  if(!s.isFile()||s.isSymbolicLink())throw new Error('not a regular local file: '+path);
  return readFileSync(path);
}
function under(a,b){
  const r=relative(a,b);
  return !isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep);
}
function findDist(input){
  const hints=input?[resolve(input)]:[
    resolve('node_modules',PACKAGE),resolve(root,'node_modules',PACKAGE),resolve(root,'..','node_modules',PACKAGE)
  ];
  for(const p of hints){
    for(const d of [join(p,'dist'),p]){
      if(existsSync(join(d,ENTRY)))return realpathSync(d);
    }
  }
  throw new Error('no existing local '+ENTRY+'; specify package root or dist path explicitly. Nothing was downloaded.');
}
function readBundle(dist){
  const entry=plainFile(join(dist,ENTRY));
  const source=entry.toString('utf8');
  if(entry.length<4096||!source.includes('InferenceSession'))throw new Error('not an ORT WASM entry: '+ENTRY);
  const references=[...new Set(source.match(/\bort-wasm-[a-z0-9][a-z0-9.-]*\.mjs\b/gu)??[])];
  const chosen=references.length?references:['ort-wasm-simd-threaded.mjs'];
  const bundle=new Map([[ENTRY,entry]]);
  for(const name of chosen.sort()){
    if(!GLUE.test(name))throw new Error('invalid ORT glue filename: '+name);
    const glue=plainFile(join(dist,name));
    if(glue.length<512)throw new Error('invalid ORT glue: '+name);
    const wasmName=name.slice(0,-4)+'.wasm';
    const wasm=plainFile(join(dist,wasmName));
    if(wasm.length<65536||!wasm.subarray(0,8).equals(wasmHeader)||!WebAssembly.validate(wasm))
      throw new Error('invalid WASM module: '+wasmName);
    bundle.set(name,glue);bundle.set(wasmName,wasm);
  }
  return bundle;
}
// destination is injectable for an offline fixture test; CLI always goes to extension/models/runtime.
export function stageOrtWasm(input, destination=join(root,'models','runtime')){
  const dist=findDist(input);
  destination=resolve(destination);
  const parent=realpathSync(dirname(destination));
  const target=join(parent,basename(destination));
  if(under(dist,target)||under(target,dist))throw new Error('source and destination must be disjoint');
  const bundle=readBundle(dist);
  const old=existsSync(target);
  if(old && !lstatSync(target).isDirectory())throw new Error('runtime output must be an ordinary directory');
  const txn=mkdtempSync(join(parent,'.ort-stage-'));
  const next=join(txn,'new'), backup=join(txn,'previous');
  try{
    if(old){
      // Preserve documentation or unrelated files, never follow symlinks.
      cpSync(target,next,{recursive:true,filter:p=>{
        if(lstatSync(p).isSymbolicLink())throw new Error('symlink in existing runtime: '+p);
        const name=relative(target,p);
        return !([ENTRY,MANIFEST].includes(name)||MANAGED.test(name));
      }});
    }else mkdirSync(next);
    const rows=[];
    for(const [name,data] of bundle){
      const dest=join(next,name);
      writeFileSync(dest,data,{flag:'wx'});
      const digest=hash(data);
      if(hash(readFileSync(dest))!==digest)throw new Error('copy verification disagrees: '+name);
      rows.push({name,bytes:data.length,sha256:digest});
    }
    writeFileSync(join(next,MANIFEST),rows.map(r=>r.sha256+'  '+r.name).join('\n')+'\n',{flag:'wx'});
    if(old)renameSync(target,backup);
    try{renameSync(next,target);}
    catch(err){
      if(old){
        try{renameSync(backup,target);}
        catch(rollback){throw new AggregateError([err,rollback],'restore previous runtime from '+backup);}
      }
      throw err;
    }
    if(old)rmSync(backup,{recursive:true});
    return rows;
  } finally {
    if(!existsSync(backup))rmSync(txn,{recursive:true,force:true});
  }
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  try{
    if(process.argv.length>3)throw new Error('usage: node extension/scripts/stage_ort_wasm.mjs [existing onnxruntime-web package root or dist]');
    for(const row of stageOrtWasm(process.argv[2]))console.log(row.sha256,row.name,row.bytes+' B');
    console.log('Local runtime staged; structural checks only. Enable ONNX and smoke-test real Chrome.');
  }catch(error){console.error(error.message);process.exitCode=1;}
}
