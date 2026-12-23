# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

面向经济学课堂的实验平台，包含六个实验板块。界面默认使用日语，可通过页眉的地球图标切换为中文或英文。

[教师入口](https://exp-all-in-one.vercel.app/teacher) · [学生入口](https://exp-all-in-one.vercel.app)（教师入口使用独立地址）

## 实验

教师在「组合实验」中可选择 2–6 项实验并排序。同一卡片下的子实验可以分别勾选，例如 Matching 的 Chen–Sönmez 和 Kojima–Pathak。学生用同一房间代码入室一次，由教师切换到下一项。点击「下载全部实验 CSV」可按实验顺序和名称分文件夹，一次下载整个组合的 ZIP。[组合实验操作步骤](docs/guide/zh-CN/classroom.md)

| 实验板块                      | 内容概览                                                                                                                                                                 | 指南                                                 | 演示                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | 比较连续双向拍卖（CDA）、集合竞价和卖方报价三种交易制度下的价格形成。                                                                                                    | [流程与规则](docs/guide/zh-CN/double-auction.md)     | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | 包含固定分红和抽签分红两种资产市场实验，考察信息如何反映在交易价格中。                                                                                                   | [流程与规则](docs/guide/zh-CN/emh.md)                | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | 14 项任务考察人们如何在不确定条件下做判断，涵盖锚定效应、概率推断和后见之明偏差。                                                                                        | [流程与数据](docs/guide/zh-CN/judgment.md)           | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | 通过四种模式观察群体策略如何演变，包括协调博弈、纳什需求博弈，以及鹿兔博弈的研究版和邻居对战版。                                                                         | [规则与数据](docs/guide/zh-CN/evolution.md)          | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | 教授版采用 A/B/C 分组。前辈版和综合版均为 70–100 人、24 轮和两次换人。前辈版标明离开者的代号，综合版隐藏。前辈版 Pilot 只需 1 人即可开始，用机器人自动补齐到 10 的倍数。 | [规则与数据](docs/guide/zh-CN/pgg.md)                | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | 包含两项实验。Chen–Sönmez 比较应聘者在不同匹配机制下如何填报志愿，Kojima–Pathak 比较市场规模和志愿表长度各异时，企业如何根据可见的候选人信息决定接受谁。                 | [界面导览、规则与数据](docs/guide/zh-CN/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

## 开始使用

```mermaid
---
config:
  theme: base
  look: classic
  layout: dagre
  htmlLabels: true
  flowchart:
    rankSpacing: 24
    wrappingWidth: 180
---
flowchart LR
    accTitle: 课堂使用流程
    accDescr: 教师选择入室项。学生输入房间代码后填写显示的项目。教师可下载出席表和结果。
    A["1 · 教师<br/>登录并选择实验<br/>建房并分享代码"]
    B["2 · 学生<br/>输入房间代码<br/>按提示填写<br/>入室并等待"]
    C["3 · 开展实验<br/>教师开始<br/>学生参加"]
    D["4 · 教师<br/>下载结果<br/>用于课堂讨论"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

建房时默认勾选昵称和学号。教师可按需开启四位重入 PIN。学号与 PIN 至少开启一项。学生先输入房间代码，再填写所需项目。识别到重入时，按钮显示「重新进入房间」。关闭 PIN 时，已登记的学生仅凭学号即可重入。教师可在出席表和逐人结果 CSV 中查看已收集的信息。[重入方式](docs/guide/zh-CN/classroom.md)取决于房间设置。公共品博弈的研究同意手续仍在实验外办理。

所有实验的学生入口在识别房间时若遇到网络中断，会保留已填内容并自动重试。识别成功后，由学生点击入室。

Chen 和 Kojima 正式实验在恢复联网或切回页面时自动同步进度。若学生提交后没收到回执，系统会先核对保存状态，仅在同一步仍未提交时自动补发一次。

Chen 支持多名学生同时保存志愿，按组结算。所有组都完成或到达截止时间后，全班统一切换轮次。正式实验和演示中，若提交后立即切轮，确认提示会标明刚提交的轮次。

Kojima–Pathak 标准版仅使用分数线，9 个市场各 4 轮，共 36 轮。缩短版各 3 轮，共 27 轮。依次完成说明、6 道理解测试、2 轮不计酬练习和正式实验。点击「下一步」进入第一轮练习，导览自动打开。两轮练习的决策页和结果页均可手动打开「界面导览」。正式轮不显示导览按钮，Demo 也一样。

Kojima 分数线模式的教师页保留原 CSV，另提供「场次记录 CSV」「操作记录 CSV」「练习结果 CSV」。正式实验自动单独上报浏览器操作统计，Demo 只保存在浏览器内存中。

单独使用 Kojima–Pathak OSF 版时，正式房间和演示的「追加实验」可选关闭（默认36轮）、KP 正则性（共48轮）或 KP 正则性＋AKL（共52轮）。开启后，原36轮和追加部分各独立抽1轮。 反馈柱状图保持0–100分刻度，绘图区高度增至原来的两倍。 「结束时显示报酬」默认勾选，切换追加实验时保留当前选择。A200 的「将本企业列入志愿表的人」一栏显示「✓ 全部 180 人」。

分数线模式下，当前选择和确认按钮显示在屏幕底部，每轮从页面顶部开始。在手机上滚动选择分数线时，志愿表填报情况固定在屏幕上方。手机和电脑均可点选反馈柱状图，查看各分数线对应的得分。

新房间和 Demo 的两道不计酬练习分别展示分数线过高导致无人录用，以及适当提高分数线可能增加收益。已有房间保留原练习。在 Demo 设置页、等待页和作答页均可修改「操作的参与者编号」，默认 1 号。超过到场人数时自动补足席位，新增席位会模拟此前轮次。切换后显示所选编号的进度，已提交的记录按人保留，未提交的选择会清空。

新建房间和演示保留原题库、题组及市场顺序，仅均衡每个市场内的题序。按入室顺序，标准版前 40 人、缩短版前 30 人中，每道入选题在各位置恰好出现一次。前 90 人在相同轮次编号下不会遇到同一道题，之后每 90 人重复一次。已有房间沿用原题序。

Kojima 正式房间和 Demo 默认使用自定义方案，每点 30 日元（可调），默认关闭结束页报酬显示。OSF 预注册版从正式 36 轮等概率抽取一轮，每点 8 日元独立计酬，默认显示报酬。结束页的轮次编号随屏幕宽度换行，最后一行靠左排列，间距与上方一致。

单独运行 Kojima 正式房间或 Demo 时，教师只需在「统一发放清单」填写参与费。合计为 Matching 奖金加参与费。

小班预试请在「実験プリセット」选择「先輩案 Pilot（自動補充）」。1 名真人完成事前任务即可开始。13 人完成时，系统补 7 个机器人，组成 4 个五人组。普通前辈版和综合版仍需 70 人。[预览 Pilot](https://exp-all-in-one.vercel.app/pgg/demo?preset=senior-pilot&size=13)

新建前辈版 Pilot 的正式轮次每点 0.25 日元，事前任务每点 1 日元，预测每命中一次 10 日元。PGG 内部合计后按 1,280 日元的十二分之一向上取整，再四舍五入至整日元，最高 4 单位（427 日元）。机器人不计酬。

PGG 的每日清理任务会删除创建超过 7 天的 Demo 及关联数据。正式实验、预试房和使用 Pilot 预设的 Demo 均保留。

在组合实验中依次设置前辈版 Pilot 和 Kojima–Pathak 的 OSF 预注册版，共两项。PGG 结束后切换到下一项，在 Matching 教师页打开「统一发放清单」。系统按共用参与者 ID 关联两项独立结算的奖金，只加一次参与费（默认 90 分钟，1,920 日元）。时间按 5 分钟调整。确认没有未完成或待核对的记录后，保存清单并下载发放 CSV。

组合 Demo 也先设置全部实验，再统一启动。PGG Pilot 和 Matching OSF 共用模拟参与者编号，PGG 补位机器人不计入 Matching 或发放清单。演示清单可导出 CSV，刷新页面会重置组合进度和清单。

PGG Pilot → Matching OSF 的正式组合和 Demo 中，PGG 问卷后出现红色提示时，请保持页面打开。正式房间默认可用原房间号和学籍番号重新入室。启用 PIN 时还需输入原 PIN。若在 PGG 确认「参加を中止する」，则无法重新入室。组合实验不显示 PGG 事后说明。开启「结束时显示报酬」时，全组完成 Matching 后，学生端只用一张表显示本人的两项奖金、一次基础参与费及合计，不再单列 Matching 抽中轮次和换算过程。教师保存发放清单前为预计金额，保存后自动更新为确认金额。

前辈版、前辈版 Pilot 和综合版的 6 次预测默认每次 30 秒。建房时和 Demo 设置页均可统一调整或按轮单独设置。

PGG 教师页的「参加者の進捗」按人显示入室学号、当前阶段、最近一次理解题的正确率和答对题数。未交显示「未提出」。逐轮结果也在同一页查看。Demo 教师视角使用相同布局，按入室顺序显示从 D000001 开始的模拟学号。

PGG 预试和正式房间支持多人同时提交出资和预测。每人每轮的出资和预测各自只记录首次受理的答案。

所有预设都可设置边际人均回报率 α。默认值为 0.4，最小值为 0.21，步长为 0.01，允许设置为 1 或更大的值。

[公共品博弈](docs/guide/zh-CN/pgg.md)的前辈版和综合版中，学生看完说明即可答理解题。第 3 题填写全员都不向小组账户转入点数时的个人得分，第 5 题选择超时后的分配方式。第一位学生看完说明时，全班共用的倒计时开始，默认 6 分钟。至少 70 人在场且全员答对，或超时后教师完成集体讲解，全班一起进入事前任务。 Demo 检查完已保存的进度后，即可修改设置、开始或继续实验。

Chen–Sönmez 的实验设置在无人入室时也会自动保存。点击「保存设置」可立即保存。正式实验按房间保存，演示保存在当前浏览器。选择「完全信息」后，学生端上方显示企业优先顺序，下方显示应聘者得分表。拖动 Boston、DA、TTC 即可调整三轮的算法顺序，从左到右依次执行。

在 Chen–Sönmez 实验中，学生入室时就能看到自己的应聘者身份，分组后会看到本人的应聘者编号。

[Chen–Sönmez](docs/guide/zh-CN/matching.md) 正式实验和演示默认每轮 120 秒，可改为不限时。教师可延长 30 秒或确认后倒计时 10 秒收卷。截止时未提交的席位由机器人按得分顺序代填，学生该轮得 0 分，下一轮可继续作答。CSV 分列记录匹配得分和实际得分。

教师使用密钥登录后，可以体验各实验的演示，也可以从教师首页的「房间管理」重新进入已创建的房间。

[图解操作、重新进入与房间管理](docs/guide/zh-CN/classroom.md) · [Demo Model 使用说明](docs/guide/zh-CN/demo.md)

## 开发与资料

技术栈为 Next.js / React / TypeScript，部署使用 Vercel + Neon PostgreSQL，运行环境为 Node.js 24.x。正式实验以独立模块共同维护在 `main` 分支。

新建 Neon 数据库或变更表结构时，确认目标数据库后，在发布前运行 `npm run db:migrate`。本次并发入室优化无需重建已有房间。

PR 中的 **Documentation sync** 检查会提醒日中英 README 及相关指南中遗漏的更新。

- [本地启动、环境变量、部署与验证](docs/guide/zh-CN/development.md)
- [架构与开发约定（英文）](docs/architecture.md)
- [实验材料目录（日文及原始材料）](material/README.md)
- [EMH 原始材料与实施条件（日文）](docs/experiments/emh.md)
- [EMH 实验2 AI 学生程序](ai-emh/README.zh-CN.md)
- [Judgment 原始出处、实施范围与限制](docs/upstream/judgment/README.zh-CN.md)
- [迁移与验证记录（英文）](docs/releases/unified-platform-migration.md)

[GitHub 与问题反馈](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel 项目](https://vercel.com/dkshawns-projects/exp-all-in-one)
