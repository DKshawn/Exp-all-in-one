# Exp-all-in-one

[日本語](README.md) · [中文](README.zh-CN.md) · [English](README.en.md)

面向经济学课堂的实验平台，包含六个实验板块。界面默认使用日语，可通过页眉的地球图标切换为中文或英文。

[教师入口](https://exp-all-in-one.vercel.app/teacher) · [学生入口](https://exp-all-in-one.vercel.app)（教师入口使用独立地址）

## 实验

| 实验板块                      | 内容概览                                                                                                                                                                                                                   | 指南                                                 | 演示                                                           |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------- |
| Double Auction                | 比较连续双向拍卖（CDA）、集合竞价和卖方报价三种交易制度下的价格形成。                                                                                                                                                      | [流程与规则](docs/guide/zh-CN/double-auction.md)     | [Demo Model](https://exp-all-in-one.vercel.app/demo)           |
| EMH                           | 包含固定分红和抽签分红两种资产市场实验，考察信息如何反映在交易价格中。                                                                                                                                                     | [流程与规则](docs/guide/zh-CN/emh.md)                | [Demo Model](https://exp-all-in-one.vercel.app/emh/demo)       |
| Judgement under Uncertainty   | 14 项任务考察人们如何在不确定条件下做判断，涵盖锚定效应、概率推断和后见之明偏差。                                                                                                                                          | [流程与数据](docs/guide/zh-CN/judgment.md)           | [Demo Model](https://exp-all-in-one.vercel.app/judgment/demo)  |
| Stochastic Evolutionary Games | 通过四种模式观察群体策略如何演变，包括协调博弈、纳什需求博弈，以及鹿兔博弈的研究版和邻居对战版。                                                                                                                           | [规则与数据](docs/guide/zh-CN/evolution.md)          | [Demo Model](https://exp-all-in-one.vercel.app/evolution/demo) |
| Public Goods Games            | 通过点数分配研究合作。四步导览介绍两行算式和成员标识。倒计时秒数为红色。前辈版与综合版的五道理解题和事前任务有进度条。事前任务选分后自动跳到下一未答栏。换人后的首道预测题会提示新组已组成。综合版比较固定组与两次换人组。 | [规则与数据](docs/guide/zh-CN/pgg.md)                | [Demo Model](https://exp-all-in-one.vercel.app/pgg/demo)       |
| Matching                      | 包含两项实验。Chen–Sönmez 比较应聘者在不同匹配机制下如何填报志愿，Kojima–Pathak 比较市场规模和志愿表长度各异时，企业如何根据可见的候选人信息决定接受谁。                                                                   | [界面导览、规则与数据](docs/guide/zh-CN/matching.md) | [Demo Model](https://exp-all-in-one.vercel.app/matching/demo)  |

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
    accDescr: 教师创建房间，学生凭代码加入；教师开始实验，学生按提示参加，最后由教师下载结果。
    A["1 · 教师<br/>登录并选择实验<br/>建房并分享代码"]
    B["2 · 学生<br/>填写代码、学号、PIN<br/>加入并等待"]
    C["3 · 开展实验<br/>教师开始<br/>学生参加"]
    D["4 · 教师<br/>下载结果<br/>用于课堂讨论"]
    A --> B --> C --> D
    classDef teacher fill:#eeeefd,stroke:#5456c7,color:#22283d
    classDef shared fill:#f6f7fb,stroke:#6a7287,color:#22283d
    class A,D teacher
    class B,C shared
```

教师创建房间并分享房间代码，学生使用学号和 PIN 加入。公共品博弈的同意书另行办理，学生凭参加券验证后点击「実験説明へ」入房。教师讲解实验规则，结束后可下载结果。

教师使用密钥登录后，可以体验各实验的演示，也可以从教师首页的「房间管理」重新进入已创建的房间。

[图解操作、重新进入与房间管理](docs/guide/zh-CN/classroom.md) · [Demo Model 使用说明](docs/guide/zh-CN/demo.md)

## 开发与资料

技术栈为 Next.js / React / TypeScript，部署使用 Vercel + Neon PostgreSQL，运行环境为 Node.js 24.x。正式实验以独立模块共同维护在 `main` 分支。

PR 中的 **Documentation sync** 检查会提醒日中英 README 及相关指南中遗漏的更新。

- [本地启动、环境变量、部署与验证](docs/guide/zh-CN/development.md)
- [架构与开发约定（英文）](docs/architecture.md)
- [实验材料目录（日文及原始材料）](material/README.md)
- [EMH 原始材料与实施条件（日文）](docs/experiments/emh.md)
- [EMH 实验2 AI 学生程序](ai-emh/README.zh-CN.md)
- [Judgment 原始出处、实施范围与限制](docs/upstream/judgment/README.zh-CN.md)
- [迁移与验证记录（英文）](docs/releases/unified-platform-migration.md)

[GitHub 与问题反馈](https://github.com/DKshawn/Exp-all-in-one/issues) · [Vercel 项目](https://vercel.com/dkshawns-projects/exp-all-in-one)
