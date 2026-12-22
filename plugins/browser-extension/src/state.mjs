export const PATCHES = Object.freeze({
  P1:Object.freeze({name:'让 AI 先问清需求',reason:'让它先问 1–3 个关键问题，再给推荐',text:'买东西或选方案时，先问一到三个会改变取舍、只有我能回答的问题；最多追问一轮，我补充后直接给方案，不替我猜偏好。'}),
  P2:Object.freeze({name:'写成自然口吻',reason:'先确认对象和事实，再写成自然人话正文',text:'如果收件人或关键事实还不确定，或其实在问状态，先如实说明或问清，别硬写外发正文；确认要代写就直接给 1–2 版简洁自然的人话正文，不加延伸流程建议，也不编事实或承诺。'}),
  P3:Object.freeze({name:'只改点到的地方',reason:'只动你要改的部位，整句调语气按原意改自然',text:'如果指定了具体位置或条目，只改点名的部分，其余原样保留；如果对整句要求调语气，直接按原意改自然，别原样退回。试写另给，不覆盖正式稿。'}),
  P4:Object.freeze({name:'让 AI 先挑毛病',reason:'先指出哪里可能踩坑和替代方案，别光夸',text:'先说你的判断和最站不住的一两点，再给替代做法；别先夸，别写长篇大套清单。'}),
  P5:Object.freeze({name:'大白话举例讲',reason:'只讲卡住的那一步，举个小例子带懂',text:'只讲我卡住的那一步，用一个小例子带我走一遍；看不清的别猜。'})
});
export const prefixFor = label => Object.hasOwn(PATCHES,label) ? PATCHES[label].text+'\n\n' : null;
// Recognize v1 text already pasted before upgrading; never stack a new reminder on it.
const oldP1='买东西或选方案时，先问一到三个会改变取舍、只有我能回答的问题；没弄清前不列清单，不替我猜偏好。';
export const hasPatchLead = text => [oldP1,...Object.values(PATCHES).map(p=>p.text)].some(t=>text.trimStart().startsWith(t));
export const detectPatch = text => text.startsWith(oldP1+'\n\n') ? 'P1' :
  Object.keys(PATCHES).find(k=>text.startsWith(prefixFor(k))) ?? null;
export function buildPatch(label, original) {
  const prefix=prefixFor(label);
  return prefix && original.trim() && !hasPatchLead(original) ? prefix+original : null;
}
export function removeApplied(applied, current) {
  if (!applied || applied.mode!=='written') return null;
  const prefix=prefixFor(applied.label);
  // Don't destroy subsequent edits or strip a prefix we can't identify as ours.
  return prefix && current.startsWith(prefix) ? current.slice(prefix.length) : null;
}
export const createDraft=()=>({dismissed:new Set(),applied:null,hasInput:false,lastApplied:null});
export function resetRound(s){s.dismissed.clear();s.applied=null;s.hasInput=false;}
export function observeDraft(s,text){
  if (!text.trim()) {
    if (s.hasInput) resetRound(s);
  } else s.hasInput=true;
}
export function rememberPatch(s, label, now=Date.now()) {s.lastApplied={label,at:now};}
export function undoRemember(s, stamp) {if(s.lastApplied===stamp)s.lastApplied=null;}
export function uiDecision(s, result, text) {
  if (!text.trim()) return null;
  if (result?.label==='B') return s.dismissed.has('B')?null:'warn';
  if (s.applied && (s.applied.mode==='copied' && s.applied.original===text ||
      s.applied.mode==='written' && removeApplied(s.applied,text)!==null)) return 'applied';
  if (!result || hasPatchLead(text)) return null;
  if (result.label==='S0' && !s.dismissed.has('patch')) return 'ok';
  if (!Object.hasOwn(PATCHES,result.label) || result.action!=='patch' || s.dismissed.has('patch')) return null;
  return 'suggest';
}
