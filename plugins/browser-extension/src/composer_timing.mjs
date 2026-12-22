export const DRAFT_CAP=600;
export function exceedsDraftCap(value, cap=DRAFT_CAP){
  let count=0;
  for (const unused of value) if (++count>cap) return true;
  return false;
}

// Trailing debounce with a fixed max-wait from the first event in a burst.
// The IME lease is refreshed only by composition activity, never by DOM churn.
export function createComposerTiming({
  onRefresh, onCompositionChange, debounceMs=220, maxWaitMs=700,
  maxCompositionIdleMs=1800, setTimer=setTimeout, clearTimer=clearTimeout
}={}){
  if (typeof onRefresh!=='function'||typeof onCompositionChange!=='function'||
      ![debounceMs,maxWaitMs,maxCompositionIdleMs].every(x=>Number.isFinite(x)&&x>0)||
      maxWaitMs<debounceMs) throw new TypeError('Invalid composer timing config');
  let trailing=null, deadline=null, lease=null, composing=false;
  function clearInput(){
    if(trailing!==null)clearTimer(trailing);
    if(deadline!==null)clearTimer(deadline);
    trailing=deadline=null;
  }
  function flush(){
    clearInput();
    if(!composing)onRefresh();
  }
  function input(){
    if(composing)return;
    if(trailing!==null)clearTimer(trailing);
    trailing=setTimer(flush,debounceMs);
    if(deadline===null)deadline=setTimer(flush,maxWaitMs);
  }
  function clearComposition(){
    if(lease!==null)clearTimer(lease);
    lease=null;
    if(composing){composing=false;onCompositionChange(false);}
  }
  function startComposition(){
    clearInput();
    if(lease!==null)clearTimer(lease);
    lease=setTimer(clearComposition,maxCompositionIdleMs);
    if(!composing){composing=true;onCompositionChange(true);}
  }
  return Object.freeze({input,startComposition,clearComposition,pending:()=>trailing!==null});
}
