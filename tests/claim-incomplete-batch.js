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
  console.log('PASS: mismatched batch replies are unconfirmed; ordinary retries and claim summary');
})().catch(e=>{console.error(e);process.exitCode=1});
