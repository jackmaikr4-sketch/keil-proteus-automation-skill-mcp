# Keil / Proteus MCP：让 AI 画电路、编译和仿真

在 Windows 上，用支持本地 stdio MCP 的 AI 助手操作 Keil C51 和 Proteus。可以从空白原理图开始摆件、接线，也可以打开已有工程，改完 C51 程序后重新编译并运行仿真。两个服务可单独使用，另附 [Codex Skill](skill/SKILL.md)。

- **画原理图**：按型号批量选件，成排摆放 LED 和电阻，按间距生成直线或直角走线。[查看批量操作示例](#重复电路快速操作)
- **检查接线**：从 Proteus 导出实际 SDF 网表，按位号和引脚核对连接。严格模式还能发现独立信号网上多接的引脚和误接的电源。[查看验线规则](#独立信号接线与验收)
- **编译与仿真**：用 Keil 构建 C51 工程，校验新生成的 HEX，在已有 Proteus 工程中按位号加载固件，启动仿真并查看截图和日志。

### 先选版本

| 你的 Proteus | 使用的代码 | 安装说明 |
| --- | --- | --- |
| **8.13** | 仓库根目录 | [安装和接入](#安装和接入) |
| **8.9** | [`proteus-8.9/`](proteus-8.9/) 目录 | [8.9 版说明](proteus-8.9/README.md) |

在 Proteus 的“帮助 → 关于”里查看版本号。两份代码各自独立，只安装其中一份。其他版本没有测试过。

可以直接对 AI 说：

> 查看我电脑上 `PDS.EXE` 的文件版本，按 https://github.com/jackmaikr4-sketch/keil-proteus-automation-skill-mcp 的版本表选择对应目录，照该目录的 README 安装 MCP。如果我的版本不在表里，先告诉我，不要直接安装。

### 可以这样问 AI

> 在当前空白 Proteus 原理图上，先放一排 8 个电阻和一排 8 个红色 LED。根据当前截图规划位置，预览后批量摆放。将每个电阻的 2 脚接到对应 LED 的阳极，导出网表逐路核对。如果有错，先停下并告诉我是哪一路。不要保存工程。

### 实测：AT89C51 八路四色流水灯

一次本机演示中，从启动 Proteus 到确认仿真运行用时 **约 92 秒**。从空白画布摆放 17 个元件，重新编译固件并接线，核对了 46 个网络，连续截图确认灯光发生变化。选件和编译并行进行。

这次没有导入旧电路，但复用了灯效源码和已标定的布局坐标，计时不含编写演示脚本。演示脚本不随仓库发布。新电路需要另行规划，分辨率、缩放和机器性能都会影响耗时。

**适用范围**：在 Keil 5.29 和 Proteus 8.13 上验证。绘图通过桌面交互完成，依赖当前截图和窗口状态。网表核对不能替代功能测试。不支持硬件烧录、断点调试或 PCB 自动布线。英文版 Proteus 的菜单名已按用户反馈加入识别，但目前只在中文版上实测过。

**安全提醒**：Keil 工程可以设置编译前后自动执行的命令，编译等于运行它们。只编译自己信任的工程，不要把下载目录整个加入 `allowedRoots`。

## 安装和接入

需要 Windows 交互桌面、Node.js 22+，以及已安装并可正常使用的 Keil C51 和 Proteus。以下命令以 Git 和 Codex CLI 已安装为例，无需 Python。

```powershell
git clone https://github.com/jackmaikr4-sketch/keil-proteus-automation-skill-mcp.git
cd keil-proteus-automation-skill-mcp
node scripts/configure.mjs
powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -Register
```

如果已下载 ZIP，请解压后在仓库根目录执行最后两条命令。安装脚本会安装依赖、编译并运行测试；不使用 Codex 时去掉 `-Register`，在客户端分别配置 `node <仓库绝对路径>/dist/src/server.js keil` 和 `node <仓库绝对路径>/dist/src/server.js proteus`。更新源码后重新构建并重连 MCP。

注册脚本备份现有 Codex 配置，通过 `codex mcp add` 添加两个条目，保留其他设置。修改后重新加载 MCP 连接或重启 Codex。手动配置示例见 `codex-config.example.toml`，建议 `tool_timeout_sec = 300`（编译默认最多 120 秒）。

首次安装时，`node scripts/configure.mjs` 创建本机 `config.json` 和示例目录；已有配置会保留。请检查其中的软件路径和 `allowedRoots`。`config.json` 属于本机配置，不随仓库提交。

`config.json` 配置软件路径、工程目录白名单和超时。默认只能访问本项目 `examples` 下的工程。使用自己的工程时，把其目录加入 `allowedRoots` 后重启服务。配置可通过环境变量 `EDA_MCP_CONFIG` 指定绝对路径。

MCP 必须由当前 Windows 登录用户在交互桌面启动。锁屏、服务会话、沙箱隔离桌面无法保证截图和输入正常。自动操作时暂勿移动窗口或使用键鼠。界面操作串行执行，不要同时用其他桌面代理操作这两个应用。

## 已有工程：修改程序并运行仿真

1. `keil_read_project` 获取目标；`keil_read_source` 获取源码和 SHA256。
2. `keil_replace_source` 指定唯一旧文本、新文本和读到的 SHA256，自动备份并保留编码。无 BOM 的非 UTF-8 文件需显式指定 `encoding: "gbk"` 等；不猜测编码。
3. `keil_build` 使用 `rebuild: true`；检查 `success` 与 `artifactVerified`，保留返回的 `buildId`。
4. `proteus_open_project` 打开已有工程；`proteus_simulation(action: "stop")` 停止仿真。
5. `proteus_set_firmware` 传入 `projectFile`、元件 `reference`（例如 U1）、`buildId`、可选的 `clockHz`。工具按元件位号查找属性，加载并重新打开校验；支持 Proteus 自动转换的相对路径。
6. `proteus_simulation(action: "start")` 运行，检查返回的状态和截图；需要时 `proteus_screenshot` 查看显示结果。
7. 修改代码后重复构建和加载；最后停止仿真，调用 `proteus_save_project` 保存，原工程自动备份。

可直接告诉 Codex：

> 使用 keil-mcp 和 proteus-mcp，打开我已准备好并加入 allowedRoots 的数码管测试工程，把显示内容改为 5678。重新编译，确认新 HEX 后加载到 U1，运行仿真并检查截图。

## 工具与返回值

| 服务 | 工具 |
| --- | --- |
| Keil | installation_check、read_project、open_project、read_source、replace_source、build、build_result（均加 `keil_` 前缀） |
| Proteus | installation_check、open_project、inspect、screenshot、click、keys、type、control、batch_actions、pick_devices、layout_rows、wire_verified、export_netlist、verify_connections、open_component、set_firmware、simulation、read_logs、save_project（均加 `proteus_` 前缀） |

截图返回 MCP 原生图片和 `snapshotId`。点击要求同一服务会话内、60 秒以内、未使用的截图 ID，窗口位置尺寸变化会拒绝执行。低层点击与输入仅表示输入已发送，返回 `verified: false`，需要随后观察。

`proteus_control` 使用 `inspect` 得到的名称、automationId 和窗口类名定位唯一控件。优先使用高层 `set_firmware`、`simulation`。出现意外对话框时先 inspect / screenshot，不自动点击未知确认按钮。

构建错误、超时、没有构建完成摘要、未启用 HEX、HEX 没有更新，都不会产生可加载的新固件凭证。构建成功但没有新 HEX 时使用重新编译。固件加载时再次核对 SHA256。

仿真状态根据原生菜单启用状态判断，不能代替对电路功能的验证。结果画面仍需 AI 查看。日志工具只返回可访问文本，不承诺能读到所有自绘日志或示波器数据。截图可能包含窗口遮挡区域，必要时最大化并重新截图。

## 测试与示例

```powershell
npm.cmd test
npm.cmd run doctor
node scripts/acceptance.mjs 1234
node scripts/acceptance.mjs 5678
```

验收脚本通过官方 MCP 客户端调用两个服务，保存 `artifacts/acceptance-1234.png`、`acceptance-5678.png` 和 JSON 操作记录。脚本本身不声称识别数码管，截图需另外检查。脚本针对本机最大化的 Proteus 8.13 标签位置；通用服务不依赖该固定坐标。

本机官方示例目录名虽为 `8051 Timer with LCD`，实际使用四位共阴数码管、AT89C51RD2、12 MHz 晶振。测试 C51 程序使用 P1 驱动段线、P0.0–3 选位、P2.7 保持低电平关闭报警。原始安装目录中的工程未修改。测试工程在 `examples/8051 Timer.pdsprj`，C51 工程在 `examples/c51-display/display.uvproj`。

`scripts/setup-example.mjs` 从本机 Keil HELLO 模板创建 C51 示例，已有输出时拒绝覆盖。Proteus 示例从安装目录复制使用，不随本项目重新分发第三方库。所有构建日志、截图、固件凭证存于 `artifacts`；源码和工程备份为同目录 `.bak.*`。

若服务异常退出留下 `artifacts/*.lock`，先确认对应进程确已退出再移除该锁。不要在另一服务正在操作时删锁。

## 实现依据

- Keil 官方命令行：https://www.keil.com/support/man/docs/uv4cl/uv4cl_commandline.htm
- Proteus 固件格式支持：https://www.labcenter.com/compilers/
- MCP 官方 TypeScript SDK：https://github.com/modelcontextprotocol/typescript-sdk

界面桥接使用 Windows UI Automation、原生控件消息和限定应用窗口的输入；没有修改 Proteus 的私有二进制工程格式，没有依赖其自带 Python，也没有启用网络监听服务。

## 点击返回值（2026-12-02 更新）

`proteus_click` 的 `inspectAfter` 默认值为 `false`，减少一次控件检查；需要控件列表时显式传 `true`。截图令牌、焦点、遮挡、窗口矩形及对话框校验仍然执行。输入已发送不代表电路连接正确。

## 0.3.0 新增能力

- `proteus_export_netlist({pid, output?})`：通过导出/编译网络表菜单导出 GBK SDF，默认写 artifacts 的唯一文件。指定 output 必须是 allowedRoots 下绝对 .SDF 路径，已有文件先备份。返回 parts、nets、sdfPath、sha256；支持电源/标签行。
- `proteus_verify_connections({pid, expected:[{pins:["U1.P0.0","R1.1"]}]})`：先导出新网表，再校验。missing 表示元件缺失；unknownPins 表示引脚未导出或匹配歧义；wrongNet 表示已找到的整组引脚分属不同网络；isolatedPins 仅检查 expected 涉及的孤立引脚，不将 MCU 其他未用引脚一律视为故障。
- 引脚名大小写不敏感，P0.0 可唯一匹配 P0.0/AD0；复合名必须整段匹配，不能用前缀模糊匹配。
- `proteus_screenshot({pid, captureMode:"window"})` 使用 PrintWindow，失败或全黑回退屏幕截图。默认 screen；capture 标明实际来源，dpiAware 表示 DPI 初始化结果。仍保留前台焦点验证，不代表后台隔离操作。
- 构建锁可回收已经退出进程留下的文件；活进程、权限不明或损坏的锁不会擅自删除。固件加载最多等待构建锁 130 秒；耗时工作流建议客户端 tool_timeout_sec 至少 300 秒。
- `node scripts/clean-artifacts.mjs` 只预览超过 14 天的 screen-*.png / build-*.json / build-*.log；加 --delete 才删除。有工作锁时跳过，不处理其他文件或子目录。
- `node scripts/package-review.mjs` 通过白名单打包，明确排除 tia-portal/artifacts/admin-token.txt；--list 仅显示清单。目标审查包已存在时拒绝覆盖。
- 状态栏坐标在本机 UIA/WM_GETTEXT 中不可读取，暂未提供原理图坐标点击工具。

详细验证范围及限制见 UPGRADE-REPORT-2026-12-02.md。`scripts/create-sequence-sources.ps1` 是历史 TIA 临时命令的修复替代脚本，依赖本工作区 TIA 模板；审查包不包含这些个人模板。

## 0.4.0 常驻辅助进程与等待策略

默认使用一个常驻 powershell.exe -STA 辅助进程，每个请求重新查找进程/窗口，并按请求获取、释放桌面互斥锁。需要一次性兼容模式时设置环境变量 `EDA_MCP_HELPER=oneshot`。对象结果包含 helperMode 和 helperElapsedMs；menus 数组返回结构保持不变。

发生超时、辅助进程退出或协议错误时，该请求报错，不自动重放；下一条请求重建辅助进程。超时错误为 `Desktop operation timed out; helper restarted; UI state unknown`，其中重启为下次请求惰性启动。应先检查当前 UI 再决定后续动作。

批量 settleMs 现在表示最短稳定等待，默认 60 ms、范围 20–1000 ms。同键、双击判定矩形内的相邻点击还会等到双击时间窗结束。等待期间检查目标进程输入空闲；不支持时退回最短等待。安全检查未省略。

### 重复电路快速操作

重新构建并重连 MCP 后，在仿真停止、器件模式、左栏为 DEVICES 的原理图上使用：

1. `proteus_pick_devices`：传入 `pid` 和 `devices`（1–8 个精确型号），例如 `["AT89C51","LED-RED","RES"]`。要求选件窗口标题为 `Pick Devices`。通过 Unicode 输入型号，不读写剪贴板。跳过已显示的型号，遇到弹窗或未确认型号立即停止，不要自动重放。选件后列表会重排。
2. `proteus_inspect` 的可选 `scope` 支持 `devices`（列表项）、`dialogs`（窗口和对话框）、`export`（另含按钮和输入框）；不传时读取完整控件树。
3. `proteus_layout_rows`：传入新截图的 `snapshotId` 和 `groups`。坐标均为窗口内像素，`start` 是首点，`step` 是每次偏移，导线的另一端由 `end`、`endStep` 单独计算。`place` 的 `select` 是可选的器件列表点击位置，每个元件两次单击，每组结束发送 Escape。每批合计不超过 24 个动作。

放置示例 `groups`（以下坐标仅说明结构，必须根据当前截图重新定位）：

```json
[{"kind":"place","select":[108,277],"pickup":[1030,290],"count":8,"start":[607,407],"step":[126,0]}]
```

`pickup` 是开始元件预览的固定空白点，第二次单击才放到目标位置。仅在画布中确认该点及其吸附范围远离所有元件、导线、引脚和新落点时使用。无法确认时省略，保留原来的同点双次单击和防误触等待。`preview` 只校验参数和窗口边界，不识别空白区域。

接线示例（第一段竖直，第二段水平）：

```json
[{"kind":"wire","count":8,"start":[1285,597],"step":[-142,0],"end":[1454,738],"endStep":[0,19],"bend":"vertical"}]
```

`bend` 可选 `vertical` 或 `horizontal`，指定第一段方向。非直线每根增加一个动作，8 根折线共 24 个动作；省略时由 Proteus 自动走线。多个折点请用 `proteus_batch_actions`。先用 `preview:true` 检查展开的动作，不发送输入、不消耗截图。实际执行后核对网表；跨缩放、平移或弹窗必须重新截图。

### 独立信号接线与验收

`proteus_wire_verified` 在一次调用中完成接线和一次新鲜网表导出。传入 `snapshotId`、仅含 `wire` 的 `groups`，以及与导线数量相同的 `pairs`，如 `[["R1.2","D1.A"],["R2.2","D2.A"]]`。先用 `preview:true` 核对坐标。必须停止仿真、保持视图不变，所有点都在可识别的原理图画布内。执行不完整、导出失败或接线不符时请检查现场，不可自动重放。通过只代表指定引脚的最终连接正确，不证明导线本次才创建，或未指定的线路、元件参数及仿真功能也正确。

单独验线用 `proteus_verify_connections`。默认允许同一网络上的其他负载；`strictSignals:true` 要求每组完整列出该独立信号网的全部元件引脚，拒绝额外引脚、重复物理引脚和电源端子。不适用于电源、地或未完整列出的共享信号。`unexpectedPins` 和 `powerConflicts` 可用于排查误接。

`node scripts/bench-helper.mjs` 只运行两种模式各 20 次 dpi_probe。只有用户明确确认并行开发者已完成后，才可执行 `node scripts/bench-helper.mjs --inspect --claude-complete --pid=实际Proteus进程号`。标志只是防误操作，不代替用户确认。该脚本测量辅助进程开销，不是上述流水灯演示的计时脚本。

完整范围、测试及实测数据见 UPGRADE-REPORT-4-5.md。
## 社区认可


本项目认可并感谢 [LINUX DO](https://linux.do) 社区，欢迎在社区交流讨论。
