'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm'), path=require('node:path'), os=require('node:os');
const source=fs.readFileSync(path.join(__dirname,'../tpl/qinglong.js'),'utf8');
function setup(t){
 const dir=fs.mkdtempSync(path.join(process.env.TMPDIR||os.tmpdir(),'zeekr-month-test-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const x={process:{env:{dir_data:dir},cwd:()=>dir},require,Buffer,URL,console,setTimeout,clearTimeout};
 vm.createContext(x);vm.runInContext(source.slice(0,source.lastIndexOf('\n(async function () {')),x);return {x,dir};
}
test('account isolation, duplicate receipts, UTC+8 month rollover',t=>{
 const {x}=setup(t), now=Date.parse('2026-11-30T15:59:59Z'), next=now+1000;
 assert.equal(x.zeekrQLMonth(now),'2026-11');assert.equal(x.zeekrQLMonth(next),'2026-12');
 let sign={id:'reward-1',kind:'integral',value:1,source:'每日签到'};
 x.zeekrQLMonthlyRecord('123',sign,now);x.zeekrQLMonthlyRecord('123',sign,now);
 x.zeekrQLMonthlyRecord('123',{id:'reward-2',kind:'seven',prize:'5Kr'},now);
 x.zeekrQLMonthlyRecord('123',{id:'reward-3',kind:'integral',value:'3',source:'other'},now);
 x.zeekrQLMonthlyRecord('123',{id:'reward-4',kind:'seven',prize:'未知奖品'},now);
 x.zeekrQLMonthlyRecord('456',{id:'reward-1',kind:'integral',value:2,source:'DAILY_SIGN'},now);
 const a=x.zeekrQLMonthlySummary('123',now),b=x.zeekrQLMonthlySummary('456',now),c=x.zeekrQLMonthlySummary('123',next);
 assert.deepEqual([a.sign,a.seven,a.unknownIntegral,a.unknownSeven,a.invalid],[1,5,3,1,0]);
 assert.deepEqual([b.sign,b.seven],[2,0]);assert.deepEqual([c.sign,c.seven],[0,0]);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../parts/qinglong_chart_notify.js'),'utf8'),x);
 x.zeekrQLCompact=()=>'';
 assert.equal(x.zeekrQLChartRows(1,'A',{result:{integralVal:0}},a).extreme,null);
 assert.equal(x.zeekrQLChartRows(2,'B',{result:{integralVal:0}},b).extreme,null);
 assert.equal(x.zeekrQLChartRows(1,'A',{result:{integralVal:0}},c).extreme,null);
 assert.throws(()=>x.zeekrQLMonthlyRecord('123',{id:'',kind:'seven',prize:'5Kr'},now));
 assert.throws(()=>x.zeekrQLMonthlyRecord('123',{id:'x',kind:'integral',value:-1},now));
 assert.throws(()=>x.zeekrQLMonthlySummary('../bad',now));
});
test('classify new carbon rewards by amount, preserve ambiguous old records',t=>{
 const {x}=setup(t), now=Date.parse('2026-11-12T00:00:00Z'), a='123';
 for(const item of [
  {id:'1',kind:'integral',value:1,source:''},
  {id:'2',kind:'integral',value:5,source:''},
  {id:'3',kind:'integral',value:1,source:'生日奖励'},
  {id:'4',kind:'integral',value:1,source:'连续签到七日奖励'},
  {id:'5',kind:'integral',value:1,source:'每日登录Z-Green'},
  {id:'6',kind:'seven',prize:'5Kr'}
 ])x.zeekrQLMonthlyRecord(a,item,now);
 const dir=x.zeekrQLMonthlyDir(a,now);
 fs.writeFileSync(path.join(dir,'a'.repeat(64)+'.json'),JSON.stringify({kind:'unknown_integral',amount:1}));
 fs.writeFileSync(path.join(dir,'b'.repeat(64)+'.json'),JSON.stringify({kind:'daily_estimate',amount:1}));
 const s=x.zeekrQLMonthlySummary(a,now);
 assert.deepEqual([s.sign,s.milestone,s.birthday,s.seven,s.unknownIntegral],[3,5,1,5,2]);
 assert.equal(JSON.parse(fs.readFileSync(path.join(dir,'a'.repeat(64)+'.json'))).kind,'unknown_integral');
});

test('monthly notification separates rewards and exposes unrecoverable records',t=>{
 const {x}=setup(t),now=Date.now(),a='123';
 x.zeekrQLMonthlyRecord(a,{id:'a',kind:'integral',value:1,source:''},now);
 x.zeekrQLMonthlyRecord(a,{id:'b',kind:'integral',value:5,source:''},now);
 x.zeekrQLMonthlyRecord(a,{id:'c',kind:'seven',prize:'未知奖品'},now);
 const dir=x.zeekrQLMonthlyDir(a,now);fs.writeFileSync(path.join(dir,'a'.repeat(64)+'.json'),JSON.stringify({kind:'unknown_integral',amount:1}));
 const out=x.zeekrQLMonthlyText(a);assert.match(out,/签到极值：1\/10/);assert.match(out,/减碳达标：5 KR/);assert.match(out,/未归类记录：1 KR/);assert.match(out,/七日另有 1 项未识别/);assert.doesNotMatch(out,/疑似每日|来源待确认/);
});

test('invalid local records are reported, not counted',t=>{
 const {x}=setup(t),now=Date.parse('2026-11-11T00:00:00Z');
 x.zeekrQLMonthlyRecord('123',{id:'x',kind:'integral',value:1,source:'签到'},now);
 const dir=x.zeekrQLMonthlyDir('123',now);fs.writeFileSync(path.join(dir,'a'.repeat(64)+'.json'),'{');
 assert.equal(x.zeekrQLMonthlySummary('123',now).invalid,1);
});
test('generated Qinglong entry records and notifies per account',async t=>{
 const {dir}=setup(t), calls=[], notices=[];
 let src=fs.readFileSync(path.join(__dirname,'../qinglong/zeekr_0001_all.js'),'utf8');
 const at=src.lastIndexOf('\n(async function () {');assert.ok(at>0);
 src=src.slice(0,at)+`\nzeekrMain=async function(rt){ await rt.monthlyReward({kind:'integral',id:'signed',value:1,source:'每日签到'});await rt.monthlyReward({kind:'seven',id:'seven',prize:'5Kr'});calls.push(1);return {ok:true,lines:[],result:{debrisCount:0,walkVal:0,failed:[]}}; };\nzeekrQLReport=async function(){};zeekrQLNotify=async function(title,body){notices.push(body)};\n`+src.slice(at);
 const token='Bearer x.'+Buffer.from(JSON.stringify({sub:{accountInfoDTO:{accountId:'123456789'}}})).toString('base64url')+'.y';
 const ctx={calls,notices,Buffer,URL,setTimeout,clearTimeout,require,console,process:{env:{dir_data:dir,ZEEKR_TOKEN_1:token},exit:()=>{},cwd:()=>dir}};
 vm.createContext(ctx);await vm.runInContext(src,ctx);
 assert.equal(calls.length,1);assert.equal(notices.length,1);assert.match(notices[0],/官方极值明细未获取/);assert.match(notices[0],/官方极分明细未获取/);
});

test('all six Qinglong sessions share per-account monthly totals and deduplicate receipts',async t=>{
 const {dir}=setup(t), charts=[];
 const token='Bearer x.'+Buffer.from(JSON.stringify({sub:{accountInfoDTO:{accountId:'123456789'}}})).toString('base64url')+'.y';
 const files=['0001_all','0010_claim','0810_all','0820_claim','2130_all','2140_claim'];
 for (let i=0;i<files.length;i++) {
  let src=fs.readFileSync(path.join(__dirname,'../qinglong/zeekr_'+files[i]+'.js'),'utf8');
  const at=src.lastIndexOf('\n(async function () {');assert.ok(at>0);
  src=src.slice(0,at)+`\nzeekrMain=async function(rt){await rt.monthlyReward({kind:'debris',id:'event-${i}'});await rt.monthlyReward({kind:'debris',id:'event-${i}'});return {ok:true,lines:[],result:{debrisCount:1,walkVal:0,integralVal:0,failed:[]}}};zeekrQLPhotoNotify=async function(title,tag,rows){charts.push(rows[0].frag);return true};zeekrQLReport=async function(){};zeekrQLNotify=async function(){};\n`+src.slice(at);
  const ctx={charts,Buffer,URL,setTimeout,clearTimeout,require,console,process:{env:{dir_data:dir,ZEEKR_TOKEN_1:token},exit:()=>{},cwd:()=>dir}};
  vm.createContext(ctx);await vm.runInContext(src,ctx);
 }
 assert.deepEqual(charts,[1,2,3,4,5,6]);
});

test('official ledger paginates, classifies and fails closed on changes',async t=>{
 const {x}=setup(t), now=Date.parse('2026-12-12T00:00:00Z');
 const extreme=[{businessTime:'2026-12-02 09:00:00',eventName:'Z-Green活跃',flowType:1,zeekrValue:1},{businessTime:'2026-12-03 09:00:00',eventName:'7天签到抽盲盒-5Kr',flowType:1,zeekrValue:5},{businessTime:'2026-11-03 09:00:00',eventName:'Z-Green活跃',flowType:1,zeekrValue:1}];
 const points=[{businessTime:'2026-12-02 09:00:00',eventName:'集碎片赢好礼',flowType:{code:'1'},integralValue:3,eventId:'same'},{businessTime:'2026-12-03 09:00:00',eventName:'集碎片赢好礼',flowType:{code:'1'},integralValue:3,eventId:'same'},{businessTime:'2026-12-04 09:00:00',eventName:'生日彩蛋',flowType:{code:'1'},integralValue:10},{businessTime:'2026-12-05 09:00:00',eventName:'锦鲤泡泡极分发放',flowType:{code:'1'},integralValue:2}];
 let calls=0, changed=false;
 x.zeekrRequest=async(ctx,path,method,body)=>{calls++;assert.equal(method,'POST');const isext=path.includes('/zeekr/details'),arr=isext?extreme:points,n=body.pageNum||body.pageNo;let p={list:arr.slice((n-1)*2,n*2),total:String(arr.length),pages:Math.ceil(arr.length/2)};if(changed&&calls>1)p.total='999';return {code:'000000',data:isext?{page:p}:p}};
 let e=await x.zeekrQLOfficialLedger({},'extreme',now),p=await x.zeekrQLOfficialLedger({},'points',now);
 assert.deepEqual([e.total,e.active,e.seven],[6,1,5]);assert.deepEqual([p.total,p.fragment,p.birthday,p.koi],[18,6,10,2]);
 calls=0;changed=true;await assert.rejects(x.zeekrQLOfficialLedger({},'extreme',now),/changed/);
});

test('debris receipts record only confirmed batch and individual successes',async t=>{
 const {x}=setup(t), core=fs.readFileSync(path.join(__dirname,'../parts/core.js'),'utf8');vm.runInContext(core,x);
 const events=[];let calls=0;x.zeekrSleep=async()=>{};x.zeekrPost=async()=>{calls++;return calls===1?{code:'000000',data:[{success:true},{success:false,msg:'temporary'}]}:{code:'000000',data:[{success:true}]}};
 const ctx={RT:{monthlyReward:r=>events.push(r)},out:()=>{}};
 const result=await x.zeekrClaimDebris(ctx,[{id:'d1',eventCode:'x'},{id:'d2',eventCode:'x'}]);
 assert.equal(result.claimed.length,2);assert.deepEqual(events.map(r=>r.id),['d1','d2']);assert(events.every(r=>r.kind==='debris'));
 calls=0;events.length=0;x.zeekrPost=async()=>({code:'000000',data:[]});
 const uncertain=await x.zeekrClaimDebris(ctx,[{id:'d3',eventCode:'x'}]);assert.equal(uncertain.failed.length,1);assert.equal(events.length,0);
});

test('claim helpers only record successful receipts, including seven-day prize',async t=>{
 const {x}=setup(t), core=fs.readFileSync(path.join(__dirname,'../parts/core.js'),'utf8');
 vm.runInContext(core,x);const events=[],logs=[];let success=true;
 x.zeekrPost=async()=>success?{code:'000000',data:{success:true,invoice:{materialSnapshot:{name:'5Kr'}}}}:{code:'FAIL',msg:'failed'};
 x.zeekrSleep=async()=>{};x.zeekrRand=()=>0;
 const ctx={RT:{monthlyReward:e=>events.push(e)},out:s=>logs.push(s)};
 await x.zeekrClaimIntegral(ctx,[{id:'i',val:1,sourceId:'每日签到'}]);
 await x.zeekrClaimSevenDayLottery(ctx,[{id:'s'}]);
 success=false;await x.zeekrClaimIntegral(ctx,[{id:'bad',val:2}]);await x.zeekrClaimSevenDayLottery(ctx,[{id:'bad7'}]);
 assert.equal(events.length,2);assert.equal(events[0].source,'每日签到');assert.equal(events[1].prize,'5Kr');
});
