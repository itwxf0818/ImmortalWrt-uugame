# UU 游戏加速器 · 独立维护版 3.0

测试分支适用于 ImmortalWrt 25.12.x / x86_64 / APK。保留 LuCI、OpenClash 分流、设备筛选、启动重试和升级保留规则。尚待实机验证。

在 feeds.conf.default 中只保留一条同名源。测试分支使用

    src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;independent

稳定版仍使用

    src-git uugame https://github.com/itwxf0818/ImmortalWrt-uugame.git;main

选中 luci-app-uugamebooster，使用 ip-full，取消 ip-tiny。构建从本仓库读取插件源码，另下载固定校验值的 Zig 0.13.0。不再跟随社区仓库自动更新。来源和授权见 NOTICE 和 LICENSE。网易核心不随包分发。

GitHub 默认分支每日北京时间 07:15 检查网易 x86_64 核心，不操作路由器。首次从旧版升级前执行 sysupgrade -l 确认 /.sn 和 /.uuplugin_uuid 都在备份清单中，保留配置升级。不要公开这两个文件。
