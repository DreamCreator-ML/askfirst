import { SETTINGS_KEY, SITE_IDS, sanitizeSettings } from '../engine/policy.mjs';
const NAMES = {doubao:'豆包',deepseek:'DeepSeek',kimi:'Kimi',chatgpt:'ChatGPT',demo:'离线体验'};
const LABELS = {
  S0:'直接发送',
  B:'注意核实',
  P1:'让 AI 先问清需求',
  P2:'写成自然口吻',
  P3:'只改点到的地方',
  P4:'让 AI 先挑毛病',
  P5:'大白话举例讲'
};
const $ = id => document.getElementById(id);
let site = null;
let busy = false, statusReady = false;
const paintSite = () => { $('site').textContent = NAMES[site] ?? '未识别'; };

async function withDeadline(work, ms) {
  let timer;
  try { return await Promise.race([work,new Promise(resolve=>{timer=setTimeout(()=>resolve(null),ms);})]); }
  finally { clearTimeout(timer); }
}

async function activeSite() {
  try {
    const [tab] = await withDeadline(chrome.tabs.query({active:true,currentWindow:true}),1200) ?? [];
    if (!Number.isInteger(tab?.id)) return null;
    // No URL lookup, additional host permissions, nor reading from the editor.
    const value = (await withDeadline(chrome.tabs.sendMessage(tab.id,{kind:'AF_CONTENT_SITE'},{frameId:0}).catch(() => null),700))?.site;
    if (SITE_IDS.includes(value)) return value;
    const demo = await withDeadline(chrome.runtime.sendMessage({kind:'AF_DEMO_SITE',tabId:tab.id}).catch(() => null),700);
    return demo?.site === 'demo' ? 'demo' : null;
  } catch { return null; }
}
function draw(data) {
  if (!data?.ok) throw new Error(data?.error ?? '本地状态暂不可读。');
  const {settings,status,recent,daemonOnline} = data;
  $('global').checked = settings.enabled;
  $('site-toggle').checked = !!site && settings.sites[site];
  $('auto-attach').checked = settings.useLocalService === true;
  paintSite();
  $('engine').value = settings.preferred;
  $('status').textContent = status.actual === 'onnx' ? '本地智能识别已开启' : status.actual === 'unavailable' ? '本地识别暂未就绪' : '基础规则模式';
  $('open-ui').disabled=!daemonOnline;
  $('daemon-status').textContent = !settings.useLocalService ? '草稿只在扩展内判断。开启本机服务后，会把当前草稿交给本机服务处理。' :
    daemonOnline ? '已连接本机问准服务。' : '没有检测到服务，使用扩展内的识别引擎。';
  $('daemon-status').dataset.online = daemonOnline ? '1' : '0';
  $('engine-note').textContent = status.actual === 'unavailable' ? '未找到本地识别资源，请检查扩展目录是否完整。' : status.actual === 'lite' && !daemonOnline ? '当前仅使用轻量规则；切换到自动可启用本地智能识别。' : '';
  const items = recent.map(x => {
    const li = document.createElement('li');
    li.textContent = `${new Date(x.at).toLocaleTimeString()} · ${NAMES[x.site] ?? '—'} · ${LABELS[x.label] ?? '—'}`;
    return li;
  });
  if (!items.length) {
    const li = document.createElement('li');
    li.textContent = '暂无记录';
    items.push(li);
  }
  $('recent').replaceChildren(...items);
}
function configure(disabled) {
  $('global').disabled = disabled || !statusReady;
  $('site-toggle').disabled = disabled || !site || !statusReady;
  $('auto-attach').disabled = disabled || !statusReady;
  $('engine').disabled = disabled || !statusReady;
  $('clear').disabled = disabled || !statusReady;
  $('feedback-clear').disabled = disabled || !statusReady;
}
async function update(action) {
  if (busy) return;
  busy = true;
  configure(true);
  try {
    await action?.();
    draw(await withDeadline(chrome.runtime.sendMessage({kind:'AF_POPUP_STATUS'}),5000));
    statusReady=true;
  } catch {
    statusReady=false;
    paintSite();
    $('status').textContent = '暂时无法读取本地状态，请重新打开扩展。';
  } finally {
    busy = false;
    configure(false);
  }
}
async function change(fn) {
  const old = (await chrome.storage.local.get(SETTINGS_KEY))[SETTINGS_KEY];
  await chrome.storage.local.set({[SETTINGS_KEY]:sanitizeSettings(fn(sanitizeSettings(old)))});
}
$('global').addEventListener('change',e => {
  const enabled = e.target.checked;
  update(() => change(config => ({...config,enabled})));
});
$('site-toggle').addEventListener('change',e => {
  const enabled = e.target.checked;
  if (site) update(() => change(config => ({...config,sites:{...config.sites,[site]:enabled}})));
});
$('auto-attach').addEventListener('change',e => {
  const useLocalService = e.target.checked;
  update(() => change(config => ({...config,useLocalService})));
});
$('engine').addEventListener('change',e => {
  const preferred = e.target.value;
  update(() => change(config => ({...config,preferred})));
});
$('clear').addEventListener('click',() => update(async () => {
  if (!(await chrome.runtime.sendMessage({kind:'AF_POPUP_CLEAR'}))?.ok) throw new Error('clear');
}));
$('open-ui').addEventListener('click',() => {
  chrome.tabs.create({url:'http://127.0.0.1:18731/ui'}).catch(() => {
    $('status').textContent = '未能打开个人记忆控制台，请先启动本机内核。';
  });
});
$('demo').addEventListener('click',() => {
  chrome.tabs.create({url:chrome.runtime.getURL('demo/index.html')}).catch(() => {
    $('status').textContent = '未能打开离线体验页。';
  });
});
$('feedback-clear').addEventListener('click',event => {
  if (!event.isTrusted) return;
  update(async () => {
    const result = await chrome.runtime.sendMessage({kind:'AF_POPUP_FEEDBACK_CLEAR'});
    $('feedback-status').textContent = result?.ok ? '旧版本机草稿记录已清除。' : '没能清除旧版本机草稿记录。';
  });
});
site = await activeSite();
paintSite();
await update();
