local input, output
local http = {
	prepare_content = function() end,
	write = function(text) output = text end,
	write_json = function(value) assert(value.cleared) end
}
luci = { http = http }
package.loaded["luci.http"] = http
package.loaded["luci.sys"] = {
	exec = function() return input end,
	call = function(cmd) assert(cmd == "logger -t uu-log-view cleared"); return 0 end
}
dofile("luci-app-uugamebooster/luasrc/controller/uuplugin.lua")
local ctl = luci.controller.uuplugin
ctl.clear_log()
local marker = "Fri user.notice uu-log-view: cleared\n"
input = "old\n"
ctl.core_log()
assert(output == input)
input = input .. marker
ctl.core_log()
assert(output == "")
input = input .. "older\n" .. marker .. "new\n"
ctl.core_log()
assert(output == "new\n")
print("Log boundary checks passed")
