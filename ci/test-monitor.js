const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync('luci-app-uugamebooster/luasrc/view/uuplugin/monitor.htm','utf8');
const nodes={}, window={};
const ctx=new Proxy({},{get:()=>()=>{}});
const document={getElementById:id=>{
	assert(src.includes('id="'+id+'"'));
	return nodes[id]??={getContext:()=>ctx,insertRow:()=>({insertCell:()=>({})})};
}};
vm.runInNewContext(src.split('<script>')[1].split('</script>')[0],{window,document});
function sample(time,id,bytes){
	window.uuMonitor({sample:time,running:true,age:90,links:[{id,tx:bytes,rx:bytes*2}],devices:[{name:'<img>',age:10}]});
	return nodes['uu-up'].textContent;
}
assert.equal(sample(1,1,10),'—');
assert.equal(sample(3,1,2058),'1.0 KiB/s');
assert.equal(nodes['uu-down'].textContent,'2.0 KiB/s');
assert.equal(sample(4,1,5),'—');
assert.equal(sample(5,2,4000),'—');
assert.equal(sample(65,2,4001),'—');
window.uuMonitor({running:false,devices:{},links:{}});
assert(nodes['uu-chart-wrap'].hidden);
console.log('Chart and counter reset checks passed');
