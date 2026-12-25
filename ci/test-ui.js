const fs=require('fs'),vm=require('vm'),assert=require('assert');
const nodes={},requests=[];
function node(){
	return {children:[],value:'',style:{},appendChild(n){this.children.push(n)},
		set textContent(t){this.children=[];this.text=t},get textContent(){return (this.text||'')+this.children.map(n=>n.textContent).join('')}};
}
const document={createElement:node,createDocumentFragment:node,hidden:true,addEventListener(){},
	createTextNode(t){let n=node();n.textContent=t;return n},querySelector(){return {value:'test'}},
	getElementById(id){return nodes[id]||null}};
const ctx=vm.createContext({document,window:{},setInterval(){},confirm:()=>true,XMLHttpRequest:class{
	open(m){this.method=m} setRequestHeader(){} send(data){this.body=data;requests.push(this)}
	reply(data){this.status=200;this.responseText=data;this.onload()}
}});
function load(name){
	let s=fs.readFileSync('luci-app-uugamebooster/luasrc/view/uuplugin/'+name+'.htm','utf8');
	for(const m of s.matchAll(/id="(uu-[^"]+)"/g))nodes[m[1]]=node();
	vm.runInContext(s.split(/<script[^>]*>/)[1].split('</script>')[0].replace(/<%[^]*?%>/g,'stub'),ctx);
}
load('uuplugin_status');
ctx.uuRender({ready:true,cloud:'198.18.0.10:16000',running:true,boosted:'192.0.2.1',plugin:'3.3-r1'});
assert(nodes['uu-status'].textContent.includes('疑似 Fake-IP'));
assert(nodes['uu-status'].textContent.includes('1 台'));
load('logs');
requests.pop().reply('uu-core: curl: (6) Could not resolve host\nuu-guard: 尝试启动\nuu-core: OK');
const log=nodes['uu-log'],level=nodes['uu-log-level'],q=nodes['uu-log-text'];
assert(log.textContent.startsWith('信息uu-core: OK'));
level.value='error';level.onchange();assert(log.textContent.includes('DNS')&&!log.textContent.includes('OK'));
q.value='uu-guard';q.oninput();assert(log.textContent.includes('没有匹配'));
nodes['uu-clear'].onclick();const req=requests.pop();assert.equal(req.method,'POST');assert.equal(req.body,'token=test');
req.reply('{"cleared":true}');assert.equal(log.textContent,'暂无 UU 日志');
load('diagnose');load('core');
console.log('Dashboard and log filtering passed');
