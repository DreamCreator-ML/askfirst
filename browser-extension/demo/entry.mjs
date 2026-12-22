import {installAskFirst} from '../src/content.mjs';
const demoTab=await chrome.tabs.getCurrent().catch(()=>null);
installAskFirst({demo:true,demoTabId:demoTab?.id});
const tabs=[...document.querySelectorAll('[data-editor-tab]')];
const areas=[...document.querySelectorAll('[data-demo-editor-panel]')];
function pick(id){
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.editorTab===id));
  for (const area of areas) area.hidden=area.dataset.demoEditorPanel!==id;
  areas.find(a=>!a.hidden)?.querySelector('[data-askfirst-demo-editor]')?.focus();
}
for(const tab of tabs) tab.addEventListener('click',()=>pick(tab.dataset.editorTab));
for(const preset of document.querySelectorAll('[data-example]')) preset.addEventListener('click',()=>{
  const editor=areas.find(a=>!a.hidden).querySelector('[data-askfirst-demo-editor]');
  if(editor instanceof HTMLTextAreaElement) editor.value=preset.dataset.example;
  else editor.textContent=preset.dataset.example;
  editor.focus();editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText'}));
});
for(const b of document.querySelectorAll('[data-demo-manual]')) b.addEventListener('click',()=>{
  const editor=b.closest('[data-demo-editor-panel]').querySelector('[data-askfirst-demo-editor]');
  editor instanceof HTMLTextAreaElement ? (editor.value='') : (editor.textContent='');
  editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
  document.querySelector('#manual-status').textContent='已手动清空本地输入，未发送任何请求。';
  editor.focus();
});

// Model two difficult classes of host composer behavior without pretending to use React/PM.
// The own textarea setter writes the value tracker; extension must use the prototype setter.
const plain=document.querySelector('#plain');
const nativeValue=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value');
let tracker='';
Object.defineProperty(plain,'value',{configurable:true,get(){return nativeValue.get.call(this);},set(v){nativeValue.set.call(this,v);tracker=String(v);}});
plain.addEventListener('input',()=>{tracker=plain.value;plain.dataset.controlledValue=tracker?'has-content':'empty';});
for(const el of [plain,document.querySelector('#rich')]){
  el.addEventListener('beforeinput',e=>{
    if(document.querySelector('#veto').checked && e.inputType==='insertReplacementText') e.preventDefault();
  });
}
