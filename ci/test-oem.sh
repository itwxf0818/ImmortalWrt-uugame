#!/bin/sh
# Exercise staging using local inert fixtures only.
set -eu
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
OEM_DIR=$dir/oem
mkdir "$OEM_DIR" "$dir/src"
sed -n '/^install_oem_archive() (/,/^)/p' luci-app-uugamebooster/root/etc/init.d/uuplugin > "$dir/lib"
. "$dir/lib"
case "$(uname -s)" in MINGW*|MSYS*) ulimit() { :; } ;; esac
fetch_file() { cp "$dir/pkg" "$2"; }
elf_arch() { echo "$arch"; }
arch=x86_64
pack() {
	tar czf "$dir/pkg" -C "$dir/src" "$@"
	sum=$(md5sum "$dir/pkg" | cut -d' ' -f1)
}
reject() {
	if install_oem_archive unused "$1"; then exit 1; fi
	test ! -e "$OEM_DIR/uuplugin"
}
for name in uuplugin uu.conf xuplugin-guardian; do echo sample > "$dir/src/$name"; done
pack uuplugin
reject "$sum"
pack ./uu.conf ./uuplugin ./xuplugin-guardian
reject 00000000000000000000000000000000
arch=unknown
reject "$sum"
arch=aarch64
install_oem_archive unused "$sum"
cmp "$dir/src/uuplugin" "$OEM_DIR/uuplugin"
test -z "$(find "$OEM_DIR" -name '.install.*')"
echo 'OEM staging checks passed'
