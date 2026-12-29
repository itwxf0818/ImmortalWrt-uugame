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
local access = "none"
local ctx = {authsession="test"}
package.loaded["luci.dispatcher"] = {context=ctx}
package.loaded["luci.util"] = {ubus=function(service, method, args)
	assert(service=="session" and method=="access" and args.ubus_rpc_session=="test")
	assert(args.scope=="uci" and args.object=="uuplugin")
	if access=="offline" then error("offline") end
	return {access=access=="write" or access=="read" and args["function"]=="read"}
end}
local code
http.status=function(n) code=n end
for _,role in ipairs({"offline","none","read"}) do
	access=role
	for _,fn in ipairs({ctl.clear_log,ctl.core_action,ctl.options,ctl.core_log,ctl.diagnose,ctl.act_status}) do
		if role~="read" or fn==ctl.clear_log or fn==ctl.core_action then
			code=nil
			fn()
			assert(code==403)
		end
	end
end
access="write"
ctx.authsession=nil
code=nil
ctl.clear_log()
assert(code==403)
ctx.authsession="test"
print("Session and per-action permissions passed")
ctl.clear_log()
access="read"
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
	readlink = function() return nil end,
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
assert(result.sn_size and not result.sn_private)
local fs = package.loaded["nixio.fs"]
local sys = package.loaded["luci.sys"]
local exec = sys.exec
local listing
sys.exec = function(cmd)
	assert(not cmd:find("stat -c",1,true))
	if cmd:find("ls -ldn",1,true) then return listing end
	return exec(cmd)
end
fs.stat = function() return {type="reg",size=36} end
for _,case in ipairs({
	{"-rw-rw-rw-    1 0        0              54 Nov 30 13:16 /.sn", false},
	{"-rw-------    1 0        0              36 Nov 30 13:16 /.uuplugin_uuid", true},
	{"-r-------- 1 0 0 36", true},
	{"-rw------- 2 0 0 36", false},
	{"-rw------- 1 100 0 36", false}
}) do
	listing = case[1]
	ctl.diagnose()
	assert(result.sn_checked and result.uuid_checked and result.uuid_size)
	assert(result.sn_private == case[2] and result.uuid_private == case[2])
end
listing = ""
ctl.diagnose()
assert(result.sn_checked == false and result.uuid_checked == false)
fs.stat = function() return {type="reg",size=1} end
ctl.diagnose()
assert(not result.sn_size and not result.uuid_size)
fs.readlink = function() return "/not-an-identity" end
ctl.diagnose()
assert(not result.sn and not result.uuid)
fs.readlink = function() return nil end
sys.exec = exec
for _, v in pairs(result) do assert(type(v) == "boolean") end
access="write"
http.formvalue = function() return "restart;id" end
http.status = function(code) result = code end
ctl.core_action()
assert(result == 400)
print("Diagnostic privacy and action checks passed")

local ips = "192.0.2.10"
local rule = 'comment "uu-sync-dest"'
package.loaded["nixio.fs"].readfile = function(p)
	assert(p == "/var/run/uu-openclash.want")
	return "uu-sync-dest|ip saddr . ip daddr @uu_dev_dests\n"
end
package.loaded["luci.sys"].exec = function(cmd)
	if cmd:find("uu-detect",1,true) then return "ours=10\nopenclash=23\nboosted=192.0.2.1\n" end
	if cmd:find("nft list chain",1,true) then return "chain openclash { "..rule.." }" end
	if cmd:find("nft list set",1,true) then return "elements = { "..ips.." }" end
	return ""
end
ctl.diagnose()
assert(result.oc_running and result.oc_rules and not result.oc_devices)
ips="192.0.2.10, 192.0.2.1"
rule='comment "uu-sync-dest-extra"'
ctl.diagnose()
assert(not result.oc_rules and result.oc_devices)
for _, v in pairs(result) do assert(type(v) == "boolean") end
print("Read-only OpenClash checks passed")
local util=package.loaded["luci.util"]
local session=util.ubus
local services={}
util.ubus=function(service,method,args)
	if service=="session" then return session(service,method,args) end
	assert(service=="service" and method=="list" and args.name=="passwall")
	return services
end
package.loaded["luci.model.uci"]={cursor=function() return {get_first=function() return "0" end} end}
package.loaded["luci.uu_monitor"]={populate=function() end}
http.formvalue=function() return nil end
ctl.backends=function() return {} end
fs.readfile=function() return nil end
sys.exec=function() return "ours=12\nbuild=generic\n" end
ctl.act_status()
assert(result.sync[1].running==false)
services.passwall={instances={one={running=true}}}
ctl.act_status()
assert(result.sync[1].running==true)
services=nil
ctl.act_status()
assert(result.sync[1].running==nil)
sys.exec=function() return "ours=12\ndevice_error=1\n" end
ctl.act_status()
assert(result==503)
print("PassWall and device probe errors passed")
