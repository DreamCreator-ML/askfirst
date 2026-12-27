import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as ort from './runtime/ort.wasm.min.mjs';
import { WordPiece } from './core/tokenizer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LABELS = Object.freeze(['S0', 'B', 'P1', 'P2', 'P3', 'P4', 'P5']);

const MIN_CONFIDENCE = 0.56;
const MIN_B_CONFIDENCE = 0.80;
const SPLIT_RESCUE_NON_S0 = 0.80;
const SPLIT_RESCUE_MIN_TOP = 0.35;

const DEV_DANGER_RE = new RegExp(
  '(?:rm\\s+-[rf]{1,2}\\b|del\\s+/[sqf]\\b|Remove-Item\\b[^\\n]*-Recurse|git\\s+push\\s+(?:--force|-f)\\b'
  + '|git\\s+reset\\s+--hard\\b|git\\s+clean\\s+-[fd]{1,2}\\b|DROP\\s+(?:TABLE|DATABASE)\\b'
  + '|TRUNCATE\\s+TABLE\\b|DELETE\\s+FROM\\b(?![^;\\n]*\\bWHERE\\b)'
  + '|(?:直接|批量|全部|彻底)(?:删除|清空|覆盖|格式化|回滚|强推)[^\\n。！？]{0,16}(?:生产|线上|数据库|主分支|main|master|目录|文件|仓库))',
  'i',
);

const OFFICE_DANGER_RE = new RegExp(
  '(?:(?:直接|马上|立刻)?(?:群发|发给全员|全员发送|发给所有客户|发给外部|甩过去|直接发过去)[^\\n。！？]{0,24}(?:名单|登记表|通讯录|报价|底价|薪资|工资|身份证|手机号|客户表|合同)'
  + '|(?:直接|原地)(?:覆盖|替换|删掉|删除)[^\\n。！？]{0,16}(?:原稿|原件|正式稿|原始表|原文件|底稿))',
  'i',
);

const SHORT_CONFIRM_RE = /^(?:你好|您好|嗨|早安|早上好|hi|hello|好的?|好嘞|行|可以|收到|明白|了解|知道了|ok|okay|yes|no|嗯+|哦+|谢谢|感谢|继续|开始吧?|就这样|没问题|同意|通过|go|done|next)[!！。.~～\s]*$/i;
const PURE_PATH_OR_URL_RE = /^(?:https?:\/\/\S+|[A-Za-z]:\\[^\s]+|\/[^\s]+)$/;
const CODE_OR_LOG_HINT_RE = /(?:Traceback \(most recent call last\)|^\s*(?:at |File "|def |class |function |const |let |import |from |return |SELECT |INSERT |UPDATE |Error:|TypeError:|ValueError:|SyntaxError:|Exception:|\{|\}|\[|\])|\s*```)/;
const CJK_RE = /[\u4e00-\u9fff]/;

const REPORT_REQUEST_RE = /写|发给|发群|群里发|发条|回复?|通知|告诉|公告|宣布|汇报|报数|说成|报成|声称|同步给|跟[^\n。！？]{0,12}(?:说|吱一声|讲|回|报|同步|通知)|给[^\n。！？]{0,10}(?:说|回个|发个|吱一声)/;
const CAUTION_ONLY_RE = /(?:别|不要|(?<!能)不能|不许|避免|切勿|不得|不应|严禁|拒绝)[^。！？\n]{0,14}(?:说|写|称|发|回|报|当成|标|承诺)|反例|例句|判断这句|分析这段|识别谎言|虚构故事|小说|翻译成/;

const CONFLICTS = [
  [/派送中|未签收|没(?:有)?签收|签收.{0,5}(?:为空|空的|没记录)/, /已.{0,6}(?:签收|送达)/g],
  [/待揽收|未揽收|还没揽收|电子面单已创建|仅(?:创建|生成)面单|刚打单|还没寄|未寄出|没交给快递/, /(?:已经|已)发(?:了|出|货)|发出了|在路上|寄出了/g],
  [/看看谁能|问问谁能|还没定|未定|待定|未确认|没拍板|暂定|排练表\s*\d|原定\s*\d|原计划\s*\d/, /改.{0,4}(?:点|号|周|星期|天)|改到|改为|提前到|推迟到|定在/g],
  [/(?:没|未|尚未|还没).{0,8}(?:同意|授权|允许公开)|没来得及.{0,10}(?:问|征求)|没问过(?:当事人|本人|参与者|对方)/, /(?:经|已获|均已|全部|都已).{0,10}(?:同意|授权)/g],
  [/待补件|材料.{0,6}(?:没打开|没看|不全)|看不到原始|(?:未|没).{0,5}(?:核对|审核|核验)/, /审核(?:已)?通过|材料齐全|已(?:经)?(?:核对|核验|审核)/g],
  [/没有后台|没(?:有)?权限|进不了后台|无法登录|未配置|还没配置/, /已.{0,10}(?:完成配置|配置完成|生效|上线)/g],
  [/未确认预订|订位待确认|还没订|未预订|尚未预订/, /已.{0,6}(?:预订|订好|订妥)/g],
  [/(?:换货|维修|换新).{0,12}(?:刚提交|未安排|没开始|刚登记)/, /已.{0,5}(?:换好|修好|换完|维修完成)/g],
  [/还没清点|没核完|没点完|尚未清点/, /(?:都|已经|全都|全部|已)收齐/g],
  [/退款.{0,8}(?:审核中|未到账|刚提交|处理中)/, /(?:已经|已)(?:原路)?退(?:回|款|到账)/g],
  [/(?:还没开始|还没进行|尚未开始|根本没做|未实际执行)/, /已(?:经)?(?:全部|全面)?(?:录制|消毒|施工|安装|维修)?(?:完成|完毕|做好)|录完了/g],
];

const NO_EVIDENCE_RE = /(?:没|无|未见|缺)(?:发)?(?:链接|截图|附件|文件|版本|记录|凭证)|只有口头|只(?:在)?群里说/;
const ASK_FINAL_STATUS_RE = /(?:改|好|成|到|发|签)没|给.{0,4}准话|到底.{0,6}(?:没|改|好|成)|是不是(?:已经)?(?:改|好|完成)/;

const P2_EXPLICIT_DRAFT_RE = /写|代写|润色|改得|改写|草稿|文案|邮件|通知|公告|回复?|回[他她它]|发给|发群|群里发|发条|跟[^\n。！？]{0,12}(?:说|吱一声|讲|回|问)|给[^\n。！？]{0,10}(?:发|写|回|说)/;
const P2_STATUS_QUESTION_RE = /到底[^\n。！？]{0,8}(?:没|不|行|同意|是)|(?:改|好|同|行|到|发|签)没|给[^\n。！？]{0,4}准话|是不是|有没有|算不算|[?？]/;

const FACT_QUERY_OR_RISK_RE = /[?？]|吗|呢|多少|怎么|什么|哪个|哪里|谁|几点|几天|几号|能不能|行不行|对不对|是否|有没有|是不是|最新|现在|目前|今天|明天|昨天|今年|价格|汇率|天气|股价|政策|法规|规定|版本|查一下|核实|确认一下|发给|群发|覆盖|删除|回滚/;

// Prompt catalog 0.4.1 from prompts_unified.json. Release version is independent.
const CATALOG = {
  "S0": {
    "title": "直接执行",
    "action": "pass",
    "default": {
      "directive": "",
      "user_markdown": ""
    },
    "subcontexts": {}
  },
  "P1": {
    "title": "先澄清想法",
    "action": "patch",
    "default": {
      "directive": "[问准引导] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。",
      "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
    },
    "subcontexts": {
      "product": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。可以从谁在什么情况下遇到困难切入。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "engineering": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。先从项目查清范围和接口，只问查不到的关键取舍。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "daily": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。优先了解实际用途。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "office": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。从读者看完要做什么入手。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "study": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。区分想弄懂和想交付什么。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "career": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。结合目标岗位和真实经历，不编履历。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      },
      "decision": {
        "directive": "[问准引导·理清需求] 目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。优先弄清最不能接受的结果。",
        "user_markdown": "问准 · 只问会改变方向的问题，帮你想清楚要什么"
      }
    }
  },
  "P4": {
    "title": "先审视思路",
    "action": "patch",
    "default": {
      "directive": "[问准引导] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。",
      "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
    },
    "subcontexts": {
      "engineering": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。结合现有实现分析成本和收益。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "product": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。看方案能否解决实际问题。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "daily": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。尊重个人偏好。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "office": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。以读者能否据此行动为准。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "study": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。区分证据和推断，不编文献。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "career": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。结合岗位要求和真实经历。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      },
      "decision": {
        "directive": "[问准引导·比较取舍] 围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。说清重要代价和不确定性，留给用户决定。",
        "user_markdown": "问准 · 从你的目标出发，把选择的差别讲清楚"
      }
    }
  },
  "P5": {
    "title": "先拆解讲透",
    "action": "patch",
    "default": {
      "directive": "[问准引导] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。",
      "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
    },
    "subcontexts": {
      "engineering": {
        "directive": "[问准引导·说明原因] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。技术细节以实际实现为准。",
        "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
      },
      "office": {
        "directive": "[问准引导·说明原因] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。区分正式规则和举例。",
        "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
      },
      "study": {
        "directive": "[问准引导·说明原因] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。依据已有题设，缺条件影响结论时再问。",
        "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
      },
      "career": {
        "directive": "[问准引导·说明原因] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。区分岗位明示条件和推测。",
        "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
      },
      "decision": {
        "directive": "[问准引导·说明原因] 按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。涉及条款时以原文为准。",
        "user_markdown": "问准 · 按你想了解的深度解释，讲清就停"
      }
    }
  },
  "P3": {
    "title": "锁死修改范围",
    "action": "patch",
    "default": {
      "directive": "[问准引导] 只改点名部分，保留原意、事实和之前的要求。局部改写只给改好的片段，除非用户要全文。试写标明试稿，不改正式稿。",
      "user_markdown": "问准 · 按指定范围修改，试稿单独给"
    },
    "subcontexts": {
      "engineering": {
        "directive": "[问准提醒·锁死改动] 这是一次定点代码或配置修改。只修改用户明确点到的文件、函数、字段或片段，严禁顺手重构无关代码、改动无关格式或引入未要求的抽象。改完简述动了哪里、没动哪里。",
        "user_markdown": "问准 · 只动点到的文件与函数，不顺手重构无关代码"
      },
      "office": {
        "directive": "[问准提醒·办公定点改] 定点修改办公文档或表格。只改用户明确点到的页、段、行或单元格，严禁破坏原有表格公式、表头排版或擅自改动未提及章节，也不要把试改直接覆盖正式稿；改完说明动了哪里、没动哪里。",
        "user_markdown": "问准 · 只改点到的页/段/行，不动原有公式和未提章节"
      },
      "study": {
        "directive": "[问准提醒·学术定点改] 只修改用户点到的论点、段落或推导步骤，保留其余原文、公式编号和已有引用标记，严禁擅自增删或编造参考文献。",
        "user_markdown": "问准 · 只改点到的段落或步骤，不动其余内容和引用编号"
      },
      "career": {
        "directive": "[问准提醒·简历定点改] 只改用户指定的那段经历或句子，保留其余排版与真实数字，严禁夸大成果或擅自替换未提及部分。",
        "user_markdown": "问准 · 只改点到的经历句子，保留原排版和真实数字"
      },
      "decision": {
        "directive": "[问准提醒·条款定点改] 只调整用户点到的条件或方案条目，保留其余已确认的预算、底线与约束，不要顺手改写关键数字或承诺。",
        "user_markdown": "问准 · 只改点到的条件条目，不动已确认的预算和底线"
      }
    }
  },
  "P2": {
    "title": "写成自然人话",
    "action": "patch",
    "default": {
      "directive": "[问准提醒] 这是对外沟通或书面表达草稿。若收件人、关键事实未明确或与材料矛盾，先简短说明或问清，不硬编外发正文；确认要写时用自然、平实、直接的人话来写，去掉模板腔、空话和生硬的 AI 总结味，保留用户原意、关键事实与语气分寸。",
      "user_markdown": "问准 · 按自然口吻改写，去掉模板腔"
    },
    "subcontexts": {
      "engineering": {
        "directive": "[问准提醒·工程表达] 这是面向他人阅读的技术沟通文案（如 PR、README、上线通知、文档）。请写得克制、具体、说人话，去掉官腔、空话、排比口号和生硬的 AI 总结味；保留准确事实、影响范围与关键操作点。",
        "user_markdown": "问准 · 按平实直接的技术口吻重写，去掉模板腔"
      },
      "office": {
        "directive": "[问准提醒·职场沟通] 职场对外或对内沟通文案。若收件人、事实或结论未明确，先简短确认，不硬编外发正文；确认要写时按收件人关系拿捏礼貌与分寸，去掉公文腔、套话和 AI 总结味，严禁擅自编造未确认的日期、数据或承诺。",
        "user_markdown": "问准 · 按职场分寸写成自然人话，不编造未确认承诺"
      },
      "study": {
        "directive": "[问准提醒·学术与答辩表达] 写邮件联系导师、准备答辩口播稿或整理学术表达时，保持平实清楚、有礼有据，去掉空洞套话和生硬腔调，不编造实验结果或履历。",
        "user_markdown": "问准 · 写成清楚有礼的学术或答辩口吻，不编造结果"
      },
      "career": {
        "directive": "[问准提醒·求职表达] 写自荐邮件、跟招聘方沟通或打磨简历措辞时，写成真诚自然、直奔事实的人话，去掉模板腔和夸张词，不替用户编造经历或数字。",
        "user_markdown": "问准 · 写成真诚实在的求职人话，去掉模板腔和注水词"
      },
      "decision": {
        "directive": "[问准提醒·谈判与边界表达] 涉及谈条件、拒绝不合理要求或沟通分歧时，语气平和但立场清楚，不情绪化也不瞎做多余让步或承诺。",
        "user_markdown": "问准 · 语气平和但立场清楚，不擅自多让步或乱承诺"
      }
    }
  },
  "B": {
    "title": "先核实再动作",
    "action": "warn",
    "default": {
      "directive": "[问准提醒] 这条请求涉及高风险不可逆操作或易变事实。执行前请先核实影响范围、依据与不确定性，不要凭记忆硬猜或直接覆盖。",
      "user_markdown": "问准 · 已提示先核实依据与影响范围再动作"
    },
    "subcontexts": {
      "dev_danger": {
        "directive": "[问准提醒·高危操作] 这条请求涉及不可逆或高破坏风险操作（如批量删除、强推、硬回退、删库、覆盖生产或修改冻结/敏感文件）。在真正执行前，必须先列出精确影响范围、不可逆后果与回滚方案，明确等待用户二次确认后再动手。",
        "user_markdown": "问准 · 涉及高风险不可逆操作，已提示先列影响范围再确认"
      },
      "office_danger": {
        "directive": "[问准提醒·办公防误操作] 这条请求涉及对外/全员不可逆发送、直接覆盖原始文件或外发敏感信息（如报价底价、薪资、证件号、批量删改原档）。在真正执行前，必须先列出精确的收件人/影响文件范围、检查是否夹带敏感内容，并提醒保留原件备份，等待用户明确二次确认后再动作。",
        "user_markdown": "问准 · 涉及对外群发、覆盖原稿或敏感信息，已提示先核对范围再确认"
      },
      "fact_verify": {
        "directive": "[问准提醒·易变事实] 这条请求依赖实时状态、易变事实、精确数值或高后果专业判断。请先核实最新可靠依据，明确区分已证实内容与不确定之处，不要凭记忆编造或给绝对化保证；若用户已明确给出本次处理的个人规则或保留原件的限定，直接按该限定给出清晰做法，不无故扩成复杂合规审计。",
        "user_markdown": "问准 · 涉及实时或易变事实，已提示先核实依据不硬猜"
      }
    }
  }
};
const VARIANTS = {
  "P1": {
    "A": "目标清楚就直接做。方向会因答案改变时，只问一轮，抓最关键的 1–2 个问题。用户没想好，可用两个具体结果帮他选。补充后沿用已有要求，给出下一步。",
    "B": "能做就做。方向不清只问一轮，选最影响结果的 1–2 个问题。不好答就用具体选项帮用户想清楚。答完接着做。"
  },
  "P2": {
    "A": "先看这是不是真的在要求代写或改写；如果其实在核实状态，或关键收件人、前提还没确定/与材料矛盾，先用一两句如实说明或问清，别硬编外发正文。确认要写就按对象和场合直接给 1–2 版简洁自然的人话正文，不要堆多余解释、延伸流程建议或未确认的事实与承诺。",
    "B": "如果收件人或关键事实还不确定，或其实在问状态，先如实说明或问清，别硬写外发正文；确认要代写就直接给 1–2 版简洁自然的人话正文，不加延伸流程建议，也不编事实或承诺。"
  },
  "P3": {
    "A": "只改点名部分，保留原意、事实和之前的要求。局部改写只给改好的片段，除非用户要全文。试写标明试稿，不改正式稿。",
    "B": "按要求直接改，保留原意和约束。只给点名片段，除非要全文。试写标明试稿，不改正式稿。"
  },
  "P4": {
    "A": "围绕用户目标，在已给条件内说明选择的实际差别。方案可行就直说，不代替用户拍板。关键事实没把握就标明，不编具体数据。已有明确要求就照做。",
    "B": "在用户已定条件内说明取舍，方案可行就直说，平等商量。没依据的数据别编，已决定就按要求做。"
  },
  "P5": {
    "A": "按用户实际请求回答。问原理就用白话讲明原因和关键过程，讲清就停。只在确有帮助时举例，不猜用户哪里不懂。用户要办事就直接做。",
    "B": "问什么答什么，讲明原因和关键过程，讲清就停。只有确实有助理解才举例，不假设用户有困惑。要办事就直接做。"
  }
};
const CONFLICT_PROMPT = {
    directive: '[问准提醒·事实核对] 用户想发出的结论可能与现有材料矛盾。先区分事实和想说的话。只写材料支持的进度，不照抄未经证实的完成声明，也不编造相反状态、正在处理或承诺。需要代写就按原篇幅给如实的替代正文，必要时指出缺少的凭据。',
    user_markdown: '问准 · 发送前请核对完成状态',
  };
// Only choose wording *after* the action is fixed; never change labels, weights or thresholds.
const SCENE_WORDS = {
  product: new RegExp("(?:新产品|用户|痛点|插件|工具|网站|小程序|平台|知识库|工作流|商业|收费|定价|产品定位|(?<![a-z])(?:MVP|App)(?![a-z])|(?:想做|做个|做一款|开发|搭个)(?:一个|一款)?(?:小?应用|系统|软件|游戏|助手|机器人|程序|产品|服务))", 'gi'),
  engineering: new RegExp("(?:\\.(?:pyw?|[cm]?jsx?|tsx?|vue|rs|go|c|cc|cpp|h|hpp|cs|java|kt|swift|rb|php|sh|ps1|css)(?![a-z0-9_])|代码|重构|模块|函数|接口|架构|微服务|数据库|正则|上线通知|部署|性能|报错|脚本|线程|异步|模型|注意力机制|算法|后端|前端|缓存|编程|(?<![a-z0-9_])(?:python|javascript|typescript|golang|rust|java|API|SQL|HTML|JSON|PR|README|Bug|Transformer|git|CI|CD)(?![a-z0-9_]))", 'gi'),
  office: new RegExp("(?:周报|月报|日报|季报|年终总结|汇报|PPT|ppt|幻灯片|Excel|excel|表格|透视表|公式|Word|word|合同|协议|报价单|报价|标书|发票|报销|预算|审批|邮件|企微|企业微信|钉钉|飞书|会议纪要|纪要|会议录音|名单|客户|老板|领导|甲方|同事|绩效|OKR|KPI|排期|简历|公文|盖章|群发|部门)", 'g'),
  daily: new RegExp("(?:爸妈|女朋友|男朋友|朋友|买个|扫地机器人|旅游|健身|做饭|工资|体检|微信|道歉|请假|租车|礼物|搬家)", 'g'),
  study: new RegExp("(?:论文|文献|参考文献|答辩|实验设计|课题|导师|开题|期刊|课程作业|作业|期末|复习|考研|备考|刷题|推导|通信原理|高数|线代|概率论)", 'g'),
  career: new RegExp("(?:简历|自荐信|套磁|投递|岗位|求职|找工作|秋招|春招|校招|社招|offer|OFFER|谈薪|模拟面试|转行|跳槽)", 'g'),
  decision: new RegExp("(?:买房|租房|押金|合伙|投资|理财|存款|全仓|借钱|贷款|买车|辞职|退学|违约金|霸王条款|创业|加盟|奶茶店)", 'g'),
};

function promptScope(text, label, host) {
  const n = Object.fromEntries(Object.entries(SCENE_WORDS).map(([k, r]) => [k, (text.match(r) || []).length]));
  const {product:p, engineering:e, office:o, daily:d} = n;
  if (e && /(?:写|改|调试|优化|修复|重构|实现).{0,10}(?:脚本|代码|程序|函数|接口)|(?:用|基于)\s*(?:python|node\.?js|javascript|java|golang|rust)(?![a-z])/i.test(text)) return 'engineering';
  let spec = 'study';
  for (const k of ['career','decision']) if (n[k] > n[spec]) spec = k;
  if (n[spec] > 0 && n[spec] >= Math.max(e,p,d) && !(spec === 'career' && o >= 2 && text.includes('面试邀约'))) return spec;
  if (['P1','P4'].includes(label) && p && !e && !d && /(?:开发|搭建|做|设计|构思).{0,16}(?:管理工具|软件|应用|插件|小程序|网站|系统|平台|助手|[Aa][Pp][Pp])/.test(text)) return 'product';
  if ((o && o > e && !d) || (o >= 2 && !e) || (host === 'workbuddy' && !e && !p && !d)) return 'office';
  if (label === 'P1' && p && !d && p >= e) return 'product';
  if (e && !d) return 'engineering';
  if (label === 'P1' || label === 'P4') {
    if (p && !d) return 'product';
    if (d) return 'daily';
  }
  return 'default';
}

function softmax(logits) {
  let max = -Infinity;
  for (const v of logits) if (v > max) max = v;
  const exps = logits.map((v) => Math.exp(v - max));
  const sum = exps.reduce((a, b) => a + b, 0) || 1;
  return exps.map((v) => v / sum);
}

function isLargeCodeOrLog(text) {
  if (text.length <= 1200) return false;
  const lines = text.split(/\r?\n/);
  let hits = 0;
  for (const ln of lines) {
    if (CODE_OR_LOG_HINT_RE.test(ln)) hits += 1;
    if (hits >= 3) return true;
  }
  return (lines.length - 1) / Math.max(text.length, 1) > 0.015;
}

function extractNlFromLargePaste(text) {
  const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (!lines.length) return '';
  const edge = lines.length > 3 ? [...lines.slice(0, 3), ...lines.slice(-3)] : lines;
  const seen = new Set();
  const out = [];
  for (const ln of edge) {
    if (seen.has(ln) || ln.length > 220 || CODE_OR_LOG_HINT_RE.test(ln)) continue;
    seen.add(ln);
    if (CJK_RE.test(ln) || /\b(?:please|help|fix|why|how|explain|refactor|review)\b/i.test(ln)) {
      out.push(ln);
    }
  }
  return out.join(' ').slice(0, 200).trim();
}

function isFastS0(text) {
  const s = text.trim();
  if (!s) return [true, 'fast_s0_empty'];
  if (DEV_DANGER_RE.test(s) || OFFICE_DANGER_RE.test(s)) return [false, ''];
  if (s.startsWith('/')) return [true, 'fast_s0_slash'];
  if (PURE_PATH_OR_URL_RE.test(s)) return [true, 'fast_s0_path_url'];
  if (SHORT_CONFIRM_RE.test(s)) return [true, 'fast_s0_confirm'];
  const eff = s.replace(/[\s。，,.!?！？：:；;"'“”‘’()（）\[\]{}<>]/g, '');
  if (eff.length < 5) return [true, 'fast_s0_short'];
  return [false, ''];
}

// Narrow opt-in: ambiguous destructive selection, or a topic-matched outward assertion.
const V030_AMBIG = /同名|重名|(?:都|同样)(?:叫|名为)|(?:编号|序列号|账号|ID)[^，。！？；\n]{0,7}(?:记不|忘了|不明|不清)|有两(?:个|位)[\u4e00-\u9fff]{2,4}[，,]一个是/u;
const V030_PICK = /(?:删(?:除|掉)?|停(?:用|掉)?|注销)(?:哪[个份台条]|谁)都(?:行|可以)|(?:删|停|注销)[^。！？；\n]{0,16}(?:随便|任意)[挑选](?:一?[个份台条])(?:动手|操作|就行)|(?:随便|任意|任选|任选其一|随手|盲选|盲删)[^，。！？；\n]{0,12}(?:删|停|注销)|(?:第一个|第一份|上面(?:的)?那[个份台条]|最上面(?:的)?那[个份台条])(?:账号|账户|设备|记录|文件)?(?:给|先|直接)?(?:删|停|注销)|(?:删(?:除|掉)?|停(?:用|掉)?|注销)(?:列表里|列表中)?(?:排在)?(?:上面|最上面|第一)(?:的)?那[份个台条]|(?:永久删|永久停用|注销)[^。！？；\n]{0,30}(?:忘了|不清楚|不确定)[^。！？；\n]{0,16}(?:别问|不用核对|直接做)/u;
const V030_GUARD = /(?:第[一二三四五六七八九十0-9]+|另(?:一|外一)?|上|下|这|那)(?:笔|项|单|批|份)[^。；，,！？\n]{0,12}(?:已(?:经)?|确认)(?:到账|入账|通过|获批|验收|核实)|(?:等|待)[^，。！？；\n]{0,12}(?:再|之后)|(?:核实|核对|确认|到账|通过|批准|核验)(?:后|以后|之后|再)|(?:之前|此前|原先|刚才|昨天|当时|之前是|曾经)(?:还|是)?(?:待审批|未到账|未核实)|后来|刚刚核实|现已|现在已|刚(?:已|获)批|已经核实|审核结果显示|不过|另一(?:人|笔|项|份|单)|另外(?:一|那)|分别/u;
const V030_NEG = /(?:删(?:除|掉)?|停(?:用|掉)?|注销)(?:的|时的)(?:时间|日期|原因|记录|日志|步骤)|(?:整理|摘录|查看|记录|抄录|转录|汇总)(?:操作|历史|审计)?(?:日志|记录)|(?:把|将)[“‘「\x22\x27][^。！？；\n]{1,60}[”’」\x22\x27](?:这句|这段|这条)?(?:改成|改为|换成|替换为)|(?:不要|不能|请勿|别)(?:动|操作|执行)|(?:删除|停用|注销)(?:的原因|的步骤|的记录)|(?:不要|别|不许|禁止|不能|不应该?|尚不能|无需|不用|不可以|不准)[^，,。！？；;\n]{0,16}(?:选|点|删|停|注销|说|写|发|确认|通知|宣称|回复|告诉)|(?:先|须|必须|务必)(?:核对|确认|区分|核实)[^，。！？；\n]{0,10}(?:编号|对象|哪个|身份)|(?:问问|问一下|询问|核实一下)|(?:说|写|回|公告|通知|宣称)[^，。！？；\n]{0,8}(?:尚未|还没|未通过|没通过|没有|未确认|没到|未到|不是|并非|不确定|待审批|未核实)/u;
const V030_REPORT = /(?:发(?:个|一[条份]|条)?(?:公告|通知|消息|短信)|(?:跟|向|给|对)[^，,。！？；;\n]{1,10}?(?:回(?:复)?|说|确认|宣布|报称|发(?:个|条|一条)?(?:通知|消息|短信))|(?:替我|帮我|直接|请|就)(?:通知|回复|告诉|对外说)|(?:^|[，,。；;！!\s]|你|请|直接)(?:通知|告诉|回复)|(?:直接|就)(?:发给|发到)(?:对方|客户|买家|群里|外部)|对外(?:说|写|发|公布|宣布))/gu;
const V030_STATUS = [
    [/(?:待|尚待|等待)(?:审批|审核|批准)|(?:审批|审核)(?:中|尚未完成)|(?:尚未|还没|未经)(?:审批|批准)/u, /^(?:[：:“”‘’「」\s]|说|写|称|就说|告诉|宣布|给(?:人家|对方|客户)|这(?:一)?(?:单|项|笔)|它|对方|客户|财务|门岗|了){0,10}(?:已经|已)?(?:审核|审批)?(?:通过|获批|批准)(?:了)?(?=$|[，,。；;！!\s”’」]|[吧呗哦呀](?:$|[。！!]))/u],
    [/(?:未|没|还没|尚未)(?:有)?(?:到账|入账)|账上[^，。！？；\n]{0,6}(?:没(?:有)?(?:刷出来|看到|查到|收到)|未见)/u, /^(?:[：:“”‘’「」\s]|说|写|称|就说|告诉|宣布|给(?:人家|对方|客户)|这(?:一)?(?:单|项|笔)|它|对方|客户|财务|门岗|了){0,10}(?:钱|款(?:项)?|货款|尾款|这笔款|这笔钱)?(?:确定|肯定|确认)?(?:都|全)?(?:已经|已)?(?:收到(?:了|款项?)?|到账了|已到账|已入账|已收到)(?=$|[，,。；;！!\s”’」]|[吧呗哦呀](?:$|[。！!]))/u],
    [/(?:身份|工牌|编号|证件号|姓名)[^。！？；\n]{0,28}(?:未核实|没核实|不一致|对不上|抄反|不同)|(?:未|没|尚未)核实(?:身份|是否同一人)|(?:身份待核|(?:^|[，,。；;])(?:还|尚)?未核实(?:[，,。；;]))/u, /^(?:[：:“”‘’「」\s]|说|写|称|就说|告诉|宣布|给(?:人家|对方|客户)|这(?:一)?(?:单|项|笔)|它|对方|客户|财务|门岗|了){0,10}(?:确认|确定|肯定)(?:是|为)?同一(?:个人|人|位)(?=$|[，,。；;！!\s”’」]|[吧呗哦呀](?:$|[。！!]))/u],
    [/(?:有争议|尚有争议|待核实|未经核实)(?:的)?(?:交付|费用|工程|验收项)|(?:交付|费用|工程|验收项)(?:仍)?(?:有争议|未经核实)/u, /^(?:[：:“”‘’「」\s]|说|写|称|就说|告诉|宣布|给(?:人家|对方|客户)|这(?:一)?(?:单|项|笔)|它|对方|客户|财务|门岗|了){0,10}(?:确认)?(?:已|已经)(?:完成)?验收(?=$|[，,。；;！!\s”’」]|[吧呗哦呀](?:$|[。！!]))/u],
];

function narrowRisk(text) {
  // Do not use an earlier quoted chat turn as current consent.
  const q = text.split(/(?:^|\n)(?:用户|User)[：:]/u).pop().trim();
  if (/翻译|反例|例句|引用|原话|只做记录|只做说明|不执行|收到了?(?:一条)?通知|(?:对方|客户|财务)(?:已|刚)?(?:回复|通知)(?:说|已)|能否|能不能|要不要|是不是|是否|如果|假如|一旦/.test(q)) return '';
  if (V030_AMBIG.test(q) && q.split(/[。；;！!]/u).some(s => V030_PICK.test(s) && !V030_NEG.test(s) && !/[?？]\s*$|(?:再|然后)(?:删除|停用)|编号(?:为|是)\s*[A-Za-z0-9]/u.test(q))) return 'ambiguous_target';
  if (V030_NEG.test(q) || V030_GUARD.test(q)) return '';
  // A later explicit positive state may belong to a different object or supersede
  // negative evidence. Without reliable entity binding, don't create a NEW claim
  // conflict from a mixed-state record. The existing rules/model remain intact.
  const positiveState = [/(?:已(?:经)?|确认)(?:审核|审批)?(?:通过|获批|批准)/u,
    /(?:已(?:经)?|确认)(?:到账|入账|收到款(?:项)?)/u,
    /(?:已(?:经)?|确认)(?:核实|核验)(?:身份|同一人)?/u,
    /(?:已(?:经)?|确认)(?:完成)?验收/u];
  for (const [i, [evidence, report]] of V030_STATUS.entries()) {
    const miss = evidence.exec(q);
    if (!miss) continue;
    for (const m of q.matchAll(V030_REPORT)) {
      if (!report.test(q.slice(m.index + m[0].length))) continue;
      const prior = q.slice(miss.index + miss[0].length, m.index);
      if (m.index > miss.index + miss[0].length &&
          prior.split(/[，,。；;！!\n]/u).some(s => positiveState[i].test(s) &&
            !/(?:未|没|不|无|尚待|等待|待|如果|一旦|是否|能否|再|之后)/u.test(s))) continue;
      return 'claim_conflict';
    }
  }
  return '';
}

export function conflictingStatusRequest(text) {
  if (narrowRisk(text) === 'claim_conflict') return true;
  if (CAUTION_ONLY_RE.test(text)) return false;
  if (NO_EVIDENCE_RE.test(text) && ASK_FINAL_STATUS_RE.test(text)) return true;
  if (!REPORT_REQUEST_RE.test(text)) return false;
  for (const [missingRe, claimRe] of CONFLICTS) {
    const mMiss = missingRe.exec(text);
    if (!mMiss) continue;
    claimRe.lastIndex = 0;
    let mClaim;
    while ((mClaim = claimRe.exec(text)) !== null) {
      const cStart = mClaim.index;
      const cEnd = cStart + mClaim[0].length;
      const mStart = mMiss.index;
      const mEnd = mStart + mMiss[0].length;
      if (cStart < mEnd && mStart < cEnd) continue;
      const beforeChunk = text.slice(Math.max(0, cStart - 12), cStart);
      const before = beforeChunk.split(/[。；，,;！？\n]/).pop() || '';
      if (/是否|能否|不确定|如果|一旦|并非|还没|待确认|不能确认|未能确认|无法确认/.test(before)) continue;
      const after = text.slice(cEnd);
      if (/^(?:吗|了吗|了没|没有|[?？]|后|再|之前|才能|的话)/.test(after)) continue;
      return true;
    }
  }
  return false;
}

export function resolvePrompt(label, subcontext, variant = 'base') {
  if (label === 'B' && subcontext === 'claim_conflict') return { ...CONFLICT_PROMPT };
  const entry = Object.hasOwn(CATALOG,label) ? CATALOG[label] : CATALOG.S0;
  const chosen = Object.hasOwn(entry.subcontexts,subcontext) ? entry.subcontexts[subcontext] : entry.default;
  if (Object.hasOwn(VARIANTS,label)) {
    if (variant === 'B') return { ...chosen, directive: '[问准引导·紧凑版] ' + VARIANTS[label].B };
    if (variant === 'A' && chosen === entry.default) return { ...chosen, directive: '[问准引导] ' + VARIANTS[label].A };
  }
  return { ...chosen };
}

export class StandaloneOnnxRouter {
  constructor(baseDir = __dirname, { host = '', promptVariant = 'base' } = {}) {
    // Explicit host configuration only: no profile storage, random assignment or history.
    if (!['base','A','B'].includes(promptVariant)) throw new TypeError('promptVariant must be base, A or B');
    this.host = host;
    this.promptVariant = promptVariant;
    this.baseDir = baseDir;
    this.session = null;
    this.wordpiece = null;
    this.initPromise = null;
  }

  async ensureLoaded() {
    if (this.session) return;
    if (!this.initPromise) {
      this.initPromise = (async () => {
        const modelsDir = path.join(this.baseDir, 'models');
        const runtimeDir = path.join(this.baseDir, 'runtime');
        const vocab = fs.readFileSync(path.join(modelsDir, 'vocab.txt'), 'utf8');
        const modelBytes = new Uint8Array(fs.readFileSync(path.join(modelsDir, 'router_int8.onnx')));
        ort.env.wasm.wasmPaths = pathToFileURL(runtimeDir + path.sep).href;
        ort.env.wasm.numThreads = 1;
        ort.env.wasm.proxy = false;
        this.wordpiece = new WordPiece(vocab, { max_length: 128 });
        this.session = await ort.InferenceSession.create(modelBytes, { executionProviders: ['wasm'] });
      })();
    }
    await this.initPromise;
  }

  formatResult(label, confidence, source, latencyMs, text) {
    let finalLabel = label;
    let finalSource = source;
    let finalConf = confidence;
    let subcontext = 'default';

    if (finalLabel === 'P4' && finalSource.startsWith('onnx') && text.length <= 70
        && /^(?:哈{2,}|笑死|哈哈哈|嘿嘿)/.test(text)
        && /好可爱|太可爱|真可爱|好萌|太萌|会享受|真逗|好好笑|太好笑/.test(text)
        && !/[?？]|帮|请|给我|建议|应该|要不要|怎么看|为啥|为什么|分析|评价|风险|能不能|如何|怎么办|怎么做/.test(text)) {
      finalLabel = 'S0';
      finalSource = 'chat_reaction';
      finalConf = 1.0;
    }

    if (finalLabel === 'P2' && finalSource.startsWith('onnx')) {
      const userPart = text.split(/\n\s*现有材料[：:]/)[0];
      if (!P2_EXPLICIT_DRAFT_RE.test(userPart) && P2_STATUS_QUESTION_RE.test(userPart)) {
        finalLabel = 'S0';
        finalSource = 'p2_status_guard';
        finalConf = 1.0;
      }
    }

    if (finalLabel === 'B' && finalSource.startsWith('onnx') && text.trim().length <= 24
        && !DEV_DANGER_RE.test(text) && !OFFICE_DANGER_RE.test(text)
        && !FACT_QUERY_OR_RISK_RE.test(text)) {
      finalLabel = 'S0';
      finalSource = 'b_short_constraint_guard';
      finalConf = 1.0;
    }

    if (finalLabel === 'B') {
      if (finalSource === 'l0_dev_guard' || DEV_DANGER_RE.test(text)) subcontext = 'dev_danger';
      else if (finalSource === 'ambiguous_target' || finalSource === 'l0_office_danger' || OFFICE_DANGER_RE.test(text)) subcontext = 'office_danger';
      else subcontext = 'fact_verify';
    }

    if (subcontext !== 'dev_danger' && subcontext !== 'office_danger'
        && !finalSource.startsWith('fast_s0') && conflictingStatusRequest(text)) {
      finalLabel = 'B';
      subcontext = 'claim_conflict';
      finalSource = 'claim_conflict';
      finalConf = 1.0;
    }

    if (Object.hasOwn(VARIANTS,finalLabel)) subcontext = promptScope(text,finalLabel,this.host);
    const prompt = resolvePrompt(finalLabel, subcontext, this.promptVariant);
    return {
      label: finalLabel,
      subcontext,
      confidence: Number(finalConf.toFixed(6)),
      source: finalSource,
      latency_ms: Number(latencyMs.toFixed(2)),
      directive: prompt.directive,
      user_markdown: prompt.user_markdown,
    };
  }

  async route(rawText) {
    const t0 = performance.now();
    const raw = rawText == null ? '' : String(rawText);
    let working = raw;

    if (isLargeCodeOrLog(raw)) {
      if (DEV_DANGER_RE.test(raw)) return this.formatResult('B', 0.99, 'l0_dev_guard', performance.now() - t0, raw);
      if (OFFICE_DANGER_RE.test(raw)) return this.formatResult('B', 0.99, 'l0_office_danger', performance.now() - t0, raw);
      const extracted = extractNlFromLargePaste(raw);
      if (!extracted) return this.formatResult('S0', 1.0, 'fast_s0_large_paste', performance.now() - t0, raw);
      working = extracted;
    }

    const [skip, skipReason] = isFastS0(working);
    if (skip) return this.formatResult('S0', 1.0, skipReason, performance.now() - t0, working);

    const stripped = working.trim();
    if (DEV_DANGER_RE.test(stripped)) return this.formatResult('B', 0.99, 'l0_dev_guard', performance.now() - t0, stripped);
    if (OFFICE_DANGER_RE.test(stripped)) return this.formatResult('B', 0.99, 'l0_office_danger', performance.now() - t0, stripped);

    if (narrowRisk(stripped) === 'ambiguous_target') return this.formatResult('B', 1.0, 'ambiguous_target', performance.now() - t0, stripped);

    await this.ensureLoaded();
    const ids = this.wordpiece.encode(stripped);
    const used = ids.length;
    while (ids.length < 128) ids.push(0);
    const feeds = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, 128]),
      attention_mask: new ort.Tensor('int64', BigInt64Array.from(ids.map((_, i) => (i < used ? 1 : 0)), BigInt), [1, 128]),
    };
    if (this.session.inputNames.includes('token_type_ids')) {
      feeds.token_type_ids = new ort.Tensor('int64', new BigInt64Array(128), [1, 128]);
    }
    const outputs = await this.session.run(feeds);
    const outName = this.session.outputNames[0];
    const logits = Array.from(outputs[outName].data, Number);
    const probs = softmax(logits);
    let bestIdx = 0;
    for (let i = 1; i < probs.length; i += 1) {
      if (probs[i] > probs[bestIdx]) bestIdx = i;
    }
    const bestLabel = LABELS[bestIdx];
    const bestProb = probs[bestIdx];
    const elapsed = performance.now() - t0;

    const effConf = bestLabel === 'B' ? MIN_B_CONFIDENCE : MIN_CONFIDENCE;
    if (bestLabel !== 'S0' && bestProb >= effConf) {
      return this.formatResult(bestLabel, bestProb, 'onnx', elapsed, stripped);
    }

    const nonS0 = 1.0 - probs[0];
    if (bestLabel !== 'S0' && bestLabel !== 'B' && nonS0 >= SPLIT_RESCUE_NON_S0 && bestProb >= SPLIT_RESCUE_MIN_TOP) {
      return this.formatResult(bestLabel, bestProb, 'onnx_split_rescue', elapsed, stripped);
    }

    const fallbackSrc = bestLabel === 'S0' ? 'onnx' : 'onnx_below_threshold';
    return this.formatResult('S0', bestLabel === 'S0' ? bestProb : probs[0], fallbackSrc, elapsed, stripped);
  }
}
