# dsh-sandbox-legacy-acl-030

> **当前版本 0.2.4｜030（0.3.0-rc.2）当前使用基线**：已在 030 运行环境实载（含侧栏关闭/退出 0；实测记录见下，环境记录为 2026-12-12 / Node 26.15.0）。未发现已知阻断性缺陷；已知边界：只把 ACL 行为回退为 015 策略（仅能力 SID 允许 ACE、Medium、无 Low 标签/无 Everyone 删除拒绝），不清理已写入磁盘的 ACE（需 icacls 手工处理），卸载/回滚见文末说明。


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


## 优雅退出（替代 dsh-sandbox-sweep 的「关闭DSH」）

插件 0.2.0 起自带一个优雅退出入口，不再需要迁移 sweep：

- **UI**：侧栏底部（`sidebar.footer.action`）的「关闭DSH」按钮，样式对齐 `dsh-sandbox-sweep` 的关闭按钮（38px、14px/500、danger 红、电源图标）；**单击即关闭，无二级确认**，关闭中显示「正在关闭…」。
- **HTTP**：`POST /api/sandbox-legacy-acl-030/close`，返回关闭报告。
- **关闭流程**：fence → 停止各会话工作 → 逐个 `sessions.flush` → `provider.revokeAclGrants()`（撤销本插件建立的 temp 授权、删除私有 temp 目录；工作区 ACE 作为复用缓存保留）→ 2.5 秒后走宿主 dispose 链（loader/root/fiber/scope）→ `process.exit(0)`。与 `dsh-sandbox-sweep` 完全一致，退出码为 0，启动器不会把退出记为崩溃。

实测（2026-12-12，0.3.0-alpha.1，Node 26.15.0）：

```
POST /api/sandbox-legacy-acl-030/close -> 200
{"steps":[{"name":"fence"},{"name":"stop sessions"},{"name":"flush sessions"},{"name":"revoke temp grants","ok":true}],"errors":[]}
stdout: [sandbox-legacy-acl-030] shutdown: loader.dispose ... | exit(0)
进程在 SIGTERM 后退出；boot payload 里可见 dsh-sandbox-legacy-acl-030/client.js
```

注意：按钮在侧栏底部；若侧栏收起，先展开侧栏。

## 回滚

删掉 patch 里的 insert 行并移除依赖即可；已写入磁盘的 ACE 不在本插件职责内（需要时用 `icacls` 手工清理或 dsh-sandbox-sweep）。