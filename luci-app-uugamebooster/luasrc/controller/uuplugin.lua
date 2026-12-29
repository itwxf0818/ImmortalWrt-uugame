module("luci.controller.uuplugin", package.seeall)

-- Modified by ImmortalWrt-uugame: authenticated core controls and filtered logs.
-- LuCI authenticates the session and checks POST tokens. Enforce the
-- package's UCI access level for direct API calls as well as the menu.
local function allowed(level)
	local sid = require("luci.dispatcher").context.authsession
	if type(sid) == "string" and sid ~= "" then
		local ok, res = pcall(require("luci.util").ubus, "session", "access", {
			ubus_rpc_session = sid, scope = "uci", object = "uuplugin",
			["function"] = level
		})
		if ok and type(res) == "table" and res.access == true then return true end
	end
	require("luci.http").status(403, "Forbidden")
	return false
end

function core_action()
	if not allowed("write") then return end
	local http = require "luci.http"
	local action = http.formvalue("operation")
	local service = {start=true, stop=true, restart=true}
	local core = {check=true, update=true, cache=true, rollback=true}
	if not service[action] and not core[action] then http.status(400, "Invalid operation"); return end
	local sys = require "luci.sys"
	if require("nixio.fs").access("/var/tmp/uu-manager/lock") then http.status(409, "Busy"); return end
	local command = service[action] and "/etc/init.d/uuplugin " or "/usr/libexec/uuplugin/uu-core "
	if service[action] and action ~= "stop" and require("luci.model.uci").cursor():get_first("uuplugin","uuplugin","enabled") ~= "1" then
		http.status(400, "Disabled")
		return
	end
	sys.call("(" .. command .. action .. " 2>&1 | logger -t uuplugin-boot) </dev/null >/dev/null 2>&1 &")
	http.prepare_content("application/json")
	http.write_json({queued=true})
end

-- Mark the boundary in the same ring buffer. When it rotates out, all
-- older entries are already gone. Never clear the shared system log.
function clear_log()
	if not allowed("write") then return end
	local http = require "luci.http"
	if require("luci.sys").call("logger -t uu-log-view cleared") ~= 0 then
		http.status(500, "Cannot mark log")
		return
	end
	http.prepare_content("application/json")
	http.write_json({ cleared = true })
end

function core_log()
	if not allowed("read") then return end
	local text = require("luci.sys").exec([[logread | grep -E ' uu-log-view: cleared$|uu-core:|uu-guard:|uuplugin-boot:|uu-(sync|openclash):|uuplugin\[' | grep -viE 'https?://|token=|uuid=|password=|key[12]=' | tail -n 80]])
	text = text:gsub("^.* uu%-log%-view: cleared\n?", "")
	luci.http.prepare_content("text/plain; charset=utf-8")
	luci.http.write(text)
end

-- Return only booleans, never identity data, backup paths or signed URLs.
function diagnose()
	if not allowed("read") then return end
	local http, sys, fs = require "luci.http", require "luci.sys", require "nixio.fs"
	local d = {}
	-- Inspect metadata only, with fixed paths. Never open or rewrite an ID.
	local function identity(path, uuid)
		if fs.readlink(path) then return false, false, false end
		local s = fs.stat(path)
		if not s or s.type ~= "reg" or s.size <= 0 then return false, false, false end
		-- Minimal BusyBox images may omit stat(1). Only parse the stable
		-- mode, link count and numeric owner columns of ls -ldn.
		local mode,links,uid = (sys.exec("ls -ldn " .. path .. " 2>/dev/null") or ""):match("^%s*(%S+)%s+(%d+)%s+(%d+)%s")
		local known = mode ~= nil and #mode == 10 and mode:sub(1,1) == "-"
		local private = uid == "0" and links == "1" and (mode == "-rw-------" or mode == "-r--------")
		local plausible = uuid and (s.size == 36 or s.size == 37) or
			(not uuid and s.size >= 8 and s.size <= 4096)
		return true, plausible, private, known
	end
	d.sn, d.sn_size, d.sn_private, d.sn_checked = identity("/.sn", false)
	d.uuid, d.uuid_size, d.uuid_private, d.uuid_checked = identity("/.uuplugin_uuid", true)
	local paths = "\n" .. sys.exec("sysupgrade -l 2>/dev/null | grep -Fx -e /.sn -e /.uuplugin_uuid") .. "\n"
	d.keep_sn = paths:find("\n/.sn\n", 1, true) ~= nil
	d.keep_uuid = paths:find("\n/.uuplugin_uuid\n", 1, true) ~= nil
	d.tun = fs.access("/dev/net/tun") and true or false
	d.route = sys.call("ip route show default | grep -q '^default'") == 0
	d.dns = sys.call("timeout 5 nslookup router.uu.163.com >/dev/null 2>&1") == 0
	d.api = sys.call([[curl -q -fsS --max-time 8 --max-filesize 4096 --proto '=https' 'https://router.uu.163.com/api/plugin?type=openwrt-x86_64&output=text' 2>/dev/null | grep -q '/uuplugin/openwrt-x86_64/v']]) == 0
	local det = sys.exec("/usr/libexec/uuplugin/uu-detect 2>/dev/null")
	d.running = det:match("ours=%d+") ~= nil
	d.connected = det:match("cloud=[^\r\n]+:16000") ~= nil
	d.tunnel = sys.call("ip -o link show | grep -qE ': tun16[0-9]*[:@]'") == 0
	d.boosted = det:match("boosted=[^\r\n]+") ~= nil
	-- Only inspect fw4 on explicit request. Never send rule text to the browser.
	d.oc_running = det:match("\nopenclash=[1-9]") ~= nil
	d.oc_off = sys.exec("uci -q get 'uuplugin.@uuplugin[0].openclash_mode'"):match("^off%s*$") ~= nil
	if d.oc_running and not d.oc_off then
		local wanted = fs.readfile("/var/run/uu-openclash.want") or ""
		local tags = {}
		for tag in wanted:gmatch("uu%-sync%-[%w_%-]+|") do
			tags[#tags+1] = 'comment "' .. tag:sub(1,-2) .. '"'
		end
		local complete = #tags > 0
		d.oc_chain = false
		for _, chain in ipairs({"openclash","openclash_mangle"}) do
			local rules = sys.exec("nft list chain inet fw4 " .. chain .. " 2>/dev/null")
			if rules:find("chain " .. chain .. " {",1,true) then
				d.oc_chain = true
				for _,tag in ipairs(tags) do
					if not rules:find(tag,1,true) then complete=false end
				end
			end
		end
		d.oc_rules = d.oc_chain and complete
		local members = {}
		local set = sys.exec("nft list set inet fw4 uu_boosted 2>/dev/null")
		for ip in set:gmatch("%d+%.%d+%.%d+%.%d+") do members[ip]=true end
		local active = det:match("\nboosted=([^\r\n]*)") or ""
		d.oc_devices = false
		for ip in active:gmatch("%S+") do
			if not members[ip] then d.oc_devices=false; break end
			d.oc_devices=true
		end
	end
	http.prepare_content("application/json")
	http.write_json(d)
end

local function next_check(uci)
	local function get(k, fallback)
		return uci:get_first("uuplugin", "uuplugin", k) or fallback
	end
	if get("enabled") ~= "1" or get("core_auto") ~= "1" then return "已关闭" end
	local hour, minute = tonumber(get("core_hour","04")), tonumber(get("core_minute","00"))
	local weekly = get("core_frequency","daily") == "weekly"
	local weekday = tonumber(get("core_weekday","1"))
	if not hour or not minute or hour > 23 or minute > 59 or hour < 0 or minute < 0 then return "时间设置异常" end
	local now = os.time()
	for i = 0, 7 do
		local t = os.date("*t", now)
		t.day, t.hour, t.min, t.sec, t.isdst = t.day+i, hour, minute, 0, nil
		local at = os.time(t)
		if at and at > now and (not weekly or os.date("*t",at).wday-1 == weekday) then
			return os.date("%Y-%m-%d %H:%M", at)
		end
	end
	return "请检查计划"
end

function index()
	if not nixio.fs.access("/etc/config/uuplugin") then
		return
	end

	local page = entry({"admin", "services", "uuplugin"}, view("uuplugin"),
		_("UU Game Booster"), 99)
	page.dependent = true
	page.acl_depends = { "luci-app-uugamebooster" }
	entry({"admin", "services", "uuplugin", "options"}, call("options")).leaf = true
	entry({"admin", "services", "uuplugin", "core"}, post("core_action")).leaf = true
	entry({"admin", "services", "uuplugin", "diagnose"}, post("diagnose")).leaf = true
	entry({"admin", "services", "uuplugin", "clearlog"}, post("clear_log")).leaf = true
	entry({"admin", "services", "uuplugin", "logs"}, call("core_log")).leaf = true
	entry({"admin", "services", "uuplugin", "status"}, call("act_status")).leaf = true
end

-- The proxies this plugin can share the LAN with, read from the descriptors in
-- uu-sync.d/ rather than kept as a list here. One file per proxy is the whole
-- contract: the engine (uu-sync) runs it, the service starts it, and both this
-- controller and the CBI form ask this function rather than keeping a second
-- copy of the list that could drift from the scripts.
function backends()
	local fs = require "nixio.fs"
	local list = {}
	local d = "/usr/libexec/uuplugin/uu-sync.d"

	local p = io.popen("ls " .. d .. "/*.sh 2>/dev/null")
	if p then
		for path in p:read("*a"):gmatch("%S+") do
			local id = path:match("([^/]+)%.sh$")
			local body = fs.readfile(path) or ""
			if id then
				list[#list + 1] = {
					id = id,
					label = body:match("\nLABEL=\"([^\"]+)\"")
						or body:match("\nLABEL=([^\r\n]+)")
						or id,
					config = body:match("\nCONFIG=([^\r\n]+)") or "",
				}
			end
		end
		p:close()
	end

	-- ls sorts alphabetically, which puts HomeProxy above the two proxies most
	-- people actually run. Order the known ones the way the docs do, and leave
	-- anything new at the end in the order it was found.
	local rank = { openclash = 1, nikki = 2, homeproxy = 3, ua3f = 4 }
	for i, b in ipairs(list) do
		b._rank = rank[b.id] or (100 + i)
	end
	table.sort(list, function(a, b) return a._rank < b._rank end)

	return list
end

-- Only expose display names and option keys. Keep paths server-side.
function options()
	if not allowed("read") then return end
	local http = require "luci.http"
	local fs = require "nixio.fs"
	local uci = require("luci.model.uci").cursor()
	local all = uci:get_first("uuplugin", "uuplugin", "coex_tabs") == "all"
	local proxies = {}
	for _, b in ipairs(backends()) do
		if all or (b.config ~= "" and fs.access(b.config)) then
			proxies[#proxies + 1] = { id = b.id, label = b.label }
		end
	end
	if all or fs.access("/etc/config/passwall") then
		proxies[#proxies + 1] = { id = "passwall", label = "PassWall" }
	end
	http.prepare_content("application/json")
	http.write_json({ proxies = proxies })
end

local function passwall_status()
	local ok, services = pcall(require("luci.util").ubus, "service", "list", {name="passwall"})
	if not ok or type(services) ~= "table" then return nil end
	local service = services.passwall
	if not service then return false end
	if type(service.instances) ~= "table" then return nil end
	for _, instance in pairs(service.instances) do
		if instance.running == true then return true end
	end
	return false
end

function act_status()
	if not allowed("read") then return end
	local sys = require "luci.sys"
	local fs  = require "nixio.fs"
	local uci = require "luci.model.uci".cursor()
	local e = {}
	local monitor = luci.http.formvalue("monitor") == "1"
	local instance = luci.http.formvalue("instance")
	if monitor and instance then
		local quick = require("luci.uu_monitor").quick(fs, instance, luci.http.formvalue("tunnels") or "")
		if quick then
			luci.http.prepare_content("application/json")
			luci.http.write_json(quick)
			return
		end
	end

	-- uu-detect distinguishes our instance from a competing UU install by
	-- comparing /proc/<pid>/exe. Doing this inline with pgrep does not work:
	-- "pgrep -f <path>" matches the shell running the check, and busybox's
	-- "pgrep -x" misses a process whose comm is an exact match.
	local det = sys.exec("/usr/libexec/uuplugin/uu-detect 2>/dev/null") or ""
	if det == "" or det:find("\ndevice_error=1",1,true) then
		luci.http.status(503, "Device probe unavailable")
		return
	end
	e.running = det:match("ours=(%d+)") ~= nil
	e.foreign = det:match("foreign=([^\r\n]+)")

	-- What is running, in the terms that matter to someone reading this page:
	-- which CPU, and whether the build in use can boost PCs and phones. The
	-- token is passed through untranslated - a controller has no "translate" in
	-- scope (the dispatcher only defines the no-op _() used to extract menu
	-- strings), so the wording lives in the template instead.
	e.arch = sys.exec("uname -m"):gsub("%s+$", "")
	local function version(path)
		return (fs.readfile(path) or ""):match("^([%d.]+)%s*$")
	end
	e.enabled = uci:get_first("uuplugin","uuplugin","enabled") == "1"
	e.cache_enabled = uci:get_first("uuplugin","uuplugin","core_cache") ~= "0"
	local idx = fs.readfile("/usr/share/uuplugin-cache/index") or ""
	e.cached = idx:match("^([%d.]+) ")
	e.previous = idx:match("\n([%d.]+) ")
	e.checked = fs.readfile("/var/tmp/uu-manager/checked")
	e.next_check = next_check(uci)
	e.source = (fs.readfile("/var/tmp/uu/.source") or ""):match("^(%a+)")
	local digest = fs.readfile("/var/tmp/uu-manager/latest-md5")
	e.same = digest ~= nil and digest == fs.readfile("/var/tmp/uu/.md5")
	e.latest = version("/var/tmp/uu-manager/latest")
	e.result = fs.readfile("/var/tmp/uu-manager/result")
	e.busy = fs.access("/var/tmp/uu-manager/lock") and true or false
	e.build = det:match("build=([%w%-]*)")
	if e.build == "generic" then e.current = version("/var/tmp/uu/.version") end
	if e.build == "" then e.build = nil end
	-- This firmware's iptables has no DNAT target, so the core's DNS redirect
	-- is being done in nftables instead
	e.dnat_fallback = det:match("dnat=nft") ~= nil

	e.boosted = det:match("boosted=([^\r\n]*)")
	if e.boosted == "" then e.boosted = nil end

	-- Until the control connection is up the phone app cannot find the router,
	-- even though the process is running. Binding itself lives in NetEase's
	-- cloud and nothing on the router records it, so the app is the place to
	-- check that.
	e.cloud = det:match("cloud=([^\r\n]*)")
	if e.cloud == "" then e.cloud = nil end
	if e.build == "generic" and e.cloud and not e.cloud:match(":16000$") then e.cloud = nil end
	e.ready = (e.running and e.cloud ~= nil)
	if not e.running then
		e.phase = "stopped"
	elseif e.cloud == nil then
		e.phase = "starting"
	else
		e.phase = "ready"
	end

	-- Switched on, but without its boot link it would not come back after a
	-- reboot. The next start or reload repairs it; until then, say so.
	e.no_bootstart = uci:get_first("uuplugin", "uuplugin", "enabled") == "1"
		and not fs.access("/etc/rc.d/S99uuplugin")

	local function lines(path)
		local n, st = 0, fs.readfile(path)
		if st then
			for _ in st:gmatch("[^\r\n]+") do n = n + 1 end
		end
		return n
	end

	-- One entry per installed proxy. "running" here means intercepting, as
	-- reported from the live system: a proxy can be installed and stopped, and
	-- then there is nothing to exempt.
	e.sync = {}
	for _, b in ipairs(backends()) do
		if b.config ~= "" and fs.access(b.config) then
			local state = det:match("\n" .. b.id .. "=(%S*)") or ""
			local entry = {
				id = b.id,
				label = b.label,
				running = (state ~= "" and state ~= "0"),
				mode = uci:get_first("uuplugin", "uuplugin", b.id .. "_mode")
					or "cooperative",
				exempted = lines("/var/run/uu-" .. b.id .. ".state"),
			}
			if monitor and b.id == "openclash" then
				local base = "/var/run/uu-openclash"
				local pid = (fs.readfile(base..".lock/pid") or ""):match("^(%d+)")
				local cmd = pid and fs.readfile("/proc/"..pid.."/cmdline") or ""
				entry.worker = cmd:gsub("%z", " "):find("uu-sync openclash ", 1, true) ~= nil
				entry.failed = fs.access(base..".state.failed") and true or false
				entry.applied = fs.access(base..".sig") and true or false
			end
			-- HomeProxy's only handled mode is sing-box's TUN inbound; its
			-- other modes hook fw4 and this exemption cannot reach them.
			if b.id == "homeproxy" and entry.running and state ~= "tun" then
				entry.note = "tun-only"
			end
			e.sync[#e.sync + 1] = entry
		end
	end

	-- PassWall is not an engine backend (it works in iptables), but the panel
	-- shows it alongside them. Its count is boosted devices, not prefixes.
	if fs.access("/etc/config/passwall") then
		e.sync[#e.sync + 1] = {
			id = "passwall",
			label = "PassWall",
			running = passwall_status(),
			mode = uci:get_first("uuplugin", "uuplugin", "passwall_mode") or "off",
			exempted = lines("/var/run/uu-passwall.state"),
		}
	end

	-- UU creates one TUN per boosted device (tun163, tun164, ...), so list them all
	local tun = sys.exec("ip -o link show 2>/dev/null | awk -F': ' '{print $2}' | cut -d'@' -f1 | grep -E '^tun16[0-9]*$' | grep -v '^utun' | tr '\\n' ' '")
	e.tun = tun and tun:gsub("%s+$", "") or ""
	require("luci.uu_monitor").populate(e, det, fs, uci, monitor)

	luci.http.prepare_content("application/json")
	luci.http.write_json(e)
end
