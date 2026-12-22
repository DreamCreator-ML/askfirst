// Ephemeral and local. No prompt persistence, inference, editor mutation or sending.
const FOLLOWABLE = Object.freeze({P1: ['P1','P3','P5'], P4: ['P4','P3','P5']});
const NEW_ACTION = /[?？;；]|(?:帮|替|给)我|(?:再|先|顺便|另外|还有|然后)(?:把|查|买|写|做|问|选|评|改|翻译|分析|解释|讲|判断|看看|找|推荐|计算|整理|安排|比较)|(?:优先|只要|只用|只)(?:帮|查|列|写|比较|分析|判断|翻译|润色|整理|看看|挑|筛|推荐|找)|新任务|换个话题|改成|改一下|怎么|如何|为什么|哪款|哪个|请问|怎么看|值不值|怎么样|能不能|是否|求推荐|想买|想问|要不要|写一|解释|复述|列个|画个|算一下|翻译|总结|润色|设计|起草|(?:^|[\s，,。])请|\b(?:can you|how|why|which|what|please|compare|explain|write|translate)\b/iu;
const AMOUNT = /^(?:(?:差不多|大概|大约|就|不到|不超过|最多|至少|约)\s*)?[０-９\d一二两三四五六七八九十百千万零〇][０-９\d一二两三四五六七八九十百千万零〇.,，\s]*(?:元|块钱?|人|口|个|岁|厘米|毫米|米|㎡|平米|平方米|寸|寸屏|万|千|天|晚|周|个月|月|年|小时|分钟|克|公斤|斤|公里|GB|kg|cm|mm|m²|m2)(?:\s*(?:以内|以上|以下|左右|上下|就行|都行))?$/iu;
const ACK = /^(?:对|是的|可以|不行|不需要|都行|都可以|没有|还没|没定|偏[AB]|选[AB]|方案[AB])$/iu;
const FIELD = /^(?:(?:我的|我们家|我们|我家|这次|目前|实际|其中|补充)[：:\s]*)?(预算|价格上限|价位|人数|使用人数|成员|面积|户型|年限|期限|时间|尺寸|重量|型号|版本|平台|渠道|配送|地点|场地|用途|主要用途|受众|对象|优先级|材料|条件|限制|限制条件|风险偏好|目标|成本|损耗|耗时|投入)(?:\s*(?:是|为|就|约|不超过|最多|至少|上限|控制在|定在|[:：])|(?=[０-９\d一二两三四五六七八九十百千万零〇]))\s*(\S.*)$/u;
const FACT = /^(?:安静|噪声低|低噪音|轻便|便宜|低价|省钱|省电|耐用|稳定|简单|安全|易维护|收纳方便|内存大|续航长|国内|线下|线上|纸板|钢材|铝合金|不锈钢|木材|塑料|老人|孩子|家庭|公司|室内|室外|客厅|卧室|书房|自用|家用|露营|通勤|办公|学习|出差|家里用|老人用|孩子用|不着急|周末|工作日|二手|全新|Windows|Linux|macOS|Android|iOS|Windows 11|周[一二三四五六日天]|\d{1,2}:\d{2}|\d{1,2}点(?:半|\d{1,2}分)?|[A-Z]{1,5}[- ]?\d{1,8}[A-Z]{0,3}|v\d{1,4}(?:\.\d{1,4}){0,3}|[０-９\d一二两三四五六七八九十百千万零〇]{1,12}|[一二两三四五六七八九十\d]{1,3}(?:口人|个人|位|室(?:[一二两三四\d]厅)?))$/iu;
const PREF = /^(?:主要是|主要用来|优先|更在意|更看重|在意的是|只要|只用|只考虑|只接受|必须支持|能接受|不能接受|不接受|接受|不考虑|不在意|用不上|用不到)\s*(\S.*)$/u;
const HOUSEHOLD = /^(?:(?:家里|我家|我们家|房间|屋里|室内|桌上|现场)?(?:有|没|是|只有|没有)(?:[一二两三四五六七八九十\d]{1,4}(?:只(?:猫|狗|宠物)|口人|个人|台电脑|个房间)|猫|狗|宠物|老人|孩子|宝宝)|[一二两三四五六七八九十\d]{1,2}室(?:[一二两三四五六七八九十\d]{1,2}厅)?|单身公寓|给(?:家里|老人|孩子)用|放(?:客厅|卧室|书房)|周末才有空|工作日没空)$/u;
const DEADLINE = /^(?:这|下|本)?(?:周[一二三四五六日天末]|月底|下月|明天|后天|今天|工作日)(?:前|之前|到场|到手|能到|就行|都行)$/u;

export function isShortConstraint(text, maxFollowupCodePoints=48) {
  if (typeof text !== 'string' || !Number.isSafeInteger(maxFollowupCodePoints) || maxFollowupCodePoints<1) return false;
  const s=text.normalize('NFKC').trim().replace(/[。!！.]+$/u,'');
  if (!s || [...text.trim()].length>maxFollowupCodePoints || NEW_ACTION.test(s) || /[\r\n]/u.test(s)) return false;
  if (AMOUNT.test(s) || ACK.test(s) || DEADLINE.test(s) || /^(?:不着急|不太急|不急|不挑)$/u.test(s)) return true;
  // Each explicit comma-separated clause must be a constraint; one support phrase cannot hide a new request.
  return s.split(/[,，。]/u).every(part=>{
    const c=part.trim();
    const field=FIELD.exec(c), pref=PREF.exec(c);
    const known=value=>Boolean(value && (AMOUNT.test(value)||FACT.test(value)||DEADLINE.test(value)));
    return Boolean(c && (known(field?.[2]) || known(pref?.[1]) ||
      HOUSEHOLD.test(c) || AMOUNT.test(c) || ACK.test(c) || DEADLINE.test(c)));
  });
}

export function createMultiTurnGuard({
  clock=()=>globalThis.performance?.now?.() ?? Date.now(), ttlMs=150000,
  maxFollowupCodePoints=48, matchesConstraint=isShortConstraint
}={}) {
  if (typeof clock!=='function' || typeof matchesConstraint!=='function' ||
      !Number.isFinite(ttlMs) || ttlMs<=0 ||
      !Number.isSafeInteger(maxFollowupCodePoints) || maxFollowupCodePoints<=0) throw new TypeError('Invalid guard config');
  let url=null, conversationId=null, adoption=null, lastClock=-Infinity;
  function now(){
    const t=clock();
    if (!Number.isFinite(t) || t<lastClock) {
      adoption=null;
      if (Number.isFinite(t)) lastClock=t;
      return null;
    }
    lastClock=t;
    return t;
  }
  function active(){
    const t=now();
    if (t===null || !adoption || t-adoption.at>=ttlMs) { adoption=null; return null; }
    return adoption;
  }
  function syncContext({url:nextUrl=null,conversationId:nextId=null}={}){
    if (url===nextUrl && conversationId===nextId) return false;
    url=nextUrl;conversationId=nextId;adoption=null;
    return true;
  }
  function adopt({label, written, draftText}={}){
    if (!Object.hasOwn(FOLLOWABLE,label) || written!==true || typeof draftText!=='string' || !draftText.trim()) return false;
    const current=active();
    if (current?.label===label && current.original===draftText && current.phase==='applied') return false;
    const t=now();
    if (t===null) return false;
    adoption={label,original:draftText,at:t,phase:'applied'};
    return true;
  }
  function boundary({appliedPrefixVerified=false, userDeleted=false}={}){
    const current=active();
    if (!current) return false;
    if (userDeleted || (current.phase==='applied' && !appliedPrefixVerified)) { adoption=null; return false; }
    if (current.phase==='applied') { current.phase='next'; current.original=null; return true; }
    if (current.phase==='followup') adoption=null;
    return false;
  }
  function decide(result,text){
    // B is an explicit pass-through even if the caller supplies an unexpected action.
    if (result?.label==='B') return {result,suppressed:false,reason:'explicit-b'};
    const current=active();
    if (!current || !['next','followup'].includes(current.phase) ||
      !Object.hasOwn(FOLLOWABLE,current.label) || !FOLLOWABLE[current.label].includes(result?.label) ||
      result?.action!=='patch' || typeof text!=='string' || [...text.trim()].length>maxFollowupCodePoints || !matchesConstraint(text,maxFollowupCodePoints))
      return {result,suppressed:false,reason:'pass-through'};
    current.phase='followup';  // identical reads do not restart TTL or consume the next draft.
    return {result:null,suppressed:true,reason:'constraint-followup'};
  }
  function noteNextDraft(){
    const current=active();
    if (current?.phase==='next') current.phase='followup';
  }
  const reset=()=>{adoption=null;};
  const revoke=()=>{if (adoption?.phase==='applied') reset();};
  return Object.freeze({syncContext,reset,revoke,adopt,boundary,decide,noteNextDraft});
}
