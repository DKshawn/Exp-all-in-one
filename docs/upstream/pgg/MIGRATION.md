# 公共財ゲーム迁移核对

2026-12-04，Windows 本地评审。平台基线为 `4740e9ef2c50985c458b2ccbcd187906bd2a765e`，与当日只读核对的 GitHub main 一致。来源 [DKshawn/Public-Goods-Games](https://github.com/DKshawn/Public-Goods-Games/commit/5456c3e9313594d462e2ed5452383b77af1fbb3d) 的 main 与当日唯一远端分支 main 均为 `5456c3e9313594d462e2ed5452383b77af1fbb3d`。独立主检出另有未跟踪的 AGENTS.md 和 materials/。本地 codex/seg-teacher-dashboard 指向同一提交。独立 codex/two-practice-rounds 工作树中 README、SETTINGS、TESTING、app.js、game.py、server.py、style.css、verify.py、verify_rules.py 有未提交变化。基线只做一次练习；此次采用后者实际实现的两轮练习、逐轮结果确认及单击提交。原文继续留在原仓。下表为读取的工作文件字节 SHA-256，可与该未提交快照复核。

| 文件 | SHA-256 |
|---|---|
| SETTINGS.md | 9a8c94961e0bb1fb3474336e602c1c22e442beaf1e3242f097e751bc13333db9 |
| TESTING.md | f4f7187a6595f2c53b4d1f4fbeb0892d2898884dcdb83c5fe893e63683717173 |
| SOURCES.md | 413acb4e4aecc6c6fa1535ca32f5eea1ae21f2e62684e776d23eec329d94c47c |
| game.py | 6597df3df0b1e3532c97c489e8788efe5e7609149b7c2f75fc11c740e92648a9 |
| server.py | e929afcfa780b429aace5339927a0d02ce39e1992be66b4a469bf82b6962dea2 |
| app.js | b29161eb0272ec00d2559abac08c7bae5e4fe7caa270ba278e1ad7e82b201e20 |
| dashboard.js | 39f6160d27b57bbf056d0e122ebcd831ecac145e694776e34deee17a66a66add |
| style.css | 799042679088da5f5250657520aed68b94c03ba8b4e72a77fceb0492dd55bb33 |
| analyze.py | acda6b1e73e102bcc67cbeaf054ffdf1893ce4191dc6a8c8141ebf40684c05ca |
| verify_rules.py | 0af6ffc33bddd8735be2a060f666119a5e992776e0518581f48602cb0a0b1a6c |
| verify.py | aba8c30486bac69e7fe5d20cf2953ba447b9acc256333017212102dfe1bd4608 |

## 对应实现

| 源文件 | 平台实现与边界 |
|---|---|
| game.py、verify_rules.py | src/experiments/pgg/rules.ts、random.ts、tests/pgg.test.ts。按 Python 整数种子的 MT19937、拒绝采样、洗牌与平分处理实现；冻结别名的安全随机数独立于实验种子。 |
| server.py | src/experiments/pgg/server/{service,schema}.ts。房号通过公共注册表预留，使用平台事务、数据库时钟、教员登录、房间恢复口令和分角色 HttpOnly Cookie。每房、每轮、每人唯一投票键，结算和R9交换在行锁内完成。 |
| app.js、dashboard.js、index.html、style.css | src/experiments/pgg/components/。沿用日文研究文案与按键、分组反馈、历史和Dashboard；装入平台页面与Header，样式限定在模块内，使用平台客户端。没有引入原 HTTP 服务、SQLite 或 Bearer/localStorage 凭据。 |
| analyze.py | scripts/pgg-outcomes.py。读取匿名JSON，筛选R5–8均值>4且完整、R9仍留组者，输出R9–16首次观测的主动0、原分配与窗口完整性；不估计因果效应。 |
| SETTINGS、TESTING、SOURCES | 三语 docs/guide/*/pgg.md；沿用研究草案中的既有配置与未定事项。独立项目的历史容量、视觉报告与本次验收分开。 |

所有 PGG 结果留在新增 pgg_* 表。旧实验表、房号和凭据继续按原协议读取；全局注册表扩充允许的实验类型。Demo 有独立 D- 房号空间，无公共注册表条目，不接受真实房参加券、教师导出或跨房凭据。已入室学生用原浏览器的房间 Cookie 恢复；撤回后不再允许使用该会话或已消耗的票券。离线旧服务与平台数据库之间没有数据迁移接口。计时使用数据库时钟，页面读写时按持久化的到期时间追赶；无人访问时不需要另一个 Python 服务或后台定时进程。研究用同意文案保持日文，日中英指南各自说明暂定参数。

## 后续退役候选

经研究方验收、切换新招募入口后，可以停用独立站面向新场次的 /teacher、/、/demo 及 Python HTTP 启动入口。此前发出的独立房号、参加券和浏览器会话仅能用于其原系统。建议先冻结独立仓库为只读历史，并单独保留未提交的两轮练习工作；源素材、审批记录、备份和历史数据库的保管期限由数据责任人确认。旧链接／书签、分发渠道、仍在进行的场次、历史数据访问需求和撤回事宜须由项目方核对。此次没有退役入口、归档源仓、复制既有数据或执行删除。

[本地合成验收与复核命令](VERIFICATION.md)
