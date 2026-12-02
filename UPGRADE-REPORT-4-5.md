# 第 4、5 项改进报告：常驻辅助进程与条件等待

工作目录：`D:\codex-学习软件mcp`。版本：0.4.0。日期：2026-12-02。
依据：GPT-TASK-4-5.md。本报告仅描述本轮，不沿用上一轮的真实 GUI 验证作为新版验收。

## 状态

| 项目 | 状态 | 说明 |
|---|---|---|
| 第 4 项：常驻辅助进程 | 实现完成，非 GUI 验证通过 | 默认 persistent，保留 EDA_MCP_HELPER=oneshot；请求队列、requestId、超时/退出/坏 JSON/编号不符恢复、父进程生命周期均覆盖测试。真实 GUI 操作待用户确认 Claude 完成后验收。 |
| 第 5 项：条件等待 | 实现完成，逻辑及非 GUI 回归通过 | 邻近同键点击才等待双击保护；WaitForInputIdle、状态轮询代替盲等。未实际点击或运行仿真，因此未宣称 GUI 行为已验证。 |
| 单元素数组回归 | 完成 | click 与单动作 batch 的两种辅助模式均执行真实 PowerShell dryRun，均为 count=1、inputSent=false。共享 Get-DesktopSteps 使用任务书指定的数组写法。 |
| 基准脚本 | 完成，探针基准已运行 | 两种模式各 20 次 dpi_probe；inspect 基准未运行。 |
| 版本及报告 | 完成 | package.json、package-lock.json、MCP server 版本改为 0.4.0；npm test 完整输出见下文。 |

## 并行约束

本轮没有创建、修改或删除 src/canvas.ts、src/parts.ts、data/、scripts/canvas-*.ps1、scripts/canvas-*.mjs、examples/edif-poc/、tests/canvas.test.ts、tests/parts.test.ts。

没有操作或测试真实 Proteus/Keil 窗口：未打开工程、未激活窗口、未截图、未读取真实窗口 inspect、未移动鼠标或发送按键。只运行无 GUI 输入的探针、mutex 检查、dryRun、合成协议故障测试、父进程生命周期测试，以及现有单元测试。MCP 握手测试的 installation_check 只检查软件文件存在，非法工程调用在路径检查阶段被拒绝。

没有重启用户正在运行的 MCP 客户端，没有创建子代理，也没有修改另一位开发者的文件。

## 选择与架构

选择长期运行的 powershell.exe -STA，而非另写完整 EXE：复用已存在的 UIA、P/Invoke、DPI、窗口和安全检查代码，避免同时改写两套 Windows GUI 实现。

- scripts/desktop.ps1 启动时加载程序集、编译 C#、设置 DPI 一次；新增 -Persistent 开关，循环读取 stdin 的单行 JSON。
- 每个请求重新执行目标进程/窗口查找，不缓存 HWND。Local\KeilProteusMcpDesktop 在请求内获取、finally 释放；探针本身不需要真实窗口。
- src/helper.ts 使用唯一 UUID requestId，响应编号必须一致，且必须带 result。Node 只允许一个请求在途；并发调用进入队列。
- JSON 原样嵌入响应 envelope，避免 PowerShell 将空数组或单元素数组拆开；Unicode、空数组和单元素数组已测试。
- 发生超时、异常退出、坏 JSON、编号错误时杀掉失效子进程，当前请求报错，下一条请求惰性创建新辅助进程。失败输入从不自动重放。
- 超时沿用 config.desktopTimeoutMs，计时从出队派发开始，包含冷启动时间；排队时间不消耗该请求的执行预算。对象结果 helperElapsedMs 记录整个 desktop() 调用时间，可能包含队列等待。
- 超时消息严格使用 `Desktop operation timed out; helper restarted; UI state unknown`。这里 restarted 指旧进程已废弃，下一请求惰性重启，不会替用户重试本次动作。
- 正常 shutdown、beforeExit、SIGINT/SIGTERM 清理辅助进程；Windows C# 后台线程持有父进程句柄并等待退出，Node 被强制终止时也会结束辅助进程。正常和强制退出已用真实 PowerShell 子进程测试。
- EDA_MCP_HELPER=oneshot 保留原 -Request Base64 一次性入口。desktop(action,args,app) 签名、原有 actions、参数及结果主体兼容。
- 对象结果新增 helperMode，保留 helperElapsedMs。menus 等数组保持原 JSON 数组形状，不增加外层包装；这些数组以前就没有可序列化的耗时字段。
- desktop.ps1 保存为 UTF-8 BOM，避免 Windows PowerShell 5.1 将脚本中的中文常量按本地编码误读；协议输入输出为 UTF-8。

## 逐处等待修改与安全影响

| 位置 | 原行为 | 新行为 | 安全影响 |
|---|---|---|---|
| desktop.ps1 batch | 每步至少等待双击时间+50 或 settleMs | 最短稳定等待默认 60ms，允许 20–1000ms；下一点击同键且落在 SM_CXDOUBLECLK/SM_CYDOUBLECLK 判定矩形内时，等待剩余双击时间 | 等待后重新检查前台 PID、矩形、模态状态、遮挡、光标位置；不省略原检查 |
| batch 双击保护 | 所有点击统一慢等 | 使用 GetSystemMetrics(36/37) 与系统双击时间、已流逝时间计算；不同按钮/距离远/时间窗结束无需额外双击等待 | 保留显式 double 的两次输入，不将普通连续单击意外合成双击；真实 GUI 待测 |
| 原生稳定等待 | 固定 Sleep | 循环查询 Process.WaitForInputIdle(0)，达到最短等待且空闲即可结束；不支持时退回最短等待；已支持但忙时到最大等待退出 | 输入空闲仅用于时序优化，不作为电路成功证明 |
| 前台焦点 | 固定 200ms，回退重试固定 250ms | 轮询前台 PID，分别保留 200/250ms 的等待上限；目标已在前台时立即完成 | 焦点不符仍拒绝输入 |
| 鼠标位置 | 固定等 40ms 后回读 | 输入空闲检查及最短 20ms 后回读 | 仍拒绝被裁剪/移动的光标，不绕过位置回读 |
| screenshot | 依赖焦点固定延时 | 最短 20ms、最大 200ms 输入空闲等待后截图 | 窗口、DPI、截图令牌逻辑保留；内容完整性仍需真实 GUI 验证 |
| click inspectAfter | Node 固定 delay(250) | 原生 click 等最短 60ms、最多 250ms 的空闲条件；需要 inspect 时立即读取 | 单击前检查保持，返回 verified=false 语义保持 |
| 元件 OK / Cancel | delay(250) / delay(150) | 相同等待上限内轮询对话框变更/关闭；超时中止，引用位号仍核对 | 未就绪时不继续加载固件，SHA256 和属性回读保持 |
| 仿真状态 | 操作后 delay(800) | 最多 800ms 等待预算内轮询控件/菜单状态；异常对话框停止等待并返回 unknown | 不凭输入已发送宣称仿真成功 |
| 打开工程 | 10 次每次先等 800ms | 立即检查标题，最多 8000ms 等待预算；只有目标窗口尚未出现的错误可继续轮询 | 协议、超时和其他错误不会被吞掉后重试 |
| 保存 | delay(400) | 最多 400ms 等待预算内检查时间戳与对话框 | 原工程备份、标题/项目绑定和保存验证保留 |
| 网表文件完成 | 循环固定等待 200ms | 条件轮询完整解析和内容稳定，保留至少 200ms 稳定观察窗口，最多 8000ms 等待预算 | 新文件、GBK 解析、对话框检查、自定义路径及备份保持 |
| exportNetlist control | 每个按钮前完整 inspect | 本轮保留 | 未合并检查，避免在尚未完成真实 GUI 验收时削弱弹窗/选择器唯一性验证；常驻模式已去掉重复进程启动成本 |

轮询中的 sleep 是短轮询间隔，不是每步固定的大延时。轮询预算不能中断正在执行的一次底层 UIA 调用；单次辅助请求仍由 desktopTimeoutMs 约束。没有宣称整个复合流程具备严格同等毫秒级墙钟上限。

## 修改文件

新增：
- src/helper.ts：常驻进程、队列、协议、失败隔离及生命周期管理。
- src/poll.ts：只重试读取、不吞安全异常的状态轮询。
- scripts/bench-helper.mjs：两模式探针和受确认约束的 inspect 基准。
- tests/helper.test.ts、tests/lifecycle.test.ts、tests/poll.test.ts。
- tests/fixtures/helper-fixture.mjs：模拟坏 JSON、错编号、崩溃、挂起；不访问 GUI。
- UPGRADE-REPORT-4-5.md。

修改：
- src/desktop.ts：模式切换、统计、退出清理、批次默认值、去掉 click 固定等待。
- scripts/desktop.ps1：常驻分发、父进程退出监视、条件等待、共享步骤数组逻辑和无输入测试入口。
- src/proteus.ts：读取状态轮询，保留所有路径/固件/备份校验。
- src/server.ts：版本 0.4.0、settleMs 最小值及默认值和描述。
- tests/desktop.test.ts、tests/mcp.test.ts：原生探针、数组/Unicode、互斥释放、单动作回归、工具 schema。
- package.json、package-lock.json、README.md。
- dist/ 为 TypeScript 构建产物。

证据：artifacts/bench-helper-4-5.json、artifacts/upgrade-4-5-npm-test.txt。本轮未更新旧版 0.3.0 压缩包。

## 基准结果

只执行 `node scripts/bench-helper.mjs`，无 GUI 操作。每种模式 20 次 dpi_probe。单位毫秒：

| 模式 | 次数 | 首次（含冷启动） | 中位数 | P95 |
|---|---:|---:|---:|---:|
| oneshot | 20 | 1224.294 | 1154.482 | 1189.492 |
| persistent | 20 | 1060.999 | 0.796 | 5.742 |

P95 使用 nearest-rank；20 次中只有第一次冷启动，因此 P95 不代表冷启动耗时，首次数据单列。常驻模式探针达到 100ms 内目标，但不能据此承诺 inspect、截图、点击、导出网表或整体绘图都低于 100ms。

inspect 基准未运行。只有用户明确说 Claude 已完成后，才执行：

```text
node scripts/bench-helper.mjs --inspect --claude-complete --pid=<实际 Proteus PID>
```

脚本参数只用于防误操作，不能替代用户授权；本轮没有使用该标志。

## 仍需真实 GUI 验收

- 窗口关闭/重开和多个窗口时，每请求重新绑定是否正确。
- 常驻与一次性模式交替执行真实操作时的互斥、焦点、遮挡和弹窗保护。
- 距离近/远、同键/异键、显式双击、单动作批次、Esc 后点击的实际 Proteus 行为。
- WaitForInputIdle 对 Proteus 自绘画布的就绪判断，是否需要调整默认最短 60ms。
- 元件查找后对话框标题变化、OK/Cancel 过渡是否能在原有 250/150ms 等待预算内满足；不同语言/版本应验证，不能靠超时后盲目继续。
- 固件加载/回读、仿真状态、保存时间戳和网表稳定检测在真实流程中的行为。
- 真正 GUI 调用中辅助进程超时或崩溃后，部分输入状态检查与恢复；当前故障测试使用合成协议进程，没有故意挂死 Proteus。
- oneshot/persistent 各 20 次 inspect，以及真实 exportNetlist 耗时；未宣称真实导出已从 30 秒降到某个值。

## npm test 完整输出

最终本机结果：34 项通过，0 失败，0 跳过。

```text

> keil-proteus-mcp@0.4.0 test
> npm run build && node --test dist/tests/*.test.js


> keil-proteus-mcp@0.4.0 build
> tsc

✔ batch accepts window-relative coordinates and Escape (3.4484ms)
✔ batch rejects out-of-window, fractional and oversized input before dispatch (0.7796ms)
✔ locks reclaim exited owners, preserve live/invalid owners, wait and release on errors (677.899ms)
✔ allowed skips absent roots but still denies escapes and reports all absent (4.9398ms)
✔ build errors, warnings and missing summary are distinguished (1.9133ms)
✔ unknown simulation state is not success (0.5668ms)
✔ encoding, backup and stale edit protection on Chinese/space path (122.1439ms)
✔ deny outside allowedRoots and preserve UTF16 BOM (5.491ms)
✔ timeout terminates an owned child process (133.3919ms)
✔ failed build receipts and modified artifacts are rejected (20.0688ms)
✔ unexpected dialogs including a missing-model error block inputs (0.5889ms)
✔ persistent JSON preserves empty and one-element arrays (1495.9814ms)
✔ native mutex is released between requests and oneshot can coexist with idle persistent helper (3690.2399ms)
✔ PowerShell single click and single-element batch remain arrays without GUI input (3591.1894ms)
✔ double-click guard applies only to nearby same-button clicks within time window (25.9529ms)
✔ native bitmap check detects fully black and even one non-black pixel (23.124ms)
✔ desktop script parses and inspect uses cached fields and a generic list (591.164ms)
✔ native DPI initialization runs before coordinate queries (8.6055ms)
✔ helper serializes concurrent requests, preserves Unicode and reuses a process (263.4571ms)
✔ helper never retries failed input; timeout, exit and protocol faults restart next request (1347.6753ms)
✔ closing helper cancels in-flight and queued work (174.601ms)
✔ native helper exits after normal parent shutdown and abrupt parent death (4139.8586ms)
✔ cleanup defaults to listing, excludes locks and recent/foreign files, deletion is explicit (61.4479ms)
✔ packaging allowlist excludes admin token, personal projects and symlinks (15.2061ms)
✔ recovered sequence generator refuses undefined and relative roots without creating directories (3383.2376ms)
✔ keil: real stdio handshake, tools and call (1347.3435ms)
✔ proteus: real stdio handshake, tools and call (1165.3499ms)
✔ GBK SDF parses quoted part values and composite pins (62.3463ms)
✔ pin aliases match whole slash segments and reject prefixes (0.3953ms)
✔ connection verifier distinguishes missing, unknown, isolated and wrong networks (0.7361ms)
✔ export menu resolves localized names without a command constant (0.6771ms)
✔ power net attributes and terminal/reference rows are not component pins (0.3592ms)
✔ poll reads immediately, exits on readiness, and reports timeout without claiming success (26.1997ms)
✔ poll never retries safety or protocol exceptions (1.0018ms)
ℹ tests 34
ℹ suites 0
ℹ pass 34
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 9761.9861

```
