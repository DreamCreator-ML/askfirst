export const SETTINGS_KEY = 'afSettings';
export const DEBUG_KEY = 'afRecentRoutes';
export const SITE_IDS = Object.freeze(['doubao','deepseek','kimi','chatgpt','demo']);
export const ENGINE_PREFERENCES = Object.freeze(['lite','auto','onnx']);
const HOSTS = new Map([
  ['doubao.com','doubao'],['www.doubao.com','doubao'],['chat.deepseek.com','deepseek'],
  ['kimi.com','kimi'],['www.kimi.com','kimi'],['kimi.moonshot.cn','kimi'],['chatgpt.com','chatgpt']
]);
export function siteForUrl(input, ownOrigin) {
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password) return HOSTS.get(url.hostname) ?? null;
    if (url.protocol === 'chrome-extension:' && url.host && `${url.protocol}//${url.host}` === ownOrigin &&
        url.pathname === '/demo/index.html') return 'demo';
  } catch {}
  return null;
}
export function senderSite(sender, id) {
  return sender?.id === id && sender.frameId === 0 && Number.isInteger(sender.tab?.id)
    ? siteForUrl(sender.url, 'chrome-extension://' + id) : null;
}
export function isPopup(sender, id) {
  try {
    const url = new URL(sender?.url);
    return sender.id === id && url.protocol === 'chrome-extension:' && url.hostname === id &&
      url.pathname === '/src/popup/index.html';
  } catch { return false; }
}
export function sanitizeSettings(raw) {
  return {
    enabled: raw?.enabled !== false,
    sites: Object.fromEntries(SITE_IDS.map(site => [site, raw?.sites?.[site] !== false])),
    preferred: ENGINE_PREFERENCES.includes(raw?.preferred) ? raw.preferred : 'auto',
    useLocalService: raw?.useLocalService === true
  };
}
export const enabledFor = (site, settings) => settings.enabled && settings.sites[site] === true;
export function debugEntry(at, site, engine, result) {
  return {
    at, site, engine, label: result.label, source: result.source
  };
}
