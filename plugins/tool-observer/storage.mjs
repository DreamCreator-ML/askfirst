import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
export const validHost=h=>h==='codex'||h==='ag';
export function dir(h){
 if(!validHost(h))throw Error();
 const base=process.platform==='win32'?process.env.LOCALAPPDATA:(process.env.XDG_STATE_HOME||path.join(os.homedir(),'.local','state'));
 if(!base||!path.isAbsolute(base))throw Error();
 return path.join(base,'AskFirst-Observer-v1',h);
}
export function safeDir(d){const s=fs.lstatSync(d);if(!s.isDirectory()||s.isSymbolicLink())throw Error();}
export function read(d,file,limit){
 const p=path.join(d,file),s=fs.lstatSync(p);
 if(!s.isFile()||s.isSymbolicLink()||s.size>limit)throw Error();
 return fs.readFileSync(p,'utf8');
}
export const digest=(...v)=>crypto.createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,32);
export function put(d,name,data){ // tmp must be new; never open an existing path for writing
 const tmp=path.join(d,'stage.tmp');fs.writeFileSync(tmp,data,{flag:'wx',mode:0o600});
 try{fs.renameSync(tmp,path.join(d,name));}finally{try{fs.unlinkSync(tmp)}catch{}}
}
export function guarded(d,fn){ // no polling, retries, or waiting on a busy lock
 safeDir(d);const lock=path.join(d,'writer.lock');fs.mkdirSync(lock,{mode:0o700});
 try{return fn()}finally{fs.rmdirSync(lock)}
}
export function policy(d){
 const p=JSON.parse(read(d,'enabled.json',320));if(!/^[a-f0-9]{32}$/.test(p.salt)||!/^[a-f0-9]{32}$/.test(p.verifier)||!Number.isSafeInteger(p.until)||Date.now()>p.until)throw Error();
 return p;
}
export function rows(d,file){try{return read(d,file,8192)}catch(e){if(e.code==='ENOENT')return '';throw e}}
export function append(d,item){
 const line=JSON.stringify(item)+'\n',old=rows(d,'events.ndjson');
 if(Buffer.byteLength(old+line)>8192){put(d,'previous.ndjson',old);put(d,'events.ndjson',line)}
 else put(d,'events.ndjson',old+line);
}
