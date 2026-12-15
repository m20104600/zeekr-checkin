'use strict';
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const source=fs.readFileSync('dist/zeekr.qinglong.js','utf8');
async function run(style, imageOk, notifyFlag) {
  const seen={photos:0,notify:[],exited:null,logs:[]};
  const env={ZEEKR_TOKEN:'fake-value',...(style?{ZEEKR_NOTIFY_STYLE:style}:{}),...(notifyFlag?{ZEEKR_NOTIFY:notifyFlag}:{}),TG_BOT_TOKEN:'tgtest'};
  const proc={env,exit:c=>{seen.exited=c}};
  const script=source.replace('/* 运行时注入点，用于本地离线测试 */','');
  const x={require:(p)=>{if(p==='crypto')return require('crypto');throw Error('offline '+p)},process:proc,Buffer,URL,console:{log:x=>seen.logs.push(x)},setTimeout,clearTimeout,Date,Math,JSON,Number,Object,Array,String};
  vm.createContext(x);
  const start=script.lastIndexOf('\n(async function () {'); assert(start>0);
  vm.runInContext(script.slice(0,start),x);
  x.zeekrQLTokens=()=>[{raw:'fake-value'}];x.zeekrQLIdentity=()=>({accountId:'123456789',nickname:'测试'});
  x.zeekrMain=async()=>({ok:true,lines:[],result:{debrisCount:1,walkVal:0,integralVal:0,lotteryCount:0,failed:[]}});
  x.zeekrQLReport=async()=>{};x.zeekrQLMonthlyText=()=>'';x.zeekrQLMonthlySummary=()=>({seven:0,invalid:0});
  x.setTimeout=fn=>fn();
  x.zeekrQLRenderChart=()=>Buffer.from('offline');
  x.zeekrQLSendPhoto=async()=>{seen.photos++;if(!imageOk)throw Error('offline');return true};
  x.zeekrQLNotify=async(title,body,skip)=>{seen.notify.push({skip,body});return true};
  await vm.runInContext(script.slice(start),x);return seen;
}
(async()=>{
 let s=await run(null,true);assert.equal(s.photos,1);assert.equal(s.notify.length,1);assert.equal(s.notify[0].skip,true);
 s=await run('text',true);assert.equal(s.photos,0);assert.equal(s.notify[0].skip,false);assert(s.notify[0].body.includes('碎片 1'));
 assert(s.notify[0].body.includes('123456789 测试'));
 s=await run(null,false);assert.equal(s.photos,3);assert.equal(s.notify.length,1);assert.equal(s.notify[0].skip,false);
 assert(s.notify[0].body.includes('123456789 测试'));
 s=await run(null,true,'0');assert.equal(s.photos,0);assert.equal(s.notify.length,0);
 console.log('PASS: default image, text switch, failure fallback, notify off');
})().catch(e=>{console.error(e);process.exitCode=1});
