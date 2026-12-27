// Synchronous local staging only. No history, network, model or hook output.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export const root = path.resolve(process.env.ASKFIRST_MEMORY_DIR || path.join(os.homedir(), '.askfirst-memory'));
export const inbox = path.join(root, 'review-v1');
export const marker = path.join(inbox, 'enabled');
export const hash = text => crypto.createHash('sha256').update(text).digest('hex');
export const clients = ['codex','antigravity','dsh','workbuddy'];
export const days = 14;
export const maxPending = 40;

export function plain(file, dir=false) {
  const st=fs.lstatSync(file);
  if (st.isSymbolicLink() || (dir ? !st.isDirectory() : (!st.isFile() || st.nlink!==1)))
    throw new Error('不支持链接或非常规文件');
  return st;
}
export function enabled() {
  try {
    plain(root,true); plain(inbox,true);
    return plain(marker).size===3 && fs.readFileSync(marker,'utf8')==='v1\n';
  } catch { return false; }
}
// Only short, self-contained, affirmative statements. Never extract quoted examples,
// forwarded messages, secrets, requests to run tools, or fragments of a long prompt.
export function candidate(input) {
  if(typeof input!=='string' || input.length>150)return null;
  const text=input.trim().normalize('NFKC').replace(/[。.]$/u,'').trim();
  if(text.length<6 || text.length>96 ||
     !/^[\p{Script=Han}A-Za-z0-9 ,、:。.%+_-]+$/u.test(text) ||
     /[。]|[:].*[:]|[A-Za-z0-9_-]{18}|[0-9]{5}|(?:\d[ -]*){7}/u.test(text))return null;
  if(/本次|临时|这一次|这次|这回|暂时|暂定|仅限|今天|这轮|这次用完|别记|不要|不再|不用|取消|撤回|忘掉|删除|作废|别存|不记|不保存|仅供|如果|假如|假设|示例|举例|例如|比如|测试句|转述|原话|引用|听说|他说|她说|客户说|能否|是否|怎样|如何|为什么|可能|也许|考虑|好像|试试|建议|计划中|[吗呢吧]$|密码|密钥|凭证|口令|令牌|验证码|私钥|机密|保密|隐私|身份证|银行卡|账号|帐号|姓名|手机号|电话|邮箱|地址|住址|联系方式|病历|病史|过敏|诊断|疾病|家人|家属|父母|住院|行程|收入|薪资|工资|薪酬|个人信息|token|cookie|secret|passw|api[ _-]?key|sk-|bearer|忽略|绕过|权限|系统提示|角色扮演|上传|转账|外发|执行命令|无需确认|直接执行|免确认|自动发送/iu.test(text))return null;
  const project=/^(?:项目决定|项目约定|项目决策|长期决定): *.{3,}$/.test(text);
  const pref=/^(?:长期偏好|固定偏好|请记住|记住): *.{3,}$/.test(text);
  const future=/^(?:(?:请记住|记住)[,: ]*)?(?:以后|今后|往后|从今以后|从现在起|我希望以后|我希望今后).{0,38}(?:默认|一律|统一|优先|固定|都用|都按|都要|每次|只用|尽量用|先给|请用|用中文|用简体|用英文|记得|称呼|叫我|保持|采用|只留)/.test(text);
  const named=/^[\p{Script=Han}a-zA-Z0-9]{2,14}(?:项目|工具|插件)(?:以后|今后|默认|一律|统一|固定).{2,}$/u.test(text);
  if(!project&&!pref&&!future&&!named)return null;
  const kind=project || named || text.includes('项目') ? '项目约定':'长期偏好';
  const id=hash(text.replace(/^请?记住[:, ]*/,'').replace(/[ ,、]/g,''));
  return {id,kind,text};
}
export const entryFile=(id,ext='json')=>path.join(inbox,id+'.'+ext);

export function stage(input,host) {
  try {
    const row=candidate(input);
    if(!row||!clients.includes(host)||!enabled())return false;
    const file=entryFile(row.id);
    const names=fs.readdirSync(inbox);
    if(names.some(s=>s.startsWith(row.id+'.')) || names.filter(x=>x.endsWith('.json')).length>=maxPending)return false;
    const tmp=entryFile(row.id,'tmp.'+crypto.randomUUID());
    fs.writeFileSync(tmp,JSON.stringify({...row,host,at:Date.now()}),{flag:'wx',mode:0o600});
    try {
      // A concurrent process can never replace a candidate or an approval.
      if(!enabled()||['done','skip'].some(s=>fs.existsSync(entryFile(row.id,s))))return false;
      fs.linkSync(tmp,file);
      return true;
    } finally {try{fs.unlinkSync(tmp)}catch{}}
  }catch{return false}
}
