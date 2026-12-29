# Keil / Proteus MCP：Proteus 8.9 版

适用于 **Proteus 8.9**，在 8.9 SP2（Build 28501，中文版）和 Keil 5.29 上实测。Proteus 8.13 请用[仓库根目录的版本](../README.md)。

本目录是完整、独立的一份，不依赖根目录的代码。

## 安装

需要 Windows 交互桌面、Node.js 22+，以及已安装、有合法授权并能正常使用的 Keil C51 和 Proteus 8.9。

```powershell
git clone https://github.com/jackmaikr4-sketch/keil-proteus-automation-skill-mcp.git
cd keil-proteus-automation-skill-mcp/proteus-8.9
node scripts/configure.mjs
powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -Register
```

1. `configure.mjs` 会生成本目录下的 `config.json`。请检查 `keilExe`、`proteusExe`，并把自己的工程目录加入 `allowedRoots`。
2. `-Register` 用于注册到 Codex。用其他客户端时去掉它，参照 `mcp-config.example.json` 填写本目录 `dist/src/server.js` 的绝对路径。
3. 重启 MCP 客户端，调用 `proteus_installation_check`。返回的 `version` 应以 `8.9.` 开头，`testedVersion` 为 `true`。

8.9 和 8.13 默认装在同一个文件夹，后装的会覆盖先装的，所以请以返回的 `version` 为准，不要只看路径。两个版本的 MCP 注册名相同，只注册其中一个。

英文版 Proteus 的菜单名已按用户反馈加入识别，但目前只在中文版上实测过。

**安全提醒**：Keil 工程可以设置编译前后自动执行的命令，编译等于运行它们。只编译自己信任的工程，不要把下载目录整个加入 `allowedRoots`。

## 与 8.13 版的区别

工具名称和参数相同，用法见[根目录 README](../README.md)。本版的改动：

- **保存后核对 HEX**：8.9 的元件属性要到第二次保存才写进工程文件，只存一次会丢失刚加载的 HEX 和时钟。`proteus_save_project` 会保存两次，再检查 `.pdsprj` 里确实有该 HEX，结果见 `firmwarePersisted`。
- **加载 HEX**：修复 `proteus_set_firmware` 报 `Property label not uniquely found`。
- **打开工程**：同时开着多个 Proteus 时，不再把另一个窗口里的同名工程误认为已打开。
- **按键**：有弹窗时，按键发给弹窗，不再发给后面被锁住的主窗口。
- **速度**：弹窗出现后立即继续；只查询 Proteus 自己的窗口，Keil 编译时不再卡住。
- **版本检查**：`proteus_installation_check` 增加 `version` 和 `testedVersion`。

## 实测

AT89C51 八路四色流水灯，从空白画布摆放 17 个元件、接线、编译、加载 HEX 到确认仿真运行，从启动 Proteus 算起约 91 秒。元件和 46 个网络与 8.13 上的基准网表一致。

这是单台电脑上的结果，复用了已标定的坐标和源码，不含编写脚本的时间。仿真结果仍需自己查看，网表正确不代表功能正确。

## 测试

```powershell
npm.cmd test
npm.cmd run doctor
```
