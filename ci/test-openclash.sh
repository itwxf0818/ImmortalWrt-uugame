#!/bin/sh
set -e
uci() { :; }
lib=luci-app-uugamebooster/root/usr/libexec/uuplugin
. "$lib/uu-lib.sh"
. "$lib/uu-sync.d/openclash.sh"
TAG_PREFIX=uu-sync-
SET_SRC=uu_boosted
UU_MARK_CFG=
UU_UDP_PORTS=
ip() {
	echo '100: from 192.0.2.10 fwmark 0x164/0x164 lookup 164'
	echo '101: from 192.0.2.1/32 fwmark 0x163/0x163 lookup 163'
}
nft() {
	[ "$*" = 'list table ip mangle' ] || return 0
	echo 'ip saddr 192.0.2.10 udp dport 1000-2000 meta mark set 0x164'
	echo 'ip saddr 192.0.2.1 udp dport 53 meta mark set 0x163'
}
rules=$(sync_extra_rules '192.0.2.1 192.0.2.10')
echo "$rules"
test "$rules" = 'uu-sync-udp-192_0_2_1|ip saddr @uu_boosted ip saddr 192.0.2.1 meta l4proto udp udp dport { 53 }
uu-sync-mark-192_0_2_1|ip saddr @uu_boosted ip saddr 192.0.2.1 meta mark { 0x163 }
uu-sync-udp-192_0_2_10|ip saddr @uu_boosted ip saddr 192.0.2.10 meta l4proto udp udp dport { 1000-2000 }
uu-sync-mark-192_0_2_10|ip saddr @uu_boosted ip saddr 192.0.2.10 meta mark { 0x164 }'
test -z "$(sync_extra_rules '192.0.2.2')"
echo 'OpenClash isolation checks passed'
