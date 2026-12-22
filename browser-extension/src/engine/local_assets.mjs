const FILES = new Set([
  'models/lite_router.json','models/router_config.json','models/router_int8.onnx',
  'models/vocab.txt','models/runtime/ort.wasm.min.mjs'
]);
export function localRequest(path, runtime = chrome.runtime, fetcher = fetch) {
  if (!FILES.has(path)) throw new TypeError('Not an allowed packaged asset');
  return fetcher(runtime.getURL(path), {redirect:'error', cache:'no-store'});
}
export async function localAsset(path, format, runtime, fetcher) {
  const response = await localRequest(path, runtime, fetcher);
  if (!response.ok) throw new Error('Required packaged asset unavailable');
  return response[format]();
}
export const SAME_PROTOCOL = 'AF_MVP_INTERNAL_ONNX';
