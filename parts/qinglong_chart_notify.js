/* Qinglong-only chart/photo delivery. Injected at build time. */
var ZEEKR_QL_CHART_SOURCE = /*__QL_CHART__*/null;
function zeekrQLChartRows(index, nickname, r, monthly) {
  var detail = r && r.result;
  var unconfirmed = !!(detail && Array.isArray(detail.failed) && detail.failed.some(function (x) { return x && x.unconfirmed; }));
  var compact = zeekrQLCompact(r);
  var alerts = compact.split('\n').filter(function (s) { return /^[⚠❌⛔]/u.test(s) || /^📋 待完成/.test(s); }).map(function (s) {
    return s.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 120);
  });
  function value(k) { return detail && Number.isFinite(detail[k]) && detail[k] >= 0 ? detail[k] : null; }
  var fields = ['sign','milestone','birthday','seven','unknownIntegral'];
  var validMonthly = monthly && !monthly.invalid && fields.every(function (k) { return Number.isSafeInteger(monthly[k]) && monthly[k] >= 0; });
  var extreme = validMonthly ? fields.reduce(function (sum, k) { return sum + monthly[k]; }, 0) : null;
  return {index:index, name:nickname || ('账号 '+index), frag:unconfirmed ? null : value('debrisCount'),
    energy:value('walkVal'), extreme:extreme, extreme_unknown:!!(validMonthly && monthly.unknownSeven),
    week:monthly && !monthly.invalid ? monthly.seven : null,
    week_unknown:!!(monthly && monthly.unknownSeven), alerts:alerts};
}
function zeekrQLRenderChart(spec) {
  var cp = require('child_process'), path = require('path');
  var home = process.env.ZEEKR_CHART_HOME || '/ql/data/scripts/.zeekr-chart-runtime';
  var env = Object.assign({},process.env,{
    PYTHONPATH: path.join(home,'python') + (process.env.PYTHONPATH ? path.delimiter + process.env.PYTHONPATH : ''),
    ZEEKR_CHART_FONT: process.env.ZEEKR_CHART_FONT || path.join(home,'font.ttf')
  });
  var result = cp.spawnSync(process.env.ZEEKR_CHART_PYTHON || 'python3',['-c',ZEEKR_QL_CHART_SOURCE],{
    input:JSON.stringify(spec),env:env,timeout:30000,maxBuffer:15*1024*1024,encoding:null
  });
  if (result.error || result.status !== 0 || !result.stdout || result.stdout.length < 8 || result.stdout.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') throw new Error('chart renderer unavailable');
  return result.stdout;
}
async function zeekrQLSendPhoto(png, caption) {
  var tk = process.env.ZEEKR_TG_BOT_TOKEN || process.env.TG_BOT_TOKEN || '';
  var cid = process.env.ZEEKR_TG_CHAT_ID || process.env.TG_CHAT_ID || process.env.TG_USER_ID || '';
  if (!tk || !cid) throw new Error('telegram credentials not configured');
  var undici = require('undici'), boundary = 'zeekr' + require('crypto').randomBytes(12).toString('hex');
  function field(name, value) { return Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="'+name+'"\r\n\r\n'+value+'\r\n'); }
  var payload=Buffer.concat([field('chat_id',String(cid)),field('caption',String(caption).slice(0,900)),
    Buffer.from('--'+boundary+'\r\nContent-Disposition: form-data; name="photo"; filename="zeekr.png"\r\nContent-Type: image/png\r\n\r\n'),png,Buffer.from('\r\n--'+boundary+'--\r\n')]);
  var opts={method:'POST',headers:{'content-type':'multipart/form-data; boundary='+boundary},body:payload,headersTimeout:20000,bodyTimeout:20000};
  var agent = null;
  if (process.env.TG_PROXY_HOST && process.env.TG_PROXY_PORT) {
    var host=process.env.TG_PROXY_HOST;
    if (process.env.TG_PROXY_AUTH && host.indexOf('@')<0) host=process.env.TG_PROXY_AUTH+'@'+host;
    agent=new undici.ProxyAgent({uri:'http://'+host+':'+process.env.TG_PROXY_PORT});opts.dispatcher=agent;
  }
  try {
    var api=(process.env.TG_API_HOST || 'https://api.telegram.org').replace(/\/+$/,'');
    var response=await undici.request(api+'/bot'+tk+'/sendPhoto',opts);
    var body=await response.body.text(), parsed=JSON.parse(body);
    if (response.statusCode<200 || response.statusCode>=300 || parsed.ok!==true) throw new Error('telegram rejected');
    return true;
  } finally { if (agent) await agent.close(); }
}
async function zeekrQLPhotoNotify(title, tag, rows) {
  if (!rows.length) return false;
  try {
    var pages=Math.ceil(rows.length/14), now=new Date(Date.now()+8*3600*1000).toISOString().slice(0,16).replace('T',' ')+' UTC+8';
    for (var i=0;i<pages;i++) {
      var png=zeekrQLRenderChart({tag:tag || '签到',time:now,accounts:rows.slice(i*14,(i+1)*14),total:rows.length,page:i+1,pages:pages});
      await zeekrQLSendPhoto(png,title+(pages>1?' ('+(i+1)+'/'+pages+')':''));
    }
    console.log('[极氪签到] 🔔 Telegram 图片通知已发送');
    return true;
  } catch (e) {
    console.log('[极氪签到] ⚠️ 图片生成或发送失败，回退文字通知');
    return false;
  }
}
