// Use Node (also required by the hook) instead of PowerShell-version-specific JSON conversion.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
const [host,operation]=process.argv.slice(2);
if(!['codex','workbuddy'].includes(host)||!['install','uninstall'].includes(operation))throw Error('无效参数');
const isCodex=host==='codex';
const fileName=isCodex?'codex_user_prompt_submit.mjs':'wb_user_prompt_submit.mjs';
const dir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const entry=path.join(dir,fileName).replaceAll('\\','/');
const home=process.env.USERPROFILE||os.homedir();
const config=path.join(home,'.'+host,isCodex?'hooks.json':'settings.json');
const remove=operation==='uninstall';
const exists=fs.existsSync(config);
if(remove&&!exists)process.exit(0);
if(!fs.existsSync(path.dirname(config))||(!isCodex&&!exists))throw Error('请先安装并启动一次客户端');
if(!remove && (!fs.existsSync(entry)||/["%\x00-\x1F$!]/u.test(entry)||entry.includes(String.fromCharCode(96))))throw Error('请解压到不含命令行特殊符号的普通目录');
if(exists&&(!fs.lstatSync(config).isFile()||fs.lstatSync(config).nlink!==1))throw Error('请手动检查配置文件类型');
const before=exists?fs.readFileSync(config):Buffer.alloc(0);
const text=before.toString('utf8').replace(/^\uFEFF/,'');
if(text.includes('\uFFFD'))throw Error('配置不是有效 UTF-8');
const cfg=text.trim()?JSON.parse(text):{};
const object=o=>o && typeof o==='object'&&!Array.isArray(o);
if(!object(cfg)||('hooks' in cfg&&!object(cfg.hooks)))throw Error('未知配置格式，未改动');
cfg.hooks??={};
const list=cfg.hooks.UserPromptSubmit??[];
if(!Array.isArray(list))throw Error('未知 hooks 格式，未改动');
const ours=h=>typeof h?.command==='string' &&
  h.command.replaceAll('\\','/').trim().replace(/["']$/,'').endsWith('/'+fileName);
const next=[];
for(const group of list){
  if(!Array.isArray(group?.hooks)||!group.hooks.some(ours)){next.push(group);continue}
  const other=group.hooks.filter(h=>!ours(h));
  if(other.length)next.push({...group,hooks:other});
}
if(!remove)next.push({...(isCodex?{matcher:'.*'}:{}),hooks:[{type:'command',command:'node "'+entry+'"',timeout:5}]});
if(JSON.stringify(next)===JSON.stringify(list)){console.log('已是目标配置');process.exit(0)}
cfg.hooks.UserPromptSubmit=next;
const salt=crypto.randomUUID();
const temp=config+'.tmp-'+salt;
const backup=config+'.askfirst-'+salt+'.bak';
if(exists)fs.copyFileSync(config,backup,fs.constants.COPYFILE_EXCL);
fs.writeFileSync(temp,JSON.stringify(cfg,null,2)+'\n',{flag:'wx',mode:0o600});
if(exists?!fs.readFileSync(config).equals(before):fs.existsSync(config))throw Error('配置刚发生变化，已停止');
fs.renameSync(temp,config);
console.log(remove?'已移除问准入口。':'问准已安装，请重启客户端并检查插件状态。');
if(exists)console.log('配置备份：'+backup);
