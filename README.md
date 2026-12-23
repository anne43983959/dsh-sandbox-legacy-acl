# dsh-sandbox-legacy-acl-030

> **当前版本 0.3.3｜隔离验证通过，待在用户确认的生产合并/重启后生效**：ACL 回退逻辑不变；优雅退出由单击直接关闭升级为版本化清单、显式确认、冻结、清理回读与失败保留。已在独立沙箱 DSH 实例真实加载并完成真 HTTP confirm→appExit(0)，未动生产实例。已知边界：只把 ACL 行为回退为 015 策略（仅能力 SID 允许 ACE、Medium、无 Low 标签/无 Everyone 删除拒绝），不清理已写入磁盘的 ACE；`revokeAclGrants` 内部失败仍不可从旧接口观察；卸载/回滚见文末说明。


## 同一仓库版本说明

本仓库与旧版 `dsh-sandbox-legacy-acl` 共用 GitHub 仓库。当前 `main` 发布面向 DSH 0.3.0 的 0.2.4（包名 `dsh-sandbox-legacy-acl-030`）；旧版 0.2.0 保留在 `v0.2.0` 标签和旧本地副本中，供旧 DSH 实例继续使用。

把 DSH 0.3.0-alpha.1 的 Windows ACL 沙箱退回 0.1.5（015）策略：只写能力 SID 允许 ACE，令牌保持 Medium。
独立于 rc5 home 里的 dsh-sandbox-legacy-acl 0.2.0，互不影响。

## 它改什么

vendor 里是自己的一份 0.3.0 `@deepseek-ai/dsh-sandbox-windows-acl`（含 runner、types、win32-process、lazy-require、subprocess control、koffi 3.1.1），打两处补丁：

| 补丁 | 内容 |
|---|---|
| A | `restrictTokenIntegrity()` 立即返回：子进程令牌不再降到 Low |
| B | `grantWrite()` 只写能力 SID 允许 ACE：不再写 `Everyone:(CI)(DENY)(DC)`，也不再写 Low 强制标签 |

运行时覆盖 provider 的两个点（成对生效，原子安装）：

1. `provider.materializeAclGrant` -> 用 vendor 里补丁过的 `AclWriteGrant` 建授权；
2. `provider.internals.windowsAclRunnerArgs` -> 指向 vendor 里的 runner。

任一前置检查失败就一处不改，并在 `$DSH_HOME/sandbox-legacy-acl-030/report.json` 写明原因。

## 开关

- `DSH_LEGACY_ACL_030=0`：完全不接管（等价于禁用本插件）。

## 安装（030 的某个 profile）

1. `package.json` 的 dependencies 加 `"dsh-sandbox-legacy-acl-030": "link:<本目录>"`；
2. `node_modules/` 下建指向本目录的 junction（或用 `dsh plugin add` 安装）；
3. `cordis.patch.yml` 加：

       - insert:
           - id: sandbox-legacy-acl-030
             name: dsh-sandbox-legacy-acl-030

## 实测（2026-12-12，0.3.0-alpha.1，Node 26.15.0）

同一份 headless profile，`DSH_LEGACY_ACL_030=0/1` 对照，工作区在 `Documents\dsh-acl-test`：

| 项 | 原生（插件关） | 插件开 |
|---|---|---|
| 工作区 ACL | `Everyone:(CI)(DENY)(DC)` + `S-1-4-*` + `Mandatory Label\Low` | 只有 `S-1-4-*:(OI)(CI)(W,D,DC)` |
| 新建文件 | 继承 Low 标签 | 无标签（Medium） |
| 命令 | 成功 | 成功 |

report.json 记录：`apply -> installed -> ace-only workspace grant -> ace-only temp grant -> uninstalled`，preflight 9 项全过，ctor = LocalSandboxProvider。


## 按需确认的优雅退出（0.3.3，替代 dsh-sandbox-sweep 的「关闭DSH」）

侧栏底部「关闭DSH」不再每次弹出确认框：**只有存在需要终止/取消的运行中工作或需要回收的自有 CLI 时才确认；没有这些事项时直接执行优雅清理并正常退出。**

1. `GET /api/sandbox-legacy-acl-030/exit` 读取状态；`POST /exit/prepare` 只读盘点，返回带 `snapshotVersion/snapshotId/digest/requiresConfirmation` 的清单（只含 DSH 会话、后台任务、插件自有 CLI 根及 OS 后代；不扫描、不报告、不终止桌面 Codex/Antigravity app）。
2. `requiresConfirmation=false`：清单中仅有 `idle / action:none` 会话、无后台任务、无自有 CLI 树。前端自动用该快照三项凭据调用 `POST /exit/confirm`，**不显示确认弹窗**，直接进入优雅清理与宿主 `appExit(0)`。若确认前清单变化为仍有运行工作，服务端返回 `SNAPSHOT_STALE`，前端才显示新版本确认框让用户核对。
3. `requiresConfirmation=true`（只看运行中/可操作会话、后台任务、自有 CLI 树；空闲会话本身不触发确认）：用户须显式勾选确认，前端才发送三项版本凭据。协调器冻结新 Advisor 工作并重核，清单变化则发布新版本再次确认。
4. 清单一致才清理：取消/停止并回读工作清空、flush 会话、撤销临时授权、最终重核；全部成功才调用 `appExit(0)`。任一步失败或枚举不可用保留现场、保持冻结、返回报告且不关闭；取消/解除冻结无清理副作用。
   - **确定性终止（0.3.3）**：旧 0.2.4 在清理后最终显式 `process.exit(0)`，所以能干净退出；0.3.0–0.3.1 改成只调用合作式 `ctx.get("appExit")(0)`，官方 `shutdown()` 在 `dispose` 完成后会撤销强退定时器、仅设 `process.exitCode=0`，残留引用句柄会让 Node 只断开页面而不退出。0.3.3 移除补丁式看门狗，恢复旧版的结构性终止语义：只有在全部清理与回读已成功、响应已安排返回后，才无条件、幂等地调用 `process.exit(0)`；不依赖 `appExit`、dispose 或自然排空。失败/取消路径永不调度终止。真实子进程回归覆盖“清理成功但仍有 interval 句柄”的情况，确认以退出码 0 结束。
5. 自有进程只按已登记的 PID＋OS 创建时间＋父子链清点与回读，根退但后代残留仍算失败；桌面 app 不归退出流程管理，即使检出也不进入清单、不提示、不终止。旧 `/close` 路由不注册。

验证基线：0.3.3 生产源码测试 14/14（含纯空闲清单自动确认直退、SNAPSHOT_STALE 新增运行工作转人工确认、真实子进程清理成功后即使有残留句柄仍确定性退出码 0、失败/取消路径不终止）；关闭功能由用户重启后验收。

## 回滚

删掉 patch 里的 insert 行并移除依赖即可；已写入磁盘的 ACE 不在本插件职责内（需要时用 `icacls` 手工清理或 dsh-sandbox-sweep）。
