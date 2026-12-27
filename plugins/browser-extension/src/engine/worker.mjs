import { createLiteRouter, makePolicy } from '../core/router_web.mjs';
import { SETTINGS_KEY, DEBUG_KEY, senderSite, isPopup, sanitizeSettings, enabledFor, debugEntry } from './policy.mjs';
import { localAsset, SAME_PROTOCOL } from './local_assets.mjs';
import { LEGACY_FEEDBACK_KEY } from './feedback.mjs';

const MAX_TEXT = 24000;
const OFFSCREEN = 'src/engine/offscreen.html';
const FALLBACK = 'ONNX 或本地运行库未就绪，已保留 Lite。';
const OPTIONS_CHANGED = '扩展设置已变更。';
const DAEMON_BASE = 'http://127.0.0.1:18731';
const DAEMON_TIMEOUT_MS = 450;

export function createWorker(api, fetcher = fetch, now = Date.now, _legacyRandomId, {onnxTimeoutMs=4000}={}) {
  const local = api.storage.local;
  const session = api.storage.session;
  const id = api.runtime.id;
  let litePromise;
  let pendingOffscreen;
  let statusCache = null;
  let historyTail = Promise.resolve();
  // Legacy data is never read or migrated, and still cannot be read by content scripts.
  void (async () => {
    try { await local.setAccessLevel?.({accessLevel:'TRUSTED_CONTEXTS'}); } catch {}
  })();
  let settingsRevision = 0;
  let debugRevision = 0;

  async function loadLite() {
    if (!litePromise) {
      litePromise = localAsset('models/lite_router.json','json',api.runtime,fetcher).then(data => ({
        router:createLiteRouter(data), policy:makePolicy(data.config)
      })).catch(error => { litePromise = undefined; throw error; });
    }
    return litePromise;
  }
  async function settings() {
    return sanitizeSettings((await local.get(SETTINGS_KEY))[SETTINGS_KEY]);
  }

  async function ensureOffscreen() {
    if (!pendingOffscreen) pendingOffscreen = (async () => {
      const documentUrl = api.runtime.getURL(OFFSCREEN);
      const contexts = await api.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'], documentUrls:[documentUrl]});
      if (!contexts.length) await api.offscreen.createDocument({
        url:OFFSCREEN, reasons:['WORKERS'],
        justification:'Run the packaged ONNX WebAssembly model on-device in an extension-owned document.'
      });
    })().finally(() => { pendingOffscreen = undefined; });
    return pendingOffscreen;
  }
  async function askOffscreen(operation, text) {
    let timer, expired=false;
    try {
      const limit=new Promise((_, reject) => {
        timer=setTimeout(() => { expired=true;reject(new Error(FALLBACK)); },onnxTimeoutMs);
      });
      return await Promise.race([limit,(async () => {
        await ensureOffscreen();
        if(expired)throw new Error(FALLBACK);
        const request = {channel:SAME_PROTOCOL, operation};
        if (operation === 'route') request.text = text;
        const response = await api.runtime.sendMessage(request);
        if (!response?.ok) throw new Error(FALLBACK);
        return response;
      })()]);
    } finally {clearTimeout(timer);}
  }
  async function resolveStatus(preferred) {
    try {await loadLite();} catch {
      return {actual:'unavailable',preferred,note:'未找到可用的原版 Lite 资源（包括 L0 规则）。请在本地副本补入校验匹配的原资源。'};
    }
    if (preferred === 'lite') return {actual:'lite',preferred,note:''};
    if (statusCache?.preferred === preferred) return statusCache;
    let result;
    try {
      await askOffscreen('probe');
      result = {actual:'onnx',preferred,note:''};
    } catch { result = {actual:'lite',preferred,note:FALLBACK}; }
    statusCache = result;
    return result;
  }

  function serialHistory(fn) {
    const pending = historyTail.catch(() => {}).then(fn);
    historyTail = pending;
    return pending;
  }
  function appendHistory(entry, revision) {
    return serialHistory(async () => {
      if (revision !== debugRevision) return;
      const previous = (await session.get(DEBUG_KEY))[DEBUG_KEY];
      const next = [entry,...(Array.isArray(previous) ? previous : [])].slice(0,5);
      if (revision === debugRevision) await session.set({[DEBUG_KEY]:next});
    }).catch(() => {}); // Storage failures cannot cause the page to resend anything.
  }
  function clearHistory() {
    ++debugRevision;
    return serialHistory(async () => { await session.remove(DEBUG_KEY); return {ok:true}; });
  }

  async function broadcastSettings() {
    // If local storage is restricted to trusted contexts, content may not receive
    // storage.onChanged. Send a draft-free invalidation token; content asks for
    // its own status again. No permissions for tabs URLs or external messages.
    try {
      const tabs = await api.tabs.query({});
      await Promise.allSettled(tabs.filter(t => Number.isInteger(t.id)).map(t =>
        api.tabs.sendMessage(t.id,{kind:'AF_SETTINGS_CHANGED'},{frameId:0})));
    } catch {}
    try { await api.runtime.sendMessage({kind:'AF_DEMO_SETTINGS_CHANGED'}); } catch {}
  }

  async function tryDaemonRoute(site, text) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), DAEMON_TIMEOUT_MS);
    try {
      const resp = await fetcher(`${DAEMON_BASE}/route`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          host: 'browser_ext',
          conversation_id: `ext-${site}`,
        }),
        signal: ctrl.signal,
      });
      if (!resp?.ok) return null;
      const data = await resp.json();
      if (!data || typeof data.label !== 'string') return null;
      return data;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function probeDaemon() {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 350);
    try {
      const resp = await fetcher(`${DAEMON_BASE}/health`, { signal: ctrl.signal });
      if (!resp?.ok) return false;
      const data = await resp.json();
      return Boolean(data?.ok);
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  async function route(site, text) {
    const revision = settingsRevision;
    const logRevision = debugRevision;
    const before = await settings();
    if (!enabledFor(site,before)) return {enabled:false};
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) return {enabled:true,result:null};

    // Only use the optional loopback service after an explicit opt-in.
    const daemonResult = before.useLocalService ? await tryDaemonRoute(site, text) : null;
    if (daemonResult) {
      const afterDaemon = await settings();
      if (!enabledFor(site, afterDaemon)) return { enabled: false };
      if (revision !== settingsRevision || before.preferred !== afterDaemon.preferred) return { enabled: true, result: null };
      await appendHistory(debugEntry(now(), site, 'daemon', daemonResult), logRevision);
      return { enabled: true, engine: 'local_daemon', daemonOnline: true, result: daemonResult };
    }

    // 2. Seamless offline fallback to bundled local WASM / Lite router
    const {router,policy} = await loadLite();
    let engine = 'lite';
    let result = policy.classifyL0(text);
    if (!result && before.preferred !== 'lite') {
      const status = await resolveStatus(before.preferred);
      engine = status.actual;
      if (engine === 'onnx') {
        try { result = (await askOffscreen('route', text)).result; }
        catch {
          engine = 'lite';
          statusCache = {actual:'lite',preferred:before.preferred,note:FALLBACK};
        }
      }
    }
    const after = await settings();
    if (!enabledFor(site,after)) return {enabled:false};
    if (revision !== settingsRevision || before.preferred !== after.preferred) return {enabled:true,result:null};
    result ??= router.route(text);
    await appendHistory(debugEntry(now(),site,engine,result),logRevision);
    return {enabled:true,engine,daemonOnline:false,result};
  }

  async function popupStatus() {
    const cfg = await settings();
    const revision = settingsRevision;
    const [status, daemonOnline] = await Promise.all([resolveStatus(cfg.preferred), cfg.useLocalService ? probeDaemon() : false]);
    if (revision !== settingsRevision) return {ok:false,error:OPTIONS_CHANGED};
    const previous = (await session.get(DEBUG_KEY))[DEBUG_KEY];
    return {ok:true,settings:cfg,status,daemonOnline,recent:Array.isArray(previous) ? previous : []};
  }

  function onMessage(message, sender, respond) {
    const kind = message?.kind;
    if (kind === 'AF_ROUTE' || kind === 'AF_SITE_STATUS') {
      const site = senderSite(sender,id);
      if (!site) return false;
      const work = kind === 'AF_ROUTE' ? route(site,message.text)
        : settings().then(cfg => ({enabled:enabledFor(site,cfg),site}));
      work.then(respond, () => respond({enabled:false,error:'本地路由不可用。'}));
      return true;
    }
    if (!isPopup(sender,id)) return false;
    if (kind === 'AF_POPUP_STATUS') {
      popupStatus().then(respond, () => respond({ok:false,error:'无法读取本地设置。'}));
      return true;
    }
    if (kind === 'AF_POPUP_FEEDBACK_CLEAR') {
      local.remove(LEGACY_FEEDBACK_KEY).then(() => respond({ok:true}), () => respond({ok:false}));
      return true;
    }
    if (kind === 'AF_POPUP_CLEAR') {
      clearHistory().then(respond, () => respond({ok:false,error:'清空失败。'}));
      return true;
    }
    return false;
  }
  function onChanged(changes, area) {
    if (area !== 'local' || !changes[SETTINGS_KEY]) return;
    ++settingsRevision;
    const {oldValue,newValue} = changes[SETTINGS_KEY];
    if (sanitizeSettings(oldValue).preferred !== sanitizeSettings(newValue).preferred) statusCache = null;
    if (api.tabs?.query) void broadcastSettings();
  }

  return {onMessage,onChanged};
}

if (globalThis.chrome?.runtime?.onMessage && globalThis.chrome?.storage?.session) {
  const worker = createWorker(chrome);
  chrome.runtime.onMessage.addListener(worker.onMessage);
  chrome.storage.onChanged.addListener(worker.onChanged);
}
