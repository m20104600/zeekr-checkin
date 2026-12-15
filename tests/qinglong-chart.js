const fs=require('fs'),vm=require('vm'),assert=require('assert');
const chart=fs.readFileSync('parts/qinglong_chart_notify.js','utf8').replace('/*__QL_CHART__*/null',JSON.stringify(fs.readFileSync('parts/qinglong_chart.py','utf8')));
const env={...process.env,ZEEKR_CHART_FONT:'/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc'};
const s={require,Buffer,process:{env},console,Date,Math,JSON,Number,Object,Array,String,zeekrQLCompact:r=>(r&&r.lines||[]).join('\n')};vm.createContext(s);vm.runInContext(chart,s);
const details={debrisCount:4,walkVal:2001,integralVal:2,failed:[]};
const monthly={debris:4,sign:3,milestone:5,birthday:1,seven:5,unknownIntegral:2,unknownSeven:1,invalid:0};
const official={extreme:{total:16,seven:5},points:{total:9}};
let row=s.zeekrQLChartRows(1,'测试',{result:details,lines:['📋 待完成：减碳2000g']},monthly,official);
assert.equal(row.frag,4);assert.equal(row.energy,2001);assert.equal(row.extreme,16);assert.equal(row.week,5);assert.equal(row.points,9);assert.equal(row.alerts.length,1);
row=s.zeekrQLChartRows(1,'测试',{result:{...details,failed:[{unconfirmed:true}]},lines:['⚠️ 结果未确认']},monthly,official);assert.equal(row.frag,4);assert.equal(row.energy,2001);
row=s.zeekrQLChartRows(1,'测试',{result:details,lines:[]},{...monthly,invalid:1},null);assert.equal(row.frag,null);assert.equal(row.extreme,null);
row=s.zeekrQLChartRows(1,'测试',{ok:false,lines:['❌ 失败']},null,null);assert.equal(row.frag,null);assert.equal(row.energy,null);assert.equal(row.extreme,null);assert.equal(row.week,null);
let png=s.zeekrQLRenderChart({tag:'离线测试',time:'2026-12-07',accounts:[row],total:1,page:1,pages:1});assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
(async()=>{
  const render=s.zeekrQLRenderChart;
  const rows=Array.from({length:50},(_,i)=>({...row,index:i+1,name:'测试',frag:1+i,energy:100+i,extreme:50-i,week:0,points:12}));
  for (const [count,sizes] of [[1,[1]],[14,[14]],[15,[15]],[16,[8,8]],[17,[9,8]],[20,[10,10]],[29,[15,14]],[30,[15,15]],[31,[16,15]],[50,[25,25]]]) {
    const pages=[], captions=[];
    s.zeekrQLRenderChart=spec=>{pages.push(spec);return render(spec)};
    s.zeekrQLSendPhoto=async(image,cap)=>{assert(image.length>8);captions.push(cap);return true};
    const input=rows.slice(0,count);
    assert(await s.zeekrQLPhotoNotify('test','测试',input));
    assert.deepStrictEqual(pages.map(p=>p.accounts.length),sizes);
    assert.deepStrictEqual(pages.flatMap(p=>p.accounts),input);
    assert(pages.every((p,i)=>p.page===i+1 && p.pages===sizes.length && p.total===count));
    assert.deepStrictEqual(captions,sizes.length===1?['test']:['test (1/2)','test (2/2)']);
    console.log(count,'=>',sizes.join('+'));
  }
  const calls=[], delays=[], rendered=[];
  s.setTimeout=(fn,ms)=>{delays.push(ms);fn()};
  s.zeekrQLRenderChart=spec=>{rendered.push(spec.page);return render(spec)};
  s.zeekrQLSendPhoto=async(image,caption)=>{
    calls.push(caption);
    if (calls.length===2 || calls.length===3) throw Object.assign(Error('network'),{code:'ETIMEDOUT'});
    return true;
  };
  assert.strictEqual(await s.zeekrQLPhotoNotify('test','测试',rows.slice(0,17)),true);
  assert.deepStrictEqual(calls,['test (1/2)','test (2/2)','test (2/2)','test (2/2)']);
  assert.deepStrictEqual(rendered,[1,2]);
  assert.deepStrictEqual(delays,[2000,4000]);
  let attempts=0;
  s.zeekrQLSendPhoto=async()=>{attempts++;throw Error('network')};
  assert.strictEqual(await s.zeekrQLPhotoNotify('test','测试',[row]),false);
  assert.equal(attempts,3);
  console.log('PASS: values, unknown safety, PNG, balanced pagination and fallback');
})().catch(e=>{console.error(e);process.exitCode=1});
