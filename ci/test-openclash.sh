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

# Drive the real loop through idle, acceleration, restart, retry and cleanup.
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
sed -n '/^oc_instance() {/,/^# ----.*locking/p' "$lib/uu-sync" | sed "s|/proc/|$tmp/proc/|g" > "$tmp/loop"
. "$tmp/loop"
mkdir -p "$tmp/proc/72"
pgrep(){ echo 72; }
readlink(){ echo /etc/openclash/clash; }
start_time(){ echo "72 (clash meta) S 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 $1" > "$tmp/proc/72/stat"; }
start_time 1
active_tables(){ echo "$tick" >> "$tmp/scans"; echo inet/fw4; }
boosted_ips(){ if [ "$tick" -ge 3 ] && [ "$tick" -le 6 ]; then echo 192.0.2.1; fi; }
has_exemptions(){ return 1; }
log(){ :; }
err(){ :; }
del_legacy(){ :; }
sync_before_apply(){ :; }
sync_on_cleanup(){ :; }
teardown(){ echo "$tick" >> "$tmp/clean"; }
desired_rules(){ echo bypass; }
apply_target(){ echo "$tick $5 $6" >> "$tmp/applied"; test "$tick" != 5; }
nap(){
	tick=$((tick+1))
	if [ "$tick" = 5 ]; then start_time 2; fi
	if [ "$tick" = 8 ]; then exit 0; fi
}
STATE=$tmp/state SIG=$tmp/sig WANT=$tmp/want BACKEND=openclash INTERVAL=5 SYNC_LEASE=0 tick=0
( run_sync bypass )
test "$(cat "$tmp/scans")" = '0
3
4
5
6
7'
test "$(cat "$tmp/applied")" = '3 1 1
4 0 0
5 1 1
6 1 1'
test "$(cat "$tmp/clean")" = 7
test ! -e "$STATE.failed"
# A transient read error must not masquerade as the end of a boost.
: > "$tmp/clean"
boosted_ips(){
	case "$tick" in 0|3) echo 192.0.2.1;; *) return 1;; esac
}
tick=0
( run_sync bypass )
test "$(cat "$tmp/clean")" = 6
echo 'Idle budget, OpenClash restart, retry and cleanup passed'
