import { ambiguousTarget } from './ambiguous_target.mjs';
import { WordPiece, codePointWhitespace, foldWidth } from './tokenizer.mjs';

export const LABELS = Object.freeze(['S0','B','P1','P2','P3','P4','P5']);
export const ACTIONS = Object.freeze({
  S0:'pass', B:'warn_b', P1:'patch', P2:'patch', P3:'patch', P4:'patch', P5:'patch'
});
const float = (n) => typeof n === 'number' && Number.isFinite(n);
const everyFloat = (a, n) => Array.isArray(a) && a.length === n && a.every(float);
function configCheck(cfg) {
  if (!cfg || !Array.isArray(cfg.labels) || cfg.labels.join(',') !== LABELS.join(',') ||
      !cfg.actions || LABELS.some(k => cfg.actions[k] !== ACTIONS[k])) throw new Error('invalid frozen label/action contract');
  if (!float(cfg.temperature) || cfg.temperature <= 0 ||
      !float(cfg.min_patch_confidence) || cfg.min_patch_confidence < 0 || cfg.min_patch_confidence > 1) {
    throw new Error('invalid temperature/patch threshold');
  }
  if (!Array.isArray(cfg.l0_rules)) throw new Error('invalid L0 rules');
  if ('candidate_policy' in cfg) {
    const c = cfg.candidate_policy;
    if (!c || typeof c.enabled !== 'boolean' ||
        !['min_model_b_confidence', 's0_patch_margin'].every(k => float(c[k]) && c[k] >= 0 && c[k] <= 1)) {
      throw new Error('invalid candidate policy');
    }
  }
  return cfg;
}

export function makePolicy(config) {
  const cfg = configCheck(config);
  const rules = cfg.l0_rules.map(({id, pattern}) => {
    if (typeof id !== 'string' || !id || typeof pattern !== 'string' || !pattern) throw new Error('invalid L0 rule');
    return [id, new RegExp(pattern, 'iu')];
  });
  const classifyL0 = (text) => {
    if (typeof text !== 'string') throw new TypeError('text must be a string');
    const normalized = foldWidth(text).normalize("NFC").replace(/[\p{White_Space}\u001C-\u001F]+/gu, " ").replace(/^ +| +$/g, "");
    if (/^(?:你好|您好|嗨|早安|早上好|hi|hello|好的?|好嘞|行|可以|收到|明白|了解|知道了|ok|okay|yes|no|嗯+|哦+|谢谢|感谢|继续|开始吧?|就这样|没问题|同意|通过|go|done|next)[!！。.~～\s]*$/iu.test(normalized)) {
      return {label:'S0',action:'pass',confidence:1,source:'fast_s0_confirm'};
    }
    if (ambiguousTarget(text)) {
      return {label:'B',action:'warn_b',confidence:1,source:'l0',rule_id:'ambiguous_target'};
    }
    for (const [id, re] of rules) if (re.test(normalized)) {
      return {label:'B', action:'warn_b', confidence:1, source:'l0', rule_id:id};
    }
    return null;
  };
  const probabilities = (raw) => {
    const logits = Array.from(raw, Number);
    if (!everyFloat(logits, LABELS.length)) throw new Error('expected seven finite logits');
    const peak = Math.max(...logits);
    const weights = logits.map(n => Math.exp((n - peak) / cfg.temperature));
    const mass = weights.reduce((s, n) => s + n, 0);
    return weights.map(n => n / mass);
  };
  const classifyLogits = (raw) => {
    const probs = probabilities(raw);
    // Strict > makes ties resolve to the first frozen label, same as NumPy argmax.
    const index = probs.indexOf(Math.max(...probs));
    const confidence = probs[index];
    const winner = LABELS[index];
    const c = cfg.candidate_policy;
    if (c?.enabled) {
      const source = winner === 'B' && confidence < c.min_model_b_confidence ? 'model_b_threshold'
        : winner.startsWith('P') && confidence - probs[0] < c.s0_patch_margin ? 's0_margin'
        : null;
      if (source) return {label:'S0', action:'pass', confidence, source, raw_label:winner};
    }
    if (winner.startsWith('P') && (cfg.min_patch_confidence === 1 || confidence < cfg.min_patch_confidence)) {
      return {label:'S0', action:'pass', confidence, source:'threshold', raw_label:winner};
    }
    return {label:winner, action:ACTIONS[winner], confidence, source:'model'};
  };
  return {classifyL0, classifyLogits, probabilities};
}

export function liteGrams(text) {
  const chars = [...text.normalize('NFC').toLowerCase()].filter(c => !codePointWhitespace(c));
  const counts = new Map();
  for (let n = 1; n <= 3; n++) {
    for (let i = 0; i + n <= chars.length; i++) {
      const gram = chars.slice(i, i + n).join('');
      counts.set(gram, (counts.get(gram) ?? 0) + 1);
    }
  }
  return counts;
}

export function createLiteRouter(data) {
  if (data?.format !== 'askfirst-lite-v1' || !Array.isArray(data.features)) throw new Error('invalid lite artifact format');
  const {features, idf, coef, intercept} = data;
  const n = features.length;
  if (!features.every(s => typeof s === 'string' && [...s].length >= 1 && [...s].length <= 3) ||
      new Set(features).size !== n ||
      !everyFloat(idf, n) || !idf.every(x => x > 0) ||
      !everyFloat(intercept, LABELS.length) ||
      !Array.isArray(coef) || coef.length !== LABELS.length || !coef.every(a => everyFloat(a, n))) {
    throw new Error('invalid lite artifact dimensions or weights');
  }
  const policy = makePolicy(data.config);
  const cols = new Map(features.map((s, i) => [s, i]));
  function logits(text) {
    const vector = [];
    let norm2 = 0;
    for (const [g,count] of liteGrams(text)) {
      const i = cols.get(g);
      if (i === undefined) continue;
      const value = idf[i] * count;
      vector.push([i,value]);
      norm2 += value * value;
    }
    const norm = Math.sqrt(norm2);
    const scores = [...intercept];
    if (norm) for (let row = 0; row < scores.length; row++) {
      let total = 0;
      for (const [col,value] of vector) total += coef[row][col] * (value / norm);
      scores[row] += total;
    }
    return scores;
  }
  return {logits, route: text => policy.classifyL0(text) ?? policy.classifyLogits(logits(text))};
}

export async function createOnnxRouter({config, vocab, model, ort, wasmPaths}) {
  const policy = makePolicy(config);
  if (!ort?.InferenceSession || !ort?.Tensor) throw new Error('onnxruntime-web local runtime unavailable');
  if (ort.env?.wasm) {
    if (wasmPaths) ort.env.wasm.wasmPaths = wasmPaths;
    // Single thread avoids requiring cross-origin isolation or spawning remote helpers.
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
  }
  const wordpiece = new WordPiece(vocab, config);
  const seqLen = config.onnx?.seq_len ?? wordpiece.max_len;
  const vocabPad = wordpiece.ids.get('[PAD]');
  const pad = config.onnx?.pad_id ?? vocabPad;
  if (seqLen !== 128 || wordpiece.max_len !== 128 || pad !== vocabPad ||
      (config.onnx?.dtype !== undefined && config.onnx.dtype !== 'int64')) {
    throw new Error('ONNX metadata must match the tokenizer length, pad ID and int64 inputs');
  }
  const bytes = model instanceof ArrayBuffer ? new Uint8Array(model) : model;
  if (!(bytes instanceof Uint8Array) || !bytes.byteLength) throw new Error('expected local ONNX bytes');
  const session = await ort.InferenceSession.create(bytes, {executionProviders:['wasm']});
  const inputNames = new Set(session.inputNames);
  if (!inputNames.has('input_ids') || !inputNames.has('attention_mask') ||
      [...inputNames].some(n => !['input_ids','attention_mask','token_type_ids'].includes(n))) {
    await session.release?.();
    throw new Error('unexpected ONNX input names');
  }
  const outputName = session.outputNames.includes('logits') ? 'logits' : null;
  if (!outputName) {
    await session.release?.();
    throw new Error('ONNX output "logits" is missing');
  }
  function tokenize(text) {
    const ids = wordpiece.encode(text);
    const used = ids.length;
    while (ids.length < seqLen) ids.push(pad);
    const idsMask = {input_ids:ids,attention_mask:ids.map((_,i) => Number(i < used))};
    if (inputNames.has('token_type_ids')) idsMask.token_type_ids = ids.map(() => 0);
    return idsMask;
  }
  async function logits(text) {
    const dims = [1,seqLen];
    const make = arr => new ort.Tensor('int64', BigInt64Array.from(arr, BigInt), dims);
    const feeds = Object.fromEntries(Object.entries(tokenize(text)).map(([name, row]) => [name, make(row)]));
    const outputs = await session.run(feeds);
    const out = outputs[outputName];
    if (!out || out.dims.length !== 2 || out.dims[0] !== 1 || out.dims[1] !== LABELS.length) {
      throw new Error('unexpected ONNX logits shape');
    }
    return Array.from(out.data);
  }
  return {tokenize, logits, route: async (text) => policy.classifyL0(text) ?? policy.classifyLogits(await logits(text)),
    release: () => session.release?.()};
}
