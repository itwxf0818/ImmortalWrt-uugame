#!/bin/sh
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
sed -n '/^boot() {/,/^}/p' luci-app-uugamebooster/root/etc/init.d/uuplugin | sed 's|/var/run/uuplugin-boot|$dir/ticket|' > "$dir/lib"
. "$dir/lib"
PROG=$dir/core UU_CONF=$dir/conf
uci() { echo 1; }
uu_log() { :; }
logger() { cat > "$dir/log"; }
start() {
	echo attempt >> "$dir/attempts"
	if [ "$(wc -l < "$dir/attempts")" -lt 3 ]; then download_failed=1; fi
}
sleep() { echo "$1" >> "$dir/delays"; }
boot
wait
test "$(wc -l < "$dir/attempts")" -eq 3
test "$(cat "$dir/delays")" = "$(printf '15\n30')"
: > "$dir/attempts"
sleep() { rm -f "$dir/ticket"; }
boot
wait
test "$(wc -l < "$dir/attempts")" -eq 1
echo 'Boot retry and cancellation checks passed'
