#!/bin/sh
# Use a temporary filesystem, fake init/detection, and inert ELF headers.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
core=luci-app-uugamebooster/root/usr/libexec/uuplugin/uu-core
sed -e 's|/var/run/uuplugin-boot|$dir/ticket|g' -e 's|^cache=/usr/share/uuplugin-cache$|cache="$dir/cache"|' -e '/^main$/d' -e 's|^base=/var/tmp$|base="$dir/run"|' \
    -e 's|^init=/etc/init.d/uuplugin$|init=fake_init|' \
    -e 's|^detect=/usr/libexec/uuplugin/uu-detect$|detect=fake_status|' \
    -e 's|/sys/class/net/|$dir/net/|' -e 's/==\"0\"/==uid/' \
    -e 's/awk .*drwx/awk -v uid="$(id -u)" '\''$1=="drwx/' "$core" > "$dir/lib"
grep -qx 'cache="$dir/cache"' "$dir/lib"
grep -qx 'base="$dir/run"' "$dir/lib"
grep -qx 'init=fake_init' "$dir/lib"
grep -qx 'detect=fake_status' "$dir/lib"
case "$(uname -s)" in MINGW*|MSYS*) ulimit() { :; } ;; esac
mkdir "$dir/fixture" "$dir/run"
for f in uuplugin xuplugin-guardian xtables-nft-multi; do
	printf '\177ELF\002\001\000\000\000\000\000\000\000\000\000\000\002\000\076\000' > "$dir/fixture/$f"
done
echo fixture > "$dir/fixture/uu.conf"
tar czf "$dir/package" -C "$dir/fixture" uuplugin xuplugin-guardian xtables-nft-multi uu.conf
sum=$(md5sum "$dir/package" | cut -d' ' -f1)
release=14.12.2
host=uurouter.gdl.netease.com
query='?key1=abc123&key2=456def'
busy=
bad=
auto=1
run() (
	set +eu
	action=$1
	. "$dir/lib"
	cfg() { case "$1" in arch) echo auto;; enabled) echo 1;; core_auto) echo "$auto";; esac; }
	logger() { echo "$*"; }
	sleep() { :; }
	ip() { echo probe >> "$dir/probes"; echo default; }
	timeout() { return 0; }
	fake_init() { echo "$1" >> "$dir/events"; }
	fake_status() {
		printf 'ours=23\nbuild=generic\nforeign=\nboosted=%s\n' "$busy"
		[ "$(cat "$live/.version")" = "$bad" ] || echo cloud=192.0.2.1:16000
		return 0
	}
	fetch() {
		case "$3" in
			"$api") printf 'http://%s/uuplugin/openwrt-x86_64/v%s/uu.tar.gz%s,%s,,' "$host" "$release" "$query" "$sum" > "$1" ;;
			"https://$host/uuplugin/openwrt-x86_64/v$release/uu.tar.gz$query") cp "$dir/package" "$1" ;;
			*) return 1 ;;
		esac
	}
	main
)
(
	set +eu
	action=boot
	. "$dir/lib"
	note() { :; }
	ip() { :; }
	sleep() { echo tick >> "$dir/wait"; }
	touch "$dir/ticket"
	wait_network || exit 1
	test "$(wc -l < "$dir/wait")" -eq 5 || exit 1
	sleep() { rm -f "$dir/ticket"; }
	if wait_network; then exit 1; fi
)
reject() { if run "$1"; then echo "unexpected success: $1"; exit 1; fi; }
touch "$dir/ticket"
run boot
test "$(wc -l < "$dir/probes")" -eq 1
run remember
test -s "$dir/cache/index"
rm -rf "$dir/run/uu"
host=example.invalid
run boot
test "$(wc -l < "$dir/probes")" -eq 1
grep -qx cache "$dir/run/uu/.source"
host=uurouter.gdl.netease.com
current="$dir/run/uu/.version"
grep -qx 14.12.2 "$current"
run check
query='?key1=x#fragment'
reject check
query='/extra?key1=x'
reject check
query='?key1=x&key2=y'
host=example.invalid
reject check
host=uurouter.gdl.netease.com
query=
release=14.14.4
echo new >> "$dir/fixture/uu.conf"
tar czf "$dir/package" -C "$dir/fixture" uuplugin xuplugin-guardian xtables-nft-multi uu.conf
sum=00000000000000000000000000000000
reject update
sum=$(md5sum "$dir/package" | cut -d' ' -f1)
busy=192.0.2.1
reject update
busy=
release=14.9.9
reject auto
release=14.14.4
auto=0
run auto
auto=1
test ! -e "$dir/events"
bad=14.14.4
reject update
grep -qx 14.12.2 "$current"
test "$(wc -l < "$dir/events")" -eq 4
bad=
run auto
grep -qx 14.14.4 "$current"
run update
test "$(wc -l < "$dir/events")" -eq 6
test ! -d "$dir/run/uu-manager/lock"
run rollback
grep -qx 14.12.2 "$current"
busy=192.0.2.3
reject rollback
busy=
run rollback
grep -qx 14.14.4 "$current"
old=$(awk 'NR==2 {print $3}' "$dir/cache/index")
test -n "$old"
echo corrupt > "$dir/cache/$old"
reject rollback
grep -qx 14.14.4 "$current"
new=$(awk 'NR==1 {print $3}' "$dir/cache/index")
test -n "$new"
echo corrupt > "$dir/cache/$new"
rm -rf "$dir/run/uu"
run boot
grep -qx official "$dir/run/uu/.source"
run cache
lock=$dir/run/uu-manager/lock
mkdir -p "$lock/owner.99999999.100"
run reap
test ! -d "$lock"
ticks=$(awk '{print $22}' /proc/$$/stat)
mkdir -p "$lock/owner.$$.$ticks"
reject reap
test -d "$lock/owner.$$.$ticks"
rmdir "$lock/owner.$$.$ticks"
mkdir "$lock/owner.$$.0"
mv "$dir/run/uu" "$dir/run/uu-manager/previous"
run reap
cmp "$dir/fixture/uuplugin" "$dir/run/uu/uuplugin"
test ! -d "$lock"
echo "Core lifecycle and stale lock checks passed"
