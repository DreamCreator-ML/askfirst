import {matchSite,findEditor,isEligibleEditor,readEditor,writeEditor,findSendButton,isSendButton} from './adapters/index.mjs';
import {PATCHES,detectPatch,hasPatchLead,createDraft,observeDraft,rememberPatch,undoRemember,buildPatch,removeApplied,uiDecision} from './state.mjs';

import {createMultiTurnGuard} from './multi_turn_guard.mjs';
import {createComposerTiming, exceedsDraftCap} from './composer_timing.mjs';

const PANEL_CSS = `
:host{all:initial;position:fixed!important;z-index:2147483647!important;display:block!important;font:13px/1.45 system-ui,"Microsoft YaHei",sans-serif!important;color:#172734!important;color-scheme:light!important}
*,*::before,*::after{box-sizing:border-box}
.panel{padding:7px 9px;border:1px solid #bfcfc9;border-radius:15px;background:#f5fbf8;box-shadow:0 3px 12px #142c2421;max-width:100%;max-height:45vh;overflow:auto}
.row,.choices{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
.panel[data-mode="warn"]{background:#fff9eb;border-color:#dccaa0}
.panel[data-mode="ok"]{width:fit-content;padding:4px 9px;font-size:12px;background:#f7f9f8;border-color:#d8e2df;color:#526660;box-shadow:0 1px 6px #142c2412}
.panel[data-mode="ok"] button{padding:1px 6px;font-size:12px;color:#3d6b5e;border-color:#cfdcd7;background:transparent}
.ok-text{color:#526660}
strong{font-size:inherit;color:#13503c}.why{color:#394c47;overflow-wrap:anywhere}
.warn-title{color:#855212}
button{appearance:none;border:1px solid #adbfba;background:white;color:#275549;padding:3px 7px;border-radius:8px;font:inherit;cursor:pointer;white-space:nowrap}
button[data-primary]{background:#225a49;color:white;border-color:#225a49}button:focus-visible{outline:2px solid #0b6aa9;outline-offset:1px}
button:disabled{opacity:.6;cursor:default}.choices{padding-top:6px}
.manual{display:block;width:100%;height:72px;resize:vertical;margin-top:6px;border:1px solid #adbfba;background:white;padding:5px;border-radius:6px;font:inherit}
.chip-box{margin-top:6px;padding-top:6px;border-top:1px dashed #c8d9d4}
.chip-row{display:flex;align-items:center;gap:4px;flex-wrap:wrap;margin-top:4px}
.chip-lbl{font-size:11.5px;color:#4a6661;margin-right:2px}
button.chip{padding:2px 7px;font-size:11.5px;border-radius:999px;background:#fff;border-color:#c2d4ce;color:#2c564a}
button.chip[aria-pressed="true"]{background:#0f766e;color:#fff;border-color:#0f766e}
`;
const QUICK_CHIP_SCENARIOS = [
  {
    "id": "laptop",
    "keywords": [
      "笔记本选购",
      "买轻薄本",
      "游戏本怎么选"
    ],
    "groups": [
      {
        "label": "主要用途",
        "options": [
          "通勤办公",
          "游戏娱乐",
          "剪辑修图",
          "编程学习"
        ]
      },
      {
        "label": "预算",
        "options": [
          "不到四千",
          "四千至不足六千",
          "六千至不足八千",
          "八千及以上"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "vacuum",
    "keywords": [
      "扫地机器人怎么选",
      "选扫拖一体机",
      "买扫地机"
    ],
    "groups": [
      {
        "label": "清洁难点",
        "options": [
          "宠物掉毛",
          "门槛较高",
          "地毯较多",
          "厨房油渍"
        ]
      },
      {
        "label": "预算",
        "options": [
          "不到两千",
          "两千至不足三千",
          "三千至不足五千",
          "五千及以上"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "trip",
    "keywords": [
      "周末去哪露营",
      "周边自驾路线",
      "两天一夜行程"
    ],
    "groups": [
      {
        "label": "出行搭档",
        "options": [
          "独自出行",
          "两人同行",
          "带娃出行",
          "陪长辈走走"
        ]
      },
      {
        "label": "交通方式",
        "options": [
          "只坐公共交通",
          "可以自驾",
          "优先高铁",
          "就近骑行"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "meal",
    "keywords": [
      "上班带饭怎么搭",
      "高蛋白便当",
      "一周简易晚饭"
    ],
    "groups": [
      {
        "label": "做饭条件",
        "options": [
          "只能微波",
          "单锅就够",
          "有烤箱",
          "可以提前备菜"
        ]
      },
      {
        "label": "主要目标",
        "options": [
          "增加蛋白",
          "多吃蔬菜",
          "控制开销",
          "缩短备餐"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "leave",
    "keywords": [
      "跟老师请假",
      "请假微信怎么写",
      "向主管请半天假"
    ],
    "groups": [
      {
        "label": "发给谁",
        "options": [
          "直属主管",
          "任课老师",
          "项目组长",
          "排班同事"
        ]
      },
      {
        "label": "是否说明",
        "options": [
          "不说具体原因",
          "只说有私事",
          "提家里有事",
          "需说明去向"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "apology",
    "keywords": [
      "迟到怎么道歉",
      "忘记约会怎么说",
      "爽约道歉消息"
    ],
    "groups": [
      {
        "label": "关系",
        "options": [
          "熟悉朋友",
          "伴侣",
          "普通同学",
          "约见对象"
        ]
      },
      {
        "label": "补救方式",
        "options": [
          "改约时间",
          "先补做手头事",
          "问对方怎么补",
          "先听对方想法"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "nudge",
    "keywords": [
      "提醒朋友还书",
      "礼貌催回复",
      "提醒室友交水费"
    ],
    "groups": [
      {
        "label": "关系",
        "options": [
          "熟悉朋友",
          "合住室友",
          "社团伙伴",
          "邻居"
        ]
      },
      {
        "label": "时间要求",
        "options": [
          "今天回复",
          "明天之前",
          "这周内即可",
          "不设期限"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "screen",
    "keywords": [
      "外接屏怎么选",
      "买高刷显示器",
      "选护眼办公屏"
    ],
    "groups": [
      {
        "label": "主要用途",
        "options": [
          "文字办公",
          "竞技游戏",
          "修图剪片",
          "日常影音"
        ]
      },
      {
        "label": "桌面条件",
        "options": [
          "桌面比较浅",
          "可装支臂",
          "双屏并排",
          "桌面空间充足"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "weekly",
    "keywords": [
      "周报怎么写",
      "整理本周进展",
      "发团队周报"
    ],
    "groups": [
      {
        "label": "读者",
        "options": [
          "直属主管",
          "项目组成员",
          "跨部门伙伴",
          "管理层"
        ]
      },
      {
        "label": "突出内容",
        "options": [
          "已交成果",
          "进度与风险",
          "下周安排",
          "需协调事项"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "slides",
    "keywords": [
      "帮我列汇报提纲",
      "PPT提纲怎么写",
      "汇报页怎么排",
      "制作项目演示稿"
    ],
    "groups": [
      {
        "label": "场合",
        "options": [
          "项目复盘",
          "方案评审",
          "新人培训",
          "客户演示"
        ]
      },
      {
        "label": "汇报时长",
        "options": [
          "三分钟内",
          "五分钟左右",
          "十分钟左右",
          "十五分钟以上"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "meeting",
    "keywords": [
      "整理会议纪要",
      "把会议记录变待办",
      "复盘会议决定"
    ],
    "groups": [
      {
        "label": "阅读对象",
        "options": [
          "参会成员",
          "未参会同事",
          "项目负责人",
          "外部合作方"
        ]
      },
      {
        "label": "输出重点",
        "options": [
          "已定结论",
          "分工与期限",
          "未决事项",
          "待确认口径"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "review",
    "keywords": [
      "帮我挑方案毛病",
      "检查立项方案",
      "对比两套方案"
    ],
    "groups": [
      {
        "label": "先看什么",
        "options": [
          "执行成本",
          "交付风险",
          "人员投入",
          "结果可验证"
        ]
      },
      {
        "label": "约束条件",
        "options": [
          "期限不变",
          "预算固定",
          "不能扩员",
          "允许小范围试"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "handoff",
    "keywords": [
      "写工作交接清单",
      "离岗前任务交接",
      "交接未完事项"
    ],
    "groups": [
      {
        "label": "交给谁",
        "options": [
          "同组同事",
          "新入职同事",
          "临时代班人",
          "项目负责人"
        ]
      },
      {
        "label": "优先交接",
        "options": [
          "未完事项",
          "例行检查",
          "故障联系人",
          "资料存放位置"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "feedback",
    "keywords": [
      "给同事写反馈",
      "怎么指出交付问题",
      "评审反馈怎么说"
    ],
    "groups": [
      {
        "label": "反馈对象",
        "options": [
          "同组同事",
          "直属主管",
          "新人伙伴",
          "跨部门同事"
        ]
      },
      {
        "label": "沟通重点",
        "options": [
          "指出具体问题",
          "约定改进时间",
          "先了解原因",
          "给出修改建议"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "client",
    "keywords": [
      "给客户解释延期",
      "回复客户修改意见",
      "发交付进度说明"
    ],
    "groups": [
      {
        "label": "当前情况",
        "options": [
          "时间需重排",
          "需求待确认",
          "阶段成果已交",
          "尚在核查问题"
        ]
      },
      {
        "label": "确认程度",
        "options": [
          "可以确认时间",
          "只能给时间窗",
          "先约下次更新",
          "先问对方优先级"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "copy",
    "keywords": [
      "只改汇报第二段",
      "保留原文只改结尾",
      "试写一版开头"
    ],
    "groups": [
      {
        "label": "改动性质",
        "options": [
          "试写备选",
          "直接定稿",
          "只提意见",
          "仅校正错字"
        ]
      },
      {
        "label": "重点保留",
        "options": [
          "原数字不变",
          "语气不变",
          "段落顺序不变",
          "术语不变"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "build",
    "keywords": [
      "构建产物路径",
      "本地打包失败",
      "构建工具选型"
    ],
    "groups": [
      {
        "label": "应用环境",
        "options": [
          "本地开发",
          "自动构建",
          "多系统打包",
          "隔离环境"
        ]
      },
      {
        "label": "改动边界",
        "options": [
          "不增新依赖",
          "只改构建配置",
          "兼容旧产物",
          "先验证单平台"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "extension",
    "keywords": [
      "做浏览器小插件",
      "写编辑器扩展",
      "插件交互设计"
    ],
    "groups": [
      {
        "label": "触发方式",
        "options": [
          "手动点按钮",
          "选中文字后触发",
          "使用快捷键",
          "菜单手动打开"
        ]
      },
      {
        "label": "数据约束",
        "options": [
          "只在本地处理",
          "不保存输入",
          "仅保存偏好",
          "允许手动导出"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "legacy",
    "keywords": [
      "接手旧项目",
      "旧代码局部修改",
      "历史逻辑保留"
    ],
    "groups": [
      {
        "label": "修改范围",
        "options": [
          "只改当前函数",
          "只改指定文件",
          "只补回归测试",
          "先说明不动手"
        ]
      },
      {
        "label": "兼容要求",
        "options": [
          "不改输入输出",
          "保留历史格式",
          "保留默认行为",
          "兼容老数据"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "err",
    "keywords": [
      "运行时报错定位",
      "启动时空白",
      "编译错误怎么看"
    ],
    "groups": [
      {
        "label": "复现情况",
        "options": [
          "每次都出现",
          "只有首次启动",
          "特定输入触发",
          "偶尔才出现"
        ]
      },
      {
        "label": "现有线索",
        "options": [
          "有报错全文",
          "有最小示例",
          "有最近改动",
          "只有现象描述"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "db",
    "keywords": [
      "该选什么数据库",
      "用表格还是数据库",
      "数据存在本地还是网上",
      "给工具选存数据的方式"
    ],
    "groups": [
      {
        "label": "谁来用",
        "options": [
          "自己单机用",
          "几个人轮流用",
          "多人同时用",
          "不同设备共用"
        ]
      },
      {
        "label": "存什么",
        "options": [
          "少量清单",
          "经常更新的表",
          "很多图片文件",
          "持续新增记录"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "arch",
    "keywords": [
      "桌面和网页怎么选",
      "应用分层评审",
      "单应用要不要拆分"
    ],
    "groups": [
      {
        "label": "首要目标",
        "options": [
          "便于单人维护",
          "降低安装门槛",
          "提高数据一致",
          "便于离线使用"
        ]
      },
      {
        "label": "当前阶段",
        "options": [
          "概念验证",
          "内部试用",
          "已交付维护",
          "准备迁移"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "readme",
    "keywords": [
      "仓库说明怎么写",
      "补项目运行步骤",
      "整理安装说明"
    ],
    "groups": [
      {
        "label": "目标读者",
        "options": [
          "首次使用者",
          "维护人员",
          "内部评审者",
          "二次开发者"
        ]
      },
      {
        "label": "重点内容",
        "options": [
          "安装与启动",
          "输入输出示例",
          "常见配置问题",
          "功能边界"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "tests",
    "keywords": [
      "怎么补回归测试",
      "给模块写测试用例",
      "验证改动没影响"
    ],
    "groups": [
      {
        "label": "关注点",
        "options": [
          "空输入和缺失值",
          "边界数值",
          "多步状态变化",
          "历史格式兼容"
        ]
      },
      {
        "label": "测试依据",
        "options": [
          "已有复现样例",
          "已有需求文档",
          "有旧输出对照",
          "只有函数签名"
        ]
      }
    ],
    "join_template": "补充背景：{values}。"
  },
  {
    "id": "generic",
    "keywords": [],
    "groups": [
      {
        "label": "目标",
        "options": [
          "先给思路",
          "直接出草稿",
          "帮我挑重点"
        ]
      },
      {
        "label": "篇幅",
        "options": [
          "简短几句",
          "分点讲清楚"
        ]
      }
    ],
    "join_template": "（补充：{values}）"
  }
];
function matchQuickChips(text){
  const s=String(text||'').toLowerCase();
  for(const sc of QUICK_CHIP_SCENARIOS){
    if(sc.keywords.length && sc.keywords.some(k=>k && s.includes(String(k).toLowerCase()))) return sc;
  }
  return QUICK_CHIP_SCENARIOS[QUICK_CHIP_SCENARIOS.length-1];
}
const warnReasons = Object.freeze({
  realtime:'实时价格、票务和营业时间可能变化，建议核实官方渠道。',
  medical:'诊断和用药建议不能代替医生或药师核实。',
  legal:'法律结论可能依事实和地区而变，建议核对原文或问专业人士。',
  exact_math:'涉及精确算账，建议用计算器或逐步验算。',
  homework:'作业判对错请对照题目、步骤和参考答案。'
});
export function warningText(result){
  const id=result?.rule_id||'';
  if (/real|live|time/i.test(id)) return warnReasons.realtime;
  if (/med|health/i.test(id)) return warnReasons.medical;
  if (/legal|law/i.test(id)) return warnReasons.legal;
  if (/calc|math|arith|money/i.test(id)) return warnReasons.exact_math;
  if (/homework|grade/i.test(id)) return warnReasons.homework;
  return '这可能需要核对实时资料、专业意见或准确数字；请用可靠来源复核。';
}

export function installAskFirst({demo=false,demoTabId=null,guardOptions,timingOptions}={}){
  if(window.top!==window) return;
  let site=matchSite(location.href,{allowDemo:demo});
  if(!site) return;
  let currentURL=location.href, conversationId=null, editor=null, composing=false, busy=false;
  const turnGuard=createMultiTurnGuard(guardOptions);
  let lastObserved='', lastVerifiedPrefix=null;
  const contextId = () => editor?.closest?.('[data-conversation-id],[data-chat-id]')?.getAttribute('data-conversation-id') ??
    editor?.closest?.('[data-conversation-id],[data-chat-id]')?.getAttribute('data-chat-id') ?? null;
  function trackTurn(text, {inputType, explicitInput=false}={}){
    if(lastObserved.trim() && !text.trim()){
      turnGuard.boundary({appliedPrefixVerified: Boolean(lastVerifiedPrefix)&&detectPatch(lastObserved)===lastVerifiedPrefix,
        userDeleted:explicitInput && !/^insert(?:LineBreak|Paragraph)$/.test(inputType??'')});
      lastVerifiedPrefix=null;
    } else if (text.trim() && !lastObserved.trim()) {
      turnGuard.noteNextDraft();
    } else if (text.trim() && (lastVerifiedPrefix || draft.applied?.mode==='written') &&
      detectPatch(text)!==(lastVerifiedPrefix || draft.applied?.label)){
      turnGuard.revoke();lastVerifiedPrefix=null;
      // The host may clear and refill without notifying us. Loss of our prior
      // prefix ends its UI ownership, but is not evidence of a sent message.
      const stamp=draft.applied?.stamp;
      retire(stamp);undoRemember(draft,stamp);
      draft.applied=null;
      draft.dismissed.delete('patch');
    }
    lastObserved=text;
  }
  const guarded=(value,result)=>{
    if(exceedsDraftCap(value)&&result?.label!=='B')return {result:null,suppressed:false};
    return turnGuard.decide(result,value);
  };
  let enabled=true, autoAttach=true, bypassingSend=false, job=0, scanTimer=null, shownKey=null, routeValue=null, selection=null, expanded=false;
  let drafts=new WeakMap(), draft=createDraft(), routedText=null, note=null, failedAt=null;
  const retired=new WeakSet();
  function retire(stamp){if(stamp){retired.add(stamp);}}
  function clearRetired(s){if(s.lastApplied&&retired.has(s.lastApplied))undoRemember(s,s.lastApplied);}
  let manualPick=false;
  let pickedChips=new Set();
  let host=null, shadow=null, positionFrame=null;
  const api=chrome.runtime;
  function message(kind,fields) {return api.sendMessage({kind,...fields});}
  function detach(){host?.remove(); shownKey=null;}
  function clearUI(){
    routeValue=null;selection=null;expanded=false;manualPick=false;pickedChips.clear();note=null;detach();
  }
  function resetPrompt(){routedText=null;failedAt=null;++job;clearUI();}
  function newURL(){
    const href=location.href;
    if(href===currentURL){
      const id=contextId();
      if(id===conversationId)return false;
      conversationId=id;turnGuard.syncContext({url:href,conversationId:id});
      lastObserved='';lastVerifiedPrefix=null;
      drafts=new WeakMap();draft=createDraft();if(editor)drafts.set(editor,draft);timing.clearComposition();resetPrompt();
      return true;
    }
    currentURL=href;
    site=matchSite(href,{allowDemo:demo}); conversationId=null;
    turnGuard.syncContext({url:href});lastObserved='';lastVerifiedPrefix=null;
    drafts=new WeakMap();draft=createDraft();editor=null;timing.clearComposition();resetPrompt();return true;
  }
  function position(){
    if(!host?.isConnected || !editor?.isConnected || !site) return;
    if(!isEligibleEditor(editor)){detach();return;}
    const r=editor.getBoundingClientRect();
    if(r.bottom<=0 || r.top>=window.innerHeight || r.right<=0 || r.left>=window.innerWidth){
      host.style.setProperty('visibility','hidden','important');return;
    }
    const margin=8;
    const max=Math.max(0,window.innerWidth-margin*2);
    const width=Math.min(Math.max(r.width,Math.min(300,max)),max,750);
    const left=Math.max(margin,Math.min(r.left,window.innerWidth-width-margin));
    host.style.setProperty('visibility','visible','important');
    host.style.setProperty('width',width+'px','important');
    host.style.setProperty('left',left+'px','important');
    const h=host.getBoundingClientRect().height;
    const above=r.top-h-6, below=r.bottom+6, bottom=Math.max(margin,window.innerHeight-margin-h);
    const top=above>=margin ? above : below<=bottom ? below : margin;
    host.style.setProperty('top',Math.min(top,bottom)+'px','important');
  }
  function queuePosition(){
    if(positionFrame!==null || !host?.isConnected)return;
    positionFrame=window.requestAnimationFrame(()=>{positionFrame=null;position();});
  }
  const make=(tag,txt)=>{
    const el=document.createElement(tag);
    if(txt!==undefined) el.textContent=txt;
    return el;
  };
  function ensureHost(){
    if(!host){
      host=make('div');host.setAttribute('data-askfirst-ui','');
      shadow=host.attachShadow({mode:'open'});
      const sheet=new CSSStyleSheet();sheet.replaceSync(PANEL_CSS);shadow.adoptedStyleSheets=[sheet];
    }
    if(!host.isConnected) document.body.append(host);
  }
  function button(txt,cb,primary=false,waiting=false){
    const b=make('button',txt);b.type='button';b.disabled=busy||waiting;
    if(primary)b.dataset.primary='';
    b.addEventListener('pointerdown',e=>e.stopPropagation());
    b.addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      // The document may redraw/rebind between pointerdown and click.
      if(e.isTrusted&&!busy&&!b.disabled&&host?.isConnected&&shadow?.contains(b))cb();
    });
    return b;
  }
  const reason=(cls,s)=>{const el=make('span',s);el.className=cls;return el;};
  function show(){
    if(!enabled||!isEligibleEditor(editor)||composing){detach();return;}
    clearRetired(draft);
    const value=readEditor(editor);
    const guardOut=routedText===value?guarded(value,routeValue):{result:null,suppressed:false};
    const result=guardOut.result, suppressed=Boolean(guardOut.suppressed);
    const hasValidSelection=Boolean(selection&&Object.hasOwn(PATCHES,selection));
    const mode=result?.label==='B'&&!draft.dismissed.has('B')?'warn':
      note?.value===value?'note':!hasPatchLead(value)&&exceedsDraftCap(value)?'long':
      hasValidSelection&&!hasPatchLead(value)&&!draft.dismissed.has('patch')&&value.trim()?'suggest':
      manualPick&&!hasPatchLead(value)&&value.trim()?'manual':
      suppressed&&!hasPatchLead(value)&&!draft.dismissed.has('patch')?'ok':uiDecision(draft,result,value);
    if(!mode){detach();return;}
    const active=selection || (Object.hasOwn(PATCHES,result?.label)?result.label:null);
    const key=JSON.stringify([mode,active,expanded,busy,job,autoAttach,suppressed,result?.label,failedAt===value,note?.status,draft.applied?.mode,[...pickedChips].sort()]);
    ensureHost();
    host.setAttribute('aria-busy',String(busy));
    if(key===shownKey){position();return;}
    shownKey=key;
    const panel=make('div');panel.className='panel';panel.dataset.mode=mode;
    const row=make('div');row.className='row';panel.append(row);
    if(mode==='warn'){
      const title=make('strong','注意核实');title.className='warn-title';
      row.append(title,reason('why',warningText(result)),
        button('关闭',()=>{draft.dismissed.add('B');show();}));
    } else if(mode==='ok'){
      row.append(reason('ok-text',suppressed?'问准 · 延续上轮，直接发就行':'问准 · 表达清晰，直接发就行'),
        button('手动选',()=>{manualPick=true;selection=null;expanded=false;show();}));
    } else if(mode==='long'){
      row.append(make('strong','长草稿未改动'),reason('why',value.length>24000
        ? '超出本机判定长度，未检查风险。'
        : '超过 600 个字符，不自动附加说明。未提示不代表已核实风险。'));
    } else if(mode==='applied'){
      row.append(make('strong',PATCHES[draft.applied.label].name));
      if(draft.applied.mode==='written'){
        row.append(reason('why','已附带优化，尚未发送。'),button('撤销还原',()=>act('undo'),true));
      } else {
        row.append(reason('why','已复制到剪贴板，先选中原文，再按 Ctrl+V 粘贴；输入框未改。'),
          button('关闭',()=>{draft.applied=null;show();}));
      }
    } else if(mode==='note'){
      row.append(reason('why',note.status==='blocked'?'输入框未接受写入，也未复制成功。可以手动复制下方文字。':note.status==='copied'?'原文已复制，输入框没能写回；先选中当前内容，再按 Ctrl+V 粘贴。':'输入框或草稿已变化，没有重试。'),
        button('关闭',()=>{note=null;show();}));
      if(note.manual!==null){
        const manual=make('textarea');manual.className='manual';manual.setAttribute('aria-label','手动复制文本');
        manual.readOnly=true;manual.value=note.manual;panel.append(manual);
      }
    } else if(mode==='manual'&&!selection){
      row.append(make('strong','手动选一种优化'),button('关闭',()=>{manualPick=false;show();}));
      if(result?.label==='B')row.append(reason('why',warningText(result)));
      else if(!result)row.append(reason('why',failedAt===value?'暂未识别完成，请自行核对风险。':'识别中…'));
      const choices=make('div');choices.className='choices';
      for(const [id,p] of Object.entries(PATCHES))choices.append(button(p.name,()=>{selection=id;manualPick=false;expanded=false;show();}));
      panel.append(choices);
    } else {
      if(autoAttach){
        row.append(make('strong','发送时自动附加：'+PATCHES[active].name),reason('why',PATCHES[active].reason),
          button('换一种',()=>{expanded=!expanded;show();}),
          button('这次不加',()=>{selection=null;draft.dismissed.add('patch');expanded=false;manualPick=false;show();}));
      } else {
        row.append(make('strong',PATCHES[active].name),reason('why',PATCHES[active].reason),
          button('加上',()=>act('apply'),true,exceedsDraftCap(value)||!result&&failedAt!==value),
          button('换一种',()=>{expanded=!expanded;show();}),
          button('这次不加',()=>{selection=null;draft.dismissed.add('patch');expanded=false;manualPick=false;show();}));
      }
      if(mode==='manual'&&result?.label==='B')row.append(reason('why',warningText(result)));
      if(mode==='manual'&&failedAt===value)row.append(reason('why','暂未识别完成，请自行核对风险。'));
      if(expanded){
        const choices=make('div');choices.className='choices';
        for(const [id,p] of Object.entries(PATCHES)){
          const b=button(p.name,()=>{selection=id;expanded=false;show();});
          b.setAttribute('aria-pressed',String(id===active));choices.append(b);
        }
        panel.append(choices);
      }
      if(active==='P1'&&!hasPatchLead(value)&&value.trim()&&!exceedsDraftCap(value)){
        const sc=matchQuickChips(value);
        const box=make('div');box.className='chip-box';
        const tip=make('span','点两下补齐背景（可选）：');tip.className='chip-lbl';
        box.append(tip);
        for(const g of sc.groups){
          const grow=make('div');grow.className='chip-row';
          grow.append(reason('chip-lbl',g.label+'：'));
          for(const opt of g.options){
            const chipKey=g.label+':'+opt;
            const cb=button(opt,()=>{
              if(pickedChips.has(chipKey))pickedChips.delete(chipKey);
              else{
                for(const prev of [...pickedChips])if(prev.startsWith(g.label+':'))pickedChips.delete(prev);
                pickedChips.add(chipKey);
              }
              show();
            });
            cb.className='chip';
            cb.setAttribute('aria-pressed',String(pickedChips.has(chipKey)));
            grow.append(cb);
          }
          box.append(grow);
        }
        if(pickedChips.size>0){
          const actRow=make('div');actRow.className='chip-row';
          actRow.append(button('拼入提问',()=>void appendChips(),true));
          actRow.append(button('重选',()=>{pickedChips.clear();show();}));
          box.append(actRow);
        }
        panel.append(box);
      }

    }
    shadow.replaceChildren(panel);position();
  }
  async function appendChips(){
    if(busy||composing||!enabled||!isEligibleEditor(editor)||pickedChips.size===0)return;
    const el=editor, s=draft, before=readEditor(el);
    if(!before.trim())return;
    const parts=[...pickedChips].map(x=>x.replace(':','')).join('，');
    const tpl=matchQuickChips(before).join_template||'（补充：{values}）';
    const suffix=tpl.replace('{values}',parts);
    const nextText=`${before.trim()} ${suffix}`;
    const here=location.href, session=drafts, chat=contextId();
    const alive=()=>el.isConnected&&here===location.href&&chat===contextId()&&drafts===session&&session.get(el)===s;
    const active=()=>alive()&&editor===el&&draft===s;
    busy=true;show();
    try{
      await writeEditor(el,nextText,{expected:before,allowClipboard:false,stillCurrent:alive,
        canWrite:()=>active()&&enabled&&!composing&&isEligibleEditor(el)});
    }catch{}
    busy=false;
    pickedChips.clear();
    routedText=null;++job;routeValue=null;
    show();schedule();
  }
  async function act(verb){
    if(busy||composing||!enabled||!isEligibleEditor(editor)) return;
    const el=editor, s=draft, before=readEditor(el);
    const result=routedText===before?guarded(before,routeValue).result:null;
    const key=manualPick && selection && (result||failedAt===before) && !hasPatchLead(before)?'suggest':uiDecision(s,result,before);
    if ((verb==='apply'&&exceedsDraftCap(before)) || result?.label==='B')return;
    if((verb==='apply' && key!=='suggest') || (verb==='undo' && key!=='applied')) return;
    const label=selection || result?.label;
    const replacement=verb==='undo'?removeApplied(s.applied,before):buildPatch(label,before);
    if(replacement===null)return;
    const here=location.href, session=drafts, chat=contextId();
    // The target may stop being active after mutation without losing ownership.
    // Use the originating editor/session to verify and journal; use active()
    // for any write or clipboard fallback and for all UI changes.
    const alive=()=>el.isConnected && here===location.href && chat===contextId() && drafts===session && session.get(el)===s;
    const active=()=>alive() && editor===el && draft===s;
    busy=true;show();
    let out;
    try{out=await writeEditor(el,replacement,{expected:before,stillCurrent:alive,
      canWrite:()=>active()&&enabled&&!composing&&isEligibleEditor(el),
      acceptRetained:after=>verb==='apply'&&detectPatch(after)===label});}
    catch{out={status:'stale'};}
    busy=false;
    if(!alive()){schedule();return;}
    if(verb==='undo' && out.status==='written'){
      const stamp=s.applied?.stamp;
      retire(stamp);undoRemember(s,stamp);turnGuard.revoke();lastVerifiedPrefix=null;
      s.applied=null;s.dismissed.add('patch');
    }else if(verb==='apply' && (out.status==='written'||out.status==='copied')){
      if(out.status==='written'){
        rememberPatch(s,label);
        const actual=readEditor(el);
        // A retained verified prefix counts as explicit, successful application.
        if(detectPatch(actual)===label){
          turnGuard.reset();
          if(turnGuard.adopt({label,written:true,draftText:before}))lastVerifiedPrefix=label;
          lastObserved=actual;
        }
      }
      s.applied={label,mode:out.status,original:before,stamp:out.status==='written'?s.lastApplied:null};
      s.dismissed.add('patch');
    }
    if(!active()){schedule();return;}
    const now=readEditor(el);
    if(verb==='undo'&&out.status==='copied'){
      // A clipboard copy does not remove the applied prefix or prove undo.
      note={status:'copied',value:now,manual:null};
    }
    if(out.status==='blocked')note={status:'blocked',value:now,manual:replacement};
    if(out.status==='stale')note={status:'stale',value:now,manual:null};
    selection=null;expanded=false;manualPick=false;
    if(out.status==='written'){routedText=null;++job;routeValue=null;}
    show();schedule();
  }
  function pendingAutoLabel(value){
    if(!autoAttach||!enabled||busy||composing||bypassingSend||!editor||!isEligibleEditor(editor))return null;
    if(!value.trim()||hasPatchLead(value)||exceedsDraftCap(value)||draft.dismissed.has('patch'))return null;
    const rawResult=routedText===value?routeValue:null;
    if(rawResult?.label==='B')return null;
    if(selection&&Object.hasOwn(PATCHES,selection))return selection;
    const result=routedText===value?guarded(value,routeValue).result:null;
    if(!result||result.label==='B'||result.label==='S0')return null;
    return Object.hasOwn(PATCHES,result.label)?result.label:null;
  }
  async function triggerAutoSend(kind,triggerBtn){
    const el=editor,s=draft,before=readEditor(el);
    const label=pendingAutoLabel(before);
    const replacement=label?buildPatch(label,before):null;
    if(!label||replacement===null)return;
    const here=location.href,session=drafts,chat=contextId();
    const alive=()=>el.isConnected&&here===location.href&&chat===contextId()&&drafts===session&&session.get(el)===s;
    const active=()=>alive()&&editor===el&&draft===s;
    busy=true;
    let out={status:'stale'};
    try{
      out=await writeEditor(el,replacement,{expected:before,allowClipboard:false,stillCurrent:alive,
        canWrite:()=>active()&&enabled&&!composing&&isEligibleEditor(el),
        acceptRetained:after=>detectPatch(after)===label,
        settle:()=>new Promise(r=>setTimeout(r,20))});
    }catch{out={status:'stale'};}
    busy=false;
    if(alive()&&out.status==='written'){
      rememberPatch(s,label);
      const actual=readEditor(el);
      if(detectPatch(actual)===label){
        turnGuard.reset();
        if(turnGuard.adopt({label,written:true,draftText:before}))lastVerifiedPrefix=label;
        lastObserved=actual;
      }
      s.applied={label,mode:'written',original:before,stamp:s.lastApplied};
      s.dismissed.add('patch');
      if(active()){selection=null;expanded=false;manualPick=false;routedText=null;++job;routeValue=null;detach();}
    }
    if(!active())return;
    bypassingSend=true;
    try{
      const sendBtn=(triggerBtn?.isConnected&&!triggerBtn.disabled&&triggerBtn.getAttribute?.('aria-disabled')!=='true'?triggerBtn:null)
        ??findSendButton(document,site,el);
      if(sendBtn?.click){
        sendBtn.click();
      } else {
        el.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true}));
      }
    }finally{
      setTimeout(()=>{bypassingSend=false;},120);
    }
  }
  async function refresh(){
    newURL();
    if(!site||composing||busy||!enabled){if(!busy)detach();return;}
    if(!isEligibleEditor(editor)){bind();detach();return;}
    const el=editor,s=draft, text=readEditor(el), chat=contextId();
    if(routedText!==text)s.dismissed.delete('B');
    trackTurn(text);
    observeDraft(s,text);
    if(s.applied?.mode==='copied' && text===buildPatch(s.applied.label,s.applied.original)){
      rememberPatch(s,s.applied.label);
      turnGuard.reset();
      if(turnGuard.adopt({label:s.applied.label,written:true,draftText:s.applied.original}))lastVerifiedPrefix=s.applied.label;
      s.applied={...s.applied,mode:'written',stamp:s.lastApplied};
    }
    if(note?.value!==text)note=null;
    if(!text.trim()||text.length>24000||hasPatchLead(text)||s.applied?.mode==='copied'&&s.applied.original===text){
      if(routedText!==text){routedText=text;++job;routeValue=null;}
      show();return;
    }
    if(routedText===text){show();return;}
    routedText=text;failedAt=null;const mine=++job;
    routeValue=null;if(!manualPick)selection=null;expanded=false;show();
    try{
      const r=await message('AF_ROUTE',{text});
      if(job!==mine||editor!==el||s!==draft||!isEligibleEditor(el)||readEditor(el)!==text||composing||!enabled||location.href!==currentURL||chat!==contextId())return;
      if(r?.enabled===false&&!r.error){
        enabled=false;resetPrompt();return;
      }
      routeValue=r?.result??null;
      if(!routeValue)failedAt=text;
    }catch{
      if(job===mine){routeValue=null;failedAt=text;}
    }
    if(job===mine)show();
  }
  const timing=createComposerTiming({...timingOptions,
    onRefresh:()=>void refresh(),
    onCompositionChange:active=>{
      composing=active;
      if(active){routedText=null;++job;detach();}
      else schedule();
    }
  });
  function schedule(){timing.input();}
  function bind(preferred){
    const contextChanged=newURL();
    if(contextChanged&&!timing.pending())schedule();
    const next=site?findEditor(document,site,preferred??editor):null;
    // If the host temporarily has two candidate editors (or changes attributes
    // during animation), keep the currently connected composer. An explicit
    // focused eligible candidate may still take over; a detached one never does.
    if(!next && site && isEligibleEditor(editor))return;
    if(next!==editor){
      if(editor && lastObserved.trim()){turnGuard.reset();lastObserved='';lastVerifiedPrefix=null;}
      editor=next;timing.clearComposition();
      const id=contextId();
      if(id!==conversationId){conversationId=id;turnGuard.syncContext({url:currentURL,conversationId:id});}
      draft=editor?(drafts.get(editor)??createDraft()):createDraft();
      if(editor)drafts.set(editor,draft);
      clearRetired(draft);
      resetPrompt();schedule();
    }
  }
  function scan(){
    scanTimer=null;bind();position();
  }
  function delayedScan(){
    if(!scanTimer)scanTimer=setTimeout(scan,120);
  }
  function fromEditor(e){
    const target=e.composedPath()[0];
    if(target===host || shadow?.contains(target))return false;
    if(!editor?.contains(target))bind(target?.closest?.('textarea, [contenteditable]'));
    return editor?.contains(target)??false;
  }
  document.addEventListener('focusin',e=>{if(fromEditor(e))schedule();},true);
  document.addEventListener('focusout',e=>{
    if(!composing||!fromEditor(e)||editor?.contains(e.relatedTarget))return;
    timing.clearComposition();
    schedule();
  },true);
  document.addEventListener('compositionstart',e=>{
    if(fromEditor(e)) timing.startComposition();
  },true);
  document.addEventListener('compositionend',e=>{
    if(fromEditor(e)){timing.clearComposition();schedule();}
  },true);
  document.addEventListener('input',e=>{
    if(!fromEditor(e)||busy)return;
    if(e.isComposing){timing.startComposition();return;}
    // Some host/editor transitions omit compositionend. A real non-composing
    // InputEvent is authoritative; an unknown generic event is not.
    if(e.isComposing===false)timing.clearComposition();
    if(composing){detach();return;}
    // Capture clear immediately, even if the next turn is typed within debounce.
    const text=readEditor(editor);
    if(routedText!==text)draft.dismissed.delete('B');
    trackTurn(text,{inputType:e.inputType,explicitInput:e.isTrusted===true});
    observeDraft(draft,text);
    routedText=null;++job;routeValue=null;if(!manualPick)selection=null;expanded=false;show();schedule();
  },true);
  const observer=new MutationObserver(changes=>{
    if(editor?.isConnected){
      if(changes.some(x=>x.type==='attributes'))delayedScan();
      return;
    }
    // DOM churn in a host cannot extend the input debounce. Search for a
    // composer only when none is bound or the previous node was removed.
    if(changes.some(x=>x.target!==host &&
       [...x.addedNodes,...x.removedNodes].some(n=>n!==host&&n.nodeType===1)))delayedScan();
  });
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,
    attributeFilter:['data-conversation-id','data-chat-id']});
  for(const evt of ['resize','scroll'])window.addEventListener(evt,queuePosition,{capture:true,passive:true});
  for(const evt of ['popstate','hashchange'])window.addEventListener(evt,scan);
  // SPA URL change or programmatic textarea clear need not emit input.
  setInterval(()=>{
    if(document.hidden)return;
    if(newURL()){scan();schedule();return;}
    if(!isEligibleEditor(editor)){bind();return;}
    if(host?.isConnected)queuePosition(); // Detect layout-only movement at low frequency.
    if(!timing.pending() && !busy && !composing && routedText!==readEditor(editor) && enabled) schedule();
  },650);
  document.addEventListener('click',e=>{
    if(!e.isTrusted)return;
    const target=e.composedPath()[0];
    if(target?.closest?.('[data-testid="new-chat-button"],[data-testid="create-new-chat-button"],[data-askfirst-new-conversation]')){
      turnGuard.reset();lastObserved='';lastVerifiedPrefix=null;
      drafts=new WeakMap();draft=createDraft();if(editor)drafts.set(editor,draft);
      timing.clearComposition();resetPrompt();schedule();
      return;
    }
    if(!bypassingSend&&editor){
      const sendBtn=isSendButton(target,site,editor);
      if(sendBtn&&pendingAutoLabel(readEditor(editor))){
        e.preventDefault();e.stopImmediatePropagation();
        void triggerAutoSend('click',sendBtn);
      }
    }
  },true);
  document.addEventListener('keydown',e=>{
    if(e.isTrusted&&!e.isComposing&&!composing&&!e.repeat&&!bypassingSend&&
       e.key==='Enter'&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&
       editor?.contains(e.composedPath()[0])&&isEligibleEditor(editor)){
      if(pendingAutoLabel(readEditor(editor))){
        e.preventDefault();e.stopImmediatePropagation();
        void triggerAutoSend('enter',null);
        return;
      }
    }
    if(!e.isTrusted||e.isComposing||composing||!enabled||busy||!e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
       e.code!=='KeyQ'||e.repeat||!editor?.contains(e.composedPath()[0])||!isEligibleEditor(editor))return;
    const text=readEditor(editor);
    if(!text.trim()||hasPatchLead(text)||exceedsDraftCap(text))return;
    e.preventDefault();
    manualPick=!manualPick;expanded=false;selection=null;note=null;show();
    if(manualPick&&routedText!==text)void refresh();
  },true);
  chrome.runtime.onMessage.addListener((m,sender,respond)=>{
    if(sender.id!==api.id)return false;
    if(m?.kind==='AF_SETTINGS_CHANGED' || (demo&&m?.kind==='AF_DEMO_SETTINGS_CHANGED')){
      if(!sender.tab && (!sender.url||sender.url===api.getURL('src/engine/worker.mjs')||sender.url===api.getURL(''))){
        enabled=false;resetPrompt();void settings();
      }
      return false;
    }
    if(sender.url!==api.getURL('src/popup/index.html'))return false;
    if(m?.kind==='AF_CONTENT_SITE'&&site){respond({site});return false;}
    if(demo&&Number.isInteger(demoTabId)&&m?.tabId===demoTabId){
      if(m.kind==='AF_DEMO_SITE'){respond({site:'demo'});return false;}

    }
    return false;
  });
  let settingsSequence=0;
  async function settings(){
    const seq=++settingsSequence;
    try{
      const r=await message('AF_SITE_STATUS');
      if(seq!==settingsSequence)return;
      enabled=r?.enabled===true;
      autoAttach=r?.autoAttach!==false;
    }catch{if(seq===settingsSequence)enabled=false;}
    if(seq===settingsSequence){resetPrompt();schedule();}
  }
  chrome.storage?.onChanged?.addListener((changes,area)=>{
    if(area==='local'&&changes.afSettings){
      enabled=false;resetPrompt();void settings();
    }
  });
  enabled=false;scan();void settings();
}
