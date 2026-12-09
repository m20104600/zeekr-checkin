const fs=require('fs'), vm=require('vm'), assert=require('assert'), path=require('path');
const s={console,setTimeout,clearTimeout}; vm.createContext(s); vm.runInContext(fs.readFileSync(path.join(__dirname,'../parts/core.js'),'utf8'),s);
const balls=values=>values.map((val,i)=>({id:'W'+i,val}));
const sum=x=>Array.from(x).reduce((a,b)=>a+Number(b.val),0);
assert.strictEqual(s.zeekrWalkThreshold('off'),0); assert.strictEqual(s.zeekrWalkThreshold('bad'),2000); assert.strictEqual(s.zeekrWalkThreshold('2000'),2000);
assert.strictEqual(s.zeekrLoadConfig({env:{}}).walkThreshold,0);
assert.strictEqual(s.zeekrLoadConfig({env:{ZEEKR_WALKTHRESHOLD:'0'}}).walkThreshold,0);
assert.strictEqual(s.zeekrLoadConfig({env:{ZEEKR_WALKTHRESHOLD:'2000'}}).walkThreshold,2000);
assert.strictEqual(s.zeekrSelectWalkBalls(balls([500,600]),2000).length,0);
assert.strictEqual(sum(s.zeekrSelectWalkBalls(balls([900,1100,1000,1001]),2000)),2000);
assert.strictEqual(s.zeekrSelectWalkBalls([{id:'x',val:'bad'}],2000),null);
for(let n=0;n<80;n++){const vals=Array.from({length:8},()=>1+Math.floor(Math.random()*1500));let best=Infinity;for(let m=1;m<256;m++){let t=0;for(let i=0;i<8;i++)if(m&(1<<i))t+=vals[i];if(t>=2000)best=Math.min(best,t)}let chosen=s.zeekrSelectWalkBalls(balls(vals),2000);assert.strictEqual(chosen.length?sum(chosen):Infinity,best)}
s.zeekrSleep=async()=>{};
async function flow(values,state,threshold=2000){const all=balls(values), claimed=[];let others=0,logs=[];s.zeekrGetUncollected=async()=>({walkList:all,debrisList:[{id:'D'}],integralList:[],lotteryList:[]});s.zeekrGetTasks=async()=>state==='unknown'?[]:[{name:'减碳2000g',taskTakeDTO:{currentComplete:state==='done'?1:0,maxCompleteLimit:1}}];s.zeekrClaimWalk=async(ctx,list)=>{claimed.push(...list.map(x=>x.id));return {val:sum(list),failed:[]}};s.zeekrClaimDebris=async()=>{others++;return {claimed:[{}],failed:[]}};let ctx={out:x=>logs.push(x),vlog:()=>{}};let result=await s.zeekrClaimAll(ctx,{poll:false,waits:[1],settle:1,max:1,walkThreshold:threshold});return {claimed,others,logs,result,ctx};}
(async()=>{let r=await flow([900,1000],'pending');assert.equal(r.claimed.length,0);assert.equal(r.others,1);assert(r.result.deferredEnergy);r=await flow([900,1100,1000,1001],'pending');assert.equal(r.claimed.length,2);assert.equal(r.result.walkVal,2000);assert(r.result.deferredEnergy);let second=await s.zeekrClaimAll(r.ctx,{poll:false,waits:[1],settle:1,max:1,walkThreshold:2000});assert.equal(second.walkVal,0);assert.equal(r.claimed.length,2);for(const state of ['done','unknown']){r=await flow([2000,500],state);assert.equal(r.claimed.length,0);assert.equal(r.others,1)}r=await flow([10,20],'done',0);assert.equal(r.claimed.length,2);r=await flow([10,20],'unknown',null);assert.equal(r.claimed.length,2);console.log('PASS: energy reservation selection, unknown/done safety, and other rewards')})().catch(e=>{console.error(e);process.exitCode=1});
