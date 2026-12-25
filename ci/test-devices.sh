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
		rule) echo '1: from 192.0.2.1 lookup 163';;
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
echo 'Device sync, idle probe budget and full status passed'
