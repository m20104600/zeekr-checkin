/* Qinglong-only chart/photo delivery. Injected at build time. */
var ZEEKR_QL_CHART_SOURCE = /*__QL_CHART__*/null;
function zeekrQLChartRows(index, nickname, r, monthly, official) {
  var detail = r && r.result;
  var compact = zeekrQLCompact(r);
  var alerts = compact.split('\n').filter(function (s) { return /^[⚠❌⛔]/u.test(s) || /^📋 待完成/.test(s); }).map(function (s) {
    return s.replace(/^[^\p{L}\p{N}]+/u, '').slice(0, 120);
  });
  function value(k) { return detail && Number.isFinite(detail[k]) && detail[k] >= 0 ? detail[k] : null; }
  var validMonthly = monthly && !monthly.invalid && Number.isSafeInteger(monthly.debris) && monthly.debris >= 0;
  var e = official && official.extreme, p = official && official.points;
  return {index:index, name:nickname || ('账号 '+index), frag:validMonthly ? monthly.debris : null,
    energy:value('walkVal'), extreme:e ? e.total : null, week:e ? e.seven : null,
    points:p ? p.total : null, alerts:alerts};
}
// Only locally constructed diagnostics may be logged. Library errors, stderr
// and Bot API descriptions can contain a URL with credentials or user data.
class ZeekrPhotoError extends Error {
  constructor(reason, retryable, waitSeconds) {
    super(reason);
    this.retryable=retryable;
    this.waitSeconds=waitSeconds || 0;
  }
}
function zeekrQLPhotoFailure(err, rendering) {
  if (err instanceof ZeekrPhotoError) return err;
  var code=err && (err.code || (err.cause && err.cause.code));
  var known=['ETIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT',
    'ECONNRESET','ECONNREFUSED','ENOTFOUND','EAI_AGAIN','EPIPE','ENETUNREACH','UND_ERR_SOCKET',
    'ENOENT','EACCES','ENOBUFS','ENOMEM','EAGAIN','MODULE_NOT_FOUND','ERR_INVALID_URL'];
  if (!known.includes(code)) code='UNKNOWN';
  var timeout=code==='ETIMEDOUT' || code.endsWith('_TIMEOUT');
  var reason=rendering ? (timeout?'绘图超时':'绘图失败') : (timeout?'网络超时':'上传失败');
  return new ZeekrPhotoError(reason+' '+code,!['ENOENT','EACCES','ENOBUFS','MODULE_NOT_FOUND','ERR_INVALID_URL'].includes(code));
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
  if (result.error) throw result.error;
  if (result.status!==0) throw new ZeekrPhotoError('绘图失败 '+(Number.isInteger(result.status)?'exit='+result.status:'进程中断'),true);
  if (!result.stdout || result.stdout.subarray(0,8).toString('hex') !== '89504e470d0a1a0a') throw new ZeekrPhotoError('绘图失败 PNG 无效',true);
  return result.stdout;
}
async function zeekrQLSendPhoto(png, caption) {
  var tk = process.env.ZEEKR_TG_BOT_TOKEN || process.env.TG_BOT_TOKEN || '';
  var cid = process.env.ZEEKR_TG_CHAT_ID || process.env.TG_CHAT_ID || process.env.TG_USER_ID || '';
  if (!tk || !cid) throw new ZeekrPhotoError('Telegram 配置缺失',false);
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
    var body=await response.body.text(), parsed=null, status=response.statusCode;
    try { parsed=JSON.parse(body); } catch (_) { /* A gateway can return HTML. */ }
    if (status>=200 && status<300 && parsed && parsed.ok===true) return true;
    var tg=parsed && parsed.error_code;
    var code=Number.isInteger(tg) && tg>=400 && tg<=599 ? tg : status;
    var wait=parsed && parsed.parameters && parsed.parameters.retry_after;
    if (code!==429 || !Number.isSafeInteger(wait) || wait<1) wait=0;
    var reason=code===429?'Telegram 限流':code>=500?'服务端错误':code>=400 || (parsed && parsed.ok===false)?'Telegram 拒绝':'响应异常';
    var retryable=code<400 || code===408 || code===429 || code>=500;
    throw new ZeekrPhotoError(reason+' HTTP '+status+(code!==status?' TG '+code:''),retryable && wait<=30,wait);
  } finally {
    // Closing a proxy must not turn a confirmed upload into a duplicate.
    if (agent) { try { await agent.close(); } catch (_) { console.log('[极氪签到] ⚠️ 图片代理关闭失败'); } }
  }
}
async function zeekrQLPhotoNotify(title, tag, rows) {
  if (!rows.length) return false;
  try {
    var pages=rows.length<=15 ? 1 : 2;
    var size=Math.ceil(rows.length/pages);
    var now=new Date(Date.now()+8*3600*1000).toISOString().slice(0,16).replace('T',' ')+' UTC+8';
    for (var i=0;i<pages;i++) {
      var spec={tag:tag || '签到',time:now,accounts:rows.slice(i*size,(i+1)*size),total:rows.length,page:i+1,pages:pages};
      var caption=title+(pages>1?' ('+(i+1)+'/'+pages+')':'');
      // Keep the rendered bytes across upload attempts, but never across pages.
      var png=null;
      for (var attempt=1;attempt<=3;attempt++) {
        try {
          if (!png) png=zeekrQLRenderChart(spec);
          if (await zeekrQLSendPhoto(png,caption)!==true) throw new ZeekrPhotoError('发送未确认',true);
          console.log('[极氪签到] 图片 '+spec.page+'/'+pages+' 第 '+attempt+'/3 次发送成功');
          break;
        } catch (err) {
          var failure=zeekrQLPhotoFailure(err,!png);
          var delay=Math.max(attempt*2,failure.waitSeconds);
          var retry=attempt<3 && failure.retryable;
          console.log('[极氪签到] ⚠️ 图片 '+spec.page+'/'+pages+' 第 '+attempt+'/3 次：'+failure.message+
            (failure.waitSeconds?' retry_after='+failure.waitSeconds+'s':'')+(retry?'，'+delay+' 秒后重试':'，停止重试'));
          if (!retry) throw failure;
          await new Promise(function(resolve){setTimeout(resolve,delay*1000);});
        }
      }
    }
    console.log('[极氪签到] 🔔 Telegram 图片通知已发送');
    return true;
  } catch (e) {
    console.log('[极氪签到] ⚠️ 图片生成或发送失败，回退文字通知');
    return false;
  }
}
