# 任务：常驻桌面辅助进程（第 4 项）与去掉固定等待（第 5 项）

工作目录 `D:\codex-学习软件mcp`，当前版本 0.3.0。先读 `UPGRADE-REPORT-2026-12-02.md`、`src/desktop.ts`、`src/proteus.ts`、`scripts/desktop.ps1`、`tests/*.ts`。

## 背景（实测数据）

每次 `desktop()` 调用都要新启动一个 `powershell.exe`，并重新执行 `Add-Type` 编译 C#。实测每次调用的 `helperElapsedMs` 都在 2000～2400ms，无论是截图、点击还是读菜单；一次 `exportNetlist` 调用十几次辅助程序，约 30 秒。目标是把单次调用开销降到 100ms 以内。

## 与另一位开发者并行，必须遵守

另一位开发者（Claude）正在同一目录里做“画布坐标标定”和“元件引脚几何库”。

1. **不要创建、修改或删除**以下文件：`src/canvas.ts`、`src/parts.ts`、`data/` 目录、`scripts/canvas-*.ps1`、`scripts/canvas-*.mjs`、`examples/edif-poc/`、`tests/canvas.test.ts`、`tests/parts.test.ts`。
2. 保持 `desktop(action,args,app)` 的函数签名、各 action 的名称、参数和返回 JSON 结构**完全兼容**。对方的代码会通过它调用 `screenshot`、`click`、`batch`、`menu`、`menus`、`inspect`、`keys`、`invoke`、`set_value`。
3. 全局互斥锁 `Local\KeilProteusMcpDesktop` 必须**按请求获取、请求结束立即释放**，常驻进程绝不能在整个生命周期里一直占着它，否则一次性调用模式会永远卡住。
4. **在用户明确告诉你“Claude 已完成”之前，不要在真实的 Proteus 或 Keil 窗口上做任何操作或测试**，否则会和对方抢鼠标。在此之前只做单元测试，以及不涉及 GUI 输入的测试，比如常驻进程的启动、协议、超时、崩溃重启、`dpi_probe`、`black_probe`。
5. `scripts/desktop.ps1` 里有一处已修复的 bug，必须保留：

   ```powershell
   $steps=@(if($r.action -eq 'batch'){$r.actions}else{$r})
   ```

   旧写法 `$steps=if(...){@($r.actions)}else{@($r)}` 会把单元素数组拆开；PowerShell 5.1 下单个 JSON 对象的 `.Count` 是空值，导致 `proteus_click`，以及只有 1 个动作的 `proteus_batch_actions`，全部报 “Expected 1..24 actions”。请补一个回归测试覆盖这两种情况（可以把计算步骤数的逻辑抽成函数测试，或者用 `-DryRun` 之类的方式，不发送真实输入）。

## 第 4 项：常驻辅助进程

- 新增常驻模式：Node 侧启动一个长期运行的辅助进程，进程内只执行一次程序集加载和 `Add-Type`，然后循环从 stdin 读取请求、向 stdout 写回结果，每条请求和响应各占一行 JSON。可以继续用 `powershell.exe -STA`，把现有 `switch($r.action)` 的逻辑包进循环，这样改动最小、风险最低；也可以用 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 编译出一个 exe。请在报告里说明选择的理由。
- 每个请求带唯一 `requestId`，响应必须带回相同的 `requestId`，不匹配就视为协议错误。Node 侧对请求排队，一次只处理一个。
- 单个请求超时（沿用 `config.desktopTimeoutMs`）时：杀掉辅助进程，下一个请求自动重启，并对当前请求返回错误 `Desktop operation timed out; helper restarted; UI state unknown`。部分完成的输入绝不能自动重试。
- 辅助进程崩溃、意外退出、输出无法解析时，同样重启，并把错误报给当前请求。
- 现有 `desktop.ps1` 是在启动时根据请求选择目标进程的，常驻后每个请求都要**重新查找**目标进程和窗口句柄，不能缓存旧的窗口句柄。
- DPI 感知（`SetProcessDpiAwarenessContext`）在进程启动时设置一次即可。
- 保留一次性调用模式作为回退：环境变量 `EDA_MCP_HELPER=oneshot` 时使用旧的每次启动方式。默认使用常驻模式。
- MCP 服务退出时要清理辅助进程，不能留下孤儿进程。
- `helperElapsedMs` 保留，另外新增 `helperMode: 'persistent'|'oneshot'`。

## 第 5 项：去掉固定等待

- `batch` 目前每一步之后固定等待 `max(双击时间+50, settleMs)`。改为：只有当下一次点击和上一次点击**在双击判定矩形之内**（`SM_CXDOUBLECLK`/`SM_CYDOUBLECLK`，用 `GetSystemMetrics` 获取）、并且都是同一个鼠标键时，才需要等够双击时间；其他情况只等很短的稳定时间（默认 60ms，可配置）。目的是不让两次相邻的单击被误识别成双击。
- 在稳定等待期间，用 `WaitForInputIdle` 或者检测目标窗口消息队列空闲来判断，不能只靠固定的 sleep。如果判断不出来，就退回到最短等待。
- `settleMs` 参数保留，含义改为“最短等待时间”，最小值从 100 降到 20。
- `click` 后的 `delay(250)`、`proteus.ts` 中各处固定的 `delay(...)`：能改成“轮询状态直到满足条件、超时上限不变”的就改。例如 `exportNetlist` 里每次 `control()` 都做一次完整 `inspect`，可以合并或减少。每一处修改都要说明是否影响安全校验。
- 不能削弱任何安全检查：前台进程、窗口矩形、模态对话框、遮挡、光标位置回读、截图令牌、固件哈希。

## 交付

1. `npm test` 全部通过，并附完整输出。
2. 一个基准脚本 `scripts/bench-helper.mjs`：分别用 oneshot 和 persistent 模式连续执行 20 次 `dpi_probe`，再各执行 20 次针对 Proteus 的 `inspect`。后者只读不输入，但仍要等用户确认 Claude 完成后再运行，未运行就在报告里注明。输出中位数和 P95 耗时。
3. 报告 `UPGRADE-REPORT-4-5.md`：每一项的状态、改动的文件、遵守并行约束的说明、还没在真实 GUI 上验证的事项。没实际运行过的验证，不要写成已验证。
4. 版本号改为 0.4.0。
