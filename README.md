# 狸猫工具箱 PC 客户端（Electron）

把线上站点 `https://netdisk.limaosou.com` 装进独立桌面窗口：登录态、会员、任务全部还是服务端那套，
客户端只负责窗口体验——系统托盘常驻、单实例、站外链接走系统浏览器、CSV 导出弹系统保存框。

## 仓库边界

本仓库只存放 PC 桌面壳，与网页端/后端源码完全分离，可独立克隆和构建。

- **本仓库有**：Electron 窗口壳（`main.js`/`preload.js`）、本地哈希引擎（Rust 源码 + 预编译 exe）、图标、打包配置。
- **本仓库没有**：网页端前端、后端 API、数据库、会员/支付逻辑、任何密钥。
- **运行时依赖**：客户端加载的页面始终来自线上站点；服务端升级后客户端无需重新打包。服务端代码在另一个私有仓库。

## 开发调试

```powershell
npm install      # 首次
npm start        # 打开桌面窗口，加载线上站点
```

## 打包 Windows 安装包 / 便携版

```powershell
npm run dist     # 产物在 dist/
```

产物两个：

| 文件 | 用途 |
| --- | --- |
| `LimaosouToolbox-Setup-<版本>.exe` | NSIS 安装包（可选安装目录、自动建桌面快捷方式） |
| `LimaosouToolbox-Portable-<版本>.exe` | 便携版，双击即用、免安装，适合直接发给用户 |

> Windows 图标使用本仓库根目录的 `icon.png`（已自带，构建时自动转 ico），无需依赖网页端仓库。
> 要改图标/名称：替换本仓库的 `icon.png` 或改 `package.json` 里的 `build.win`/`nsis.shortcutName`。

### 已踩过的坑（改动配置前请先读）

1. **不要在宿主 Agent 会话里直接 `npm run dist`**：这类会话常带 `ELECTRON_RUN_AS_NODE=1`，
   Electron 会以纯 Node 模式启动并报 `Cannot read properties of undefined (reading 'requestSingleInstanceLock')`。
   **在老爷自己的桌面上开 PowerShell 打包没有任何问题**；若在受限会话里打包，先 `Remove-Item Env:\ELECTRON_RUN_AS_NODE`。
2. **`productName` 必须用 ASCII**（现为 `LimaosouToolbox`）。中文 productName 在部分代码页下会生成乱码文件名，
   导致写 `xxx.exe` 失败。中文只保留在 `nsis.shortcutName` 与窗口/托盘标题（走 Unicode 安全通道）。
3. **`asar: false` + `win.signAndEditExecutable: false` 是刻意保留的**：
   - 本客户端只有 3 个文件，不需要 asar；
   - 关掉 `signAndEditExecutable` 可跳过 winCodeSign 工具链（它解压时需要创建 macOS dylib 符号链接，
     普通权限 Windows 会报「客户端没有所需的特权」）。
   - 二者同时也避开了改 exe 资源时被杀软/文件监控锁住导致的 `UNKNOWN / EPERM` 错误。
   - 代价：exe 不带自定义版本信息，且**未做代码签名**（首次运行 SmartScreen 会提示「仍要运行」）。
     将来要签名：买代码签名证书，删掉 `signAndEditExecutable` 并配置 `CSC_LINK`/`CSC_KEY_PASSWORD`。
4. **C 盘空间不足会伪装成各种诡异错误**（写 exe 报 UNKNOWN、npm install 卡死、`ENOSPC`）。
   空间紧张时把 `node_modules` 与 `dist` 指向其他盘（junction），并把 `TMP/TEMP`、`ELECTRON_BUILDER_CACHE`
   也重定向过去后再打包。
5. 打包收尾时删除临时 `*.nsis.7z` 可能报 `EPERM`（被文件监控占用）——**产物 exe 此时已生成完毕，可忽略**。


## 版本发布流程

1. 改本仓库根目录 `package.json` 的 `version`
2. `npm run dist`
3. 把 `dist/` 里两个 exe 上传到下载服务器/网盘，对外挂下载链接
4. `git add -A && git commit && git push`（`node_modules/` 和 `dist/` 已在 .gitignore）

## 与服务端的关系

- 客户端**不含任何业务逻辑**，只加载线上站点；服务端升级后客户端无需重新打包
- 站点域名变化时改 `main.js` 顶部的 `APP_URL` 即可
- localStorage（登录 token）存在 `%APPDATA%/limaosou-toolbox-desktop/`，卸载安装包不会误删用户数据目录，请用户知悉

## 下载行为说明

分享记录 CSV 导出等下载动作会弹出系统「另存为」对话框，选择位置后保存；取消对话框则放弃下载。
