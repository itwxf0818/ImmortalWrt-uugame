-- Local metrics only. In particular, never copy the full DHCP or ARP table.
local M = {}
local function names(fs, active)
	local devices = {}
	for ip in (active or ""):gmatch("%S+") do
		if ip:match("^%d+%.%d+%.%d+%.%d+$") then devices[ip] = {ip=ip} end
	end
	if not next(devices) then return devices end
	for line in (fs.readfile("/tmp/dhcp.leases") or ""):gmatch("[^\r\n]+") do
		local expires, mac, ip, name = line:match("^(%d+)%s+(%S+)%s+(%S+)%s+(%S+)")
		if devices[ip] and (expires=="0" or tonumber(expires)>os.time()) then
			if name ~= "*" then devices[ip].name = name end
			devices[ip].mac = mac:upper()
		end
	end
	for line in (fs.readfile("/proc/net/arp") or ""):gmatch("[^\r\n]+") do
		local ip, mac = line:match("^(%S+)%s+%S+%s+0x2%s+([%x:]+)")
		if devices[ip] and #mac == 17 then
			if devices[ip].mac ~= mac:upper() then devices[ip].name = nil end
			devices[ip].mac = mac:upper()
		end
	end
	return devices
end

-- CPU counters are compared by the browser. No sleep or separate sampler.
local function resources(fs, pid, started, ticks)
	local total, count = 0, 0
	local cpu = (fs.readfile("/proc/stat") or ""):match("^cpu%s+([^\n]+)")
	for field in (cpu or ""):gmatch("%d+") do
		count = count + 1
		if count > 8 then break end -- guest time is included in user time
		total = total + tonumber(field)
	end
	local status = fs.readfile("/proc/"..pid.."/status") or ""
	return { instance = pid.."-"..started, ticks = ticks,
		total = count >= 4 and total or nil,
		rss = tonumber(status:match("VmRSS:%s*(%d+)")) }
end

function M.populate(e, det, fs, uci, monitor, quick)
	local function read(p) return fs.readfile(p) or "" end
	local function number(p) return tonumber(read(p):match("^(%d+)")) end
	local pid = det:match("^ours=(%d+)")
	local up = tonumber(read("/proc/uptime"):match("^([%d.]+)"))
	e.links = {}
	if not quick then
		e.plugin = "4.2-r3"
		e.guard = uci:get_first("uuplugin","uuplugin","auto_recover") == "1"
		e.stopped = fs.access("/var/run/uu-manual-stop") and true or false
		e.guard_state = read("/var/run/uu-guard/state"):match("^%a+")
		e.recovery = read("/var/run/uu-guard/event")
		e.devices = {}
	end
	if not pid or not up then return end
	e.sample = up
	-- Linux x86_64 exports /proc/PID/stat field 22 in USER_HZ (100).
	local rest = read("/proc/"..pid.."/stat"):match("^%d+ %(.+%) (.+)")
	local n, user, system = 2
	for val in (rest or ""):gmatch("%S+") do
		n = n + 1
		if n == 14 then user = tonumber(val) end
		if n == 15 then system = tonumber(val) end
		if n == 22 and tonumber(val) then
			if monitor and user and system then
				e.resources = resources(fs, pid, val, user + system)
			end
			e.age = math.max(0, math.floor(up - tonumber(val)/100))
			e.started = os.date("%Y-%m-%d %H:%M:%S", os.time()-e.age)
			break
		end
	end
	if not quick then
		local devices = names(fs,e.boosted)
		for p,ip,stamp in read("/var/run/uu-guard/devices"):gmatch("(%d+) ([%d.]+) (%d+)") do
			if p==pid and devices[ip] then devices[ip].age = math.max(0,math.floor(up-tonumber(stamp))) end
		end
		for _, device in pairs(devices) do table.insert(e.devices,device) end
		table.sort(e.devices,function(a,b) return a.ip<b.ip end)
		if not next(devices) then return end
	end
	for name in e.tun:gmatch("%S+") do
		if name:match("^tun16%d*$") then
			local dir = "/sys/class/net/"..name.."/"
			local index = number(dir.."ifindex")
			local tx = number(dir.."statistics/tx_bytes")
			local rx = number(dir.."statistics/rx_bytes")
			if index and tx and rx then
				table.insert(e.links,{name=name, id=pid.."-"..index, tx=tx, rx=rx})
			end
		end
	end
end
-- Fast path accepts only the previous UU process instance and UU tunnel names.
-- No caller-provided strings are executed or used as arbitrary file paths.
function M.quick(fs, instance, tunnels)
	if type(instance) ~= "string" or type(tunnels) ~= "string" or #tunnels > 256 then return end
	local pid = instance:match("^(%d+)%-%d+$")
	if not pid or #pid > 10 then return end
	local exe = fs.readlink("/proc/"..pid.."/exe")
	if not exe or not exe:match("/uuplugin$") then return end
	local e = {tun=tunnels}
	M.populate(e, "ours="..pid, fs, nil, true, true)
	if not e.resources or e.resources.instance ~= instance then return end
	return {quick=true, sample=e.sample, age=e.age, links=e.links, resources=e.resources}
end
return M
