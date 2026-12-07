/* Offline regression for incomplete/mismatched batch replies. */
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const sandbox = { console, setTimeout, clearTimeout };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../parts/core.js'), 'utf8'), sandbox);
sandbox.zeekrSleep = async () => {};
const items = [
  {id:'D1', eventCode:'E1', sourceId:'步行'},
  {id:'D2', eventCode:'E2', sourceId:'阅读'}
];
async function test(response, expectedFailed, expectedCalls) {
  let calls=0;
  sandbox.zeekrPost = async () => { calls++; return response; };
  const logs=[];
  const r=await sandbox.zeekrClaimDebris({out: s => logs.push(s)}, items);
  assert.deepStrictEqual(Array.from(r.failed, x=>x.id), expectedFailed);
  assert.strictEqual(calls, expectedCalls);
  return {r,logs};
}
(async()=>{
  for (const data of [[], [{success:true}], [{success:true},{success:true},{success:true}]]) {
    const {r}=await test({code:'000000',data}, ['D1','D2'], 1);
    assert.strictEqual(r.claimed.length,0);
    assert(r.failed.every(x=>x.reason.includes('未确认')));
  }
  await test({code:'000000',data:[{success:true},{success:true}]}, [], 1);
  let calls=0;
  sandbox.zeekrPost=async()=>{calls++;return calls===1?{code:'000000',data:[{success:true},{success:false,msg:'失败'}]}:{code:'000000',data:[{success:true}]}};
  let r=await sandbox.zeekrClaimDebris({out:()=>{}},items);
  assert.strictEqual(calls,2);assert.strictEqual(r.failed.length,0);
  // Unconfirmed entries remain failures in the overall claim result (poll disabled).
  sandbox.zeekrGetUncollected=async()=>({debrisList:items,walkList:[],integralList:[],lotteryList:[]});
  sandbox.zeekrPost=async()=>({code:'000000',data:[]});
  const logs=[];
  r=await sandbox.zeekrClaimAll({out:s=>logs.push(s),vlog:()=>{}},{poll:false,waits:'1',settle:1,max:10});
  assert.strictEqual(r.failed.length,2);
  assert(logs.some(s=>s.includes('未领净')));
  assert(!logs.some(s=>s.includes('已领取一轮')));
  // Invalid JSON, network errors, and malformed success envelopes are unknown,
  // not proof that a non-idempotent claim failed.
  for (const response of [{code:'PARSE_ERROR',msg:'响应不是有效 JSON'}, {code:'NETWORK_ERROR'}, {code:'000000',data:null}, {}, {code:'000000',data:[null,{success:false,msg:'正在处理中，请勿重复提交'}]}]) {
    const {r}=await test(response, ['D1','D2'], 1);
    assert(r.failed.every(x=>x.reason.includes('未确认') && x.unconfirmed));
  }
  // Polling must not replay an unknown submission even if the list is stale.
  sandbox.zeekrGetUncollected=async()=>({debrisList:items,walkList:[],integralList:[],lotteryList:[]});
  let unknownCalls=0;
  sandbox.zeekrPost=async()=>{unknownCalls++;return {code:'PARSE_ERROR'}};
  let now=0; sandbox.Date=class extends Date { static now(){return now} }; sandbox.zeekrSleep=async(ms)=>{now+=ms||1000};
  const ctx={out:()=>{},vlog:()=>{}};
  let uncertain=await sandbox.zeekrClaimAll(ctx,{poll:true,waits:'1',settle:1,max:10});
  assert.strictEqual(unknownCalls,1); assert.strictEqual(uncertain.failed.length,2);
  uncertain=await sandbox.zeekrClaimAll(ctx,{poll:false,waits:'1',settle:1,max:10});
  assert.strictEqual(unknownCalls,1); assert.strictEqual(uncertain.failed.length,2);
  console.log('PASS: mismatched/unknown batch replies are not replayed');
})().catch(e=>{console.error(e);process.exitCode=1});
