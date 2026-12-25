#!/bin/sh
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
src=luci-app-uugamebooster/root/usr/libexec/uuplugin/uu-guard
sed -e '/^main$/d' -e '/^dir=/d' -e 's|/var/run/|$dir/|g' -e 's|/var/tmp/|$dir/|g' -e 's|/sys/class/net/|$dir/|g' "$src" > "$dir/lib"
. "$dir/lib"
detect=mock_detect init=mock_init reason= probe=0
cfg(){ case "$1" in enabled|auto_recover) echo 1;; arch) echo auto;; esac; }
mock_detect(){ printf 'ours=%s\nforeign=%s\nbuild=generic\nboosted=%s\nblocked=\ncloud=%s\n' "$owner" "$other" "$ips" "$cloud"; }
mock_init(){ echo "$1" >> "$dir/calls"; }
online(){ test "$net" = up; }
logger(){ :; }
owner=12 other= ips= cloud= net=down
step(){ stamp=$1; recover "$(mock_detect)"; }
step 0
step 119
step 120
test ! -e "$dir/calls"
net=up
touch "$dir/uu-manual-stop"
step 180
test ! -e "$dir/calls"
rm "$dir/uu-manual-stop"
mkdir -p "$dir/uu-manager/lock"
step 240
step 360
test ! -e "$dir/calls"
rmdir "$dir/uu-manager/lock"
step 380
touch "$dir/tun163"
step 510
test ! -e "$dir/calls"
rm "$dir/tun163"
ips=192.0.2.10
step 520
observe "$(mock_detect)"
step 600
observe "$(mock_detect)"
grep -qx '12 192.0.2.10 520' "$dir/devices"
ips=
cloud=192.0.2.1:16000
step 700
cloud=
step 740
step 859
test ! -e "$dir/calls"
step 860
grep -qx restart "$dir/calls"
owner=
step 900
step 1040
test "$(wc -l < "$dir/calls")" -eq 1
step 1160
step 1200
step 1460
step 1500
step 1800
test "$(grep -c '^start$' "$dir/calls")" -eq 2
step 4461
test "$(wc -l < "$dir/calls")" -eq 4
other=foreign
step 5000
step 5300
test "$(wc -l < "$dir/calls")" -eq 4
echo 'Recovery limit, stop, active device, offline and cooldown tests passed'
