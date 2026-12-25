# LuCI 插件版本记录

[返回首页](README.md) · [网易核心更新说明](docs/core.md)

## 4.0-r2 · 正式版

- **界面**　使用原生 LuCI JS 表单，电脑端采用侧栏，手机端采用横向标签。支持深色配色。
- **状态**　集中显示 UU 服务、网易连接、加速设备和版本。
- **诊断**　按网络、服务、身份备份和 OpenClash 分类，汇总正常、待机和需要检查的项目。
- **兼容**　沿用原包名、配置路径和 Lua 后台接口。安装包不再安装旧 CBI 页面。
- **维护**　正式分支改为独立维护，移除社区上游自动同步，保留网易官方核心定时检查。

## 3.3 · 状态与排查

增加状态卡片、日志筛选、错误提示和 OpenClash 规则检查。

## 3.2 · 加速监控

增加设备列表、隧道流量曲线、运行时长和可选的智能故障恢复。

## 3.1 · 缓存与回退

增加本地缓存、版本回退、开机下载重试和身份文件备份检查。

## 3.0 · 核心管理

增加手动更新、每日或每周定时更新、日志清除和按设备分流。

## 旧版源码

[合并前的正式分支备份](https://github.com/itwxf0818/ImmortalWrt-uugame/tree/backup/pre-4.0-main) · [3.3 源码](https://github.com/itwxf0818/ImmortalWrt-uugame/tree/independent)

## 开发验证

在 Linux 安装 [验证工作流](.github/workflows/verify.yml) 中列出的依赖后，可单独执行以下检查。

```sh
node ci/test-native.js
sh ci/test-core.sh
sh ci/test-openclash.sh
bash ci/verify-apk.sh latest
```
