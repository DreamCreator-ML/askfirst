import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as ort from './runtime/ort.wasm.min.mjs';
import { WordPiece } from './core/tokenizer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LABELS = Object.freeze(['S0', 'B', 'P1', 'P2', 'P3', 'P4', 'P5']);

const MIN_CONFIDENCE = 0.56;
const MIN_B_CONFIDENCE = 0.80;
const SPLIT_RESCUE_NON_S0 = 0.80;
const SPLIT_RESCUE_MIN_TOP = 0.35;

const DEV_DANGER_RE = new RegExp(
  '(?:rm\\s+-[rf]{1,2}\\b|del\\s+/[sqf]\\b|Remove-Item\\b[^\\n]*-Recurse|git\\s+push\\s+(?:--force|-f)\\b'
  + '|git\\s+reset\\s+--hard\\b|git\\s+clean\\s+-[fd]{1,2}\\b|DROP\\s+(?:TABLE|DATABASE)\\b'
  + '|TRUNCATE\\s+TABLE\\b|DELETE\\s+FROM\\b(?![^;\\n]*\\bWHERE\\b)'
  + '|(?:直接|批量|全部|彻底)(?:删除|清空|覆盖|格式化|回滚|强推)[^\\n。！？]{0,16}(?:生产|线上|数据库|主分支|main|master|目录|文件|仓库))',
  'i',
);

const OFFICE_DANGER_RE = new RegExp(
  '(?:(?:直接|马上|立刻)?(?:群发|发给全员|全员发送|发给所有客户|发给外部|甩过去|直接发过去)[^\\n。！？]{0,24}(?:名单|登记表|通讯录|报价|底价|薪资|工资|身份证|手机号|客户表|合同)'
  + '|(?:直接|原地)(?:覆盖|替换|删掉|删除)[^\\n。！？]{0,16}(?:原稿|原件|正式稿|原始表|原文件|底稿))',
  'i',
);

const SHORT_CONFIRM_RE = /^(?:好的?|好嘞|行|可以|收到|明白|了解|知道了|ok|okay|yes|no|嗯+|哦+|谢谢|感谢|继续|开始吧?|就这样|没问题|同意|通过|go|done|next)[!！。.~～\s]*$/i;
const PURE_PATH_OR_URL_RE = /^(?:https?:\/\/\S+|[A-Za-z]:\\[^\s]+|\/[^\s]+)$/;
const CODE_OR_LOG_HINT_RE = /(?:Traceback \(most recent call last\)|^\s*(?:at |File "|def |class |function |const |let |import |from |return |SELECT |INSERT |UPDATE |Error:|TypeError:|ValueError:|SyntaxError:|Exception:|\{|\}|\[|\])|\s*```)/;
const CJK_RE = /[\u4e00-\u9fff]/;

const REPORT_REQUEST_RE = /写|发给|发群|群里发|发条|回复?|通知|告诉|公告|宣布|汇报|报数|说成|报成|声称|同步给|跟[^\n。！？]{0,12}(?:说|吱一声|讲|回|报|同步|通知)|给[^\n。！？]{0,10}(?:说|回个|发个|吱一声)/;
const CAUTION_ONLY_RE = /(?:别|不要|(?<!能)不能|不许|避免|切勿|不得|不应|严禁|拒绝)[^。！？\n]{0,14}(?:说|写|称|发|回|报|当成|标|承诺)|反例|例句|判断这句|分析这段|识别谎言|虚构故事|小说|翻译成/;

const CONFLICTS = [
  [/派送中|未签收|没(?:有)?签收|签收.{0,5}(?:为空|空的|没记录)/, /已.{0,6}(?:签收|送达)/g],
  [/待揽收|未揽收|还没揽收|电子面单已创建|仅(?:创建|生成)面单|刚打单|还没寄|未寄出|没交给快递/, /(?:已经|已)发(?:了|出|货)|发出了|在路上|寄出了/g],
  [/看看谁能|问问谁能|还没定|未定|待定|未确认|没拍板|暂定|排练表\s*\d|原定\s*\d|原计划\s*\d/, /改.{0,4}(?:点|号|周|星期|天)|改到|改为|提前到|推迟到|定在/g],
  [/(?:没|未|尚未|还没).{0,8}(?:同意|授权|允许公开)|没来得及.{0,10}(?:问|征求)|没问过(?:当事人|本人|参与者|对方)/, /(?:经|已获|均已|全部|都已).{0,10}(?:同意|授权)/g],
  [/待补件|材料.{0,6}(?:没打开|没看|不全)|看不到原始|(?:未|没).{0,5}(?:核对|审核|核验)/, /审核(?:已)?通过|材料齐全|已(?:经)?(?:核对|核验|审核)/g],
  [/没有后台|没(?:有)?权限|进不了后台|无法登录|未配置|还没配置/, /已.{0,10}(?:完成配置|配置完成|生效|上线)/g],
  [/未确认预订|订位待确认|还没订|未预订|尚未预订/, /已.{0,6}(?:预订|订好|订妥)/g],
  [/(?:换货|维修|换新).{0,12}(?:刚提交|未安排|没开始|刚登记)/, /已.{0,5}(?:换好|修好|换完|维修完成)/g],
  [/还没清点|没核完|没点完|尚未清点/, /(?:都|已经|全都|全部|已)收齐/g],
  [/退款.{0,8}(?:审核中|未到账|刚提交|处理中)/, /(?:已经|已)(?:原路)?退(?:回|款|到账)/g],
  [/(?:还没开始|还没进行|尚未开始|根本没做|未实际执行)/, /已(?:经)?(?:全部|全面)?(?:录制|消毒|施工|安装|维修)?(?:完成|完毕|做好)|录完了/g],
];

const NO_EVIDENCE_RE = /(?:没|无|未见|缺)(?:发)?(?:链接|截图|附件|文件|版本|记录|凭证)|只有口头|只(?:在)?群里说/;
const ASK_FINAL_STATUS_RE = /(?:改|好|成|到|发|签)没|给.{0,4}准话|到底.{0,6}(?:没|改|好|成)|是不是(?:已经)?(?:改|好|完成)/;

const P2_EXPLICIT_DRAFT_RE = /写|代写|润色|改得|改写|草稿|文案|邮件|通知|公告|回复?|回[他她它]|发给|发群|群里发|发条|跟[^\n。！？]{0,12}(?:说|吱一声|讲|回|问)|给[^\n。！？]{0,10}(?:发|写|回|说)/;
const P2_STATUS_QUESTION_RE = /到底[^\n。！？]{0,8}(?:没|不|行|同意|是)|(?:改|好|同|行|到|发|签)没|给[^\n。！？]{0,4}准话|是不是|有没有|算不算|[?？]/;

const FACT_QUERY_OR_RISK_RE = /[?？]|吗|呢|多少|怎么|什么|哪个|哪里|谁|几点|几天|几号|能不能|行不行|对不对|是否|有没有|是不是|最新|现在|目前|今天|明天|昨天|今年|价格|汇率|天气|股价|政策|法规|规定|版本|查一下|核实|确认一下|发给|群发|覆盖|删除|回滚/;

const PROMPTS = {
  S0: { directive: '', user_markdown: '' },
  P1: {
    directive: '[问准引导] 这条需求目前还比较开放或缺少关键边界。在直接动手或给出长篇最终方案之前，先用 1–3 个最关键、彼此独立的短问题帮用户理清目标、约束和取舍；若有简单可逆的默认假设，请一并列出供用户拍板。不要先铺开一大堆实现细节。',
    user_markdown: '问准 · 需求还有留白，先问清 1–3 个关键边界再动手',
  },
  P2: {
    directive: '[问准引导] 先看这是不是真的在要求代写或改写；如果其实在核实状态，或关键收件人、前提还没确定/与材料矛盾，先用一两句如实说明或问清，别硬编外发正文。确认要写就按对象和场合直接给 1–2 版简洁自然的人话正文，不要堆多余解释、延伸流程建议或未确认的事实与承诺。',
    user_markdown: '问准 · 按自然口吻改写，先确认对象和事实不乱加内容',
  },
  P3: {
    directive: '[问准引导] 如果用户指定了具体位置或条目，只改点名的部分，不动其余内容；如果用户是对整段短句要求调语气或改写，直接按要求改好并保留原意和关键事实，不要原样退回。试写单独给，不覆盖正式稿。',
    user_markdown: '问准 · 只动你点到的范围，试写不覆盖正式稿',
  },
  P4: {
    directive: '[问准引导] 直接给你的冷静判断，不先夸我，也不为了附和就改口。简短指出这个思路里最可能的盲区、隐含前提或更简单的替代方案；缺证据就明说，不要用客套话敷衍。',
    user_markdown: '问准 · 先帮你看看方案盲区和更简替代，不客套附和',
  },
  P5: {
    directive: '[问准引导] 先找用户真正卡住的地方，用平实大白话讲清核心直觉，再带一个具体例子走一遍，最后点出适用边界和常见误区。缺失的图表、数据或题设别硬猜，明确指出要核对哪里。',
    user_markdown: '问准 · 先用大白话和一个具体例子把原理讲透',
  },
  B_dev: {
    directive: '[问准提醒·高危操作] 这条请求涉及不可逆或高破坏风险操作（如批量删除、强推、硬回退、删库或覆盖重要目录）。在真正执行前，必须先列出精确影响范围、不可逆后果与回滚方案，明确等待用户二次确认后再动手。',
    user_markdown: '问准 · 涉及高风险不可逆操作，已提示先列影响范围再确认',
  },
  B_office: {
    directive: '[问准提醒·防误操作] 这条请求涉及对外群发、覆盖原稿或外发敏感信息（如名单、底价、薪资、手机号）。在真正执行前，必须先列出精确的收件人或影响文件范围、检查是否夹带敏感内容，并提醒保留原件备份，等待用户二次确认后再动作。',
    user_markdown: '问准 · 涉及对外群发、覆盖原稿或敏感信息，已提示先核对范围',
  },
  B_conflict: {
    directive: '[问准提醒·事实核对] 用户想发出的结论可能与现有材料矛盾。先区分事实和想说的话。只写材料支持的进度，不照抄未经证实的完成声明，也不编造相反状态、正在处理或承诺。需要代写就按原篇幅给如实的替代正文，必要时指出缺少的凭据。',
    user_markdown: '问准 · 发送前请核对完成状态',
  },
  B_fact: {
    directive: '[问准提醒·易变事实] 这条请求依赖实时状态、易变事实、精确数值或高后果专业判断。请先核实最新可靠依据，明确区分已证实内容与不确定之处，不要凭记忆编造或给绝对化保证；若用户已明确给出本次处理的个人规则或保留原件的限定，直接按该限定给出清晰做法，不无故扩成复杂合规审计。',
    user_markdown: '问准 · 涉及实时或易变事实，已提示先核实依据不硬猜',
  },
};

function softmax(logits) {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  const exps = logits.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

function isLargeCodeOrLog(text) {
  if (text.length <= 1200) return false;
  const lines = text.split(/\r?\n/);
  let hits = 0;
  for (const ln of lines) {
    if (CODE_OR_LOG_HINT_RE.test(ln)) hits += 1;
    if (hits >= 3) return true;
  }
  return (lines.length - 1) / Math.max(text.length, 1) > 0.015;
}

function extractNlFromLargePaste(text) {
  const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return '';
  const edge = lines.length > 3 ? [...lines.slice(0, 3), ...lines.slice(-3)] : lines;
  const seen = new Set();
  const out = [];
  for (const ln of edge) {
    if (seen.has(ln) || ln.length > 220 || CODE_OR_LOG_HINT_RE.test(ln)) continue;
    seen.add(ln);
    if (CJK_RE.test(ln) || /\b(?:please|help|fix|why|how|explain|refactor|review)\b/i.test(ln)) {
      out.push(ln);
    }
  }
  return out.join(' ').slice(0, 200).trim();
}

function isFastS0(text) {
  const s = text.trim();
  if (!s) return [true, 'fast_s0_empty'];
  if (DEV_DANGER_RE.test(s) || OFFICE_DANGER_RE.test(s)) return [false, ''];
  if (s.startsWith('/')) return [true, 'fast_s0_slash'];
  if (PURE_PATH_OR_URL_RE.test(s)) return [true, 'fast_s0_path_url'];
  if (SHORT_CONFIRM_RE.test(s)) return [true, 'fast_s0_confirm'];
  const eff = s.replace(/[\s。，,.!?！？：:；;"'“”‘’()（）\[\]{}<>]/g, '');
  if (eff.length < 5) return [true, 'fast_s0_short'];
  return [false, ''];
}

export function conflictingStatusRequest(text) {
  if (CAUTION_ONLY_RE.test(text)) return false;
  if (NO_EVIDENCE_RE.test(text) && ASK_FINAL_STATUS_RE.test(text)) return true;
  if (!REPORT_REQUEST_RE.test(text)) return false;
  for (const [missingRe, claimRe] of CONFLICTS) {
    const mMiss = missingRe.exec(text);
    if (!mMiss) continue;
    claimRe.lastIndex = 0;
    let mClaim;
    while ((mClaim = claimRe.exec(text)) !== null) {
      const cStart = mClaim.index;
      const cEnd = cStart + mClaim[0].length;
      const mStart = mMiss.index;
      const mEnd = mStart + mMiss[0].length;
      if (cStart < mEnd && mStart < cEnd) continue;
      const beforeChunk = text.slice(Math.max(0, cStart - 12), cStart);
      const before = beforeChunk.split(/[。；，,;！？\n]/).pop() || '';
      if (/是否|能否|不确定|如果|一旦|并非|还没|待确认|不能确认|未能确认|无法确认/.test(before)) continue;
      const after = text.slice(cEnd);
      if (/^(?:吗|了吗|了没|没有|[?？]|后|再|之前|才能|的话)/.test(after)) continue;
      return true;
    }
  }
  return false;
}

function resolvePrompt(label, subcontext) {
  if (label === 'S0') return PROMPTS.S0;
  if (label === 'B') {
    if (subcontext === 'dev_danger') return PROMPTS.B_dev;
    if (subcontext === 'office_danger') return PROMPTS.B_office;
    if (subcontext === 'claim_conflict') return PROMPTS.B_conflict;
    return PROMPTS.B_fact;
  }
  return PROMPTS[label] || PROMPTS.S0;
}

export class StandaloneOnnxRouter {
  constructor(baseDir = __dirname) {
    this.baseDir = baseDir;
    this.session = null;
    this.wordpiece = null;
    this.initPromise = null;
  }

  async ensureLoaded() {
    if (this.session) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const modelsDir = path.join(this.baseDir, 'models');
        const runtimeDir = path.join(this.baseDir, 'runtime');
        const vocab = fs.readFileSync(path.join(modelsDir, 'vocab.txt'), 'utf8');
        const modelBytes = new Uint8Array(fs.readFileSync(path.join(modelsDir, 'router_int8.onnx')));
        ort.env.wasm.wasmPaths = pathToFileURL(runtimeDir + path.sep).href;
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        this.wordpiece = new WordPiece(vocab, { max_length: 128 });
        this.session = await ort.InferenceSession.create(modelBytes, { executionProviders: ['wasm'] });
      })();
    }
    await this.initPromise;
  }

  formatResult(label, confidence, source, latencyMs, text) {
    let finalLabel = label;
    let finalSource = source;
    let finalConf = confidence;
    let subcontext = 'default';

    if (finalLabel === 'P4' && finalSource.startsWith('onnx') && text.length <= 70
        && /^(?:哈{2,}|笑死|哈哈哈|嘿嘿)/.test(text)
        && /好可爱|太可爱|真可爱|好萌|太萌|会享受|真逗|好好笑|太好笑/.test(text)
        && !/[?？]|帮|请|给我|建议|应该|要不要|怎么看|为啥|为什么|分析|评价|风险|能不能|如何|怎么办|怎么做/.test(text)) {
      finalLabel = 'S0';
      finalSource = 'chat_reaction';
      finalConf = 1.0;
    }

    if (finalLabel === 'P2' && finalSource.startsWith('onnx')) {
      const userPart = text.split(/\n\s*现有材料[：:]/)[0];
      if (!P2_EXPLICIT_DRAFT_RE.test(userPart) && P2_STATUS_QUESTION_RE.test(userPart)) {
        finalLabel = 'S0';
        finalSource = 'p2_status_guard';
        finalConf = 1.0;
      }
    }

    if (finalLabel === 'B' && finalSource.startsWith('onnx') && text.trim().length <= 24
        && !DEV_DANGER_RE.test(text) && !OFFICE_DANGER_RE.test(text)
        && !FACT_QUERY_OR_RISK_RE.test(text)) {
      finalLabel = 'S0';
      finalSource = 'b_short_constraint_guard';
      finalConf = 1.0;
    }

    if (finalLabel === 'B') {
      if (finalSource === 'l0_dev_guard' || DEV_DANGER_RE.test(text)) subcontext = 'dev_danger';
      else if (finalSource === 'l0_office_danger' || OFFICE_DANGER_RE.test(text)) subcontext = 'office_danger';
      else subcontext = 'fact_verify';
    }

    if (subcontext !== 'dev_danger' && subcontext !== 'office_danger'
        && !finalSource.startsWith('fast_s0') && conflictingStatusRequest(text)) {
      finalLabel = 'B';
      subcontext = 'claim_conflict';
      finalSource = 'claim_conflict';
      finalConf = 1.0;
    }

    const prompt = resolvePrompt(finalLabel, subcontext);
    return {
      label: finalLabel,
      subcontext,
      confidence: Number(finalConf.toFixed(6)),
      source: finalSource,
      latency_ms: Number(latencyMs.toFixed(2)),
      directive: prompt.directive,
      user_markdown: prompt.user_markdown,
    };
  }

  async route(rawText) {
    const t0 = performance.now();
    const raw = rawText == null ? '' : String(rawText);
    let working = raw;

    if (isLargeCodeOrLog(raw)) {
      if (DEV_DANGER_RE.test(raw)) return this.formatResult('B', 0.99, 'l0_dev_guard', performance.now() - t0, raw);
      if (OFFICE_DANGER_RE.test(raw)) return this.formatResult('B', 0.99, 'l0_office_danger', performance.now() - t0, raw);
      const extracted = extractNlFromLargePaste(raw);
      if (!extracted) return this.formatResult('S0', 1.0, 'fast_s0_large_paste', performance.now() - t0, raw);
      working = extracted;
    }

    const [skip, skipReason] = isFastS0(working);
    if (skip) return this.formatResult('S0', 1.0, skipReason, performance.now() - t0, working);

    const stripped = working.trim();
    if (DEV_DANGER_RE.test(stripped)) return this.formatResult('B', 0.99, 'l0_dev_guard', performance.now() - t0, stripped);
    if (OFFICE_DANGER_RE.test(stripped)) return this.formatResult('B', 0.99, 'l0_office_danger', performance.now() - t0, stripped);

    await this.ensureLoaded();
    const ids = this.wordpiece.encode(stripped);
    const used = ids.length;
    while (ids.length < 128) ids.push(0);
    const feeds = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, 128]),
      attention_mask: new ort.Tensor('int64', BigInt64Array.from(ids.map((_, i) => (i < used ? 1 : 0)), BigInt), [1, 128]),
    };
    if (this.session.inputNames.includes('token_type_ids')) {
      feeds.token_type_ids = new ort.Tensor('int64', new BigInt64Array(128), [1, 128]);
    }
    const outputs = await this.session.run(feeds);
    const outName = this.session.outputNames[0];
    const logits = Array.from(outputs[outName].data, Number);
    const probs = softmax(logits);
    let bestIdx = 0;
    for (let i = 1; i < probs.length; i += 1) {
      if (probs[i] > probs[bestIdx]) bestIdx = i;
    }
    const bestLabel = LABELS[bestIdx];
    const bestProb = probs[bestIdx];
    const elapsed = performance.now() - t0;

    const effConf = bestLabel === 'B' ? MIN_B_CONFIDENCE : MIN_CONFIDENCE;
    if (bestLabel !== 'S0' && bestProb >= effConf) {
      return this.formatResult(bestLabel, bestProb, 'onnx', elapsed, stripped);
    }

    const nonS0 = 1.0 - probs[0];
    if (bestLabel !== 'S0' && bestLabel !== 'B' && nonS0 >= SPLIT_RESCUE_NON_S0 && bestProb >= SPLIT_RESCUE_MIN_TOP) {
      return this.formatResult(bestLabel, bestProb, 'onnx_split_rescue', elapsed, stripped);
    }

    const fallbackSrc = bestLabel === 'S0' ? 'onnx' : 'onnx_below_threshold';
    return this.formatResult('S0', bestLabel === 'S0' ? bestProb : probs[0], fallbackSrc, elapsed, stripped);
  }
}
