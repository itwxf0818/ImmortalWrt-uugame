#!/bin/sh
# Exercise the actual sync entry point with mock network and configuration.
set -e
lib=luci-app-uugamebooster/root/usr/libexec/uuplugin
uci() { :; }
. "$lib/uu-lib.sh"
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
DETECT=fixture
fixture() (
	set +e
	. "$lib/uu-detect"
)
uci() {
	echo uci >> "$dir/calls"
	case "$3" in
		*.device_mode) echo "$mode";;
		*.device_ip) echo 192.0.2.10;;
	esac
}
ip() {
	[ "$active" = 1 ] || return 0
	case "$1" in
		rule) echo '1: from 192.0.2.1/32 lookup 163';;
		route) echo 'default dev tun163';;
	esac
}
nft() {
	if [ "$*" = 'list tables' ]; then
		[ "$active" != 1 ] || echo 'table ip XU_ACC_DEVICE_192.0.2.10_filter'
	else
		echo proxy >> "$dir/calls"
	fi
}
pgrep() { echo process >> "$dir/calls"; }
ubus() { echo ubus >> "$dir/calls"; }
netstat() { echo sockets >> "$dir/calls"; }
active=0 mode=all
test -z "$(boosted_ips)"
test ! -s "$dir/calls"
active=1
test "$(boosted_ips)" = '192.0.2.1
192.0.2.10'
test "$(cat "$dir/calls")" = uci
mode=blacklist
test "$(boosted_ips)" = 192.0.2.1
mode=whitelist
test "$(boosted_ips)" = 192.0.2.10
test -z "$(grep -v '^uci$' "$dir/calls")"
fixture full > "$dir/full"
grep -qx 'boosted=192.0.2.10' "$dir/full"
grep -qx 'blocked=192.0.2.1' "$dir/full"
grep -qx process "$dir/calls"
uci() {
	case "$3" in
		*.device_mode) echo whitelist;;
		*.device_mac) echo 02:00:00:00:00:ff;;
	esac
}
test -z "$(boosted_ips)"
fixture full > "$dir/full"
grep -qx 'blocked=192.0.2.1 192.0.2.10' "$dir/full"
ip(){
	case "$1" in
		rule) echo '1: from 192.0.2.1 lookup 163';;
		route) return 1;;
	esac
}
if boosted_ips; then exit 1; fi
ip(){ return 1; }
if boosted_ips; then exit 1; fi
ip(){ :; }
nft(){ return 1; }
if boosted_ips; then exit 1; fi
if fixture full > "$dir/full"; then exit 1; fi
grep -qx 'device_error=1' "$dir/full"
sed -n '/^scan() {/,/^}$/p' "$lib/uu-passwall-sync" > "$dir/passwall"
. "$dir/passwall"
STATE=$dir/pw
del_exempt(){ echo "$1" >> "$dir/deleted"; }
ensure_exempt(){ return 0; }
purge_v6_drop(){ :; }
boosted_ips(){ echo 192.0.2.1; }
scan
test "$(cat "$STATE")" = 192.0.2.1
boosted_ips(){ return 1; }
if scan; then exit 1; fi
test ! -e "$dir/deleted"
test -s "$STATE"
boosted_ips(){ :; }
scan
grep -qx 192.0.2.1 "$dir/deleted"
test ! -s "$STATE"
echo 'Device sync, idle probe budget and full status passed'
