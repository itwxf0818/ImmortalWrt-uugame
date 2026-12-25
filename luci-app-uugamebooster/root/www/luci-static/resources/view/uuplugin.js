'use strict';
'require view';
'require form';
'require uci';
'require poll';
'require request';

function endpoint(name) {
	return L.url('admin', 'services', 'uuplugin', name);
}

function settings(proxies, panels) {
	const m = new form.Map('uuplugin');
	const s = m.section(form.TypedSection, 'uuplugin');
	s.anonymous = true;
	s.addremove = false;
	const tabs = {general:'基本设置', build:'加速对象', coexist:'共存方式', devices:'设备可见性',
		monitor:'加速监控', core:'核心管理', diagnose:'网络诊断', logs:'运行日志', releases:'版本说明', howto:'使用方法'};
	for (const [key, label] of Object.entries(tabs))
		if (key !== 'coexist' || proxies.length) s.tab(key, label);

	function field(tab, type, name, title, def, hint) {
		const o = s.taboption(tab, type, name, title, hint);
		if (def != null) {
			o.default = def;
			o.rmempty = false;
		}
		o.retain = true;
		return o;
	}
	function choice(tab, name, title, def, values, hint) {
		const o = field(tab, form.ListValue, name, title, def, hint);
		for (const pair of values) o.value(pair[0], pair[1]);
		return o;
	}
	function panel(key) {
		const o = s.taboption(key, form.DummyValue, '_' + key);
		o.render = () => Promise.resolve(panels[key]);
		o.parse = () => Promise.resolve();
	}
	field('general', form.Flag, 'enabled', '启用 UU', '0');
	field('general', form.Flag, 'auto_recover', '智能故障恢复', '0',
		'主机模式空闲时，核心退出或控制连接中断两分钟后尝试恢复。手动停止或更新时跳过，每小时最多三次，间隔至少五分钟。');
	field('general', form.Value, 'model', '路由器名称', null, '修改已绑定的名称可能需要重新绑定。').placeholder = 'OpenWrt';
	field('general', form.Flag, 'addfw', '允许局域网转发到 UU 隧道', '1', '建议开启，关闭可能导致设备无法加速。');
	choice('general', 'coex_tabs', '共存页面显示', 'auto', [['auto','已安装的代理'],['all','全部支持的代理']], '保存并应用后刷新页面。');
	choice('build', 'arch', '加速对象', 'auto', [['auto','游戏主机（推荐）'],['oem','主机、电脑和手机']],
		'电脑和手机需要厂商版核心，在 x86_64 上通过模拟运行，会增加 CPU 占用。');
	choice('build', 'oem_model', '厂商型号', 'h3c-nx30pro', [['h3c-nx30pro','H3C NX30 Pro'],['h3c-bx54','H3C BX54']]).depends('arch','oem');
	const cpu = choice('build','arch_force','CPU 架构',null,[['','自动检测'],['x86_64','x86_64']]);
	cpu.rmempty = true;
	cpu.depends('arch','auto');

	for (const p of proxies) {
		const options = p.id === 'passwall' ? [['off','不改动（推荐）'],['cooperative','保留 PassWall DNS']] :
			[['cooperative','分流（推荐）'],['bypass','整机绕过代理'],['off','不改动']].filter(v => p.id !== 'ua3f' || v[0] !== 'bypass');
		const hints = {openclash:'只让 UU 加速的目标绕过代理，其他流量继续按 OpenClash 规则处理。',
			nikki:'建议使用 redir-host，Fake-IP 可能影响加速。',homeproxy:'仅支持自动重定向的 TUN 模式。',
			ua3f:'只处理 TCP。',ssrplus:'根据 UU 实时路由分流 IPv4。',passwall:'保留 PassWall DNS 可能导致游戏解析到 UU 未覆盖的地址。'};
		choice('coexist', p.id + '_mode', p.label, options[0][0], options, hints[p.id]);
	}
	if (proxies.some(p => p.id === 'openclash'))
		field('coexist',form.Flag,'oc_manage_lan_ac','临时移出 OpenClash 绕过列表','0',
			'会修改并保存 OpenClash 设置，加速结束后放回。').depends('openclash_mode','cooperative');
	if (proxies.length) {
		field('coexist',form.Value,'oc_interval','规则检查间隔（秒）','5').datatype = 'range(1,60)';
		field('coexist',form.Value,'oc_min_prefix','最短路由前缀长度','8','更宽的网段不会绕过代理。').datatype = 'range(1,32)';
	}
	choice('devices','device_mode','UU 可发现的设备','all',[['all','全部设备'],['blacklist','排除以下设备'],['whitelist','仅以下设备']], '只影响 UU 发现设备，不影响局域网访问。');
	for (const [key,title,datatype] of [['device_ip','IP 地址','ipaddr'],['device_mac','MAC 地址','macaddr']]) {
		const o = field('devices',form.DynamicList,key,title);
		o.datatype = datatype;
		o.depends('device_mode','blacklist');
		o.depends('device_mode','whitelist');
	}
	panel('monitor');
	panel('core');
	field('core',form.Flag,'core_cache','本地缓存','1','重启优先使用已校验的缓存，关闭后保留已有缓存。');
	field('core',form.Flag,'core_auto','自动更新核心','0','使用路由器本地时间。仅在游戏主机模式空闲时安装更新。');
	choice('core','core_frequency','更新频率','daily',[['daily','每日'],['weekly','每周']]).depends('core_auto','1');
	choice('core','core_weekday','星期','1',Array.from('一二三四五六日',(v,i)=>[String((i+1)%7),'星期'+v]))
		.depends({core_auto:'1',core_frequency:'weekly'});
	for (const [key,title,count,def] of [['core_hour','小时（24 小时制）',24,'04'],['core_minute','分钟',60,'00']]) {
		const values = Array.from({length:count},(_,i)=>String(i).padStart(2,'0'));
		choice('core',key,title,def,values.map(v=>[v,v])).depends('core_auto','1');
	}
	for (const key of ['diagnose','logs','releases','howto']) panel(key);
	return m;
}

// Only static markup. Runtime values are assigned via textContent.
const styles = `/* Scoped to the UU map. Leave tab visibility and dependencies to LuCI. */
#cbi-uuplugin,.uu-shell {
 --uu-line:rgba(117,143,165,.25);--uu-soft:rgba(125,151,174,.075);
 --uu-accent:#1766c4;--uu-ok:#08765c;--uu-error:#bf4236;--uu-warn:#a45510;
 font-variant-numeric:tabular-nums
}
#uu-status {line-height:1.55;overflow-wrap:anywhere}
#uu-status .uu-grid {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:8px 0 12px}
#uu-status .uu-tile {position:relative;padding:16px;border:1px solid var(--uu-line);border-radius:14px;background:var(--uu-soft);min-width:0}
#uu-status .uu-tile:first-child {background:linear-gradient(115deg,#113860,#125bb4);color:#fff;border-color:transparent}
#uu-status .uu-tile strong {display:block;font-size:1.46em;line-height:1.35;margin:.45em 0 .25em;color:inherit}
#uu-status .uu-tile .uu-good,.uu-shell .uu-ok {color:var(--uu-ok)}
#uu-status .uu-tile .uu-warn {color:var(--uu-warn)}
#uu-status .uu-tile .uu-bad,.uu-shell .uu-problem {color:var(--uu-error)}
#uu-status .uu-tile:first-child strong {color:white}
#uu-status .uu-tile:first-child strong:before {content:"";display:inline-block;width:9px;height:9px;border-radius:50%;background:#c9d8ed;margin:0 10px 3px 0}
#uu-status .uu-tile:first-child strong.uu-good:before {background:#52f2be;box-shadow:0 0 0 4px #52f2be22}
#uu-status .uu-tile:first-child strong.uu-bad:before {background:#ff9389}
#uu-status .uu-tile:first-child strong.uu-warn:before {background:#ffd27e}
#uu-status .uu-sub {opacity:.85;font-size:.94em}
#uu-status .uu-ico {float:right;font:600 14px/24px system-ui;text-align:center;width:28px;background:#478ee019;border-radius:7px;color:var(--uu-accent)}
#uu-status .uu-tile:first-child .uu-ico {background:#ffffff21;color:white}
#uu-status .uu-chip {display:inline-block;padding:4px 12px;margin:0 6px 6px 0;background:var(--uu-soft);border-radius:16px}
#uu-status .uu-alert {padding:10px 14px;margin:.4em 0;border-left:3px solid #c67823;background:rgba(205,133,20,.09)}
.uu-history {width:100%;min-width:0;line-height:1.7}
.uu-history h4 {margin:1em 0 .4em;border-left:3px solid #367acb;padding-left:.65em}
.uu-history ul {padding-left:1.6em;list-style:disc}

.uu-shell {line-height:1.6;min-width:0}
.uu-shell .cbi-tabmenu {display:flex;flex-wrap:wrap;gap:6px;border:0;padding:6px;background:var(--uu-soft);border-radius:12px;margin:16px 0}
.uu-shell .cbi-tabmenu li {margin:0;border:none;padding:0;background:none;float:none}
.uu-shell .cbi-tabmenu li a {display:block;padding:7px 12px;border-radius:8px;color:inherit}
.uu-shell .cbi-tabmenu li.cbi-tab a {color:white;background:#195fb8;text-shadow:none}
.uu-shell .cbi-button {border-radius:7px;min-height:32px}
.uu-shell .uu-panel {width:100%;min-width:0;padding:12px 0;overflow-wrap:anywhere}
.uu-shell .cbi-value-description {line-height:1.7}
.uu-shell #uu-monitor {max-width:none}
.uu-shell #uu-diag-list td {padding:10px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid var(--uu-line)}
.uu-shell #uu-diag-list td:first-child {width:42%}
.uu-shell #uu-diag-note {margin-left:8px}
.uu-shell #uu-diag-list .uu-group {font-weight:600;background:var(--uu-soft)}
.uu-shell #uu-stale {color:var(--uu-warn)}
@media(max-width:920px){#uu-status .uu-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){#uu-status .uu-tile{padding:10px}#uu-status .uu-ico{display:none}.uu-shell .cbi-tabmenu li a{padding:6px}.uu-shell .cbi-tabmenu{gap:2px}.uu-shell .cbi-button{margin-bottom:5px}}
@media(prefers-color-scheme:dark){.uu-shell{--uu-ok:#159a78;--uu-error:#e15a50}}

#uu-log-view {width:100%;min-width:0}
#uu-log {max-height:30em;overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:6px}
#uu-log .line {padding:.48em .8em;border-bottom:1px solid rgba(128,128,128,.16);font:inherit;overflow-wrap:anywhere}
#uu-log .line:last-child {border-bottom:none}
#uu-log .line b {font-size:.88em;margin-right:.7em}
#uu-log .error {background:rgba(211,60,45,.07);border-left:3px solid #cc5145}
#uu-log .warn {background:rgba(211,154,45,.08);border-left:3px solid #ce892b}
#uu-log .info {border-left:3px solid transparent}
#uu-log small {display:block;margin-top:.2em;opacity:.85}
#uu-log-text {max-width:100%;min-width:0}

#uu-monitor {width:100%; min-width:0; max-width:66em}
#uu-monitor .uu-grid {display:grid; grid-template-columns:repeat(auto-fit,minmax(9em,1fr)); gap:.8em; margin:1em 0}
#uu-monitor .uu-grid div {border:1px solid rgba(128,128,128,.28); border-radius:.45em; padding:.9em}
#uu-monitor strong {display:block; font-size:1.3em; margin-top:.35em}
#uu-monitor .uu-up {color:#16836b}
#uu-monitor .uu-down {color:#3476cf}
#uu-monitor canvas {display:block;width:100%;height:132px}
#uu-monitor table {width:100%;margin:.6em 0 1.2em}
#uu-monitor td,#uu-monitor th {text-align:left;padding:.45em .6em;white-space:nowrap}
#uu-monitor .uu-scroll {overflow-x:auto}
`;
const markup = {
	logs: `<div id="uu-log-view">
<div style="display:flex;gap:.5em;align-items:center;flex-wrap:wrap;margin-bottom:.6em">
<select id="uu-log-level" aria-label="日志级别" style="width:auto"><option value="">全部级别</option><option value="error">错误</option><option value="warn">提醒</option><option value="info">信息</option></select>
<input type="search" placeholder="搜索日志" aria-label="搜索日志" id="uu-log-text" />
<button type="button" class="cbi-button" id="uu-refresh">刷新日志</button>
<button type="button" class="cbi-button cbi-button-remove" id="uu-clear">清除日志</button>
<span id="uu-log-note" role="status">仅清除本页显示的历史记录，系统日志会保留。</span>
</div>
<p id="uu-log-count" role="status"></p><div id="uu-log" tabindex="0"></div>
</div>`,
	core: `<div class="cbi-value">
<label class="cbi-value-title">游戏主机核心</label>
<div class="cbi-value-field">
<strong id="uu-versions">正在读取…</strong>
<p id="uu-source"></p>
<p id="uu-cache-info"></p>
<p id="uu-checks"></p>
<p id="uu-result" role="status"></p>
<div style="display:flex;gap:.5em;flex-wrap:wrap">
<button type="button" class="cbi-button" id="uu-check">检查更新</button>
<button type="button" class="cbi-button cbi-button-apply" id="uu-update" disabled>更新核心</button>
<button type="button" class="cbi-button" id="uu-cache" disabled>缓存当前版本</button>
<button type="button" class="cbi-button" id="uu-rollback" disabled>回退版本</button>
</div>
<p class="cbi-value-description">仅管理 x86_64 游戏主机核心。手动缓存会从网易重新下载同一包。更新或回退会重启 UU，连接失败时尝试恢复。回退后原定时更新计划继续生效。</p>
</div></div>
<div class="cbi-value">
<label class="cbi-value-title">服务控制</label>
<div class="cbi-value-field">
<button type="button" class="cbi-button" id="uu-start" disabled>启动</button>
<button type="button" class="cbi-button" id="uu-restart" disabled>重启</button>
<button type="button" class="cbi-button cbi-button-remove" id="uu-stop" disabled>停止</button>
<p class="cbi-value-description">停止仅对本次运行生效。若需长期关闭，请取消基本设置中的启用选项。</p>
</div></div>`,
	diagnose: `<div style="width:100%">
<button type="button" class="cbi-button cbi-button-apply" id="uu-diag">一键诊断</button>
<span role="status" id="uu-diag-note">检查路由器网络、网易连接及升级备份，不修改配置。</span>

<table class="table"  style="margin-top:1em"><tbody id="uu-diag-list"></tbody></table>
<p>共存检查只核对规则标记和设备集合，不能证明游戏流量实际经过哪条线路。身份文件只检查是否存在和纳入升级备份。实际绑定状态请在 UU App 确认。未开始加速时没有隧道属于正常情况。</p>
</div>`,
	monitor: `<div id="uu-monitor">
<div id="uu-guard-state"></div>
<div class="uu-grid">
<div>加速设备<strong id="uu-count">—</strong></div>
<div class="uu-up">↑ 上传<strong id="uu-up">—</strong></div>
<div class="uu-down">↓ 下载<strong id="uu-down">—</strong></div>
<div>隧道累计收发<strong id="uu-total">—</strong></div>
</div>
<div id="uu-chart-wrap" hidden>
<small id="uu-scale"></small>
<canvas id="uu-chart" width="960" height="210" aria-label="近一分钟的隧道上传及下载速度"></canvas>
</div>
<div class="uu-scroll">
<table><thead><tr><th>设备</th><th>IPv4</th><th>MAC</th><th>观察到的加速时长</th></tr></thead><tbody id="uu-devices"></tbody></table>
<table><thead><tr><th>隧道</th><th>上传速度</th><th>下载速度</th><th>累计上传</th><th>累计下载</th></tr></thead><tbody id="uu-links"></tbody></table>
</div>
<p id="uu-recovery"></p>
<small>时长从后台首次检测到设备加速时开始估算。流量按当前 tun16 系列接口统计，接口重建后重新计数。多个设备共享隧道时无法单独计量。图表仅保留页面打开期间最近一分钟的采样。</small>
</div>`,
	releases: `<div class="uu-history">
<h3>插件版本说明</h3>
<p>这里记录 LuCI 插件的变化。网易加速核心单独更新，当前版本可在“核心管理”中查看。</p>
<h4>4.0-r1 · LuCI JS 测试版</h4><p>切换到原生表单，沿用原配置，按类别展示诊断结果。</p>
<h4>3.3-r1 · 状态与排查</h4>
<ul><li>状态区汇总服务、网易连接、加速设备及版本。</li>
<li>运行日志支持按级别和关键词筛选，常见错误附有排查建议。</li>
<li>网络诊断可读取 OpenClash 防火墙链和 UU 例外规则。未修改分流规则。</li></ul>
<h4>3.2-r1 · 加速监控</h4>
<p>增加隧道流量曲线、设备信息和运行时长。智能故障恢复默认关闭，可在基本设置中开启。</p>
<h4>3.1-r1 · 缓存与恢复</h4>
<p>增加本地核心缓存、版本回退、开机下载重试和升级备份检查。</p>
<h4>3.0-r1 至 r3 · 独立维护</h4>
<p>加入网易官方核心管理，兼容带参数的下载地址，支持每日或每周更新及清除日志。</p>
</div>`,
	howto: `<div class="uu-history"><h4>连接路由器</h4>
<ol><li>在基本设置中启用 UU，保存并应用。等顶部显示就绪。</li>
<li>手机连接家中 Wi-Fi，登录 <a href="https://uu.163.com/" target="_blank" rel="noopener noreferrer">网易 UU</a>，选择硬件加速。已有绑定且在线时，直接选择设备。</li>
<li>首次使用时按路由器名称添加，选好游戏后开始加速。电脑和手机需要厂商版。</li></ol>
<h4>检查连接</h4><p>看不到设备时，检查设备可见性和加速对象。开始加速后打开加速监控，再执行网络诊断。待机时没有隧道属于正常情况。</p>
<p>服务由网易运营，面向中国大陆用户。仅被选中设备的部分游戏流量经过 UU 隧道。</p></div>`,
};

function bindPanels(root) {
let monitor;
const byId = id => root.querySelector("#" + id);

	(function(){
		var last={}, samples=[], prevTime=0, signature='';
		function el(id){return byId('uu-'+id);}
		function put(id,t){el(id).textContent=t;}
		function bytes(n){
			var k=0,u=['B','KiB','MiB','GiB','TiB'];
			while(n>=1024 && k<4){n/=1024;k++;}
			return n.toFixed(k?1:0)+' '+u[k];
		}
		function speed(n){return n==null?'—':bytes(n)+'/s';}
		function duration(t){
			if(t==null)return '采样中';
			return [Math.floor(t/3600),Math.floor(t/60)%60,t%60].map(function(n){return (n<10?'0':'')+n;}).join(':');
		}
		function row(id,values){
			var r=el(id).insertRow();
			values.forEach(function(v){r.insertCell().textContent=v;});
		}
		function plot(now){
			var canvas=el('chart'), c=canvas.getContext('2d'), w=canvas.width,h=canvas.height, peak=1024;
			c.clearRect(0,0,w,h);
			samples.forEach(function(s){peak=Math.max(peak,s.tx,s.rx);});
			put('scale','近 60 秒　纵轴上限 '+speed(peak));
			c.strokeStyle='rgba(128,128,128,.25)';c.lineWidth=1;
			for(var y=3;y<h;y+=(h-6)/4){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
			['tx','rx'].forEach(function(key,i){
				c.strokeStyle=i?'#3476cf':'#16836b';c.lineWidth=3;c.beginPath();
				samples.forEach(function(s,j){
					var x=w*(1-(now-s.time)/60),y=h-3-(h-6)*s[key]/peak;
					if(!j||s.time-samples[j-1].time>4)c.moveTo(x,y);else c.lineTo(x,y);
				});c.stroke();
			});
		}
		monitor=function(d){
			var links=Array.isArray(d.links)?d.links:[], devices=Array.isArray(d.devices)?d.devices:[];
			var now=d.sample||0, dt=now-prevTime, next={}, tx=0,rx=0,total=0;
			var key=links.map(function(l){return l.id;}).sort().join(',');
			if(key!==signature||dt<=0||dt>60)samples=[];
			var valid=links.length>0 && dt>0 && dt<=4 && key===signature;
			var guardLabel={watching:'监测中',limited:'冷却中',offline:'等待网络恢复',pending:'等待复查',recovering:'恢复中',paused:'已暂停'};
			put('guard-state','核心已运行 '+(d.running?duration(d.age):'—')+'　·　智能恢复 '+(!d.guard?'未开启':!d.enabled?'服务已禁用':d.stopped?'手动停止，已暂停':devices.length?'加速中，已暂停':guardLabel[d.guard_state]||'等待检测'));
			put('recovery',d.recovery?'上次恢复记录　'+d.recovery:'本次开机暂无自动恢复记录');
			put('devices','');put('links','');put('count',devices.length+' 台');
			devices.forEach(function(dev){row('devices',[dev.name||'未知设备',dev.ip,dev.mac||'—',duration(dev.age)]);});
			if(!devices.length)row('devices',['暂无加速设备','—','—','—']);
			links.forEach(function(l){
				var old=last[l.id],up=null,down=null;
				if(old&&dt>0&&dt<=4&&l.tx>=old.tx&&l.rx>=old.rx){
					up=(l.tx-old.tx)/dt;down=(l.rx-old.rx)/dt;tx+=up;rx+=down;
				}else valid=false;
				next[l.id]=l;total+=l.tx+l.rx;
				row('links',[l.name,speed(up),speed(down),bytes(l.tx),bytes(l.rx)]);
			});
			if(!links.length)row('links',['暂无隧道数据','—','—','—','—']);
			put('up',speed(valid?tx:null));put('down',speed(valid?rx:null));put('total',links.length?bytes(total):'—');
			last=next;prevTime=now;signature=key;
			if(valid)samples.push({time:now,tx:tx,rx:rx});
			while(samples.length&&now-samples[0].time>60)samples.shift();
			el('chart-wrap').hidden=!links.length;
			if(links.length)plot(now);
		};
	})();

	function uuRender(d) {
		if (!d) return;
		if (typeof monitor === 'function') { try { monitor(d); } catch (err) { console.warn(err); } }
		var box = byId("uu-versions");
		if (box) {
			box.textContent = "运行版本  " + (d.current || (d.running ? "未知或非通用版" : "未运行")) +
				"　　网易 x86_64 最新版本  " + (d.latest || "未查询");
			byId("uu-result").textContent = d.result || "等待检查";
			byId("uu-check").disabled = !!d.busy;
			var unavailable = d.busy || !d.running || d.build !== 'generic' || d.boosted || d.foreign;
			var source = {official:'网易官方下载',cache:'本地缓存',rollback:'手动回退'};
			byId("uu-source").textContent = '核心来源　' + (d.current && source[d.source] ? source[d.source] + ' · 安装校验通过' : d.current ? '当前核心未记录安装来源' : '暂无记录');
			byId("uu-cache-info").textContent = '本地缓存　' + (d.cached || '暂无') + '　　可回退版本　' + (d.previous || '暂无');
			byId("uu-checks").textContent = '上次查询成功　' + (d.checked || '暂无') + '　　下次计划　' + d.next_check;
			var update = byId("uu-update");
			update.disabled = !!(unavailable || d.same);
			update.textContent = d.same && d.current ? '已是当前版本' : '更新核心';
			byId("uu-cache").disabled = !!(unavailable || !d.cache_enabled || !d.ready);
			byId("uu-rollback").disabled = !!(unavailable || !d.cache_enabled || !d.previous);
			byId("uu-start").disabled = !!(d.busy || d.running || !d.enabled || d.foreign);
			byId("uu-restart").disabled = !!(d.busy || !d.running || !d.enabled || d.foreign);
			byId("uu-stop").disabled = !!(d.busy || !d.running);
		}
		var el=byId('uu-status');
		if (!el) return;
		function node(parent,tag,cls,text){
			var n=document.createElement(tag);
			n.className=cls;
			if(text!=null)n.textContent=text;
			parent.appendChild(n);return n;
		}
		var fragment=document.createDocumentFragment(),grid=node(fragment,'div','uu-grid');
		function tile(label,value,detail,color){
			var item=node(grid,'div','uu-tile');
			var icon=node(item,'span','uu-ico',['UU','↗','⌁','◇'][grid.children.length-1]);
			icon.setAttribute('aria-hidden','true');
			node(item,'span','uu-sub',label);
			node(item,'strong',color||'',value);
			node(item,'span','uu-sub',detail);
		}
		tile('UU 服务',d.ready?'就绪':d.running?'连接中':d.stopped?'手动停止':d.enabled?'未运行':'已禁用',
			d.running&&d.started?'启动于 '+d.started:d.enabled?'已启用':'可在基本设置中开启',
			d.ready?'uu-good':d.running?'uu-warn':d.enabled&&!d.stopped?'uu-bad':'');
		var fake=/^198[.](18|19)[.]/.test(d.cloud||'');
		tile('网易连接',d.cloud?'已建立':d.running?'等待连接':'未连接',
			d.cloud?d.cloud+(fake?' · 疑似 Fake-IP':''):d.running?'可在网络诊断中检查连接':'等待服务启动',d.cloud?'uu-good':'');
		var ips=(d.boosted||'').split(/\s+/).filter(Boolean);
		tile('加速设备',ips.length+' 台',ips.length?ips.join('、')+' · '+(d.tun||'等待隧道'):(d.tun||'在 UU App 中选择设备'),ips.length?'uu-good':'');
		tile('LuCI 插件 '+(d.plugin||''),'核心 '+(d.current||'暂无版本记录'),(d.arch||'')+' · '+({'generic':'游戏主机通用版','oem-native':'厂商版','oem-emulated':'厂商版（模拟运行）'}[d.build]||'等待启动'));
		if(Array.isArray(d.sync))d.sync.forEach(function(s){
			var state=s.mode==='off'?'未改动':!s.running?'未运行':s.note==='tun-only'?'仅支持 TUN 模式':
				s.exempted>0?s.exempted+(s.mode==='bypass'?' 台设备已绕过':' 条例外'):ips.length?'暂无例外':'待机';
			node(fragment,'span','uu-chip',s.label+' · '+state);
		});
		function alertRow(t){node(fragment,'div','uu-alert',t);}
		if(d.no_bootstart)alertRow('开机启动链接缺失。请在基本设置中保存并应用。');
		if(d.foreign)alertRow('检测到其他 UU 实例，请先确认服务来源。'+d.foreign);
		if(d.dnat_fallback)alertRow('已改用 nftables 处理 DNS 重定向。');
		if(d.enabled&&!d.running&&!d.stopped)alertRow('服务未运行，请查看运行日志或执行网络诊断。');
		el.textContent='';el.appendChild(fragment);
	}

	function uuManage(operation) {
		var prompt = {update:'更新会重启 UU，确认继续？',rollback:'切换到上一个缓存版本并重启 UU？自动更新计划会保留。',stop:'停止 UU 会中断当前加速，确认停止？',restart:'重启 UU 会中断当前加速，确认重启？'};
		if (prompt[operation] && !confirm(prompt[operation])) return;
		var x = new XMLHttpRequest(), result = byId('uu-result');
		x.open('POST',endpoint('core'),true);
		x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
		x.onload = function() {
			if (x.status !== 200) alert(x.status === 400 ? '请先在基本设置中启用服务' : x.status === 409 ? '已有任务正在执行' : '请求失败，请刷新页面后重试');
		};
		x.onerror = function() { alert('无法连接路由器'); };
		result.textContent = '正在提交…';
		x.send('operation=' + operation + '&token=' + encodeURIComponent(L.env.token));
	}
	for (const op of ['check','update','cache','rollback','start','restart','stop'])
		byId('uu-'+op).onclick = () => uuManage(op);

	(function() {
		var refresh = byId('uu-refresh'), clear = byId('uu-clear');
		var note = byId('uu-log-note'), log = byId('uu-log');
		var level=byId('uu-log-level'),search=byId('uu-log-text'),lines=[];
		function classify(t){
			if(/could not resolve|curl.*(?:码 |[(])6(?:[)]|$)|解析域名失败/i.test(t))return ['error','请检查 WAN 和 DNS。开机初期出现时，先看后续是否已重试成功。'];
			if(/timed out|timeout|curl.*(?:码 |[(])28(?:[)]|$)/i.test(t))return ['error','连接超时。请检查网易版本接口和代理分流。'];
			if(/checksum|校验失败|格式异常/i.test(t))return ['error','请重新检查更新。持续失败时保留当前核心，核对官方接口。'];
			if(/空间|no space/i.test(t))return ['error','检查路由器剩余存储空间。'];
			if(/error|failed|failure|失败|异常|中断|[.]err\b/i.test(t))return ['error','请查看后续记录，并在网络诊断中检查当前状态。'];
			if(/warn|跳过|重试|尝试|暂停|未确认|[.]warn\b/i.test(t))return ['warn',''];
			return ['info',''];
		}
		function render(){
			var needle=search.value.trim().toLowerCase(),count=0,errors=0;
			log.textContent='';
			lines.forEach(function(t){
				var pair=classify(t),kind=pair[0];
				if(kind==='error')errors++;
				if((level.value&&kind!==level.value)||t.toLowerCase().indexOf(needle)<0)return;
				var line=document.createElement('div'),tag=document.createElement('b');
				tag.textContent={error:'错误',warn:'提醒',info:'信息'}[kind];
				line.className='line '+kind;
				line.appendChild(tag);line.appendChild(document.createTextNode(t));
				if(pair[1]){var hint=document.createElement('small');hint.textContent=pair[1];line.appendChild(hint);}
				log.appendChild(line);count++;
			});
			byId('uu-log-count').textContent='显示 '+count+' / '+lines.length+' 条　历史错误 '+errors+' 条 · 最近 80 条记录，最新在上';
			if(!count)log.textContent=lines.length?'没有匹配的记录':'暂无 UU 日志';
			log.scrollTop=0;
		}
		level.onchange=search.oninput=render;
		function request(reset) {
			var x = new XMLHttpRequest();
			var token = L.env.token;
			if (reset && !token) { note.textContent = '请刷新页面后重试'; return; }
			refresh.disabled = clear.disabled = true;
			x.open(reset ? 'POST' : 'GET', reset ?
				endpoint('clearlog') :
				endpoint('logs')+'?_=' + Date.now(), true);
			x.timeout = 10000;
			x.onerror = x.ontimeout = function() {
				refresh.disabled = clear.disabled = false;
				note.textContent = (reset ? '清除' : '读取') + '失败，请刷新页面后重试';
			};
			x.onload = function() {
				if (x.status !== 200 || /^\s*<(?:!doctype|html)/i.test(x.responseText)) return x.onerror();
				if (reset) {
					try { if (!JSON.parse(x.responseText).cleared) return x.onerror(); }
					catch (e) { return x.onerror(); }
				}
				refresh.disabled = clear.disabled = false;
				note.textContent = reset ? '已清除，系统日志已保留。' : '仅清除本页显示的历史记录，系统日志会保留。';
				lines=reset?[]:x.responseText.split(/\r?\n/).filter(Boolean).reverse();
				render();
			};
			if (reset) x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
			x.send(reset ? 'token=' + encodeURIComponent(token) : null);
		}
		refresh.onclick = function() { request(false); };
		clear.onclick = function() { if (confirm('清除本页全部 UU 历史日志（包括筛选隐藏的记录）？系统日志会保留。')) request(true); };
		request(false);
	})();

	(function() {
		var btn=byId('uu-diag'), note=byId('uu-diag-note'), list=byId('uu-diag-list');
		btn.onclick=function() {
			var x=new XMLHttpRequest();
			btn.disabled=true;
			list.textContent='';
			note.textContent='正在检查，请稍候…';
			x.open('POST',endpoint('diagnose'),true);
			x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
			x.timeout=30000;
			x.onerror=x.ontimeout=function(){btn.disabled=false;note.textContent='诊断失败，请刷新页面后重试。';};
			x.onload=function(){
				if(x.status!==200) return x.onerror();
				try {
					var d=JSON.parse(x.responseText);
					let problems=0, waiting=0, passed=0;
					function group(title) {
						const c=list.insertRow().insertCell();
						c.colSpan=2;
						c.className='uu-group';
						c.textContent=title;
					}
					function row(label,ok,msg,idle) {
						var r=list.insertRow();
						r.insertCell().textContent=label;
						var c=r.insertCell();
						c.textContent=ok?'正常':msg;
						c.className=ok?'uu-ok':idle?'':'uu-problem';
						if(ok)passed++;else if(idle)waiting++;else problems++;
					}
					group('网络与网易接口');
					row('IPv4 默认路由',d.route,'检查 WAN 拨号或默认网关');
					row('网易域名解析',d.dns,'检查 DNS 和代理分流');
					row('网易版本接口',d.api,'检查 HTTPS、系统时间及网络');
					group('服务与隧道');
					row('UU 进程',d.running,'未运行，请查看运行日志');
					row('网易控制连接',d.connected,'未检测到 16000 端口连接');
					row('TUN 设备',d.tun,'检查 kmod-tun');
					row('加速隧道',d.tunnel,d.boosted?'未检测到隧道':'待机',!d.boosted);
					group('绑定文件与升级备份');
					row('身份文件 /.sn',d.sn,'缺失或为空');
					row('身份文件 /.uuplugin_uuid',d.uuid,'缺失或为空');
					row('升级保留 /.sn',d.keep_sn,'未在备份清单中确认');
					row('升级保留 /.uuplugin_uuid',d.keep_uuid,'未在备份清单中确认');
					group('OpenClash 共存');
					row('OpenClash 内核',d.oc_running,'未检测到运行中的代理',true);
					if(d.oc_running){
						if(d.oc_off)row('UU 共存模式',false,'已选择不做处理',true);
						else{
							row('OpenClash 防火墙链',d.oc_chain,'未检测到支持的 fw4 链，请核对代理模式');
							if(!d.boosted)row('UU 共存规则',false,'待机，请在开始加速后重新诊断',true);
							else{
								row('UU 例外规则标记',d.oc_rules,'未匹配全部预期规则，等待同步后再试');
								row('加速设备地址集合',d.oc_devices,'加速设备未全部加入 uu_boosted');
							}
						}
					}
					note.textContent='正常 '+passed+' 项 · 待机或跳过 '+waiting+' 项 · 需检查 '+problems+' 项';
					btn.disabled=false;
				} catch(e) {x.onerror();}
			};
			x.send('token='+encodeURIComponent(L.env.token));
		};
	})();

	return uuRender;
}

return view.extend({
	load() {
		return Promise.all([uci.load('uuplugin'), request.get(endpoint('options')).then(res => {
			if (!res.ok) throw new Error('无法读取共存设置');
			return res.json();
		})]);
	},
	render(data) {
		const proxies = Array.isArray(data[1].proxies) ? data[1].proxies : [];
		const panels = {};
		for (const key of Object.keys(markup)) {
			panels[key] = E('div', {class:'uu-panel'});
			panels[key].innerHTML = markup[key];
		}
		return settings(proxies, panels).render().then(map => {
			const root = E('div', {class:'uu-shell'}, [
				E('style', {}, [document.createTextNode(styles)]),
				E('h2', {}, 'UU 游戏加速器'),
				E('div', {id:'uu-stale',role:'status'}),
				E('div', {id:'uu-status'}, '正在读取运行状态…'),
				map
			]);
			const update = bindPanels(root);
			let failures = 0, pending = false;
			function refresh() {
				if (document.hidden || pending) return;
				pending = true;
				return request.get(endpoint('status'), {timeout:8000}).then(res => {
					if (!res.ok) throw new Error();
					const d = res.json();
					if (!d || !d.phase) throw new Error();
					update(d);
					failures = 0;
					root.querySelector('#uu-stale').textContent = '';
				}).catch(() => {
					if (++failures >= 2) root.querySelector('#uu-stale').textContent = '状态刷新失败，请检查连接或重新登录。';
				}).finally(() => { pending = false; });
			}
			poll.add(refresh, 1);
			refresh();
			return root;
		});
	}
});
