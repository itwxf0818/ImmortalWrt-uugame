include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-uugamebooster
PKG_VERSION:=4.0
PKG_RELEASE:=1
PKG_LICENSE:=Apache-2.0
PKG_BUILD_DIR:=$(BUILD_DIR)/$(PKG_NAME)-$(PKG_VERSION)

ZIG_VERSION:=0.13.0
ZIG_ARCHIVE:=zig-linux-x86_64-$(ZIG_VERSION).tar.xz

# Zig strips both shared objects at link time. The SDK strip tool only handles x86.
RSTRIP:=:
include $(INCLUDE_DIR)/package.mk

define Download/zig
  FILE:=$(ZIG_ARCHIVE)
  URL:=https://ziglang.org/download/$(ZIG_VERSION)
  HASH:=d45312e61ebcc48032b77bc4cf7fd6915c11fa16e4aad116b66c9468211230ea
endef
$(eval $(call Download,zig))

define Package/luci-app-uugamebooster
  SECTION:=luci
  CATEGORY:=LuCI
  SUBMENU:=3. Applications
  TITLE:=LuCI support for NetEase UU Game Booster
  URL:=https://github.com/itwxf0818/ImmortalWrt-uugame
  DEPENDS:=@TARGET_x86_64 +luci-base +luci-compat +luci-lua-runtime +kmod-tun +libstdcpp \
    +kmod-ipt-nat +ca-bundle +unshare +ip-full +nftables +iptables-nft +tcpdump-mini +curl
endef

define Package/luci-app-uugamebooster/conffiles
/etc/config/uuplugin
endef

define Build/Prepare
	mkdir -p "$(PKG_BUILD_DIR)"
	mkdir -p "$(PKG_BUILD_DIR)/zig"
	$(TAR) -xJf "$(DL_DIR)/$(ZIG_ARCHIVE)" -C "$(PKG_BUILD_DIR)/zig" --strip-components=1
endef

define Build/Configure
endef

define Build/Compile
	mkdir -p "$(PKG_BUILD_DIR)/runtime"
	ZIG_GLOBAL_CACHE_DIR="$(PKG_BUILD_DIR)/zig-cache" "$(PKG_BUILD_DIR)/zig/zig" cc \
		-target x86_64-linux-musl -shared -fPIC -O2 -s \
		-o "$(PKG_BUILD_DIR)/runtime/uu-view-preload-x86_64.so" "./src/uu-view-preload.c"
	ZIG_GLOBAL_CACHE_DIR="$(PKG_BUILD_DIR)/zig-cache" "$(PKG_BUILD_DIR)/zig/zig" cc \
		-target aarch64-linux-musl -shared -fPIC -O2 -s \
		-o "$(PKG_BUILD_DIR)/runtime/uu-view-preload-aarch64.so" "./src/uu-view-preload.c"
	python3 "./tools/po2lmo.py" \
		"./po/zh_Hans/uugamebooster.po" \
		"$(PKG_BUILD_DIR)/runtime/uugamebooster.zh-cn.lmo"
endef

define Package/luci-app-uugamebooster/install
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/i18n $(1)/usr/lib/uuplugin $(1)/lib/upgrade/keep.d
	$(INSTALL_DIR) $(1)/usr/lib/lua/luci/controller
	$(INSTALL_DATA) ./luasrc/controller/uuplugin.lua $(1)/usr/lib/lua/luci/controller/
	$(INSTALL_DATA) ./luasrc/uu_monitor.lua $(1)/usr/lib/lua/luci/
	$(CP) "./root/." $(1)/
	$(INSTALL_DATA) "$(PKG_BUILD_DIR)/runtime/"*.so $(1)/usr/lib/uuplugin/
	$(INSTALL_DATA) "$(PKG_BUILD_DIR)/runtime/"*.lmo $(1)/usr/lib/lua/luci/i18n/
	$(INSTALL_DATA) ./sysupgrade-keep.conf $(1)/lib/upgrade/keep.d/luci-app-uugamebooster
	chmod 0755 $(1)/etc/init.d/uu-core-watch $(1)/etc/init.d/uuplugin $(1)/etc/uci-defaults/45_luci-uuplugin
	chmod 0755 $(1)/usr/libexec/uuplugin/uu-* $(1)/usr/libexec/uuplugin/xt/iptables
endef

$(eval $(call BuildPackage,luci-app-uugamebooster))
