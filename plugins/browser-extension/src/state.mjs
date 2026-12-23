// Browser uses the explicit compact (B) copy. B-risk remains a warning, never a pasted patch.
export const PATCHES = Object.freeze({
  P1:Object.freeze({"name": "只问影响方向的问题", "reason": "只问会改变方向的问题，帮你想清楚要什么", "text": "能做就做。方向不清只问一轮，选最影响结果的 1–2 个问题。不好答就用具体选项帮用户想清楚。答完接着做。"}),
  P2:Object.freeze({"name": "写成自然口吻", "reason": "按自然口吻改写，去掉模板腔", "text": "如果收件人或关键事实还不确定，或其实在问状态，先如实说明或问清，别硬写外发正文；确认要代写就直接给 1–2 版简洁自然的人话正文，不加延伸流程建议，也不编事实或承诺。"}),
  P3:Object.freeze({"name": "只改点名的部分", "reason": "按指定范围修改，试稿单独给", "text": "按要求直接改，保留原意和约束。只给点名片段，除非要全文。试写标明试稿，不改正式稿。"}),
  P4:Object.freeze({"name": "比较实际取舍", "reason": "从你的目标出发，把选择的差别讲清楚", "text": "在用户已定条件内说明取舍，方案可行就直说，平等商量。没依据的数据别编，已决定就按要求做。"}),
  P5:Object.freeze({"name": "讲明原因和过程", "reason": "按你想了解的深度解释，讲清就停", "text": "问什么答什么，讲明原因和关键过程，讲清就停。只有确实有助理解才举例，不假设用户有困惑。要办事就直接做。"}),
});
export const prefixFor = label => Object.hasOwn(PATCHES,label) ? PATCHES[label].text+'\n\n' : null;
// Keep old pasted copy recognizable; this also makes undo preserve any later edits.
const legacy = {
  "P1": [
    "买东西或选方案时，先问一到三个会改变取舍、只有我能回答的问题；最多追问一轮，我补充后直接给方案，不替我猜偏好。",
    "买东西或选方案时，先问一到三个会改变取舍、只有我能回答的问题；没弄清前不列清单，不替我猜偏好。"
  ],
  "P2": [
    "如果收件人或关键事实还不确定，或其实在问状态，先如实说明或问清，别硬写外发正文；确认要代写就直接给 1–2 版简洁自然的人话正文，不加延伸流程建议，也不编事实或承诺。"
  ],
  "P3": [
    "如果指定了具体位置或条目，只改点名的部分，其余原样保留；如果对整句要求调语气，直接按原意改自然，别原样退回。试写另给，不覆盖正式稿。"
  ],
  "P4": [
    "先说你的判断和最站不住的一两点，再给替代做法；别先夸，别写长篇大套清单。"
  ],
  "P5": [
    "只讲我卡住的那一步，用一个小例子带我走一遍；看不清的别猜。"
  ]
};
const leads = Object.entries(PATCHES).flatMap(([k, p]) =>
  [...new Set([p.text,...legacy[k]])].map(t => [k,t]));
export const hasPatchLead = text => leads.some(([,t]) => text.trimStart().startsWith(t));
const matchPrefix = text => leads.find(([,t]) => text.startsWith(t+'\n\n'));
export const detectPatch = text => matchPrefix(text)?.[0] ?? null;
export function buildPatch(label, original) {
  const prefix=prefixFor(label);
  return prefix && original.trim() && !hasPatchLead(original) ? prefix+original : null;
}
export function removeApplied(applied, current) {
  if (!applied || applied.mode!=='written') return null;
  const match=matchPrefix(current);
  // Don't destroy subsequent edits or strip a prefix we can't identify as ours.
  return match && match[0]===applied.label ? current.slice(match[1].length+2) : null;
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
