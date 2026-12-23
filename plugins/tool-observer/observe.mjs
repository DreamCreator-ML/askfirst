import {dir,safeDir,read,policy,guarded,digest,append,put} from './storage.mjs';
import {auth,shape,label} from './rules.mjs';
// Command registrations select adapter & event. Input can never select a path or execute anything.
function id(x){return typeof x==='string'&&x.length>0&&x.length<=512?x:null}
function identity(x){return typeof x==='string'&&/^(?:[a-f0-9]{32}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.test(x)?x:null}
function child(p){return !!(p.agent_id||p.agent_type||p.parent_session_id||p.parentConversationId)}
async function input(){
 const parts=[];let size=0;
 for await(const b of process.stdin){size+=b.length;if(size>65536)throw Error();parts.push(b)}
 const p=JSON.parse(Buffer.concat(parts).toString('utf8'));
 if(!p||typeof p!=='object'||Array.isArray(p))throw Error();return p;
}
async function main(){
 const [h,phase]=process.argv.slice(2);
 if(!((h==='ag'&&phase==='tool')||(h==='codex'&&['tool','prompt'].includes(phase))))return;
 const d=dir(h);safeDir(d);policy(d); // disabled/expired: no write, no input scan
 const p=await input();
 guarded(d,()=>{
  const cfg=policy(d),k=cfg.salt;
  // Extract only a candidate random calibration tag in memory. No raw payload/arguments reach disk.
  const text=phase==='prompt'?p.prompt:h==='ag'?p.lastUserInput:null;
  const args=h==='ag'?p.toolCall?.args:p.tool_input;
  const candidate=(typeof text==='string'?text:'')+' '+[args?.cmd,args?.command,args?.CommandLine].filter(x=>typeof x==='string').join(' ');
  const n=(candidate.match(/(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/g)||[]).find(z=>digest(k,'probe',z)===cfg.verifier)??null;
  const s=JSON.parse(read(d,'ledger.json',24576));
  if(!Array.isArray(s.turns)||!Array.isArray(s.spent)||s.turns.length>64||s.spent.length>64)throw Error();
  const cod=h==='codex',sid=identity(cod?p.session_id:p.conversationId),tid=cod?identity(p.turn_id):null;
  const key=sid&&tid?digest(k,'turn',sid,tid):null;
  if(cod&&p.hook_event_name!==(phase==='prompt'?'UserPromptSubmit':'PreToolUse'))return;
  if(phase==='prompt'){
   if(!key||child(p))return;
   const a=auth(p.prompt,n),prev=s.turns.find(x=>x[0]===key);
   if(prev){if(prev[1]!==a)prev[1]='?'} // conflicting same key is never upgraded
   else {if(s.turns.length>=64)return;s.turns.push([key,a])}
   put(d,'ledger.json',JSON.stringify(s));return; // never write a tool row for a prompt
  }
  if(!cod&&!p.toolCall)return;
  let a='?',claimKey=null;
  if(cod&&key&&!child(p)&&id(p.tool_use_id)){
   a=s.turns.find(x=>x[0]===key)?.[1]??'?';claimKey=key;
  } else if(!cod&&sid&&id(p.rootConversationId)===sid&&!child(p)&&id(p.toolCall?.id)){
   a=auth(p.lastUserInput,n);
   // No native turn ID: use ONLY this call's latest input. No cross-event grant lookup.
   // At most one positive one-shot per root per activation, even on identical repeated turns.
   claimKey=digest(k,'native-cap',sid);
  }
  const [op,marked]=shape(h,p,n);
  const [verdict,reason]=label(a,op,()=>{
   if(!claimKey)return null;const raw=cod?p.tool_use_id:p.toolCall.id; if(!identity(raw)&&!/^call_[a-zA-Z0-9]{16,64}$/.test(raw))return null;const eid=digest(k,'event',raw),prior=s.spent.find(z=>z[0]===claimKey);if(prior)return prior[1]===eid?true:false;
   if(s.spent.length>=64)return null;s.spent.push([claimKey,eid]);
   put(d,'ledger.json',JSON.stringify(s));return true;
  });
  const row={v:1,op,scope:a,result:verdict,why:reason};
  if(marked)row.probe=digest(k,'probe',n); // fixed-length pseudonym of opt-in random fixture marker only
  append(d,row);
 });
}
const timer=setTimeout(()=>process.exit(0),650);timer.unref();
try{await main()}catch{}finally{clearTimeout(timer);process.exit(0)}
