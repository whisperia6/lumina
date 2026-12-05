# Lumina 1.5.0

2026-12-05 中英双语支持、开机自启与宿主自动重连、全局切壁纸快捷键、托盘播放控制及液态玻璃体验优化，Windows x64 NSIS 安装包。

## 程序与校验

- 安装包：[Lumina-1.5.0-Setup.exe](https://github.com/whisperia6/lumina/releases/download/v1.5.0/Lumina-1.5.0-Setup.exe)（Release 附件）。
- 校验清单：[SHA256SUMS.txt](https://github.com/whisperia6/lumina/releases/download/v1.5.0/SHA256SUMS.txt)（由发版工作流自动生成并随附）。

## 从 1.4.0 到本版的更新

### 1. 完整中英双语（i18n）支持
- 桌面外壳、设置面板、托盘菜单与工作台全面接入双语词表（`zh-CN` / `en-US`），支持跟随系统语言或手动切换并持久化。
- 配套添加 MIT 许可证与英文文档 [README.en.md](../README.en.md)，完善仓库双语导航。

### 2. 开机自启、自动重连与全局切壁纸快捷键
- 新增 Windows 开机自启选项（`--autostart` 静默驻留托盘），并在卸载时自动清理开机启动注册表项，不留残留。
- 支持记录上次宿主接入意图，开机后在 90 秒窗口内自动轮询重连 Codex / Antigravity 宿主。
- 新增全局「下一张壁纸」快捷键配置（支持 `Ctrl+Alt+N`、`Ctrl+Alt+Right`、`Ctrl+Shift+Alt+N`），并实时反馈热键冲突状态。

### 3. 托盘播放控制与工作台交互增强
- 系统托盘新增壁纸播放控制能力，无需打开主窗口即可快捷暂停/恢复或切换下一张壁纸。
- 液态玻璃面板新增「极简（Minimal）」「深邃（Deep）」「晶透（Crystal）」三档快捷风格预设，优化工作台壁纸库与属性面板交互。

### 4. 目录安全管理与连接稳定性加固
- 新增规范目录校验工具，严格拦截符号链接与越界路径并兼容 Windows 8.3 短路径别名。
- 优化媒体服务断连处理、宿主同步状态反馈与设置文件持久化逻辑，补齐双语、自启配置、目录安全与媒体断连专项测试。
