local m=dofile("luci-app-uugamebooster/luasrc/uu_monitor.lua")
local data={
	["/proc/uptime"]="1000.1 123",
	["/proc/123/stat"]="123 (uu process) S "..string.rep("0 ",18).."90000 42",
	["/tmp/dhcp.leases"]="0 aa:bb:cc:dd:ee:ff 192.0.2.1 PS5 *\n0 aa:bb:cc:dd:ee:11 192.0.2.10 other *\n",
	["/var/run/uu-guard/devices"]="123 192.0.2.1 800\n",
	["/sys/class/net/tun163/ifindex"]="35\n",
	["/sys/class/net/tun163/statistics/tx_bytes"]="12345\n",
	["/sys/class/net/tun163/statistics/rx_bytes"]="67890\n",
}
local fs={readfile=function(path) return data[path] end,access=function() return false end}
local uci={get_first=function() return "1" end}
local e={boosted="192.0.2.1",tun="tun163 tun0 tun16fake"}
m.populate(e,"ours=123\n",fs,uci)
assert(e.age==100 and e.guard and not e.stopped)
assert(#e.links==1 and e.links[1].tx==12345 and e.links[1].rx==67890)
assert(#e.devices==1 and e.devices[1].name=="PS5" and e.devices[1].age==200)
assert(e.devices[1].mac=="AA:BB:CC:DD:EE:FF")
data["/proc/net/arp"]="192.0.2.1 0x1 0x2 00:11:22:33:44:55 * br-lan"
m.populate(e,"ours=123\n",fs,uci)
assert(not e.devices[1].name and e.devices[1].mac=="00:11:22:33:44:55")
e={tun="tun163"}
m.populate(e,"ours=123\n",fs,uci)
assert(#e.devices==0 and #e.links==0)
print("Live telemetry checks passed")

data["/proc/stat"]="cpu 100 0 100 500 25 25 25 25 700 300\n"
data["/proc/123/status"]="VmRSS:\t2048 kB\n"
data["/proc/123/stat"]="123 (uu process) S "..string.rep("0 ",10).."14 26 "..string.rep("0 ",6).."90000 42"
m.populate(e,"ours=123\n",fs,uci,false)
assert(e.resources==nil)
m.populate(e,"ours=123\n",fs,uci,true)
assert(e.resources.ticks==40 and e.resources.total==800 and e.resources.rss==2048)
assert(e.resources.instance=="123-90000")
fs.readlink=function(p) assert(p=="/proc/123/exe");return "/tmp/uu/uuplugin" end
fs.readfile=function(p)
	assert(not p:find("dhcp") and not p:find("/arp") and not p:find("uu-guard"))
	return data[p]
end
local q=m.quick(fs,"123-90000","tun163 ../../etc tun163/../x")
assert(q.quick and q.sample==1000.1 and #q.links==1 and q.links[1].tx==12345)
assert(q.resources.ticks==40 and not q.devices)
assert(not m.quick(fs,"123-99999","tun163"))
assert(not m.quick(fs,"../123-90000","tun163"))
fs.readlink=function() return "/bin/other" end
assert(not m.quick(fs,"123-90000","tun163"))
print("On-demand CPU, RSS, lightweight reads and PID reuse checks passed")
