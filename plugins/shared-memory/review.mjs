#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { root,inbox,marker,enabled,plain,candidate,entryFile,clients,days } from './core/review_queue.mjs';
import { commit,withdraw,verified,checkTarget } from './review_store.mjs';

const [cmd='list',id]=process.argv.slice(2);
const valid=/^[a-f0-9]{64}$/;
function read(file,key){
  if(plain(file).size>2048)throw Error('文件过长');
  const row=JSON.parse(fs.readFileSync(file,'utf8'));
  const c=candidate(row.text);
  if(!c || !valid.test(key)|| c.id!==key || c.text!==row.text || c.kind!==row.kind ||
     row.id!==key || !clients.includes(row.host) || !Number.isSafeInteger(row.at) ||
     row.at<=0 || row.at>Date.now()+30000)throw Error('候选内容已变，拒绝操作');
  return {...c,host:row.host,at:row.at};
}
function change(action,key) {
  if(!valid.test(key))throw Error('无效编号');
  const src=entryFile(key,action==='undo'?'done':'json');
  const row=read(src,key);
  const skip=entryFile(key,'skip');
  if(action==='approve'){
    if(Date.now()-row.at>days*86400000 || fs.existsSync(skip))throw Error('候选已过期');
    if(fs.existsSync(entryFile(key,'done')))throw Error('内容已处理');
    checkTarget();
    commit(row);
    if(!verified(row))throw Error('未核实写入，请刷新检查');
    fs.renameSync(src,entryFile(key,'done'));
    return;
  }
  if(action==='undo')withdraw(row);
  // A short-lived tombstone avoids immediate restaging by clients that retry.
  fs.writeFileSync(skip,'',{flag:'wx',mode:0o600});
  fs.unlinkSync(src);
}
function list() {
  const items=[];
  let issues=0;
  for(const name of fs.readdirSync(inbox)){
    const m=/^([a-f0-9]{64})\.(json|done|skip|tmp\.[0-9a-f-]+)$/.exec(name);
    if(!m)continue;
    const [,key,ext]=m, file=path.join(inbox,name);
    try {
      const age=Date.now()-plain(file).mtimeMs;
      if(ext==='skip'||ext.startsWith('tmp.')){
        if(age>(ext==='skip'?days:1)*86400000)fs.unlinkSync(file);
        continue;
      }
      if(ext==='json' && age>days*86400000){fs.unlinkSync(file);continue}
      const row=read(file,key);
      if(ext==='json' && fs.existsSync(entryFile(key,'skip')))continue;
      if(ext==='done'&&!verified(row))throw Error('记录不一致');
      items.push({...row,state:ext==='done'?'approved':'pending'});
    }catch{issues++}
  }
  return {enabled:enabled(),issues,items:items.sort((a,b)=>a.state===b.state?b.at-a.at:a.state==='pending'?-1:1)};
}
function run() {
  fs.mkdirSync(root,{recursive:true,mode:0o700});plain(root,true);
  fs.mkdirSync(inbox,{recursive:true,mode:0o700});plain(inbox,true);
  const lock=path.join(inbox,'review.lock');
  if(fs.existsSync(lock)&&Date.now()-plain(lock).mtimeMs>120000)fs.unlinkSync(lock);
  fs.writeFileSync(lock,String(process.pid),{flag:'wx',mode:0o600});
  try{
    if(cmd==='enable'){
      checkTarget();
      if(!enabled())fs.writeFileSync(marker,'v1\n',{flag:'wx',mode:0o600});
    }else if(cmd==='pause'){
      if(enabled())fs.unlinkSync(marker);
    }else if(['approve','ignore','undo'].includes(cmd))change(cmd,id);
    else if(!['list','json'].includes(cmd))throw Error('未知操作');
    const state=list();
    if(cmd==='json'){console.log(JSON.stringify(state));return}
    const count=state.items.filter(r=>r.state==='pending').length;
    console.log('本地整理'+(state.enabled?'已开启':'已暂停')+'，待确认 '+count+' 条，异常 '+state.issues+' 条');
    if(cmd!=='list')return;
    for(const row of state.items)console.log((row.state==='pending'?'待确认':'已确认')+' · '+row.host+' · '+row.text+'\n  '+row.id);
    console.log('node review.mjs approve|ignore|undo <完整编号>  ·  pause|enable');
  }finally{fs.unlinkSync(lock)}
}
try{run()}catch(e){console.error(e.code?'未完成，请检查目录、权限或重试。':e.message);process.exitCode=1}
