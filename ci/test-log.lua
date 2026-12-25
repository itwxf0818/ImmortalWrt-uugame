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

local result
http.write_json = function(d) result = d end
package.loaded["nixio.fs"] = {
	stat = function(path) if path == "/.sn" then return {type="reg",size=54} end end,
	access = function() return true end
}
package.loaded["luci.sys"].exec = function(cmd)
	if cmd:find("sysupgrade",1,true) then return "/.sn\n" end
	return "ours=12\ncloud=192.0.2.1:16000\nboosted=\n"
end
package.loaded["luci.sys"].call = function(cmd)
	if cmd:find("link show",1,true) then return 1 end
	return 0
end
ctl.diagnose()
assert(result.connected and result.running and not result.tunnel and not result.boosted)
assert(result.sn and result.keep_sn and not result.uuid and not result.keep_uuid)
for _, v in pairs(result) do assert(type(v) == "boolean") end
http.formvalue = function() return "restart;id" end
http.status = function(code) result = code end
ctl.core_action()
assert(result == 400)
print("Diagnostic privacy and action checks passed")
