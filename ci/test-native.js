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
const document={createElement:node, createDocumentFragment:node, createTextNode(t){const n=node();n.textContent=t;return n}};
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
const request={async get(url){return {ok:true,json:()=>url.endsWith('/options')?
	{proxies:['passwall','openclash','ua3f'].map(id=>({id,label:id}))}:
	{phase:'ready',ready:true,running:true,cloud:'198.18.0.28:16000',boosted:'192.0.2.1',build:'generic',enabled:true}}}};
const load = new Function('view','form','uci','poll','request','L','document','E','XMLHttpRequest','confirm',source);
let refresh;
const page=load({extend:x=>x},form,{load:async()=>{}},{add:f=>refresh=f},request,
	{url:(...a)=>a.join('/'),env:{token:'a+b'}},document,E,XHR,()=>true);
(async()=>{
	await page.render(await page.load());
	await new Promise(resolve=>setImmediate(resolve));
	await refresh();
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
	calls[0].reply('uu-core: curl: (6) Could not resolve host');
	assert(nodes['#uu-log'].textContent.includes('DNS'));
	for (const [id,op] of [['check','core'],['clear','clearlog'],['diag','diagnose']]) {
		nodes['#uu-'+id].onclick();
		const x=calls.pop();
		assert.equal(x.method,'POST');
		assert(x.url.endsWith('/'+op));
		assert(x.body.includes('token=a%2Bb'));
		if(op==='diagnose'){x.reply('{}');assert(nodes['#uu-diag-note'].textContent.includes('需检查'))}
	}
	console.log('Native LuCI JS form, status, logs, management and diagnostics passed');
})().catch(e=>{console.error(e);process.exitCode=1});
