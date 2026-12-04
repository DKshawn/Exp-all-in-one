# 公共財ゲーム本地合成验收

2026-12-04，Windows，`codex/pgg-native` 评审工作树。来源提交、未提交的两轮练习实现及文件校验值见[迁移核对](MIGRATION.md)。Chrome 访问本机回环地址，数据写入独立 PGlite 目录。正式审批路径使用临时合成资料。

## 入口与实验结果

| 验收 | 结果 |
|---|---|
| 教师与学生 | 使用平台教师登录和实验卡片创建研究房；学生在首页输入六位房号，阅读日文同意书、凭单次票券入场，完成两轮练习、理解题及两项事前测量。教师用房间口令重新进入，查看 R8/R9 教师面板并下载匿名 JSON。 |
| 150 席 × 24 轮 | 两个独立 Chrome 会话分别充当教师和学生。学生在 R1、R9 实点；R9 随后同时发起其余 149 个有独立房间凭据的 HTTP 提交，其他轮次最多并发 12。教师在收齐后推进中间轮次。 |
| 缺答与主动 0 | R24 故意留一席，提前结算被拒，等待 10 秒作答到期。全程 194 笔主动 0，1 笔缺答为 null；缺答所在组五人的得分均为空。 |
| R9 与匿名反馈 | 最后一次导出含 150 席、300 笔练习、3,600 笔正式人轮。独立 Python 对照依据导出种子复现 15 对分配，A、B、C 各 5 对，本次移动 18 人。逐一核对候选池、归组、720 个组轮的成员和收益。R9 学生看到的上轮反馈与其 R8 组一致。暂定 H1 描述表有 111 行。移动人数及 H1 行数随合成样本种子而变。 |
| 恢复、权限与兼容 | Chrome 中断网络并确认请求失败，恢复网络后刷新，仍显示先前提交的 0；再次提交返回 409。覆盖跨房凭据、拒绝学生导出、Demo 与研究导出隔离、撤回、计时暂停和恢复，以及带旧实验房间的注册表增量升级。 |
| Demo | 从教师的实验选择进入；检查拒绝及接受同意、键盘提交、两轮练习、切换教师面板和结束。320、390、1280 像素宽检查同意入口及页面横向溢出。发现快速跳过理解题再确认开始可能带入旧版本，已让两个操作等待状态刷新；有延迟控制的浏览器回归覆盖此顺序。 |

## 复核命令

从评审工作树执行。浏览器运行时清空 `DATABASE_URL`、`LOCAL_DATABASE_URL`、`REALTIME_DATABASE_URL`，设 `LOCAL_ONLY=1`、`PGLITE_DATA_DIR` 为仅限本次测试的新目录，使用本地随机生成的临时教师密钥。服务器使用 `TEACHER_ACCESS_KEY`，浏览器测试通过 `VERIFY_TEACHER_KEY_FILE` 读取同一临时值。正式模式验收另外需要服务器的 `PGG_FORMAL_APPROVAL_JSON`，测试填入六项明确标注的合成资料，字段见[中文指南](../../guide/zh-CN/pgg.md)。浏览器进程设 `E2E_BASE_URL=http://127.0.0.1:3427`、`E2E_CHANNEL=chrome`、`PGG_E2E_FORMAL_FIXTURE=1`。

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
node_modules/.bin/tsx.cmd --test --test-concurrency=2 tests/*.test.ts
node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3427
```

在第二个终端执行浏览器验收与来源复核。最后两个 Python 命令只需读取合成导出；规则对照另外读取独立评审工作树的 game.py。

```powershell
node_modules/.bin/playwright.cmd test --project=chromium --workers=1 tests/e2e/classroom.spec.ts tests/e2e/demo-selection.spec.ts tests/e2e/emh-exp2.spec.ts tests/e2e/evolution-memo-v3.spec.ts tests/e2e/judgment-teacher.spec.ts tests/e2e/pgg.spec.ts
node_modules/.bin/playwright.cmd test --project=chromium --workers=1 tests/e2e/pgg.spec.ts
python.exe -B -X utf8 scripts/verify-pgg-export.py .data/pgg-verification/synthetic-export.json C:/Users/dksha/Documents/project/Public_Goods_Games/private/reviews/two-practice-rounds
python.exe -B -X utf8 scripts/pgg-outcomes.py .data/pgg-verification/synthetic-export.json
npm.cmd run docs:check -- --base 4740e9ef2c50985c458b2ccbcd187906bd2a765e --head HEAD
```

构建、类型检查和 ESLint 通过。单元及集成测试共 500 项，497 通过，3 项既有测试需要独立 PostgreSQL 服务，本机跳过。首次默认并发测试与构建同时运行时 Windows Node/V8 进程异常退出；单独复跑相关套件 8 项通过，全套限制为两个测试进程后通过。四项既有实验与共享入口的 17 个 Chrome 场景、PGG 的 2 个场景在同一次运行中全部通过。加入显式离线探测后，PGG 两项独立复跑通过。

最后一次浏览器下载的合成 JSON 的 SHA-256 为 `6100b6d39c722591e17d805f15a56345e8d5eb4c63312fbcab4b1a8983753651`。评审工作树的 `.data/pgg-verification/` 留有该导出、浏览器日志、单测日志与 H1 输出，均在 Git 之外。

本次验收覆盖同机 Chrome、HTTP 客户端及 PGlite。未测 150 台实机、全程自然等待 24 轮、校园网络、云端多实例或真实参与者；尚无机构正式批准、支付或真实撤回流程的实地验收。
