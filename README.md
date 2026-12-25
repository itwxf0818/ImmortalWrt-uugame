# UU 游戏加速器 · 独立维护版 3.0

测试分支适用于 ImmortalWrt 25.12.x / x86_64 / APK。保留 LuCI、OpenClash 分流、设备筛选、启动重试和升级保留规则。尚待实机验证。

在 feeds.conf.default 中只保留一条同名源。测试分支使用

    src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;independent

稳定版仍使用

    src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;main

选中 luci-app-uugamebooster，使用 ip-full，取消 ip-tiny。构建从本仓库读取插件源码，另下载固定校验值的 Zig 0.13.0。不再跟随社区仓库自动更新。来源和授权见 NOTICE 和 LICENSE。网易核心不随包分发。

GitHub 默认分支每日北京时间 07:15 检查网易 x86_64 核心，不操作路由器。首次从旧版升级前执行 sysupgrade -l 确认 /.sn 和 /.uuplugin_uuid 都在备份清单中，保留配置升级。不要公开这两个文件。

## 使用和验证

在源码根目录执行

    ./scripts/feeds update uugame
    ./scripts/feeds install -p uugame luci-app-uugamebooster
    make menuconfig
    make package/feeds/uugame/luci-app-uugamebooster/compile V=s

切换分支时请检查 feeds/uugame 的实际分支，已有的 main 检出可能继续跟踪 main。建议用单独的测试构建目录。

- 在服务 → UU 游戏加速器 → 核心管理查看本次启动安装的版本、上次查询的网易版本和处理结果。已有核心缺少版本记录时显示未知。手动检查不会重启服务。手动更新以官方接口当前返回的包为准，可能包括同版本换包或官方回退。
- 自动更新默认关闭。可选每日或每周，按路由器本地时间设置小时和分钟，每周还可选择星期几。旧配置沿用每日 04:00，首次选择每周默认星期一，只安装更高版本。服务未运行或检测到正在加速时跳过。仅支持 x86_64 游戏主机模式，电脑和手机模式沿用独立的 OEM 流程。
- 首次安装与更新都使用 HTTPS、限定域名、网易 MD5、四项文件清单和 ELF 架构检查。MD5 只用于比对下载内容，无法替代厂商数字签名。网易更改打包格式时会拒绝安装。
- 更新先下载、验证再停服务。本次更新保留旧目录，约 45 秒内未连续两次检测到同一进程连接 16000 端口，会尝试恢复原目录并启动。此检查不能确认手机绑定或游戏实际加速。临时目录不跨路由器重启保留，重启后缺少核心时重新请求网易最新版。
- 在运行日志页检查最近 80 条相关记录。“清除日志”只隐藏此前的 UU 记录，刷新后仍生效，系统日志保留。实机测试时核对手机绑定、PS5 加速、OpenClash 分流和重启后的设备识别。空闲时暂无分流例外是正常情况。
- Linux 可运行 sh ci/test-core.sh 做离线模拟测试。完整 SDK 验证运行 bash ci/verify-apk.sh latest，需安装验证工作流列出的依赖。

OpenClash 分流按每台加速设备各自的 IPv4 地址、UDP 端口和路由标记生成例外。可用 sh ci/test-openclash.sh 检查相似地址的隔离情况。
