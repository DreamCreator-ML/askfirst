import UCD from './unicode_wordpiece.mjs';
function categoryIs(group, c) {
  const ranges=UCD.ranges[group], cp=c.codePointAt(0);
  let lo=0, hi=ranges.length-1;
  while(lo<=hi) {
    const i=(lo+hi)>>>1, [first,last]=ranges[i];
    if(cp<first) hi=i-1;
    else if(cp>last) lo=i+1;
    else return true;
  }
  return false;
}

const REQUIRED = ['[PAD]', '[UNK]', '[CLS]', '[SEP]'];
const SPECIALS = ['[PAD]', '[UNK]', '[CLS]', '[SEP]', '[MASK]'];
const WS = /[\p{White_Space}\u001C-\u001F]/u;

// Narrow width-fold: half-width compatibility characters other than ASCII are not converted.
export function foldWidth(text) {
  return text.replace(/[\u3000\uFF01-\uFF5E]/gu, (c) =>
    c === '\u3000' ? ' ' : String.fromCodePoint(c.codePointAt(0) - 0xfee0));
}
export function codePointWhitespace(c) { return WS.test(c); }

function isCjk(c) {
  const n = c.codePointAt(0);
  return (n >= 0x4e00 && n <= 0x9fff) || (n >= 0x3400 && n <= 0x4dbf) ||
    (n >= 0x20000 && n <= 0x2a6df) || (n >= 0x2a700 && n <= 0x2b73f) ||
    (n >= 0x2b740 && n <= 0x2b81f) || (n >= 0x2b820 && n <= 0x2ceaf) ||
    (n >= 0xf900 && n <= 0xfaff) || (n >= 0x2f800 && n <= 0x2fa1f);
}

function isPunct(c) {
  const n = c.codePointAt(0);
  return (n >= 33 && n <= 47) || (n >= 58 && n <= 64) ||
    (n >= 91 && n <= 96) || (n >= 123 && n <= 126) || categoryIs("P", c);
}

function basic(text, lowercase) {
  const chars = [];
  for (const c of text) {
    if (c === '\u0000' || c === '\uFFFD') continue;
    if (' \t\n\r'.includes(c) || categoryIs("Zs", c)) chars.push(' ');
    else if (categoryIs("C", c)) continue;
    else chars.push(isCjk(c) ? ' ' + c + ' ' : c);
  }
  const output = [];
  // BERT whitespace_tokenize uses Python's str.split(); includes Zl/Zp.
  for (let token of chars.join('').normalize('NFC').split(/[\p{White_Space}\u001C-\u001F]+/u)) {
    if (!token) continue;
    if (lowercase) token = [...token.toLowerCase().normalize('NFD')].filter(c=>!categoryIs('Mn',c)).join('');
    let part = '';
    for (const c of token) {
      if (!isPunct(c)) part += c;
      else {
        if (part) output.push(part);
        output.push(c);
        part = '';
      }
    }
    if (part) output.push(part);
  }
  return output;
}

export class WordPiece {
  constructor(vocab, { max_len = 128, lowercase = true } = {}) {
    if (typeof vocab === 'string') {
      vocab = vocab.replace(/^\uFEFF/u, '').replace(/\r\n/g, '\n');
      if (vocab.endsWith('\n')) vocab=vocab.slice(0,-1);
      vocab=vocab.split('\n');
    }
    if (!Array.isArray(vocab)) throw new TypeError('vocab must be vocab.txt text or an array of entries');
    if (vocab.some(x => typeof x !== 'string' || !x) || new Set(vocab).size !== vocab.length) {
      throw new Error('empty/duplicate vocab entry');
    }
    this.ids = new Map(vocab.map((x, i) => [x, i]));
    for (const s of REQUIRED) if (!this.ids.has(s)) throw new Error('missing token ' + s);
    if (!Number.isInteger(max_len) || max_len < 2 || max_len > 128) throw new Error('max_len must be 2..128');
    if (typeof lowercase !== 'boolean') throw new Error('lowercase must be boolean');
    this.specials = new Set(SPECIALS.filter(s => this.ids.has(s)));
    this.regex = new RegExp('(' + [...this.specials].map(s => '\\[' + s.slice(1,-1) + '\\]').join('|') + ')', 'u');
    this.lowercase = lowercase;
    this.max_len = max_len;
  }
  tokenize(text) {
    if (typeof text !== 'string') throw new TypeError('text must be a string');
    const output = [];
    for (const piece of text.split(this.regex)) {
      if (this.specials.has(piece)) { output.push(piece); continue; }
      for (const t of basic(foldWidth(piece), this.lowercase)) {
        const chars = [...t];
        if (chars.length > 100) { output.push('[UNK]'); continue; }
        let begin = 0;
        const pieces = [];
        while (begin < chars.length) {
          let found = null;
          for (let end = chars.length; end > begin; --end) {
            const sub = (begin ? '##' : '') + chars.slice(begin, end).join('');
            if (this.ids.has(sub)) { found = sub; begin = end; break; }
          }
          if (found === null) break;
          pieces.push(found);
        }
        if (begin === chars.length) output.push(...pieces);
        else output.push('[UNK]');
      }
    }
    return output;
  }
  encode(text) {
    return ['[CLS]', ...this.tokenize(text).slice(0, this.max_len - 2), '[SEP]'].map(t => this.ids.get(t));
  }
}
