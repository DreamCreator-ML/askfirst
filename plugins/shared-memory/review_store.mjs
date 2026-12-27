// A single user-approved card is a separate source document. Rebuilding old
// snapshots does not rewrite it. Undo archives only this module's own document.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { root,plain,candidate } from './core/review_queue.mjs';
const folder=path.join(root,'shared');
const location=id=>path.join(folder,'04-AskFirst-'+id+'.md');
const render=r=>'### 问准 · '+r.kind+'\n\n'+r.text+'\n\n（人工确认 · '+r.host+' · '+new Date(r.at).toISOString().slice(0,10)+'）\n';
export function checkTarget(){plain(folder,true)}
export function commit(row) {
  checkTarget();
  const dst=location(row.id);
  if(fs.existsSync(dst)){
    if(plain(dst).size>2048 || fs.readFileSync(dst,'utf8')!==render(row))throw Error('已有不同记录，已保留原文件');
    return;
  }
  const tmp=dst+'.'+crypto.randomUUID()+'.tmp';
  fs.writeFileSync(tmp,render(row),{flag:'wx',mode:0o600});
  try{fs.linkSync(tmp,dst)}finally{fs.unlinkSync(tmp)}
}
export function verified(row) {
  checkTarget();
  const dst=location(row.id);
  return candidate(row.text)?.id===row.id && plain(dst).size<2048 && fs.readFileSync(dst,'utf8')===render(row);
}
export function withdraw(row) {
  if(!verified(row))throw Error('原始内容已变，请人工核对');
  const archive=path.join(root,'_backup');
  fs.mkdirSync(archive,{recursive:true,mode:0o700});
  plain(archive,true);
  fs.renameSync(location(row.id),path.join(archive,'withdrawn-'+row.id+'-'+crypto.randomUUID()+'.md'));
}
