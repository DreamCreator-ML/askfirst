import { createOnnxRouter } from '../core/router_web.mjs';
import { localAsset, localRequest, SAME_PROTOCOL } from './local_assets.mjs';

const RUNTIME_FILE = 'models/runtime/ort.wasm.min.mjs';
function matchingRules(a,b) {
  return Array.isArray(a) && Array.isArray(b) && a.length === b.length &&
    a.every((r,i) => r?.id === b[i]?.id && r?.pattern === b[i]?.pattern);
}
export function authorizedOnnxSender(sender, id) {
  // Chrome supplies no tab for a service worker. Reject content scripts and every
  // other identifiable browser context, even if the payload matches the channel.
  return sender?.id === id && sender.tab == null &&
    (sender.url == null || sender.url === `chrome-extension://${id}/src/engine/worker.mjs`
      || sender.url === `chrome-extension://${id}/`);
}
export function createOffscreen(api, {fetcher = fetch, importRuntime = (url) => import(url)} = {}) {
  let loaded;
  async function loadRouter() {
    if (!loaded) loaded = (async () => {
      const get = (path, format) => localAsset(path,format,api.runtime,fetcher);
      const reference = await get('models/lite_router.json','json');
      // No caller-supplied paths, origins, runtime settings or WASM options.
      const config = await get('models/router_config.json','json');
      if (!matchingRules(config.l0_rules,reference.config?.l0_rules)) throw new Error('L0 contract changed');
      const [vocab,model,runtimeProbe] = await Promise.all([
        get('models/vocab.txt','text'),get('models/router_int8.onnx','arrayBuffer'),
        localRequest(RUNTIME_FILE,api.runtime,fetcher)
      ]);
      if (!runtimeProbe.ok) throw new Error('No local ORT bundle');
      await runtimeProbe.body?.cancel();
      const ort = await importRuntime(api.runtime.getURL(RUNTIME_FILE));
      return createOnnxRouter({config,vocab,model,ort,wasmPaths:api.runtime.getURL('models/runtime/')});
    })().catch(error => { loaded = undefined; throw error; });
    return loaded;
  }
  return (message,sender,respond) => {
    if (message?.channel !== SAME_PROTOCOL || !authorizedOnnxSender(sender,api.runtime.id)) return false;
    const {operation,text} = message;
    if (operation !== 'probe' && (operation !== 'route' || typeof text !== 'string' || text.length > 24000)) return false;
    (async () => {
      const router = await loadRouter();
      return operation === 'probe' ? {ok:true} : {ok:true,result:await router.route(text)};
    })().then(respond,() => respond({ok:false}));
    return true;
  };
}

if (globalThis.chrome?.runtime?.onMessage) chrome.runtime.onMessage.addListener(createOffscreen(chrome));
