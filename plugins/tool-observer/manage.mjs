// Operator-side terminal only. Never register this file as a hook. No host config modifications.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dir,safeDir,read,rows,policy,put,guarded,digest,validHost} from './storage.mjs';
import {TAG,testPrompt} from './rules.mjs';
const [act='preview',h='codex',tag]=process.argv.slice(2);
function say(s){process.stdout.write(s+'\n')}
function absent(d,f){try{fs.lstatSync(path.join(d,f));return false}catch(e){if(e.code==='ENOENT')return true;throw e}}
function run(){
 if(!validHost(h))throw Error();const d=dir(h),parent=path.dirname(d);
 if(act==='preview'){
  const script=fileURLToPath(new URL('./observe.mjs',import.meta.url)),exe=process.execPath;
  if([script,exe].some(x=>/["`$%&!^<>|\r\n]/.test(x)))throw Error();
  const cmd=phase=>({type:'command',command:`${/\s/.test(exe) ? "node" : exe.replaceAll("\\","/")} "${script.replaceAll('\\','/')}" ${h} ${phase}`,timeout:2});
  say(JSON.stringify(h==='ag'?{'askfirst-observer':{PreToolUse:[{matcher:'.*',hooks:[cmd('tool')]}]}}:
     {hooks:{UserPromptSubmit:[{hooks:[cmd('prompt')]}],PreToolUse:[{matcher:'.*',hooks:[cmd('tool')]}]}},null,2));return;
 }
 if(act==='enable'){
  fs.mkdirSync(parent,{recursive:true,mode:0o700});safeDir(parent);
  if(!fs.existsSync(d))fs.mkdirSync(d,{mode:0o700});safeDir(d);
  guarded(d,()=>{
   if(!absent(d,'enabled.json'))throw Error();
   const n=crypto.randomBytes(16).toString('hex'),salt=crypto.randomBytes(16).toString('hex');
   put(d,'ledger.json','{"turns":[],"spent":[]}');
   put(d,'enabled.json',JSON.stringify({salt,verifier:digest(salt,'probe',n),until:Date.now()+15*60000}));
   say('15 分钟观察窗；标记只显示这一次：'+n+'\n复制为一条用户消息：\n'+testPrompt(n));
  });return;
 }
 safeDir(parent);safeDir(d);
 if(act==='disable'){
  guarded(d,()=>{if(!absent(d,'enabled.json'))fs.unlinkSync(path.join(d,'enabled.json'));if(!absent(d,'ledger.json'))fs.unlinkSync(path.join(d,'ledger.json'))});
  say('OFF');return;
 }
 if(act==='check'&&TAG.test(tag??'')){
  const cfg=policy(d),hash=digest(cfg.salt,'probe',tag);
  if(hash!==cfg.verifier)throw Error();
  const result=[rows(d,'previous.ndjson'),rows(d,'events.ndjson')].join('').trim().split('\n').filter(Boolean).map(x=>JSON.parse(x)).filter(x=>x.probe===hash);
  say(JSON.stringify(result.map(({op,result,why})=>({op,result,why})),null,2));return;
 }
 throw Error();
}
try{run()}catch{console.error('未执行或未完成：检查端名、私有本地目录、观察窗、占用锁/原有状态。不要覆盖或重置宿主配置。');process.exitCode=1}
