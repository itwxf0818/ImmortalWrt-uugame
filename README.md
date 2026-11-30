# ImmortalWrt UU 游戏加速器 Feed

为 ImmortalWrt **25.12 x86/64（x86_64，APK）** 提供 `luci-app-uugamebooster`。构建验证默认使用官方最新的 25.12.x 稳定版 SDK。适用于自行编译固件或用对应版本的 SDK 生成独立 APK。

## 接入固件编译

将以下一行加入你的 ImmortalWrt 源码根目录下的 `feeds.conf.default`。如果项目已经有 `feeds.conf`，请加到那个生效的文件中。保留现有官方 feeds，尤其是 `packages` 和 `luci`。

```text
src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;main
```

```sh
./scripts/feeds update -a
./scripts/feeds install -p uugame luci-app-uugamebooster
make menuconfig
```

目标系统选 x86 → x86_64，在 **LuCI → Applications → luci-app-uugamebooster** 选 `y` 随固件打包，或选 `m` 构建独立 APK。保存后运行 `make defconfig`。仅构建插件时可运行：

```sh
make package/feeds/uugame/luci-app-uugamebooster/compile V=s
```

Linux x86_64 构建机需有 Python 3。首次构建会下载固定提交的源代码和固定版 Zig，并核对 SHA-256。

## APK 与运行时

- APK 位于 `bin/packages/x86_64/uugame/`。使用与正在运行的系统匹配的 ImmortalWrt 25.12 SDK 和软件源。尤其是 `kmod-tun`、`kmod-ipt-nat` 必须匹配固件的内核 ABI。SNAPSHOT 请使用同一构建的 SDK 和模块，稳定版 SDK 的测试不能替代 SNAPSHOT 的检查。
- 对自己构建并已核对的未签名 APK，可在相匹配的系统上使用 `apk add --allow-untrusted ./luci-app-uugamebooster-2.5-r5.apk`。普通安装请保留依赖检查。插件依赖由 Makefile 声明，25.12 选用具体的 `iptables-nft` 和 `ip-full`，与 PassWall 共用同一个 `ip` 实现。若从旧版配方重新编译含 PassWall 的固件，请在配置中取消选中 `ip-tiny`，然后运行 `make defconfig`。
- 预设为关闭。启用「仅游戏主机」时，PS5 使用网易原生 x86_64 程序。首次启动从网易下载，强制 HTTPS，按网易接口给出的 MD5 核对。该 MD5 来自供应商接口。开机时，若 PPPoE 或 DNS 尚未就绪，已启用的 UU 会在后台有限重试下载。
- 电脑及手机模式还需要 aarch64 网易程序、QEMU 和兼容库。按上游机制首次使用时下载，QEMU 与兼容库使用固定 SHA-256。本包在构建时生成 x86_64、aarch64 两个设备筛选组件，并包含简体中文 LuCI 翻译。配置保存在 `/etc/config/uuplugin`。
- 从 `2.5-r5` 起，插件自带刷机保留清单。升级时选择保留配置，会备份当前存在的 `/.sn` 和 `/.uuplugin_uuid`，以保留 UU 设备标识。刷机备份由升级前的系统生成。从旧版首次升级前，可把这两个完整路径手动加到 `/etc/sysupgrade.conf`，并用 `sysupgrade -l` 确认。

## 上游与验证

来源为 [xiaodoudou/luci-app-uugamebooster](https://github.com/xiaodoudou/luci-app-uugamebooster/tree/4984a88b92a07212dc047094eef59a7c9a45b9f1) 2.5，固定提交和归档校验值见 Makefile。上游 Makefile 标注 Apache 2.0，未找到适用于整个仓库的授权文件。此 feed 提供构建配方，构建时直接从上游获取源码。验证流程只检查本次构建的 APK，构建产物不作为公开发布文件上传。

GitHub Actions 每天北京时间 07:00 检查上游 `master`。有新提交时，工作流计算源码包的 SHA-256、更新包版本并用官方 SDK 构建和检查 APK。验证通过才自动提交到 `main`。构建失败时可在 Actions 查看日志；下一次定时运行会重试。

在 Actions 手动运行「验证 ImmortalWrt 25.12 APK」时，可将 `sdk_version` 设为具体版本（如 `25.12.1`）。默认 `latest` 从官方目录选择最新的 25.12.x 稳定版，并按官方清单校验 SDK。

## 网易官方核心

GitHub Actions 每天北京时间 07:15 直接查询网易的 `openwrt-x86_64` 接口，下载并检查 MD5、包内文件和 ELF 架构，在「检查网易 UU 官方核心」的运行摘要中记录版本和 SHA-256。与初始记录相比，版本变化和同版换包都会标出。该流程取样检查官方核心，路由器与 PS5 的兼容性需实机验证。

路由器缺少核心时直接请求网易当时提供的最新版本。正在运行的核心不会因为 GitHub 的每日检查被替换或重启。
