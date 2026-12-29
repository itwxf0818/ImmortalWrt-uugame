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
		'主机模式空闲时，核心退出或控制连接中断两分钟后尝试恢复。网络检查失败时逐步延长复查间隔，最长四分钟。手动停止或更新时跳过，每小时最多三次，间隔至少五分钟。');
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
const styles = `
.uu-history {width:100%;min-width:0;line-height:1.7}
.uu-history h4 {margin:1em 0 .4em;border-left:3px solid #367acb;padding-left:.65em}
.uu-history ul {padding-left:1.6em;list-style:disc}

#uu-log-view {width:100%;min-width:0}
#uu-log {max-height:30em;overflow:auto;border:1px solid rgba(128,128,128,.3);border-radius:6px}
#uu-log .line {padding:.48em .8em;border-bottom:1px solid rgba(128,128,128,.16);font:inherit;overflow-wrap:anywhere}
#uu-log .line:last-child {border-bottom:none}
#uu-log .line b {font-size:.88em;margin-right:.7em}
#uu-log .recovered {border-left:3px solid #16836b;background:rgba(22,131,107,.07)}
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
.uu-shell {
 --uu-line:#e4eaf0;--uu-soft:#f3f7fa;--uu-accent:#007c72;--uu-ok:#008268;--uu-error:#c03639;--uu-warn:#ab5706;
 --uu-ink:#142b40;--uu-muted:#586e81;--uu-paper:#fff;--uu-mint:#def7ef;
 color:var(--uu-ink);font:14px/1.6 system-ui,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;
 background:var(--uu-soft);padding:20px;border-radius:20px;min-width:0;width:100%;box-sizing:border-box;container-type:inline-size
}
.uu-shell * {box-sizing:border-box}
.uu-shell .uu-banner {border-radius:16px 16px 0 0;position:relative;overflow:hidden;background:radial-gradient(ellipse at 85% 120%,#116b72,transparent 55%),linear-gradient(107deg,#102038,#113349);padding:28px 32px}
.uu-shell .uu-banner h2 {font:bold 26px/1.35 system-ui,"Microsoft YaHei",sans-serif;color:white;letter-spacing:.02em;background:none;border:0;margin:0;padding:0;position:relative;display:flex;align-items:center;gap:12px}
.uu-shell .uu-banner h2:before {content:"";display:block;width:36px;height:36px;border-radius:11px;background:#47efc8 var(--flash) center / 25px no-repeat}
.uu-shell .uu-art {position:absolute;right:0;top:0;height:100%;width:53%;background:var(--pad) right center / auto 100% no-repeat}
.uu-shell #uu-status {border-radius:0 0 16px 16px;background:var(--uu-paper);box-shadow:0 3px 12px #0b263509;margin-bottom:18px;overflow-wrap:anywhere}
#uu-status .uu-grid {display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:22px 0}
#uu-status .uu-tile {padding:0 22px;min-width:0}
#uu-status .uu-tile+.uu-tile {border-left:1px solid var(--uu-line)}
#uu-status .uu-tile strong {display:block;font-size:21px;letter-spacing:-.02em;margin:5px 0 2px;color:var(--uu-ink)}
#uu-status .uu-sub {color:var(--uu-muted);font-size:12px}
#uu-status .uu-tile .uu-good,.uu-shell .uu-ok {color:var(--uu-ok)}
#uu-status .uu-tile .uu-warn {color:var(--uu-warn)}
#uu-status .uu-tile .uu-bad,.uu-shell .uu-problem {color:var(--uu-error)}
#uu-status .uu-ico {float:right;width:36px;height:36px;border-radius:12px;background:var(--uu-soft);display:grid;place-items:center}
#uu-status .uu-ico:before,.uu-shell .cbi-tabmenu a:before {content:"";display:inline-block;width:19px;height:19px;flex:none;background:currentColor;mask:var(--symbol) center/contain no-repeat}
#uu-status .uu-ico {color:var(--uu-accent);background:var(--uu-mint)}
#uu-status .uu-tile:nth-child(3) .uu-ico {color:#3462c0;background:#e9f0ff}
#uu-status .uu-tile:nth-child(4) .uu-ico {color:#7754bd;background:#f2ecff}
.uu-shell #uu-badges {position:relative;display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
.uu-shell #uu-badges:empty {display:none}
.uu-shell .uu-chip {font-size:12px;color:#ebfffd;background:#ffffff12;border:1px solid #ffffff29;border-radius:16px;padding:3px 11px}
.uu-shell .uu-chip:before {content:"";display:inline-block;width:6px;height:6px;margin:0 7px 2px 0;border-radius:50%;background:#b7c6d4}
.uu-shell .uu-chip.live:before {background:#53f4c0}
#uu-status .uu-alert,.uu-shell #uu-stale:not(:empty) {padding:10px 22px;background:#ffae2417;color:var(--uu-warn)}
#cbi-uuplugin {margin:0;padding:0;background:none;border:none;box-shadow:none}
#cbi-uuplugin-uuplugin {display:grid;grid-template-columns:180px minmax(0,1fr);gap:16px;align-items:start;background:none;border:0;padding:0;margin:0;box-shadow:none}
#cbi-uuplugin-uuplugin:before,#cbi-uuplugin-uuplugin:after {display:none}
#cbi-uuplugin .cbi-tabmenu,#cbi-uuplugin .cbi-section-node {background:var(--uu-paper);border:1px solid var(--uu-line);border-radius:16px;box-shadow:0 3px 12px #0b263506;margin:0;min-width:0}
#cbi-uuplugin .cbi-tabmenu {display:flex;flex-direction:column;flex-wrap:nowrap;align-items:stretch;gap:4px;padding:10px;float:none;height:auto}
#cbi-uuplugin .cbi-tabmenu li {display:block;flex:none;height:auto;max-width:none;background:none;border:0;float:none;list-style:none;padding:0;margin:0;top:auto}
#cbi-uuplugin .cbi-tabmenu li a {display:flex;align-items:center;gap:12px;padding:10px 14px;color:var(--uu-muted);border:0;border-radius:10px;font-size:14px;white-space:nowrap;text-shadow:none;text-decoration:none;line-height:22px;background:none}
#cbi-uuplugin .cbi-tabmenu li a:hover {background:var(--uu-soft)}
#cbi-uuplugin .cbi-tabmenu li.cbi-tab a {background:var(--uu-mint);color:var(--uu-accent);font-weight:650}
#cbi-uuplugin .cbi-section-node {padding:20px 26px;overflow:visible}
#cbi-uuplugin .cbi-section-node>div[data-tab] {background:none;padding:0;border:0}
#cbi-uuplugin div[data-tab-title]:before {content:attr(data-tab-title);display:block;font-size:18px;line-height:1.5;font-weight:650;padding:0 0 16px;border-bottom:1px solid var(--uu-line)}
#cbi-uuplugin .cbi-value {background:none;border:0;border-bottom:1px solid var(--uu-line);padding:18px 0;margin:0;position:relative;min-height:0;flex-direction:column;align-items:stretch}
#cbi-uuplugin .cbi-value:last-child {border:none;padding-bottom:4px}
#cbi-uuplugin .cbi-value-title {flex:none;float:none;display:block;font-weight:600;font-size:14px;width:auto;text-align:left;margin:0;padding:0;line-height:24px;color:var(--uu-ink)}
#cbi-uuplugin .cbi-value-field {margin:0;padding:0;min-width:0;display:block;flex:none}
#cbi-uuplugin .cbi-value-description {color:var(--uu-muted);line-height:1.65;margin:5px 0 0;font-size:13px;padding:0;max-width:52em}
#cbi-uuplugin .cbi-value-description:before {display:none}
#cbi-uuplugin .cbi-checkbox {position:absolute;right:1px;top:18px;display:block;width:42px;height:24px;margin:0;padding:0}
#cbi-uuplugin .cbi-checkbox input[type=checkbox] {position:static;display:block;opacity:1;appearance:none;margin:0;width:42px;height:24px;border:0;box-shadow:none;background:#a5b4c2;border-radius:16px;cursor:pointer;padding:3px}
#cbi-uuplugin .cbi-checkbox input[type=checkbox]:after {content:none;display:none}
#cbi-uuplugin .cbi-checkbox input[type=checkbox]:before {content:"";position:static;mask:none;margin:0;border:0;transform:none;display:block;width:18px;height:18px;border-radius:50%;background:white;box-shadow:0 1px 3px #10243536;transition:transform .16s}
#cbi-uuplugin .cbi-checkbox input:checked {background:var(--uu-accent)}
#cbi-uuplugin .cbi-checkbox input:checked:before {transform:translateX(18px)}
#cbi-uuplugin .cbi-checkbox label {display:none}
#cbi-uuplugin .cbi-value:has(.cbi-checkbox) {padding-right:58px}
#cbi-uuplugin :is(input[type=text],input[type=search],select,.cbi-button) {border:1px solid var(--uu-line);border-radius:8px;min-height:36px;padding:6px 12px;background:var(--uu-paper);color:var(--uu-ink);text-shadow:none;box-shadow:none;font:inherit;max-width:100%;margin:0}
#cbi-uuplugin .cbi-value-field :is(input[type=text],select) {margin:8px 0 0;width: min(100%,310px)}
#cbi-uuplugin .cbi-button:not(:disabled):hover {border-color:var(--uu-accent);cursor:pointer}
#cbi-uuplugin .cbi-button-apply {background:var(--uu-accent);color:white}
#cbi-uuplugin .cbi-button-remove {color:var(--uu-error)}
#cbi-uuplugin :disabled {opacity:.52;cursor:not-allowed}
#cbi-uuplugin :focus-visible {outline:2px solid #15aa99;outline-offset:2px}
.uu-shell .uu-panel {width:100%;min-width:0;padding:16px 0 0;overflow-wrap:anywhere}
.uu-shell #uu-monitor {max-width:none}
.uu-shell #uu-diag-list td {padding:10px;text-align:left;overflow-wrap:anywhere;border-bottom:1px solid var(--uu-line)}
.uu-shell #uu-diag-list td:first-child {width:42%}
.uu-shell #uu-diag-note {margin-left:8px}
.uu-shell #uu-diag-list .uu-group {font-weight:600;background:var(--uu-soft)}
.uu-shell .uu-history h4 {border-color:var(--uu-accent)}
.uu-shell .uu-history h3 {display:none}

#cbi-uuplugin #uu-versions {display:block;margin:12px 0;padding:12px 14px;background:var(--uu-soft);border-radius:10px;white-space:pre-line;line-height:1.85}
#cbi-uuplugin :is(#uu-source,#uu-cache-info,#uu-checks,#uu-result) {margin:8px 0;line-height:1.8;white-space:pre-line}
#cbi-uuplugin #uu-result {color:var(--uu-accent);margin-bottom:14px}
#cbi-uuplugin .uu-panel>.cbi-value:first-child {padding-top:0}
#cbi-uuplugin .cbi-checkbox input[type=checkbox]:checked:before {transform:translateX(18px)}
.uu-shell {--pad:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20525%20136%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22a%22%3E%3Cstop%20stop-color%3D%22%2322f7d5%22%20stop-opacity%3D%220%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2356ffe4%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22b%22%20x2%3D%22.2%22%20y2%3D%221%22%3E%3Cstop%20stop-color%3D%22%23247384%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23102940%22%2F%3E%3C%2FlinearGradient%3E%3C%2Fdefs%3E%0A%3Cg%20fill%3D%22none%22%20stroke%3D%22url(%23a)%22%3E%3Cpath%20opacity%3D%220.1%22%20d%3D%22M0%2054Q125%200%20265%2079T560%2010%22%2F%3E%3Cpath%20opacity%3D%220.127%22%20d%3D%22M0%2063Q125%2011%20265%2083T560%2019%22%2F%3E%3Cpath%20opacity%3D%220.154%22%20d%3D%22M0%2072Q125%2022%20265%2087T560%2028%22%2F%3E%3Cpath%20opacity%3D%220.181%22%20d%3D%22M0%2081Q125%2033%20265%2091T560%2037%22%2F%3E%3Cpath%20opacity%3D%220.20800000000000002%22%20d%3D%22M0%2090Q125%2044%20265%2095T560%2046%22%2F%3E%3Cpath%20opacity%3D%220.23500000000000001%22%20d%3D%22M0%2099Q125%2055%20265%2099T560%2055%22%2F%3E%3Cpath%20opacity%3D%220.262%22%20d%3D%22M0%20108Q125%2066%20265%20103T560%2064%22%2F%3E%3Cpath%20opacity%3D%220.28900000000000003%22%20d%3D%22M0%20117Q125%2077%20265%20107T560%2073%22%2F%3E%3Cpath%20opacity%3D%220.316%22%20d%3D%22M0%20126Q125%2088%20265%20111T560%2082%22%2F%3E%3Cpath%20opacity%3D%220.34299999999999997%22%20d%3D%22M0%20135Q125%2099%20265%20115T560%2091%22%2F%3E%3Cpath%20opacity%3D%220.37%22%20d%3D%22M0%20144Q125%20110%20265%20119T560%20100%22%2F%3E%3Cpath%20opacity%3D%220.397%22%20d%3D%22M0%20153Q125%20121%20265%20123T560%20109%22%2F%3E%3Cpath%20opacity%3D%220.42400000000000004%22%20d%3D%22M0%20162Q125%20132%20265%20127T560%20118%22%2F%3E%0A%3Cpath%20d%3D%22M85%2074L353%2048M170%2099L326%2084M345%2068L525%2030%22%20stroke-width%3D%222%22%2F%3E%3C%2Fg%3E%0A%3Cg%20transform%3D%22translate(348%2065)%20rotate(-13)%22%3E%3Cpath%20id%3D%22p%22%20d%3D%22M-42-35C-70-35-78%2019-80%2035C-82%2057-64%2059-51%2044L-30%2022H30L51%2044C64%2059%2082%2057%2080%2035C78%2019%2070-35%2042-35Z%22%20fill%3D%22%230f233f%22%20stroke%3D%22%2320c9c6%22%20stroke-width%3D%222%22%2F%3E%3Cuse%20href%3D%22%23p%22%20y%3D%22-6%22%20fill%3D%22url(%23b)%22%2F%3E%0A%3Cpath%20d%3D%22M-42-41C-70-41-78%2013-80%2029C-82%2051-64%2053-51%2038L-30%2016H30L51%2038C64%2053%2082%2051%2080%2029C78%2013%2070-41%2042-41Z%22%20fill%3D%22url(%23b)%22%20stroke%3D%22%238affef%22%20stroke-width%3D%222%22%2F%3E%0A%3Cpath%20d%3D%22M-43-23v24m-12-12h24%22%20stroke%3D%22%23abfff2%22%20stroke-width%3D%227%22%20stroke-linecap%3D%22round%22%2F%3E%0A%3Cg%20fill%3D%22%2356ffdc%22%3E%3Ccircle%20cx%3D%2245%22%20cy%3D%22-23%22%20r%3D%224%22%2F%3E%3Ccircle%20cx%3D%2245%22%20cy%3D%221%22%20r%3D%224%22%2F%3E%3Ccircle%20cx%3D%2233%22%20cy%3D%22-11%22%20r%3D%224%22%2F%3E%3Ccircle%20cx%3D%2257%22%20cy%3D%22-11%22%20r%3D%224%22%2F%3E%3C%2Fg%3E%3Cg%20stroke%3D%22%235fe8d9%22%20fill%3D%22%23102841%22%20stroke-width%3D%222%22%3E%3Ccircle%20cx%3D%22-20%22%20cy%3D%221%22%20r%3D%228%22%2F%3E%3Ccircle%20cx%3D%2220%22%20cy%3D%221%22%20r%3D%228%22%2F%3E%3C%2Fg%3E%0A%3Cpath%20d%3D%22M-7-26h14%22%20stroke%3D%22%2398ffef%22%20stroke-linecap%3D%22round%22%20stroke-width%3D%224%22%2F%3E%3C%2Fg%3E%0A%3Cpath%20stroke%3D%22%2360fbe3%22%20d%3D%22M207%2036h10m-5-5v10m240%2064h10m-5-5v10%22%20stroke-width%3D%222%22%2F%3E%3Ccircle%20cx%3D%22250%22%20cy%3D%22102%22%20r%3D%223%22%20fill%3D%22%2353ebd3%22%2F%3E%3C%2Fsvg%3E");--flash:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22%23123347%22%20d%3D%22M14%201%203%2014h8l-1%209%2011-14h-8Z%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="general"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M3%207h4m4%200h10M3%2017h10m4%200h4M7%204h4v6H7zM13%2014h4v6h-4z%22%2F%3E%3C%2Fsvg%3E")}
#uu-status .uu-tile:nth-child(3),.uu-shell li[data-tab="build"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M8%206h8q4%200%205%208t-5%202H8q-6%206-5-2t5-8M6%2011h4m-2-2v4m7-2h.1m2-2h.1%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="coexist"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M4%207h4q3%200%205%205t5%205h3m-3-3%203%203-3%203M4%2017h4l2-2m4-6%202-2h5m-3-3%203%203-3%203%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="devices"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M2%2012Q12-3%2022%2012Q12%2027%202%2012ZM15%2012a3%203%200%201%201-6%200%203%203%200%201%201%206%200%22%2F%3E%3C%2Fsvg%3E")}
#uu-status .uu-tile:nth-child(1),.uu-shell li[data-tab="monitor"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M2%2013h5l3-9%204%2016%203-7h5%22%2F%3E%3C%2Fsvg%3E")}
#uu-status .uu-tile:nth-child(4),.uu-shell li[data-tab="core"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M5%205h14v14H5zM9%209h6v6H9zM9%202v3m6-3v3M9%2019v3m6-3v3M2%209h3m-3%206h3m14-6h3m-3%206h3%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="diagnose"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M18%2010a7.5%207.5%200%201%201-15%200%207.5%207.5%200%201%201%2015%200M16%2016l5%205m-15-11h2l2-3%202%206%202-3h1%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="logs"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M5%203h10l4%204v14H5zM9%209h3m-3%204h6m-6%204h6%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="releases"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M12%203%202%208l10%205%2010-5ZM2%2012l10%205%2010-5M2%2016l10%205%2010-5%22%2F%3E%3C%2Fsvg%3E")}
.uu-shell li[data-tab="howto"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M12%2020Q7%2017%202%2019V5q5-2%2010%201%205-3%2010-1v14q-5-2-10%201V6%22%2F%3E%3C%2Fsvg%3E")}
#uu-status .uu-tile:nth-child(2),.uu-shell li[data-tab="cloud"] {--symbol:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%3E%3Cpath%20fill%3D%22none%22%20stroke%3D%22black%22%20stroke-width%3D%221.8%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%20d%3D%22M7%2018a5%205%200%200%201-1-10%207%207%200%200%201%2013%203%204%204%200%200%201-1%208H7Z%22%2F%3E%3C%2Fsvg%3E")}
@container (max-width:960px){
 #uu-status .uu-tile{padding:0 14px}
 #uu-status .uu-ico{height:27px;width:27px;border-radius:8px}
 #cbi-uuplugin-uuplugin{grid-template-columns:156px minmax(0,1fr);gap:10px}
}
@container (max-width:780px){
 #cbi-uuplugin-uuplugin{display:block}
 #cbi-uuplugin .cbi-tabmenu{flex-direction:row;flex-wrap:nowrap;overflow-x:auto;max-width:100%;padding:6px;margin:0 0 10px;scrollbar-width:thin}
 #cbi-uuplugin .cbi-tabmenu li a{padding:7px 10px;gap:6px}
 #uu-status .uu-grid{grid-template-columns:1fr 1fr;row-gap:16px;padding:16px 0}
 #uu-status .uu-tile:nth-child(3){border:0}
 .uu-shell .uu-art{background-position:80% center;width:48%;background-size:auto 80%}
 .uu-shell .uu-banner{padding:18px}
}
@container (max-width:530px){
 .uu-shell .uu-art{width:39%;background-position:78% center;background-size:auto 63%}
 .uu-shell .uu-banner h2{font-size:19px;gap:7px}
 .uu-shell .uu-banner h2:before{width:28px;height:28px;background-size:20px}
 .uu-shell .uu-banner{padding:15px 12px}
 .uu-shell #uu-badges{margin-top:9px;max-width:62%}
 .uu-shell .uu-chip{font-size:11px;padding:2px 6px}
 #uu-status .uu-tile strong{font-size:17px}
 #uu-status .uu-sub{font-size:11px}
 #uu-status .uu-ico{display:none}
 #cbi-uuplugin .cbi-section-node{padding:15px}
 #cbi-uuplugin .cbi-value{padding-top:14px;padding-bottom:14px}
 #cbi-uuplugin .cbi-checkbox{top:14px}
 #cbi-uuplugin .cbi-button{margin-bottom:4px}
 #cbi-uuplugin .cbi-tabmenu a:before{display:none}
}
@media(max-width:760px){.uu-shell{padding:6px}}
@media(prefers-color-scheme:dark){
 .uu-shell{--uu-ink:#edf6ff;--uu-paper:#172738;--uu-muted:#b6cad9;--uu-line:#304356;--uu-soft:#0e1e2d;--uu-accent:#52dec7;--uu-ok:#56dfbf;--uu-mint:#143e40;--uu-error:#ff958c;--uu-warn:#f8ba70;color-scheme:dark}
 #cbi-uuplugin .cbi-button-apply,#cbi-uuplugin .cbi-checkbox input:checked{background:#007f74}
 #cbi-uuplugin :is(h3,h4,p,td,th){color:inherit}
 #cbi-uuplugin tr{background:none}
 #cbi-uuplugin .uu-ok{color:var(--uu-ok)}
 #cbi-uuplugin .uu-problem{color:var(--uu-error)}
}
`;
const markup = {
	logs: `<div id="uu-log-view">
<div style="display:flex;gap:.5em;align-items:center;flex-wrap:wrap;margin-bottom:.6em">
<select id="uu-log-level" aria-label="日志级别" style="width:auto"><option value="">全部级别</option><option value="error">错误</option><option value="recovered">已恢复</option><option value="warn">提醒</option><option value="info">信息</option></select>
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
<button type="button" class="cbi-button" id="uu-export">导出脱敏报告</button>
<span role="status" id="uu-diag-note">检查路由器网络、网易连接及升级备份，不修改配置。</span>

<table class="table"  style="margin-top:1em"><tbody id="uu-diag-list"></tbody></table>
<p>共存检查只核对规则标记和设备集合，不能证明游戏流量实际经过哪条线路。身份文件只检查类型、大小、权限和升级保留情况。报告会重新诊断并下载到本机，不包含地址、身份内容或日志。实际绑定状态请在 UU App 确认。未开始加速时没有隧道属于正常情况。</p>
</div>`,
	monitor: `<div id="uu-monitor">
<div id="uu-guard-state"></div>
<div class="uu-grid">
<div>加速设备<strong id="uu-count">—</strong></div>
<div class="uu-up">↑ 上传<strong id="uu-up">—</strong></div>
<div class="uu-down">↓ 下载<strong id="uu-down">—</strong></div>
<div>隧道累计收发<strong id="uu-total">—</strong></div>
</div>
<div class="uu-grid">
<div>核心 CPU<strong id="uu-cpu">—</strong></div>
<div>常驻内存 RSS<strong id="uu-rss">—</strong></div>
<div>OpenClash 同步<strong id="uu-sync-state">—</strong></div>
<div><span id="uu-sync-label">例外网段</span><strong id="uu-sync-count">—</strong></div>
</div>
<small>CPU 按整机总算力计算。内存包含共享页。分流显示最近成功写入的网段或设备数，实际线路请结合游戏连接判断。</small>
<div id="uu-chart-wrap" hidden>
<small id="uu-scale"></small>
<canvas id="uu-chart" width="960" height="210" aria-label="近一分钟的隧道上传及下载速度"></canvas>
</div>
<div class="uu-scroll">
<table><thead><tr><th>设备</th><th>IPv4</th><th>MAC</th><th>观察到的加速时长</th></tr></thead><tbody id="uu-devices"></tbody></table>
<table><thead><tr><th>隧道</th><th>上传速度</th><th>下载速度</th><th>累计上传</th><th>累计下载</th></tr></thead><tbody id="uu-links"></tbody></table>
</div>
<p id="uu-recovery"></p>
<small>时长从后台首次检测到设备加速时开始估算。流量按当前 tun16 系列接口统计，接口重建后重新计数。多个设备共享隧道时无法单独计量。图表显示近一分钟的区间平均速率，采样间隔超过 8 秒后重新绘制。</small>
</div>`,
	releases: `<div class="uu-history">
<h3>插件版本说明</h3>
<p>这里记录 LuCI 插件的变化。网易加速核心单独更新，当前版本可在“核心管理”中查看。</p>
<h4>4.2-r3 · 稳定性与性能</h4><p>监控页分开采集实时计数和完整状态。设备探测短暂失败时保留共存规则，修正白名单匹配和 PassWall 状态，增加中断任务锁检查。</p>
<h4>4.2-r2 · 权限诊断</h4><p>修复精简固件缺少 stat 命令时的权限误报。读取失败时单独提示，检查过程不会更改绑定文件。</p>
<h4>4.2-r1 · 稳定性与诊断</h4><p>智能恢复会等待网络可用。OpenClash 空闲时减少防火墙检查，检测到内核重启后重新同步。网络诊断增加身份文件检查和脱敏报告导出。</p>
<h4>4.1-r1 · 运行状态与启动</h4><p>监控页新增核心 CPU、常驻内存和 OpenClash 同步状态。开机下载前短暂等待网络，启动重试成功后标记已恢复的连接错误。</p>
<h4>4.0-r4 · 加速监控</h4><p>修复切换页面后流量曲线断开的问题。上传用绿实线，下载用蓝虚线，速率接近时也能区分。</p>
<h4>4.0-r3 · 性能与稳定性</h4><p>减少后台重复检查。普通页面每 5 秒刷新，监控和核心管理页保持每秒刷新。连接异常时自动延长重试间隔。</p>
<h4>4.0-r2 · 界面优化</h4><p>新增侧栏导航、移动端横向标签和深色配色。</p>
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

function bindPanels(root, invalidate) {
let monitor;
const byId = id => root.querySelector("#" + id);

	(function(){
		// Background panels refresh every 5s. Allow scheduling jitter, but
		// never connect stale samples across a long pause or a counter reset.
		const maxInterval=8;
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
			var canvas=el('chart'), c=canvas.getContext('2d'), w=canvas.width,h=canvas.height, peak=0;
			c.clearRect(0,0,w,h);
			samples.forEach(function(s){peak=Math.max(peak,s.tx,s.rx);});
			peak=Math.max(1024, Math.ceil(peak * 1.1));
			put('scale','近 60 秒　纵轴上限 '+speed(peak)+'　·　绿实线 上传　蓝虚线 下载');
			c.strokeStyle='rgba(128,128,128,.25)';c.lineWidth=1;
			for(var y=3;y<h;y+=(h-6)/4){c.beginPath();c.moveTo(0,y);c.lineTo(w,y);c.stroke();}
			['tx','rx'].forEach(function(key,i){
				c.strokeStyle=i?'#3476cf':'#16836b';
				c.lineWidth=3;c.lineJoin='round';c.setLineDash(i?[8,5]:[]);c.beginPath();
				samples.forEach(function(s,j){
					var x=w*(1-(now-s.time)/60),y=h-3-(h-6)*s[key]/peak;
					if(!j)c.moveTo(x,y);else c.lineTo(x,y);
				});c.stroke();
			});
			c.setLineDash([]);
		}
		var previous=null;
		function renderResources(d){
			const r=d.resources, p=previous;
			let cpu='—';
			if(r && p && r.instance===p.instance && r.total>p.total && r.ticks>=p.ticks &&
				d.sample>p.time && d.sample-p.time<=maxInterval){
				const pct=100*(r.ticks-p.ticks)/(r.total-p.total);
				if(pct<=100)cpu=pct.toFixed(1)+'%';
			}
			previous=r?Object.assign({time:d.sample},r):null;
			put('cpu',cpu);
			put('rss',r && Number.isFinite(r.rss)?bytes(r.rss*1024):'—');
			const oc=Array.isArray(d.sync) && d.sync.find(s=>s.id==='openclash');
			const state=!oc?'未检测到':oc.mode==='off'?'未启用':!oc.running?'代理未运行':
				!d.boosted?'待机':oc.worker===false?'同步未运行':oc.failed?'同步失败':
				oc.applied?'已同步':'等待同步';
			put('sync-state',state);
			put('sync-label',oc && oc.mode==='bypass'?'绕过设备':'例外网段');
			put('sync-count',oc && oc.applied && d.boosted && oc.running && oc.mode!=='off'?
				String(oc.exempted):'—');
		}
		monitor=function(d){
			renderResources(d);
			var links=Array.isArray(d.links)?d.links:[], devices=Array.isArray(d.devices)?d.devices:[];
			var now=d.sample||0, dt=now-prevTime, next={}, tx=0,rx=0,total=0;
			var key=links.map(function(l){return l.id;}).sort().join(',');
			var valid=links.length>0 && dt>0 && dt<=maxInterval && key===signature;
			var guardLabel={watching:'监测中',limited:'冷却中',offline:'等待默认路由',identity:'身份文件异常，已暂停，请检查备份',dns:'等待域名解析恢复',api:'等待网易接口可用',pending:'等待复查',recovering:'恢复中',paused:'已暂停'};
			put('guard-state','核心已运行 '+(d.running?duration(d.age):'—')+'　·　智能恢复 '+(!d.guard?'未开启':!d.enabled?'服务已禁用':d.stopped?'手动停止，已暂停':devices.length?'加速中，已暂停':guardLabel[d.guard_state]||'等待检测'));
			put('recovery',d.recovery?'上次恢复记录　'+d.recovery:'本次开机暂无自动恢复记录');
			put('devices','');put('links','');put('count',devices.length+' 台');
			devices.forEach(function(dev){row('devices',[dev.name||'未知设备',dev.ip,dev.mac||'—',duration(dev.age)]);});
			if(!devices.length)row('devices',['暂无加速设备','—','—','—']);
			links.forEach(function(l){
				var old=last[l.id],up=null,down=null;
				if(old&&dt>0&&dt<=maxInterval&&l.tx>=old.tx&&l.rx>=old.rx){
					up=(l.tx-old.tx)/dt;down=(l.rx-old.rx)/dt;tx+=up;rx+=down;
				}else valid=false;
				next[l.id]=l;total+=l.tx+l.rx;
				row('links',[l.name,speed(up),speed(down),bytes(l.tx),bytes(l.rx)]);
			});
			if(!links.length)row('links',['暂无隧道数据','—','—','—','—']);
			put('up',speed(valid?tx:null));put('down',speed(valid?rx:null));put('total',links.length?bytes(total):'—');
			last=next;prevTime=now;signature=key;
			if(!valid)samples=[];
			else samples.push({time:now,tx:tx,rx:rx});
			while(samples.length&&now-samples[0].time>60)samples.shift();
			el('chart-wrap').hidden=!links.length;
			if(links.length && el('chart').offsetWidth){
				plot(now);
				if(samples.length<2)put('scale','正在采样，等待连续的流量数据…');
			}
		};
	})();

	function uuRender(d) {
		if (!d) return;
		if (typeof monitor === 'function') { try { monitor(d); } catch (err) { console.warn(err); } }
		var box = byId("uu-versions");
		if (box) {
			box.textContent = "运行版本  " + (d.current || (d.running ? "未知或非通用版" : "未运行")) +
				"\n网易 x86_64 最新版本  " + (d.latest || "未查询");
			byId("uu-result").textContent = d.result || "等待检查";
			byId("uu-check").disabled = !!d.busy;
			var unavailable = d.busy || !d.running || d.build !== 'generic' || d.boosted || d.foreign;
			var source = {official:'网易官方下载',cache:'本地缓存',rollback:'手动回退'};
			byId("uu-source").textContent = '核心来源　' + (d.current && source[d.source] ? source[d.source] + ' · 安装校验通过' : d.current ? '当前核心未记录安装来源' : '暂无记录');
			byId("uu-cache-info").textContent = '本地缓存　' + (d.cached || '暂无') + '\n可回退版本　' + (d.previous || '暂无');
			byId("uu-checks").textContent = '上次查询成功　' + (d.checked || '暂无') + '\n下次计划　' + d.next_check;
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
			var icon=node(item,'span','uu-ico');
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
		var badges=byId('uu-badges');
		badges.textContent='';
		if(Array.isArray(d.sync))d.sync.forEach(function(s){
			var state=s.mode==='off'?'未改动':s.running==null?'状态未知':!s.running?'未运行':s.note==='tun-only'?'仅支持 TUN 模式':
				s.exempted>0?s.exempted+(s.mode==='bypass'?' 台设备已绕过':' 条例外'):ips.length?'暂无例外':'待机';
			node(badges,'span',s.running&&s.mode!=='off'?'uu-chip live':'uu-chip',s.label+' · '+state);
		});
		function alertRow(t){node(fragment,'div','uu-alert',t);}
		if(d.no_bootstart)alertRow('开机启动链接缺失。请在基本设置中保存并应用。');
		if(d.foreign)alertRow('检测到其他 UU 实例，请先确认服务来源。'+d.foreign);
		if(d.dnat_fallback)alertRow('已改用 nftables 处理 DNS 重定向。');
		if(d.enabled&&!d.running&&!d.stopped)alertRow('服务未运行，请查看运行日志或执行网络诊断。');
		el.textContent='';el.appendChild(fragment);
	}

	let submitting = false;
	function uuManage(operation) {
		if (submitting) return;
		var prompt = {update:'更新会重启 UU，确认继续？',rollback:'切换到上一个缓存版本并重启 UU？自动更新计划会保留。',stop:'停止 UU 会中断当前加速，确认停止？',restart:'重启 UU 会中断当前加速，确认重启？'};
		if (prompt[operation] && !confirm(prompt[operation])) return;
		var x = new XMLHttpRequest(), result = byId('uu-result');
		x.open('POST',endpoint('core'),true);
		x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
		x.timeout = 15000;
		x.onloadend = () => { submitting = false; };
		x.onload = function() {
			if (x.status === 200) {
				try { if (JSON.parse(x.responseText).queued === true) { invalidate(); return; } }
				catch (_) { /* A login page is not a successful command. */ }
			}
			const messages = {
				400:'请先在基本设置中启用服务',
				403:'请检查登录状态和 UU 管理权限',
				409:'已有任务正在执行'
			};
			alert(messages[x.status] || '未确认操作结果，请刷新页面核对状态');
		};
		x.onerror = x.ontimeout = () => alert('未收到路由器响应，请核对状态后再试');
		result.textContent = '正在提交…';
		submitting = true;
		try { x.send('operation=' + operation + '&token=' + encodeURIComponent(L.env.token)); }
		catch (_) { submitting = false; x.onerror(); }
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
			var needle=search.value.trim().toLowerCase(),count=0,errors=0,recovered=0,installed=false;
			log.textContent='';
			lines.forEach(function(t){
				var pair=classify(t),kind=pair[0];
				// Newest first. Only an official installation in the same
				// attempt resolves boot connection errors. Never hide other errors.
				if(/uu-core: 已安装 [\d.]+ \(official\)\s*$/.test(t))installed=true;
				if(/uu-core: 正在检查网易官方版本|uuplugin-boot: Plugin build:/.test(t))installed=false;
				if(installed && /uuplugin-boot: curl: \((6|7|28)\)/.test(t)){
					kind='recovered';recovered++;
					pair[1]='后续重试已成功安装网易官方核心。';
				}
				if(kind==='error')errors++;
				if((level.value&&kind!==level.value)||t.toLowerCase().indexOf(needle)<0)return;
				var line=document.createElement('div'),tag=document.createElement('b');
				tag.textContent={error:'错误',recovered:'已恢复',warn:'提醒',info:'信息'}[kind];
				line.className='line '+kind;
				line.appendChild(tag);line.appendChild(document.createTextNode(t));
				if(pair[1]){var hint=document.createElement('small');hint.textContent=pair[1];line.appendChild(hint);}
				log.appendChild(line);count++;
			});
			byId('uu-log-count').textContent='显示 '+count+' / '+lines.length+' 条　错误 '+errors+' 条 · 已恢复 '+recovered+' 条 · 最近 80 条记录，最新在上';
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
		const download=byId('uu-export');
		btn.onclick=()=>run(false);
		download.onclick=()=>run(true);
		function run(exportReport) {
			if(btn.disabled) return;
			var x=new XMLHttpRequest();
			btn.disabled=download.disabled=true;
			list.textContent='';
			note.textContent='正在检查，请稍候…';
			x.open('POST',endpoint('diagnose'),true);
			x.setRequestHeader('Content-Type','application/x-www-form-urlencoded');
			x.timeout=30000;
			x.onerror=x.ontimeout=function(){btn.disabled=download.disabled=false;note.textContent='诊断失败，请刷新页面后重试。';};
			x.onload=function(){
				if(x.status!==200) return x.onerror();
				try {
					var d=JSON.parse(x.responseText);
					let problems=0, waiting=0, passed=0;
					// Only static UI labels and verdicts enter the file. Never serialize the response.
					const report=['UU 游戏加速器 · LuCI 4.2-r3',new Date().toISOString()];
					function group(title) {
						report.push('',title);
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
						report.push(label+'　'+c.textContent);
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
					for(const key of ['sn','uuid']){
						const file=key==='sn'?'/.sn':'/.uuplugin_uuid';
						row('身份文件 '+file,d[key] && d[key+'_size'],d[key]?'大小异常，请先核对备份':'缺失、为空或类型异常');
						if(d[key]){
							const unknown=d[key+'_checked']===false;
							row('访问权限 '+file,!unknown && d[key+'_private'],unknown?'未能读取权限，请用 ls -ln 核对':'请核对属主、硬链接及权限，建议仅 root 可读写',unknown);
						}
					}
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
					btn.disabled=download.disabled=false;
					if(exportReport){
						report.push('',note.textContent);
						const link=document.createElement('a');
						link.download='uu-diagnosis.txt';
						link.href='data:text/plain;charset=utf-8,'+encodeURIComponent('\uFEFF'+report.join('\r\n'));
						link.click();
					}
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
				E('div', {class:'uu-banner'}, [
					E('div', {class:'uu-art','aria-hidden':'true'}),
					E('h2', {}, 'UU 游戏加速器'),
					E('div', {id:'uu-badges'})
				]),
				E('div', {id:'uu-stale',role:'status'}),
				E('div', {id:'uu-status'}, '正在读取运行状态…'),
				map
			]);
			let snapshot = null, revision = 0;
			const update = bindPanels(root, () => { revision++; snapshot = null; nextIdle = 0; });
			let failures = 0, pending = false, retryAt = 0, nextIdle = 0, busy = false;
			function refresh() {
				if (document.hidden || pending) return;
				// Keep one-second counters without scanning processes and nft every tick.
				const visible = !!panels.monitor.offsetWidth, now = performance.now();
				if (now < retryAt) return;
				const instance = snapshot?.resources?.instance;
				const quick = visible && !busy && !failures && now < nextIdle && instance &&
					snapshot.build !== 'oem-emulated';
				if (!quick && !busy && !failures && now < nextIdle && (!visible || snapshot?.wasMonitor)) return;
				const query = visible ? {monitor:'1'} : {};
				if (quick) {
					query.instance = instance;
					query.tunnels = snapshot.boosted ? (snapshot.tun || '') : '';
				}
				const sent = revision;
				pending = true;
				return request.get(endpoint('status'), {timeout:8000, query}).then(res => {
					if (sent !== revision) return;
					if (!res.ok) throw new Error();
					const d = res.json();
					if (d && d.quick && quick) {
						const delta = Math.max(0, Math.floor(d.sample - snapshot.sample));
						const devices = Array.isArray(snapshot.devices) ? snapshot.devices.map(dev =>
							dev.age == null ? dev : Object.assign({},dev,{age:dev.age+delta})) : [];
						update(Object.assign({}, snapshot, d, {devices}));
					} else {
						if (!d || !d.phase) throw new Error();
						busy = !!d.busy;
						snapshot = Object.assign({wasMonitor:visible},d);
						nextIdle = now + 5000;
						update(d);
					}
					failures = 0;
					root.querySelector('#uu-stale').textContent = '';
				}).catch(() => {
					retryAt = performance.now() + Math.min(30000, 1000 * Math.pow(2, Math.min(failures, 5)));
					if (++failures >= 2) root.querySelector('#uu-stale').textContent = '状态刷新失败，请检查连接或重新登录。';
				}).finally(() => { pending = false; });
			}
			poll.add(refresh, 1);
			refresh();
			return root;
		});
	}
});
