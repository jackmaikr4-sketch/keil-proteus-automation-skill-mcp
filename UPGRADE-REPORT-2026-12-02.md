# Keil / Proteus MCP 0.3.0 改进报告

日期：2026-12-02。工作目录：`D:\codex-学习软件mcp`。

## 逐项状态

| 项目 | 状态 | 改动文件 | 验证与边界 |
|---|---|---|---|
| 1 DPI | 完成 | scripts/desktop.ps1；tests/desktop.test.ts | 启用 PER_MONITOR_AWARE_V2，失败回退 SetProcessDPIAware，再读取实际状态。本机探针返回 dpiAware=true、1920×1080。截图附带 dpiAware。混合 DPI 多显示器切换未验证。 |
| 2 网表导出 | 完成 | src/netlist.ts、src/proteus.ts、src/server.ts；tests/netlist.test.ts、tests/mcp.test.ts | 按名称匹配导出/编译网络表中英文菜单，无硬编码 59。GBK CSV 解析，核对段落记录数量，支持电源网附加属性与 PT/PR/GT 标签行。唯一中间文件避免误读旧文件；自定义输出遵守 allowedRoots 并备份。实际导出成功，27 个元件、61 个网络。 |
| 3 连接校验 | 完成 | src/netlist.ts、src/proteus.ts、src/server.ts；tests/netlist.test.ts、tests/mcp.test.ts | 新工具先导出再检查，纯函数测试复合引脚别名、歧义、缺失、孤立、不同网络。通过真实 stdio MCP 校验示例两组晶振/复位连接，返回 verified=true。 |
| 4 allowedRoots | 完成 | src/common.ts；tests/common.test.ts | 仅跳过 ENOENT 的根目录；其他访问错误不吞掉。全部不存在时报明确错误，原真实路径/越界校验保留。 |
| 5 自动锁回收及等待 | 完成 | src/common.ts、src/server.ts；tests/common.test.ts | process.kill(pid,0) 仅 ESRCH 视为已退出；未知/权限不明/坏 JSON 保守拒绝。新增第三参数 {waitMs}，200ms 重试。固件工具 waitMs=130000。测试退出进程回收、活锁拒绝、等待、超时和异常释放。 |
| 6 点击默认值 | 完成 | src/desktop.ts、src/server.ts、README.md；tests/mcp.test.ts | inspectAfter 默认 false，可显式 true，原截图令牌及原生点击保护不变。真实工具发现检查默认值。 |
| 7 inspect 性能 | 完成 | scripts/desktop.ps1；tests/desktop.test.ts | List 替换数组累加，CacheRequest 缓存 8 项属性，inspect 读 Cached。真实 Proteus inspect 已运行成功；没有做受控前后耗时基准。 |
| 8 PrintWindow | 完成 | scripts/desktop.ps1、src/desktop.ts、src/server.ts；tests/desktop.test.ts、tests/mcp.test.ts | captureMode 默认 screen；window 用 PrintWindow(...,2)，false 或全黑回退 CopyFromScreen。原生黑图检测测试通过；真实两种模式分别返回 screen_pixels_may_be_occluded / window_printwindow。未在 Proteus 中强制触发失败回退。 |
| 9 坐标标定探索 | 部分完成（调查完成，标定工具未做） | scripts/probe-canvas.ps1 | 实际状态栏坐标区域是 LX_APPLN_NoDC，UIA Name/Value 与 WM_GETTEXT 未得到坐标；截图可见坐标。移动探针触发 Cursor clipped 后按保护停止；随后 ReadOnly 探针确认空文本。不提供不可靠的 calibrate_canvas / click_schematic。 |
| 10 整理与异常目录 | 完成 | .gitignore；scripts/clean-artifacts.mjs、scripts/package-review.mjs、scripts/create-sequence-sources.ps1；tests/maintenance.test.ts | admin-token 明确排除并用白名单打包；异常目录来源查明，原临时生成命令固化为校验路径的替代脚本；原目录未改动。清理仅实际运行预览，删除行为只在测试临时目录验证。 |

此外，package.json、package-lock.json、src/server.ts 更新版本为 0.3.0；dist 为本次构建产物。README.md 增加工具、字段及使用边界说明。PERFORMANCE-REVIEW-2026-12-02.md 是 0.2.0 历史报告，未覆盖修改；本报告描述 0.3.0。

## 安全约束

未改写 Proteus 二进制工程，未修改固件哈希验证、源码编码/备份机制、截图令牌寿命和一次性使用约束、前台焦点、遮挡、对话框及 allowedRoots 校验。新网表导出只通过 Proteus UI 完成。inspectAfter=false 仅跳过动作后的完整控件列表，不跳过原生点击前检查。

## 实际运行的 Proteus 检查

本次打开已有 `examples/8051 Timer.pdsprj` 做只读检查和网表导出；没有保存或修改该工程。未运行 MCU 仿真、未重编译 C51 固件，不能将本次结果描述为固件端到端验收。

- DPI 探针：`{dpiAware:true,width:1920,height:1080}`。
- 真实窗口 inspect 成功，窗口矩形为 x=114、y=0、width=1640、height=1074；本窗口并非最大化，不能把窗口尺寸误称为屏幕尺寸。
- 屏幕截图：`artifacts/screen-a4685a9d-ef8c-4e10-bbc3-0e0cc85e57d1.png`。
- PrintWindow 截图：`artifacts/screen-b59b68ba-b10b-466d-8afb-80c2f4aca663.png`，已打开查看，电路和状态栏内容可见。
- 导出：`artifacts/netlist-2b1bfa30-4b5f-4b73-be65-c1b8bd925941.SDF`，27 个 parts、61 个 nets。
- 真实 MCP 调用 `proteus_verify_connections`：期望组 `U1.XTAL2 / C1.1 / X1.1` 与 `U1.RST / C3.- / R1.1`，返回 verified=true，四类问题数组均为空。
- 上述校验使用新导出的 `artifacts/netlist-752cfafc-bb87-4631-8ddb-9c694ff0a231.SDF`。
- 两次成功网表内容 SHA256：`af028082ed1313d7e2b15f83a00119bad04dbae28fc13e9d2472c95f9fa3b41a`。
- 状态栏 id=4、id=3 的 LX_APPLN_NoDC 控件：UIA name 为空，WM_GETTEXT 为空；Animation 控件能返回 Animation，因此不是把所有读取失败一律当作空文本的推测。

## undefined\SequenceSources23 的来源

在历史执行记录 `D:/.codex/sessions/2026/11/01/rollout-2026-11-01T17-40-53-01a1967b-ba0e-7ee3-9b9f-cbb58a3d5c9c.jsonl` 中找到 2026-11-23 15:56:55 UTC 的命令：

```text
let sub="SequenceSources23";
$p='${load("dir")}\${sub}'
```

其中 functions store 的 `dir` 当时未设置，插值后实际 PowerShell 命令是 `$p='undefined\SequenceSources23'`。相对路径相对于本工作区，故创建了根目录下的 undefined 目录。随后导入预期的 tia-portal/projects 路径失败，与 TIA 日志的 ENOENT 一致。

这不是仓库中一个名为 undefined 的固定生成器；最初是一次临时执行命令。目录中的 build.mjs 只是使用 process.cwd() 写 XML，不能单独归咎于它。现已将原命令恢复并修复为 scripts/create-sequence-sources.ps1：从脚本自身位置推导默认根目录、拒绝空/相对/undefined/null 路径、提供 -DryRun、覆盖文件前备份、检查模板存在，并在 node 失败时退出。该脚本依赖原 TIA 模板；本次只验证 DryRun 与错误路径，没有重新生成课程源文件。原 undefined 目录没有删除、移动或修改。

## 清理与打包

```text
node scripts/clean-artifacts.mjs          # 仅列出
node scripts/clean-artifacts.mjs --delete # 显式删除超过 14 天的匹配记录
node scripts/package-review.mjs --list   # 打包白名单
node scripts/package-review.mjs          # 生成审查包，已存在时拒绝覆盖
```

清理只处理 artifacts 顶层的 screen-*.png 和 build-*.json / build-*.log 普通文件；跳过符号链接、子目录、其他文件及所有锁。存在任何 .lock 或 .lock.reap 时保守跳过清理。删除之前复核文件身份和修改时间。实际预览保存在 artifacts/cleanup-preview-20261202.json，未执行真实 artifacts 的 --delete。

审查包不包含 node_modules、TIA 项目、个人工程、历史截图、账号配置；配置为通用示例。明确禁止 tia-portal/artifacts/admin-token.txt，未读取或输出该令牌内容。

## 仍需人工验证与已知限制

1. 125% 缩放下实际放元件、连线精度；跨显示器、不同 DPI、窗口移动后的截图令牌拒绝。
2. PrintWindow 在不同工程、仿真动画、自绘弹窗中的完整性；强制失败/全黑时的屏幕回退，以及遮挡条件下的提示。非全黑但不完整的图像目前不会自动识别。
3. 英文 Proteus 的真实菜单/对话框，以及其他版本控件 ID；工具遇到不认识或歧义对话框会停止，不盲点。
4. 自定义输出路径、已有 SDF 的备份、取消导出、导出错误弹窗、文件系统权限异常的真实 UI 验收。默认输出和真实连接校验已验证。
5. 活进程构建结束后的 130 秒长等待与客户端总超时；单元测试只用短等待。建议客户端 tool_timeout_sec 至少 300 秒。未自动修改现有客户端配置。
6. 锁 JSON 损坏、PID 被复用或 PID 权限不明时不自动删除。回收用临时 .lock.reap 文件串行化，若恰好在回收期间强杀进程，该保护文件可能需要人工确认后清除；这是保守保留互斥的限制，不能声称所有异常锁都能自动恢复。
7. 新版 inspect 的实际长工程耗时基准、值读取兼容性；未声称提速百分比。
8. SDF 没有列出的引脚只能标记 unknown，不能仅凭网表证明物理引脚不存在。连接检查仅检查用户给出的同网组，不等于整个电路正确、不等于电气规则或仿真通过。
9. 标定未实现；移动探针出现鼠标限制，保护按预期中止。没有绕过这一检查。
10. MCP 已编译，但没有重启用户的 Codex/Claude 服务。重连后才能使用新增工具。

## npm test 完整结果

以下为最终本机运行输出（也保存在 artifacts/upgrade-20261202-npm-test.txt）：

```text

> keil-proteus-mcp@0.3.0 test
> npm run build && node --test dist/tests/*.test.js


> keil-proteus-mcp@0.3.0 build
> tsc

✔ batch accepts window-relative coordinates and Escape (1.204ms)
✔ batch rejects out-of-window, fractional and oversized input before dispatch (0.6045ms)
✔ locks reclaim exited owners, preserve live/invalid owners, wait and release on errors (653.2473ms)
✔ allowed skips absent roots but still denies escapes and reports all absent (6.1605ms)
✔ build errors, warnings and missing summary are distinguished (1.3156ms)
✔ unknown simulation state is not success (0.5804ms)
✔ encoding, backup and stale edit protection on Chinese/space path (115.2341ms)
✔ deny outside allowedRoots and preserve UTF16 BOM (4.3948ms)
✔ timeout terminates an owned child process (143.1226ms)
✔ failed build receipts and modified artifacts are rejected (16.9212ms)
✔ unexpected dialogs including a missing-model error block inputs (0.5275ms)
✔ native bitmap check detects fully black and even one non-black pixel (1334.1345ms)
✔ desktop script parses and inspect uses cached fields and a generic list (754.7477ms)
✔ native DPI initialization runs before coordinate queries (1283.9597ms)
✔ cleanup defaults to listing, excludes locks and recent/foreign files, deletion is explicit (43.113ms)
✔ packaging allowlist excludes admin token, personal projects and symlinks (13.8083ms)
✔ recovered sequence generator refuses undefined and relative roots without creating directories (3239.7115ms)
✔ keil: real stdio handshake, tools and call (1174.9002ms)
✔ proteus: real stdio handshake, tools and call (1217.1214ms)
✔ GBK SDF parses quoted part values and composite pins (61.8985ms)
✔ pin aliases match whole slash segments and reject prefixes (0.4167ms)
✔ connection verifier distinguishes missing, unknown, isolated and wrong networks (0.714ms)
✔ export menu resolves localized names without a command constant (0.4958ms)
✔ power net attributes and terminal/reference rows are not component pins (0.2491ms)
ℹ tests 24
ℹ suites 0
ℹ pass 24
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 3622.0335

```
