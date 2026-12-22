// Candidate DOM shapes only. Live provider composers must be validated on the user's browser.
const hostMap = Object.freeze({
  'doubao.com':'doubao', 'www.doubao.com':'doubao',
  'chat.deepseek.com':'deepseek',
  'kimi.moonshot.cn':'kimi', 'kimi.com':'kimi', 'www.kimi.com':'kimi',
  'chatgpt.com':'chatgpt'
});
const selectors = Object.freeze({
  doubao:[
    // The identifier may be on the editor itself or a non-editable wrapper.
    'textarea[data-testid="chat_input_input"]',
    '[data-testid="chat_input_input"][contenteditable]',
    '[data-testid="chat_input_input"] textarea',
    '[data-testid="chat_input_input"] [contenteditable]',
    '[data-testid="chat-input"] textarea',
    '[data-testid="chat-input"] [contenteditable]',
    '[data-testid="chat_input"] textarea',
    '[data-testid="chat_input"] [contenteditable]',
    'textarea[placeholder*="发消息"]',
    '[contenteditable][data-placeholder*="发消息"]'
  ],
  deepseek:[
    'textarea#chat-input',
    'textarea[data-testid="chat-input"]',
    'textarea[placeholder*="给 DeepSeek"]',
    'textarea[placeholder*="Message DeepSeek"]',
    '[contenteditable][data-placeholder*="给 DeepSeek"]',
    '[contenteditable][data-placeholder*="Message DeepSeek"]'
  ],
  kimi:[
    '[data-testid="chat-input"] textarea',
    '[data-testid="chat-input"] [contenteditable]',
    '.chat-input textarea', '.chat-input [contenteditable]', '.chat-input-editor[contenteditable]',
    'textarea[placeholder*="问 Kimi"]',
    'textarea[placeholder*="Ask Kimi"]',
    '[contenteditable][data-placeholder*="问 Kimi"]',
    '[contenteditable][data-placeholder*="Ask Kimi"]'
  ],
  chatgpt:[
    'textarea#prompt-textarea',
    '#prompt-textarea[contenteditable]'
  ],
  demo:['[data-askfirst-demo-editor]']
});

export function matchSite(url, {allowDemo=false}={}) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol === 'https:' && !u.username && !u.password && !u.port) return Object.hasOwn(hostMap, u.hostname) ? hostMap[u.hostname] : null;
  if (allowDemo && u.protocol === 'chrome-extension:' &&
      u.pathname === '/demo/index.html') return 'demo';
  return null;
}

function kind(el) {
  if (el?.tagName === 'TEXTAREA') return 'textarea';
  if (el?.matches?.('[contenteditable="true"],[contenteditable=""],[contenteditable="plaintext-only"]')) return 'editable';
  return null;
}

export function isEligibleEditor(el) {
  const mode=kind(el);
  // A nested explicit editable can be a widget in an already editable composer.
  // A contenteditable=false boundary permits a separate editor (e.g. a host portal).
  const parent=mode==='editable'?el.parentElement?.closest?.('[contenteditable]'):null;
  if (!mode || (parent && kind(parent)==='editable') || !el.isConnected || el.disabled || el.readOnly ||
      el.closest?.('[hidden],[inert],[aria-hidden="true"],[aria-disabled="true"],[aria-readonly="true"],[role="search"]') ||
      !el.getClientRects?.().length) return false;
  const label = ['placeholder','data-placeholder','aria-label'].map(x => el.getAttribute?.(x) || '').join(' ');
  if (/搜索|检索|查找|\b(search|find|filter)\b/i.test(label)) return false;
  const win = el.ownerDocument?.defaultView;
  if (win?.getComputedStyle?.(el).visibility === 'hidden') return false;
  return true;
}

// Scope first; never attach to an arbitrary visible textarea or editable on an unknown layout.
export function findEditor(doc, site, preferred) {
  if (!Object.hasOwn(selectors,site)) return null;
  const candidates = new Set(selectors[site].flatMap(s => [...doc.querySelectorAll(s)].filter(isEligibleEditor)));
  if (candidates.has(preferred)) return preferred;
  if (candidates.has(doc.activeElement)) return doc.activeElement;
  return candidates.size === 1 ? candidates.values().next().value : null;
}

const block = new Set(['P','DIV','LI','PRE','BLOCKQUOTE','H1','H2','H3','H4','H5','H6']);
function onlyFiller(nodes) {
  return nodes.length === 1 && nodes[0].nodeName === 'BR' &&
    !nodes[0].hasAttribute?.('data-askfirst-break');
}
function editableText(parent) {
  const children = [...parent.childNodes];
  if (onlyFiller(children)) return '';
  let text = '', previousBlock = false, seen = false;
  for (const n of children) {
    if (n.nodeType === 3) {
      const value = n.nodeValue || '';
      if (value) {
        if (previousBlock) text += '\n';
        text += value;
        seen = true;
        previousBlock = false;
      }
    } else if (n.nodeType === 1) {
      if (n.nodeName === 'BR') {
        if (n.getAttribute?.('class')==='ProseMirror-trailingBreak') continue;
        text += '\n';
        seen = true;
        previousBlock = false;
        continue;
      }
      const isBlock = block.has(n.nodeName);
      const value = editableText(n);
      if (seen && (isBlock || previousBlock)) text += '\n';
      text += value;
      seen = seen || isBlock || value.length > 0;
      previousBlock = isBlock;
    }
  }
  return text;
}

export function readEditor(el) {
  if (kind(el) === 'textarea') return el.value;
  return kind(el) === 'editable' ? editableText(el) : '';
}

function event(win, type, text) {
  if (type !== 'change' && typeof win.InputEvent === 'function') {
    return new win.InputEvent(type, {bubbles:true, composed:true, cancelable:type==='beforeinput',
      inputType:'insertReplacementText', data:text});
  }
  return new win.Event(type, {bubbles:true, composed:true, cancelable:type==='beforeinput'});
}

function mutate(el, text, mode, win) {
  if (mode === 'textarea') {
    const setter = Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value')?.set;
    if (typeof setter !== 'function') throw Error('missing native textarea setter');
    setter.call(el,text);
    return;
  }
  const doc = el.ownerDocument;
  const sel = doc.getSelection();
  if (!sel) throw Error('selection unavailable');
  const range = doc.createRange(), fragment = doc.createDocumentFragment();
  const lines = text.split('\n');
  // ProseMirror's usual paragraph schema expects child blocks, not bare root text.
  const usesBlocks = el.matches?.('.ProseMirror');
  lines.forEach((line,i) => {
    if (usesBlocks) {
      const p = doc.createElement('p');
      p.append(line ? doc.createTextNode(line) : doc.createElement('br'));
      fragment.append(p);
      return;
    }
    if (i) {
      const br = doc.createElement('br');
      br.setAttribute('data-askfirst-break','');
      fragment.append(br);
    }
    if (line) fragment.append(doc.createTextNode(line));
  });
  range.selectNodeContents(el);
  sel.removeAllRanges();
  sel.addRange(range);
  range.deleteContents();
  if (fragment.childNodes.length) range.insertNode(fragment);
  range.selectNodeContents(el);
  range.collapse(false);
  sel.removeAllRanges();
  sel.addRange(range);
}
// Plain-text undo cannot reconstruct links, marks, styled spans, or embedded objects.
// Only common unformatted editor structure and ProseMirror placeholder markers pass.
const plainTags = new Set(['P','DIV','BR','SPAN']);
const placeholderClasses = new Set(['is-empty','is-editor-empty']);
function hasUnsupportedMarkup(editor) {
  const waiting = [...editor.childNodes];
  while (waiting.length) {
    const n = waiting.pop();
    if (n.nodeType === 3) continue;
    const k = n.nodeName;
    if (n.nodeType !== 1 || !plainTags.has(k)) return true;
    for (const attr of n.getAttributeNames()) {
      const value = n.getAttribute(attr).trim();
      if (!value && (attr==='class' || attr==='style')) continue;
      if (k==='BR' && (attr==='data-askfirst-break' ||
          (attr==='class' && value==='ProseMirror-trailingBreak'))) continue;
      if ((k==='DIV' || k==='P') && (attr==='data-placeholder' ||
          (attr==='class' && value.split(/\s+/u).every(x=>placeholderClasses.has(x))))) continue;
      return true;
    }
    // Avoid ...childNodes hitting an argument-count limit on a very large pasted draft.
    for (const child of n.childNodes) waiting.push(child);
  }
  return false;
}
const sleep = () => new Promise(resolve => setTimeout(resolve, 75));
const pending = new WeakSet();

// The expected snapshot and stillCurrent guard must be captured before user confirmation.
// stillCurrent validates the target/session even across focus changes. canWrite
// must separately guard focus-dependent mutations and the clipboard fallback.
// Partial writes are not treated as success. Only exact rollback allows clipboard fallback.
export async function writeEditor(el, text, opts={}) {
  const {expected=readEditor(el), allowClipboard=true, clipboard,
    stillCurrent=()=>true, canWrite=()=>true, acceptRetained=()=>false, settle=sleep} = opts;
  const mode = kind(el), win = el?.ownerDocument?.defaultView;
  const stale = () => ({status:'stale', reason:'draft-changed'});
  const current = () => el.isConnected && stillCurrent();
  if (!mode || !win || typeof text !== 'string' || !isEligibleEditor(el) ||
      !current() || !canWrite() || readEditor(el)!==expected || pending.has(el)) return stale();
  pending.add(el);
  const fallback = async reason => {
    if (!current() || !canWrite() || readEditor(el)!==expected) return stale();
    if (!allowClipboard) return {status:'blocked',reason};
    try {
      const cb = clipboard ?? win.navigator?.clipboard;
      if (typeof cb?.writeText !== 'function') return {status:'blocked',reason:'clipboard-unavailable'};
      await cb.writeText(text);
      return {status:'copied',reason};
    } catch { return {status:'blocked',reason:'clipboard-denied'}; }
  };
  try {
    // A rich attachment/mention widget cannot be losslessly restored by the plain-text undo.
    if (mode === 'editable' && hasUnsupportedMarkup(el)) {
      return await fallback('rich-content');
    }
    if (mode==='editable') el.focus({preventScroll:true});
    if (!current() || !canWrite() || readEditor(el)!==expected) return stale();
    if (!el.dispatchEvent(event(win,'beforeinput',text))) return await fallback('host-veto');
    if (!current() || !canWrite() || readEditor(el)!==expected) return stale();
    try {
      mutate(el,text,mode,win);
      el.dispatchEvent(event(win,'input',text));
      if (mode==='textarea' && current() && canWrite() && readEditor(el)===text) el.dispatchEvent(event(win,'change',text));
    } catch {
      return await fallback('write-failed');
    }
    await settle();
    if (!current()) return stale();
    const after = readEditor(el);
    if (after===text) return {status:'written'};
    if (after===expected) return await fallback('host-rollback');
    // An exact owned prefix can survive together with a simultaneous user edit.
    // Report ownership to the caller, without performing a second write.
    if (acceptRetained(after)) return {status:'written',reason:'retained-prefix'};
    // Do not overwrite a fresh edit or copy a possibly superseded proposal.
    return stale();
  } finally { pending.delete(el); }
}

const sendSelectors = Object.freeze({
  doubao:[
    '[data-testid="chat_input_send_button"]',
    '#flow-end-msg-send',
    'button[data-testid*="send"]',
    'button[aria-label*="发送"]'
  ],
  deepseek:[
    '[role="button"][aria-label*="发送"]',
    '[role="button"][aria-label*="Send"]',
    'button[aria-label*="发送"]',
    'button[aria-label*="Send"]'
  ],
  kimi:[
    '[data-testid="msh-chatinput-send-button"]',
    '.send-button',
    'button[aria-label*="发送"]'
  ],
  chatgpt:[
    '[data-testid="send-button"]',
    'button[aria-label*="Send"]'
  ],
  demo:['[data-askfirst-demo-send]']
});

function isUsableSendButton(el) {
  if (!el || el.nodeType !== 1 || !el.isConnected) return false;
  if (el.closest?.('[data-askfirst-ui],[hidden],[inert],[aria-hidden="true"]')) return false;
  if (el.disabled || el.getAttribute?.('aria-disabled') === 'true') return false;
  if (el.getClientRects && !el.getClientRects().length) return false;
  const win = el.ownerDocument?.defaultView;
  if (win?.getComputedStyle?.(el).visibility === 'hidden') return false;
  return true;
}

export function findSendButton(doc, site, editor) {
  if (!doc || !Object.hasOwn(sendSelectors, site)) return null;
  for (const sel of sendSelectors[site]) {
    const matches = [...doc.querySelectorAll(sel)].filter(isUsableSendButton);
    if (matches.length) return matches[0];
  }
  let node = editor?.parentElement ?? null;
  for (let depth = 0; depth < 5 && node; depth++) {
    const fallback = [...node.querySelectorAll('button[type="submit"], button[aria-label*="发送"], button[aria-label*="Send"]')]
      .filter(isUsableSendButton);
    if (fallback.length) return fallback[0];
    node = node.parentElement;
  }
  return null;
}

export function isSendButton(target, site, editor) {
  if (!target || !Object.hasOwn(sendSelectors, site)) return null;
  for (const sel of sendSelectors[site]) {
    const hit = target.closest?.(sel);
    if (hit && isUsableSendButton(hit)) return hit;
  }
  const btn = target.closest?.('button[type="submit"], button[aria-label*="发送"], button[aria-label*="Send"]');
  if (btn && isUsableSendButton(btn) && editor) {
    let node = editor.parentElement;
    for (let depth = 0; depth < 5 && node; depth++) {
      if (node.contains?.(btn)) return btn;
      node = node.parentElement;
    }
  }
  return null;
}
