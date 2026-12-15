'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const vm=require('node:vm'), fs=require('node:fs');
const src=fs.readFileSync('parts/qinglong_chart_notify.js','utf8');
const ok={ok:true};
function offline(replies, options={}) {
  const logs=[], waits=[], uploads=[], renders=[];
  const proxy=options.proxy ? {TG_PROXY_HOST:'offline.invalid',TG_PROXY_PORT:'9999'} : {};
  const env={TG_BOT_TOKEN:'offline-private',TG_USER_ID:'offline-chat',...proxy};
  if(options.missing)delete env.TG_USER_ID;
  const sandbox={Buffer,process:{env},console:{log:(...args)=>logs.push(args.join(' '))},
    setTimeout(fn,ms){waits.push(ms);fn()},require(name){
      if(name==='crypto'||name==='path')return require(name);
      if(name==='child_process')return {spawnSync(cmd,args,{input}){
        const page=JSON.parse(input).page; renders.push(page);
        if(options.renderFail)return {status:1,stderr:Buffer.from('offline-private')};
        return {status:0,stdout:Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),Buffer.from([page])])};
      }};
      if(name!=='undici')throw Error('unexpected dependency');
      return {ProxyAgent:class { async close(){throw Error('offline-private')} },async request(url,{body}){
        uploads.push(body.includes(' (2/2)')?2:1);
        const next=replies.shift();
        if(next instanceof Error)throw next;
        const [statusCode,data]=next;
        return {statusCode,body:{text:async()=>typeof data==='string'?data:JSON.stringify(data)}};
      }};
    }};
  vm.runInNewContext(src,sandbox);
  const run=async(n=1)=>{
    const sent=await sandbox.zeekrQLPhotoNotify('offline-private','测试',Array(n).fill({name:'offline-private'}));
    assert.doesNotMatch(logs.join('\n'),/offline-private|offline-chat|offline\.invalid|\/sendPhoto/);
    return sent;
  };
  return {run,logs,waits,uploads,renders};
}
test('page two retries only that PNG; timeout and API limit are distinct',async()=>{
  const timeout=Object.assign(Error('offline-private'),{code:'UND_ERR_HEADERS_TIMEOUT'});
  const t=offline([[200,ok],timeout,[429,{ok:false,error_code:429,description:'offline-private',parameters:{retry_after:7}}],[200,ok]]);
  assert.equal(await t.run(16),true);
  assert.deepEqual(t.uploads,[1,2,2,2]);assert.deepEqual(t.renders,[1,2]);assert.deepEqual(t.waits,[2000,7000]);
  const log=t.logs.join('\n');assert.match(log,/2\/2.*1\/3.*网络超时.*UND_ERR_HEADERS_TIMEOUT/);
  assert.match(log,/2\/2.*2\/3.*429/);assert.doesNotMatch(log,/回退/);
});
test('render failure logged before any upload',async()=>{
  const t=offline([],{renderFail:true});assert.equal(await t.run(),false);
  assert.equal(t.uploads.length,0);assert.match(t.logs.join('\n'),/1\/1.*绘图失败.*exit=1/);
});
test('permanent rejection or missing configuration does not hammer Telegram',async()=>{
  const t=offline([[403,{ok:false,error_code:403,description:'offline-private'}]]);
  assert.equal(await t.run(),false);assert.deepEqual(t.uploads,[1]);assert.match(t.logs.join('\n'),/Telegram 拒绝.*403/);
  const m=offline([],{missing:true});assert.equal(await m.run(),false);assert.deepEqual(m.waits,[]);assert.match(m.logs.join('\n'),/配置缺失/);
});
test('unavailable gateway, malformed reply and connection reset exhaust page two only',async()=>{
  const t=offline([[200,ok],[502,'offline-private'],[200,'offline-private'],Object.assign(Error('offline-private'),{code:'ECONNRESET'})]);
  assert.equal(await t.run(17),false);assert.deepEqual(t.uploads,[1,2,2,2]);
  const log=t.logs.join('\n');assert.match(log,/502/);assert.match(log,/响应异常/);assert.match(log,/2\/2.*3\/3.*ECONNRESET/);
  assert.equal(t.logs.filter(x=>x.includes('回退文字')).length,1);
});
test('proxy cleanup failure does not resend a confirmed photo',async()=>{
  const t=offline([[200,ok]],{proxy:true});assert.equal(await t.run(),true);assert.deepEqual(t.uploads,[1]);
});
