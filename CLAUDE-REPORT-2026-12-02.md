# Claude 夜间工作报告（2026-12-02 → 12-03）

## 结论先说
- **EDIF 导入 + 库替换 路线已打通**：手写/脚本生成 EDIF → Proteus `Import ECAD` 导入 → 对每种器件 Pick Parts 一次并在弹窗点“是(更新全部实例)” → 器件变成带仿真模型的真实库器件（AT89C51 有 `MODDLL=MCS8051.DLL`、RES 有 `PRIMTYPE=RESISTOR`）。整个流程 `scripts/edif-run.mjs` 全自动，不靠截图识别，约 1.5 分钟。
- **画布坐标标定（任务 1）已完成并实测验证**（见下）。
- **引脚几何（任务 2）未完全完成**：库替换后连线是“几何连接”——只有库器件引脚端点落在**导线端点**上才连上（引脚压引脚不连）。所以 EDIF 里的符号引脚坐标必须与库器件完全一致。我在用“探针”法自动测量库引脚位置，结果见文末“最新状态”。
- 关机已按要求设置（`shutdown /s /t 3000`，约 02:08）。

## 我改过/新增的文件
| 文件 | 作用 |
|---|---|
| `scripts/desktop.ps1` | 修 bug：`$steps=@(if(...){$r.actions}else{$r})`，PS5.1 单对象数组展开导致 `proteus_click` 报 "Expected 1..24 actions" |
| `C:\Users\14657\.cursor\mcp.json` | Cursor 接入 keil-mcp / proteus-mcp |
| `GPT-TASK-4-5.md` | 给 GPT 的任务 4/5 提示词（GPT 已完成 persistent helper，实测每次调用 0.4~0.8s） |
| `scripts/canvas-detect.ps1` | 从截图找蓝色图纸边框(0000C0)，得到图纸像素范围 |
| `scripts/canvas-hover.ps1` | 带互斥锁/前台检查地把鼠标移到屏幕坐标（用于核对状态栏坐标） |
| `scripts/edif-gen.mjs` | spec.json → EDIF（单位 1 th，自动画 pin stub、导线、`wireTo` 短线，括号平衡校验） |
| `scripts/edif-run.mjs` | 全自动：导入 EDIF → Continue → 接受 → 逐器件库替换 → 改位号 → 导出网表 JSON |
| `scripts/edif-probe.mjs` / `edif-probe-read.mjs` | 探针法测库器件引脚坐标，写入 `data/part-geometry.json` |
| `examples/edif-poc/*` | 各阶段 EDIF 样例 |

## 画布标定公式（A4、F8 查看整张图纸后、窗口 1640×1074 未最大化）
- 图纸边框窗口内像素：left 284, top 154, right 1514, bottom 1014；比例 0.123 px/th；原点在图纸中心。
- `winX = 899 + x*0.123`，`winY = 584 - y*0.123`（x,y 单位 th，y 向上）；屏幕坐标再加窗口左上角 (114,0)。
- 用鼠标悬停 + 状态栏读数验证了 (1000,1000)、(-2340,-1570) 完全吻合。
- 换窗口大小/图纸大小后应重新跑 `canvas-detect.ps1` 求比例，不要写死。

## EDIF 规则（踩坑总结）
- `edifVersion 2 0 0`、`edifLevel 0`；design 名必须等于顶层 cellRef 名。
- view 名必须 `Normal`，`viewType SCHEMATIC`；器件 cell 用 `cellType GENERIC`。
- 每个 portImplementation 要有一条线（pin stub）+ `connectLocation (figure WIRE (dot (pt x y)))`。
- 必须有 `(technology (numberDefinition (scale 1 (e 254 -7) (unit DISTANCE))))`（1 单位 = 1 th），否则导线放置失败或坐标飞到 -42 万。
- 引脚名里的 `.` 会变 `_`；位号导入后带花括号 `{U1}`，`edif-run.mjs` 会自动改回。
- 大量导线（800+）导入很慢（约 3%/分钟），探针一次别放太多。

## 关键 Proteus 菜单命令 ID
524 Import ECAD；512 新建工程；516 保存；517 另存为；208 Pick Parts；32 查找并编辑元件；331 F8 整张图纸；326 Snap 10th；8518 Snap 0.1in；59 编译网表。
库替换弹窗：`#32770`，文字在 Static 512，“是”=208，“否”=209。

## 评审中发现但未修的问题（可交给 GPT）
1. `netlist.ts` 的 `pinMatches` 没去掉 `$`（如 `$EA$`）。
2. `inspect` 吞错误，返回空列表时 `noDialog` 会误判通过。
3. DPI 感知改变后，旧的保存坐标全部失效。
4. `set_firmware` 最长等 130s。
5. 导入大 EDIF 时 helper 超时（12s）会被判失败——Proteus 实际还在干活。`edif-run.mjs` 点 Continue 后应轮询窗口标题/进度而不是靠单次超时。

## 下一步建议
1. 用探针结果（或手动在 Proteus 里看库器件引脚坐标）填好 `data/part-geometry.json`，`edif-gen` 按真实几何生成符号 → 导入替换后导线自然连上。
2. 备选方案：先 EDIF 导入只放器件（无导线）→ 库替换 → 用画布标定公式 + 引脚几何直接点击连线（不需要截图识别）。
3. 把 `edif-gen` + `edif-run` 封装成 MCP 工具 `proteus_import_design(spec)`。
4. 我这边已结束对真实 Proteus 的操作，GPT 现在可以在真实界面上测 4/5 了。

## 最新状态（01:50 收尾）
- 探针法第二版（每个探针拉 40 th 短线，线端点落在 100 th 网格上）跑完了：导入 878 个器件 + 878 根线耗时约 15 分钟，库替换 3 种器件都成功（“更新全部实例”弹窗均出现并点“是”）。
- **但测量结果为 0**，原因已查明：器件太多时导入器**不按 EDIF 坐标放置**，把所有器件按行堆到图纸左下角（截图 `artifacts/screen-8a26dc7f-*.png`），位号也被重编（T1→T694，T2→T786）。所以探针根本没对上库器件。
  - 小设计（t2.edf，3 个器件）时坐标是被遵守的，所以问题是“超出图纸/数量太多”触发了自动排布。
- **建议改法**（早上可以继续）：每次只测 1 个器件、探针只沿器件外框一圈放（AT89C51 两侧各一列即可，约 70 个而不是 693 个），并把 `page` 调大到 A3/A2；或者直接放弃探针法，走“下一步建议”第 2 条：导入只含器件的 EDIF → 库替换 → 用画布标定 + 在 Proteus 里读一次引脚坐标后点击连线。
- `edif-run.mjs` 新增 `EDIF_RESUME=1`：导入器已经跑完时从“Close”开始继续（因为大文件导入会让 helper 12s 超时）。
- 为保证 02:08 关机不被“是否保存”弹窗卡住，我已把未保存的探针工程丢弃（新建工程→否），Proteus 现在停在主页。没有需要保存的有效工程——任务 1-2 的 LED 电路**还没有**做到仿真这一步。
- `data/part-geometry.json` 里 3 个器件仍是空几何。
- 01:48 又试了一次小规模探针（`probe2`：只测 RES 和 LED-RED，共 64 个器件），导入和库替换都成功，但**仍然 0 命中**，而且 F8 视图里看不到器件——说明问题不只是“数量太多”。我更怀疑 **`edif-probe.mjs` 生成的坐标/图纸本身有问题**（比如目标器件和探针被放到了图纸外，导入器就把它们自动挪了位置）。早上第一件事：打开 `examples/edif-poc/probe2.edf` 导入后不要关，用“查看全图”找到器件实际在哪，对比 EDIF 里的坐标。和 t2.edf（坐标被遵守）对照差异。
- 另一个小坑已修：在 Proteus“主页”状态下导入不会出现“是否保存”，而是直接弹文件对话框；`edif-run.mjs` 现在会先判断 1148 编辑框是否已存在。
- 另注意：`menu 512 新建工程` 在丢弃旧工程后会**延迟**弹出 Qt“新建工程向导”，需要 Esc 关掉，否则会挡住后续操作。
- 01:52 结束，Proteus 停在主页，无未保存内容。
