# 编译、升级与回退

[返回首页](../README.md) · [版本记录](../CHANGELOG.md)

## 下载独立插件包

从 [Releases](https://github.com/itwxf0818/ImmortalWrt-uugame/releases) 下载同一版本的 APK 和 SHA256SUMS，放在同一目录执行 `sha256sum -c SHA256SUMS`。确认型号为 x86_64，先按下方升级检查备份配置。

独立 SDK 的签名密钥可能与固件源不同。如果系统不信任该包，建议沿用下方随固件编译的方式。校验文件用于核对下载内容，不能替代签名验证。

正式分支每次推送通过编译和检查后，会按插件版本号发布新包。已发布的同版本不覆盖。测试分支只保留构建产物，不创建正式版本。

## 选择正式版

适用环境为 ImmortalWrt 25.12.x、x86_64、APK。正式维护分支为 `main`。

在固件源码根目录编辑 `feeds.conf.default`。如果使用了自定义 `feeds.conf`，请修改实际生效的文件。

```text
src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;main
```

从 `independent` 或 `luci-js-preview` 切换时，替换旧行。多个分支使用相同包名，不能并装。

## 更新源与编译

以下命令在编译电脑上执行。

```sh
./scripts/feeds update uugame
git -C feeds/uugame branch --show-current
git -C feeds/uugame log -1 --oneline
```

确认分支为 `main`。如果仍然指向测试分支，先保存本地改动，在干净的构建目录重新拉取。

```sh
./scripts/feeds install -p uugame luci-app-uugamebooster
make menuconfig
```

选择 `luci-app-uugamebooster` 和 `ip-full`，取消 `ip-tiny`。要内置到固件中，将插件选为 `<*>`，再按原流程编译固件。

仅编译插件包可执行以下命令。构建需要下载固定校验值的 Zig 0.13.0。

```sh
make package/feeds/uugame/luci-app-uugamebooster/compile V=s
```

## 升级前检查

以下命令在路由器 SSH 中执行，仅列出文件名和属性。

```sh
ls -l /.sn /.uuplugin_uuid /etc/config/uuplugin
sysupgrade -l | grep -E '^/(\.sn|\.uuplugin_uuid|etc/config/uuplugin)$'
```

- 已绑定设备应有两个非空身份文件 `/.sn` 和 `/.uuplugin_uuid`。确认它们都在升级清单中。
- 插件设置保存在 `/etc/config/uuplugin`。先保存一份路由器配置备份，妥善保管，不要公开。
- **升级清单由刷机前的系统生成。** 旧系统漏掉身份文件时，先在后台的备份文件列表或 `/etc/sysupgrade.conf` 中补上缺少的路径，每行一个，再重新检查。
- 使用保留配置升级，不要使用 `sysupgrade -n`。重启后在手机 App 核对在线状态。

## 如何回退

| 需要恢复的内容 | 操作 |
| --- | --- |
| 网易加速核心 | 在 **核心管理** 中选择可用的回退版本 |
| 本次 3.3 → 4.0 免刷机试用 | 仅在仍为试用文件且原脚本可用时执行 `sh /tmp/uu-view.sh restore` |
| 合并前的正式插件 | 在单独的构建目录把源末尾改为 `;backup/pre-4.0-main`，重新编译 |

备份分支保留旧版插件源码，不包含你的路由器配置或身份文件。正式刷入 4.0 后不要使用试用脚本回退。
