#!/bin/sh
set -eu
src=luci-app-uugamebooster/root/usr/libexec/uuplugin/uu-daily
# Only load the functions, and replace the updater with a counter.
eval "$(sed '/^while :/,$d;s|/usr/libexec/uuplugin/uu-core auto|calls=$((calls+1))|' "$src")"
calls=0
enabled=1
core_auto=1
core_frequency= core_weekday= core_hour= core_minute=
cfg() { eval "echo \$$1"; }
tick today 03:59 0
test "$calls" = 0
tick today 04:00 0
tick today 04:00 0
test "$calls" = 1
core_frequency=weekly
core_hour=09
core_minute=08
tick today 09:08 0
test "$calls" = 1
tick tomorrow 09:08 1
test "$calls" = 2
core_weekday=0
tick next 09:08 0
test "$calls" = 3
core_auto=0
tick later 09:08 0
core_auto=1
enabled=0
tick later 09:08 0
test "$calls" = 3
enabled=1
core_frequency=daily
tick later 09:08 2
test "$calls" = 4
echo 'Schedule checks passed'
