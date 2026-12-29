const fs = require('fs'), assert = require('assert');
const root = 'luci-app-uugamebooster/';
const source = fs.readFileSync(root+'root/www/luci-static/resources/view/uuplugin.js','utf8');
const acl = JSON.parse(fs.readFileSync(root+'root/usr/share/rpcd/acl.d/luci-app-uugamebooster.json'));
assert.deepStrictEqual(acl['luci-app-uugamebooster'].write,{uci:['uuplugin']});
assert(!source.includes('<%'));
const nodes = {}, fields = {}, tabs = [], calls = [];
function node() {
	return {value:'', children:[], style:{}, setAttribute(){},
		appendChild(n){this.children.push(n)}, insertRow(){return {insertCell:node}},
		querySelector(id){assert(nodes[id],id);return nodes[id]},
		set textContent(t){this.children=[];this.text=t},
		get textContent(){return (this.text||'')+this.children.map(c=>c.textContent).join('')},
		set innerHTML(s){for(const m of s.matchAll(/id="([^"]+)"/g)) nodes['#'+m[1]]=node()}};
}
let downloaded='';
const document={createElement(tag){const el=node(); if(tag==='a')el.click=()=>{downloaded=decodeURIComponent(el.href)};return el}, createDocumentFragment:node, createTextNode(t){const n=node();n.textContent=t;return n}};
function E(tag,a){const n=node();if(a.id) nodes['#'+a.id]=n;return n}
const form={Map:class{
	section(){return {tab(k){tabs.push(k)},taboption(tab,type,k){
		assert(tabs.includes(tab));
		return fields[k]={values:[],deps:[],value(v){this.values.push(v)},depends(...d){this.deps.push(d)}};
	}}}
	async render(){return node()}
}};
class XHR {
	open(method,url){this.method=method;this.url=url}
	setRequestHeader(){}
	send(body){this.body=body;calls.push(this)}
	reply(s){this.status=200;this.responseText=s;this.onload()}
}
let queries=0,monitorQueries=0,quickQueries=0;
const request={async get(url,opt){if(opt?.query?.monitor)monitorQueries++;if(url.endsWith("/status"))queries++;if(opt?.query?.instance){
	assert.equal(opt.query.instance,'123-90000');
	assert.equal(opt.query.tunnels,'tun163');
	quickQueries++;
	return {ok:true,json:()=>({quick:true,sample:time/1000,resources:{instance:'123-90000'},links:[]})};
}return {ok:true,json:()=>url.endsWith('/options')?
	{proxies:['passwall','openclash','ua3f'].map(id=>({id,label:id}))}:
	{sample:time/1000,tun:'tun163',resources:opt?.query?.monitor?{instance:'123-90000'}:null,phase:'ready',ready:true,running:true,cloud:'198.18.0.28:16000',boosted:'192.0.2.1',build:'generic',enabled:true}}}};
const alerts=[];
const load = new Function('view','form','uci','poll','request','L','document','E','XMLHttpRequest','confirm','alert','performance',source);
let refresh, time=0;
const page=load({extend:x=>x},form,{load:async()=>{}},{add:f=>refresh=f},request,
	{url:(...a)=>a.join('/'),env:{token:'a+b'}},document,E,XHR,()=>true,msg=>alerts.push(msg),{now:()=>time});
(async()=>{
	await page.render(await page.load());
	await new Promise(resolve=>setImmediate(resolve));
	await refresh();
	assert.equal(queries,1);assert.equal(monitorQueries,0);
	const monitor=await fields._monitor.render();
	monitor.offsetWidth=500;
	await refresh();
	assert.equal(queries,2);assert.equal(monitorQueries,1);
	document.hidden=true;
	await refresh();
	assert.equal(queries,2);
	document.hidden=false;
	monitor.offsetWidth=0;
	async function minute(expected) {
		const start=queries;
		for(let i=0;i<60;i++){time+=1000;await refresh()}
		assert.equal(queries-start,expected);
	}
	await minute(12);
	monitor.offsetWidth=500;
	await minute(60);
	assert.equal(quickQueries,48);
	console.log('Monitor minute: 12 full checks + 48 lightweight reads');
	monitor.offsetWidth=0;
	const core=await fields._core.render();
	core.offsetWidth=500;
	await minute(12);
	core.offsetWidth=0;
	monitor.offsetWidth=500;
	document.hidden=true;
	await minute(0);
	document.hidden=false;
	const get=request.get;
	request.get=async()=>{queries++;throw Error()};
	await minute(6);
	request.get=get;
	time+=31000;
	await refresh();
	assert.equal(nodes['#uu-stale'].textContent,'');
	monitor.offsetWidth=0;
	assert.equal(tabs.length,10);
	assert(nodes['#uu-status'].textContent.includes('疑似 Fake-IP'));
	assert(nodes['#uu-status'].textContent.includes('1 台'));
	assert.deepStrictEqual(fields.core_weekday.values,['1','2','3','4','5','6','0']);
	assert.equal(fields.core_minute.values[59],'59');
	assert.equal(fields.core_hour.default,'04');
	assert.equal(fields.device_mac.deps.length,2);
	assert(fields.device_ip.retain);
	assert(!fields.ua3f_mode.values.includes('bypass'));
	assert.equal(fields.passwall_mode.default,'off');
	assert.equal(fields.openclash_mode.default,'cooperative');
	assert.equal(calls[0].url.split('?')[0],'admin/services/uuplugin/logs');
	calls.shift().reply('uu-core: curl: (6) Could not resolve host');
	assert(nodes['#uu-log'].textContent.includes('DNS'));
	nodes['#uu-refresh'].onclick();
	calls.shift().reply(['uuplugin-boot: curl: (6) prior attempt','uu-core: 正在检查网易官方版本',
		'uuplugin-boot: curl: (7) failed','uuplugin-boot: curl: (28) timeout',
		'uu-core: 校验失败','uu-core: 已安装 14.14.4 (official)','uuplugin-boot: curl: (6) new failure'].join('\n'));
	assert(nodes['#uu-log-count'].textContent.includes('已恢复 2 条'));
	nodes['#uu-log-level'].value='recovered';
	nodes['#uu-log-level'].onchange();
	assert(!nodes['#uu-log'].textContent.includes('校验失败'));
	assert(nodes['#uu-log'].textContent.includes('后续重试'));
	for (const [id,op] of [['check','core'],['clear','clearlog'],['diag','diagnose']]) {
		nodes['#uu-'+id].onclick();
		const x=calls.pop();
		assert.equal(x.method,'POST');
		assert(x.url.endsWith('/'+op));
		assert(x.body.includes('token=a%2Bb'));
		if(op==='core'){
			assert.equal(x.timeout,15000);
			nodes['#uu-check'].onclick();
			assert.equal(calls.length,0);
			x.reply('<html>Login</html>');
			x.onloadend();
			assert.equal(alerts.length,1);
			nodes['#uu-check'].onclick();
			const retry=calls.pop();
			retry.reply('{"queued":true}');
			retry.onloadend();
			assert.equal(alerts.length,1);
		}
		if(op==='diagnose'){x.reply('{}');assert(nodes['#uu-diag-note'].textContent.includes('需检查'))}
	}
	nodes['#uu-export'].onclick();
	nodes['#uu-diag'].onclick();
	assert.equal(calls.length,1);
	calls.pop().reply('{"route":true,"uuid":"secret","ip":"192.0.2.1","log":"secret","oc_running":true}');
	assert(downloaded.includes('IPv4 默认路由') && downloaded.includes('访问权限'));
	assert(!/secret|192\.0\.2\.1|a%2Bb/.test(downloaded));
	assert(downloaded.includes('4.2-r3'));
	nodes['#uu-export'].onclick();
	calls.pop().reply('{"sn":true,"sn_size":true,"sn_checked":false,"uuid":true,"uuid_size":true,"uuid_checked":true,"uuid_private":true}');
	assert(downloaded.includes('访问权限 /.sn　未能读取权限'));
	assert(downloaded.includes('访问权限 /.uuplugin_uuid　正常'));
	assert(!downloaded.includes('请核对属主'));
	assert(!/secret|192\.0\.2\.1|a%2Bb/.test(downloaded));
	downloaded='';
	nodes['#uu-export'].onclick();
	calls.pop().onerror();
	assert(!downloaded && !nodes['#uu-export'].disabled);
	console.log('Native LuCI JS form, status, logs, management and diagnostics passed');
})().catch(e=>{console.error(e);process.exitCode=1});

// Exercise the shipped monitor, including 5s background and 1s visible ticks.
{
	const code=source.slice(source.indexOf('let monitor;'),source.indexOf('function uuRender'));
	const paths=[], chart={width:960,height:210,offsetWidth:960};
	let path,dash;
	const ctx={
		clearRect(){paths.length=0},setLineDash(d){dash=d},beginPath(){path=[]},
		moveTo(x,y){path.push(['M',x,y])},lineTo(x,y){path.push(['L',x,y])},
		stroke(){paths.push({path,dash})}
	};
	chart.getContext=()=>ctx;
	const root={querySelector:id=>id==='#uu-chart'?chart:(nodes[id]??=node())};
	const draw=new Function('root',code+';return monitor;')(root);
	function tick(sample,tx,id='tun163'){
		draw({sample,links:[{id,tx,rx:tx}]});
		return nodes['#uu-up'].textContent;
	}
	tick(1,0);tick(2,1024);
	chart.offsetWidth=0;
	assert.equal(tick(7,6144),'1.0 KiB/s');
	assert.equal(tick(12.5,11776),'1.0 KiB/s');
	chart.offsetWidth=960;
	tick(13.5,12800);
	const [up,down]=paths.slice(-2);
	assert.deepStrictEqual(up.path.map(p=>p[0]),['M','L','L','L']);
	assert.deepStrictEqual(up.path,down.path);
	assert(!up.dash.length && down.dash.length);
	assert(up.path.every(p=>p[2]>3 && p[2]<210));
	assert.equal(tick(25,18000),'—');
	assert.equal(paths.at(-1).path.length,0);
	tick(26,19000);tick(27,0);
	assert.equal(paths.at(-1).path.length,0);
	tick(28,100);tick(29,200,'tun164');
	assert.equal(paths.at(-1).path.length,0);
	for(let t=30;t<110;t++)tick(t,200,'tun164');
	assert.equal(paths.at(-1).path.length,61);
	const snap=(sample,ticks,total,instance='a',failed=false)=>draw({sample,resources:{instance,ticks,total,rss:2048},
		boosted:'192.0.2.1',sync:[{id:'openclash',running:true,worker:true,applied:true,exempted:3421,failed}]});
	snap(120,40,800);snap(121,44,1200);
	assert.equal(nodes['#uu-cpu'].textContent,'1.0%');
	assert.equal(nodes['#uu-rss'].textContent,'2.0 MiB');
	assert.equal(nodes['#uu-sync-state'].textContent,'已同步');
	assert.equal(nodes['#uu-sync-count'].textContent,'3421');
	snap(122,50,1600,'b',true);
	assert.equal(nodes['#uu-cpu'].textContent,'—');
	assert.equal(nodes['#uu-sync-state'].textContent,'同步失败');
	console.log('Native chart: 5s polling, overlap, peak margin, gaps and resets passed');
}
