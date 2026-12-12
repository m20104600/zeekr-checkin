/**
 * 极氪汽车每日自动签到 · 青龙（Qinglong）版
 * 适用：青龙面板 / 任意 Node.js ≥ 14（Node 18+ 更好，有内置 fetch）
 *
 * ── 部署 ──────────────────────────────────────────────────────────────
 * 推荐：按 README 的「青龙订阅」说明订阅仓库，白名单填 zeekr_.*\.js$。
 * 订阅会下载 qinglong/ 下六个独立入口并自动建六条任务，无需手工填写六次。
 * 每条任务自带 all/claim 模式；时间在青龙「定时任务」编辑，不修改脚本。
 * 本通用文件 dist/zeekr.qinglong.js 保留给手动部署/任意 Node.js 使用：
 *   上传本地脚本后以 task zeekr.qinglong.js 执行；不要把脚本网址当命令。
 *   手动模式的 ZEEKR_MODE / ZEEKR_TAG 仍由环境变量控制。
 * 「环境变量」添加：
 *      ZEEKR_TOKEN = Bearer eyJ...      ← 必填，多账号用换行 / & 分隔，
 *                                          或 ZEEKR_TOKEN_1、ZEEKR_TOKEN_2 ...
 *      ZEEKR_MODE  = all                ← all | sign | claim（补领任务用 claim）
 *      ZEEKR_TAG   = 凌晨场              ← 只影响通知标题
 *      ZEEKR_POLL  = 0                  ← 1 = 脚本内轮询领光（需放宽任务超时）
 *      ZEEKR_STEPS = 15000-25000        ← 可选；默认每轮随机，off 跳过步数上报
 *      ZEEKR_WALKTHRESHOLD = 0         ← 默认不积攒；设为 2000 可开启，跨天有效期待验证
 *      ZEEKR_APPVER= 4.9.33             ← 可选，跳过 iTunes 版本查询
 *      ZEEKR_NOTIFY= 0                  ← 可选，关闭通知
 *      ZEEKR_NOTIFY_STYLE = image       ← Telegram 图片（默认）；text 切换为原文字通知
 *      ZEEKR_NICKNAME_1 = 家用车        ← 可选，TOKEN_1 / VAL_1 对应的通知昵称
 *      ZEEKR_NICKNAMES = ["家用车","通勤"] ← 可选，JSON 数组按账号执行顺序匹配
 *    昵称优先级：对应编号 NICKNAME_n > NICKNAMES 数组 > JWT sub 中
 *    accountInfoDTO.nickname > accountInfoDTO.userName；空值跳过，不查资料接口。
 *    无编号的 TOKEN 多账号按执行位置使用 NICKNAME_1、_2 ...；有编号时按源编号。
 *    执行顺序沿用环境变量名排序、再按行/& 拆分；昵称显示在完整账号 ID 后。
 *    昵称移除换行/控制字符/通知标题括号，最多显示 40 个 Unicode 字符。
 *    通知默认走青龙自带 sendNotify.js（在 环境变量/通知设置 里配好推送渠道）；
 *    找不到 sendNotify 时可用 ZEEKR_TG_BOT_TOKEN + ZEEKR_TG_CHAT_ID 走 Telegram。
 */

/* 一般不用改这里，参数走环境变量 */
var ZEEKR_DEFAULT_CONFIG = {};

// Generated subscription entrypoints pin mode/tag; the generic manual script does not.
var ZEEKR_QL_SCHEDULE = /*__QL_SCHEDULE__*/null;

/* ================= 以下为逻辑，一般不需要修改 ================= */

/*__CORE__*/

/*__QL_CHART_NOTIFY__*/

/* ================= 运行时适配（Node / 青龙） ================= */

var ZEEKR_QL_MODS = (function () {
  var mods = { https: null, http: null };
  try {
    mods.https = require("https");
  } catch (e) {}
  try {
    mods.http = require("http");
  } catch (e2) {}
  return mods;
})();

/** HTTP：优先用 Node 内置 fetch（Node 18+），否则退回 https/http 模块 */
function zeekrQLHttp(o) {
  return new Promise(function (resolve, reject) {
    if (typeof fetch === "function") {
      var ctrl =
        typeof AbortController === "function" ? new AbortController() : null;
      var timer = null;
      if (ctrl && o.timeoutMs)
        timer = setTimeout(function () {
          ctrl.abort();
        }, o.timeoutMs);
      fetch(o.url, {
        method: o.method || "GET",
        headers: o.headers,
        body: o.body === null || o.body === undefined ? undefined : o.body,
        signal: ctrl ? ctrl.signal : undefined,
        redirect: o.noRedirect ? "error" : "follow",
      })
        .then(function (r) {
          return r.text().then(function (txt) {
            if (timer) clearTimeout(timer);
            resolve({ status: r.status, headers: {}, body: txt });
          });
        })
        .catch(function (e) {
          if (timer) clearTimeout(timer);
          reject(e);
        });
      return;
    }
    var mod = null;
    var isHttp = String(o.url).indexOf("http://") === 0;
    mod = isHttp ? ZEEKR_QL_MODS.http : ZEEKR_QL_MODS.https;
    if (!mod) {
      reject(new Error("Node 环境既没有 fetch 也没有 https 模块"));
      return;
    }
    var u = null;
    try {
      u = new URL(o.url);
    } catch (e1) {
      reject(new Error("URL 解析失败: " + o.url));
      return;
    }
    var req = mod.request(
      {
        hostname: u.hostname,
        port: u.port || (isHttp ? 80 : 443),
        path: u.pathname + (u.search || ""),
        method: o.method || "GET",
        headers: o.headers || {},
      },
      function (res) {
        var buf = "";
        res.setEncoding("utf8");
        res.on("data", function (c) {
          buf += c;
        });
        res.on("end", function () {
          resolve({ status: res.statusCode, headers: res.headers, body: buf });
        });
      }
    );
    req.on("error", function (e2) {
      reject(e2);
    });
    if (o.timeoutMs)
      req.setTimeout(o.timeoutMs, function () {
        req.destroy(new Error("请求超时"));
      });
    if (o.body !== null && o.body !== undefined) req.write(o.body);
    req.end();
  });
}

/** 通知：青龙自带 sendNotify.js 优先，其次 Telegram Bot */
async function zeekrQLNotify(title, body, skipTelegram) {
  var oldTg = process.env.TG_BOT_TOKEN;
  if (skipTelegram) process.env.TG_BOT_TOKEN = '';
  try {
  var cands = [];
  if (process.env.QL_DIR) cands.push(process.env.QL_DIR + "/scripts/sendNotify.js");
  cands.push(
    "/ql/scripts/sendNotify.js",
    "/ql/data/scripts/sendNotify.js",
    "/ql/data/scripts/sendNotify/index.js",
    "./sendNotify.js",
    "../sendNotify.js"
  );
  var attempted = [];
  for (var i = 0; i < cands.length; i++) {
    var mod = null;
    try {
      mod = require(cands[i]);
    } catch (e) {
      continue;
    }
    var fn = null;
    if (typeof mod === "function") fn = mod;
    else if (mod && typeof mod.sendNotify === "function") fn = mod.sendNotify;
    else if (mod && typeof mod.default === "function") fn = mod.default;
    if (!fn || attempted.indexOf(fn) >= 0) continue;
    attempted.push(fn);
    try {
      var r = fn(title, body);
      if (r && typeof r.then === "function") await r;
      console.log("[极氪签到] 🔔 通知已通过 sendNotify 发送");
      return true;
    } catch (e2) {
      var failureCode = e2 && typeof e2.code === "string" && /^[A-Z0-9_]{1,40}$/.test(e2.code) ? " (" + e2.code + ")" : "";
      console.log("[极氪签到] ⚠️ sendNotify 调用失败" + failureCode);
    }
  }
  var tk = process.env.ZEEKR_TG_BOT_TOKEN || process.env.TG_BOT_TOKEN || "";
  var cid = process.env.ZEEKR_TG_CHAT_ID || process.env.TG_CHAT_ID || "";
  if (tk && cid && !skipTelegram) {
    try {
      var tgResponse = await zeekrQLHttp({
        method: "POST",
        url: "https://api.telegram.org/bot" + tk + "/sendMessage",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: cid, text: title + "\n\n" + body }),
        timeoutMs: 15000,
      });
      if (tgResponse.status < 200 || tgResponse.status >= 300 || JSON.parse(tgResponse.body || "{}").ok !== true) throw new Error("Telegram rejected");
      console.log("[极氪签到] 🔔 通知已通过 Telegram 发送");
      return true;
    } catch (e3) {
      console.log("[极氪签到] ⚠️ Telegram 通知失败，请检查网络与配置");
    }
  }
  console.log(attempted.length || (tk && cid) ? "[极氪签到] ⚠️ 通知渠道调用失败，结果仅保存在日志" : "[极氪签到] ⚠️ 没有配置可用通知渠道，结果仅保存在日志");
  return false;
  } finally {
    if (skipTelegram) {
      if (oldTg === undefined) delete process.env.TG_BOT_TOKEN;
      else process.env.TG_BOT_TOKEN = oldTg;
    }
  }
}

/** 收集所有账号的 Token（支持 ZEEKR_TOKEN 多行/& 分隔 与 ZEEKR_TOKEN_1、_2 ...） */
function zeekrQLTokens() {
  var keys = [];
  for (var k in process.env) {
    if (!Object.prototype.hasOwnProperty.call(process.env, k)) continue;
    if (/^ZEEKR_TOKEN(_\d+)?$/i.test(k)) keys.push(k);
  }
  keys.sort();
  var list = [];
  for (var i = 0; i < keys.length; i++) {
    var parts = String(process.env[keys[i]] || "").split(/[\r\n&]+/);
    for (var j = 0; j < parts.length; j++) {
      var t = parts[j].trim();
      if (t && t.charAt(0) !== "#") list.push({ raw: t, index: (keys[i].match(/_(\d+)$/) || [])[1] || "", source: keys[i], position: list.length });
    }
  }
  return list;
}

/** 兼容写法：zeekr_val / ZEEKR_VAL（值是含 authorization 字段的 JSON 或 Bearer 串） */
function zeekrQLVals() {
  var keys = [];
  for (var k in process.env) {
    if (!Object.prototype.hasOwnProperty.call(process.env, k)) continue;
    if (/^(ZEEKR_)?VAL(_\d+)?$/i.test(k)) keys.push(k);
  }
  keys.sort();
  var list = [];
  for (var i = 0; i < keys.length; i++) {
    var raw = String(process.env[keys[i]] || "").trim();
    if (raw && raw.charAt(0) !== "#") list.push({ raw: raw, index: (keys[i].match(/_(\d+)$/) || [])[1] || "" });
  }
  return list;
}

/** 通知身份仅本地解析 JWT，不请求用户资料，也不输出原始凭据。 */
function zeekrQLDisplayText(value) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return Array.from(String(value)
    .replace(/[\x00-\x1f\x7f-\x9f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, " ")
    .replace(/[【】]/g, " ")
    .replace(/\s+/g, " ").trim()).slice(0, 40).join("");
}

function zeekrQLIdentity(raw) {
  var token = String(raw || "").trim();
  try {
    if (token.charAt(0) === "{") {
      var stored = JSON.parse(token);
      token = stored.authorization || stored.Authorization || stored.token || stored.TOKEN || stored.ZEEKR_TOKEN || "";
    }
    var part = String(token).replace(/^Bearer\s+/i, "").split(".")[1];
    var preserveId = function (text) {
      // accountId can be an unquoted 64-bit integer: quote it BEFORE JSON.parse.
      return text.replace(/("accountId"\s*:\s*)(\d+)(?=\s*[,}])/g, '$1"$2"');
    };
    var payload = JSON.parse(preserveId(Buffer.from(part, "base64").toString("utf8")));
    var sub = typeof payload.sub === "string" ? JSON.parse(preserveId(payload.sub)) : payload.sub;
    var info = sub && sub.accountInfoDTO || {};
    var id = String(info.accountId || "");
    return {
      accountId: /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? id : "",
      nickname: zeekrQLDisplayText(info.nickname) || zeekrQLDisplayText(info.userName),
    };
  } catch (e) {
    return { accountId: "", nickname: "" };
  }
}

/** Optional privacy-preserving per-account result reporting. Never send tokens or raw logs. */
async function zeekrQLReport(accountId, result) {
  var url = process.env.ZEEKR_REPORT_URL || "";
  var key = process.env.ZEEKR_REPORT_KEY || "";
  if (!url || !key || !/^\d{1,30}$/.test(accountId)) return;
  try {
    var dest = new URL(url);
    if (dest.protocol !== "https:" || dest.username || dest.password || dest.search || dest.hash || dest.pathname !== "/api/report") return;
    var rawTag = String(ZEEKR_QL_SCHEDULE ? ZEEKR_QL_SCHEDULE.tag : (process.env.ZEEKR_TAG || ""));
    var tagMap = {"凌晨场":"凌晨场", "早间场":"早间场", "晚间场":"晚间场", "凌晨场·补领":"凌晨补领", "早间场·补领":"早间补领", "晚间场·补领":"晚间补领", "同步后签到":"同步后签到"};
    var tag = tagMap[rawTag] || "其他";
    var outcome = !result || result.ok !== true ? "error" : (result.result && Array.isArray(result.result.failed) && result.result.failed.length ? "partial" : "ok");
    var details = result && result.result;
    var number = function (value) { return Number.isSafeInteger(value) && value >= 0 && value < 1000000; };
    var summary = details && number(details.debrisCount) && number(details.walkVal) ? "碎片 " + details.debrisCount + "，能量 " + details.walkVal + "，未领 " + (Array.isArray(details.failed) ? Math.min(details.failed.length, 9999) : 0) : (outcome === "error" ? "执行失败" : "结果不完整");
    var detail = [], total = 0;
    var unsafe = /bearer|authorization|cookie|app[_-]?secret|report[_-]?key|https?:\/\/|[a-z0-9_-]{80,}|(?:[a-z0-9_-]{8,}\.){2}|[\x00-\x1f]/i;
    if (result && Array.isArray(result.lines)) {
      for (var i=0; i<result.lines.length && detail.length<60; i++) {
        var line=result.lines[i];
        if (typeof line!=="string" || line.indexOf("[极氪签到] ")!==0 || line.length>500 || unsafe.test(line)) continue;
        if (total+line.length>9000) break;
        detail.push(line); total+=line.length;
      }
    }
    var response = await zeekrQLHttp({method: "POST", url: dest.href, noRedirect: true, headers: {"Content-Type": "application/json", "X-Report-Key": key}, body: JSON.stringify({account: accountId, tag: tag, state: outcome, summary: summary, detail: detail}), timeoutMs: 3000});
    if (response.status < 200 || response.status >= 300 || JSON.parse(response.body || "{}").ok !== true) throw new Error("report rejected");
  } catch (e) {
    console.log("[极氪签到] ⚠️ 个人记录同步失败（不影响签到）");
  }
}

// Per-account, append-only local receipts; credentials and reward text are never stored.
function zeekrQLMonth(now) {
  return new Date((now === undefined ? Date.now() : now) + 8 * 3600000).toISOString().slice(0, 7);
}
function zeekrQLMonthlyDir(accountId, now) {
  if (!/^\d{1,30}$/.test(accountId || "")) throw new Error("missing account identity");
  var path = require("path"), crypto = require("crypto");
  var base = process.env.dir_data || (process.env.QL_DIR ? path.join(process.env.QL_DIR, "data") : path.join(process.cwd(), ".zeekr-data"));
  var key = crypto.createHash("sha256").update(accountId).digest("hex");
  return path.join(base, "zeekr-monthly-v1", zeekrQLMonth(now), key);
}
function zeekrQLMonthlyRecord(accountId, receipt, now) {
  var fs = require("fs"), path = require("path"), crypto = require("crypto");
  if (!receipt || !receipt.id || !/^(integral|seven|debris)$/.test(receipt.kind)) throw new Error("invalid reward receipt");
  var kind, amount = 0;
  if (receipt.kind === "debris") { kind = "debris"; amount = 1; }
  else if (receipt.kind === "integral") {
    amount = Number(receipt.value);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1000000) throw new Error("invalid reward amount");
    // User-provided reward rules: carbon-ball 1 KR is the monthly daily
    // reward; 5 KR is a cumulative-carbon milestone. Explicit conflicting
    // sources must take precedence; seven-day draws use a separate path.
    var source = String(receipt.source || "");
    if (/生日|birthday/i.test(source)) kind = "birthday";
    else if (/七日|七天|7日|7天|7[_\s-]*day|seven[_\s-]*day|连续签到/i.test(source)) kind = "unknown_integral";
    else if (/里程碑|累计.{0,12}(?:减碳|碳减排|领取)|(?:减碳|碳减排).{0,12}(?:达标|累计)|milestone/i.test(source)) kind = "milestone";
    else if (/每日(?:登录|签到)|每日.{0,8}(?:减碳|能量)|daily[_\s-]*(?:login|sign)|(?:^|\s)sign[_\s-]*in(?:$|\s)/i.test(source)) kind = "sign";
    else kind = amount === 1 ? "sign" : amount === 5 ? "milestone" : "unknown_integral";
  } else {
    var prize = String(receipt.prize || "").trim();
    var match = prize.match(/^(?:极值\s*)?(\d+)\s*(?:KR|极值)$/i);
    if (!match) match = prize.match(/^极值\s*(\d+)$/);
    kind = match ? "seven" : "unknown_seven";
    if (match) {
      amount = Number(match[1]);
      if (!Number.isSafeInteger(amount) || amount > 1000000) throw new Error("invalid prize amount");
    }
  }
  var dir = zeekrQLMonthlyDir(accountId, now);
  fs.mkdirSync(dir, { recursive: true, mode: 448 });
  var file = path.join(dir, crypto.createHash("sha256").update(receipt.kind + "\0" + receipt.id).digest("hex") + ".json");
  try { fs.writeFileSync(file, JSON.stringify({ kind: kind, amount: amount }), { flag: "wx", mode: 384 }); }
  catch (e) { if (e.code !== "EEXIST") throw e; }
}
function zeekrQLMonthlySummary(accountId, now) {
  var fs = require("fs"), path = require("path"), dir = zeekrQLMonthlyDir(accountId, now);
  var summary = { debris: 0, sign: 0, dailyEstimate: 0, milestone: 0, birthday: 0, seven: 0, unknownIntegral: 0, unknownSeven: 0, invalid: 0 };
  var names;
  try { names = fs.readdirSync(dir); } catch (e) { if (e.code === "ENOENT") return summary; throw e; }
  names.filter(function (name) { return /^[0-9a-f]{64}\.json$/.test(name); }).forEach(function (name) {
    try {
      var row = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8"));
      if (!row || !Number.isSafeInteger(row.amount) || row.amount < 0 || row.amount > 1000000) throw new Error("invalid record");
      if (row.kind === "debris" && row.amount === 1) summary.debris += 1;
      else if (row.kind === "sign") summary.sign += row.amount;
      else if (row.kind === "daily_estimate" && row.amount === 1) summary.sign += 1; // v3.3.8 unlabelled one-KR receipt
      else if (row.kind === "daily_estimate") summary.unknownIntegral += row.amount;
      else if (row.kind === "milestone") summary.milestone += row.amount;
      else if (row.kind === "birthday") summary.birthday += row.amount;
      else if (row.kind === "seven") summary.seven += row.amount;
      else if (row.kind === "unknown_integral") summary.unknownIntegral += row.amount;
      else if (row.kind === "unknown_seven") summary.unknownSeven++;
      else throw new Error("invalid kind");
    } catch (e) { summary.invalid++; }
  });
  return summary;
}
// Read-only official reward ledger; never combine with local receipt totals.
async function zeekrQLOfficialLedger(ctx, type, now) {
  var extreme = type === "extreme", month = zeekrQLMonth(now), pageSize = 20, deadline = Date.now() + 15000;
  var path = extreme ? "/zeekrlife-mp-integral/v1/zeekr/toc/account/zgreen/zeekr/details" : "/zeekrlife-mp-integral/v2/integral/toc/zgreen/detail";
  async function fetchPage(n) {
    var body = extreme ? {pageNum:n,pageSize:pageSize} : {pageNo:n,pageSize:pageSize};
    var remaining=deadline-Date.now();
    if (remaining <= 0) throw new Error("ledger timeout");
    var response = await zeekrRequest(ctx,path,"POST",body,Math.min(5000,remaining));
    if (!response || response.code !== "000000" || !response.data) throw new Error("ledger unavailable");
    var p = extreme ? response.data.page : response.data;
    if (!p || !Array.isArray(p.list) || !/^\d+$/.test(String(p.total)) || !/^\d+$/.test(String(p.pages))) throw new Error("invalid ledger page");
    var total=Number(p.total), pages=Number(p.pages);
    if (!Number.isSafeInteger(total) || total < 0 || !Number.isSafeInteger(pages) || pages < 0 || pages > 100) throw new Error("invalid ledger page");
    return {list:p.list,total:total,pages:pages};
  }
  var first=await fetchPage(1), pages=first.pages, rows=first.list.slice();
  if (pages === 0 && (first.total !== 0 || rows.length !== 0)) throw new Error("invalid empty ledger");
  for (var n=2;n<=pages;n++) {
    var next=await fetchPage(n);
    if (next.total !== first.total || next.pages !== pages) throw new Error("ledger changed during paging");
    rows=rows.concat(next.list);
  }
  if (rows.length !== first.total) throw new Error("incomplete ledger");
  if (pages > 1) {
    var check=await fetchPage(1);
    if (check.total !== first.total || check.pages !== first.pages || JSON.stringify(check.list) !== JSON.stringify(first.list)) throw new Error("ledger changed during paging");
  }
  var out={total:0,active:0,seven:0,fragment:0,birthday:0,koi:0,other:0};
  rows.forEach(function (r) {
    var date=String(r.businessTime || "");
    if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}/.test(date)) throw new Error("invalid ledger date");
    if (date.slice(0,7) !== month) return;
    var flow=extreme ? String(r.flowType) : String(r.flowType && r.flowType.code);
    if (flow !== "1") return;
    var amount=Number(extreme ? r.zeekrValue : r.integralValue);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1000000 || typeof r.eventName !== "string") throw new Error("invalid ledger entry");
    out.total+=amount;
    if (extreme && r.eventName === "Z-Green活跃") out.active+=amount;
    else if (extreme && /(?:7天|七天|七日).*盲盒/.test(r.eventName)) out.seven+=amount;
    else if (!extreme && r.eventName === "集碎片赢好礼") out.fragment+=amount;
    else if (!extreme && r.eventName === "生日彩蛋") out.birthday+=amount;
    else if (!extreme && r.eventName === "锦鲤泡泡极分发放") out.koi+=amount;
    else out.other+=amount;
  });
  return out;
}
async function zeekrQLOfficialSummary(ctx) {
  var result={extreme:null,points:null};
  try { result.extreme=await zeekrQLOfficialLedger(ctx,"extreme"); }
  catch (e) { console.log("[极氪签到] ⚠️ 官方极值明细查询失败"); }
  if (!ctx.authDead) {
    try { result.points=await zeekrQLOfficialLedger(ctx,"points"); }
    catch (e) { console.log("[极氪签到] ⚠️ 官方极分明细查询失败"); }
  }
  return result;
}
function zeekrQLMonthlyText(accountId) {
  try {
    var s = zeekrQLMonthlySummary(accountId);
    var text = "📊 本月签到极值：" + s.sign + "/10（脚本记录）";
    text += " · 减碳达标：" + s.milestone + " KR · 七日极值：" + s.seven + " KR";
    if (s.birthday) text += " · 其他已标注奖励：" + s.birthday + " KR";
    if (s.unknownIntegral) text += " · 未归类记录：" + s.unknownIntegral + " KR";
    if (s.unknownSeven) text += " · 七日另有 " + s.unknownSeven + " 项未识别";
    if (s.sign > 10) text += " · ⚠️ 签到记录超过月上限，请核对";
    if (s.invalid) text += " · ⚠️ 统计记录异常";
    return text;
  } catch (e) { return "⚠️ 本月极值统计不可用"; }
}

// Compact only the Qinglong notification; original account lines remain in logs/reporting.
function zeekrQLCompact(result) {
  var lines = result && Array.isArray(result.lines) ? result.lines : [];
  var out = [], warnings = [], pending = [];
  for (var i = 0; i < lines.length; i++) {
    var line = String(lines[i]).replace(/^\[极氪签到\]\s*/, "");
    if (/^✅ 签到成功/.test(line)) out.push(line);
    else if (/^🔥 连续签到/.test(line)) out.push(line);
    else if (/^🚶 步数上报成功/.test(line)) out.push(line.replace("步数上报成功:", "步数:"));
    else if (/^📋 任务:/.test(line)) {
      var re = /⏳\s*([^✅⏳]+)/g, match;
      while ((match = re.exec(line))) pending.push(match[1].trim());
    } else if (/^[⚠❌⛔]/u.test(line)) {
      if (/bearer\s+\S+|authorization\s*[:=]|cookie\s*[:=]|https?:\/\/|[a-z0-9_-]{80,}|(?:[a-z0-9_-]{8,}\.){2}/i.test(line)) {
        line = "⚠️ 异常信息已隐藏，请查看日志";
      }
      line = Array.from(line).slice(0, 180).join("");
      if (warnings.indexOf(line) < 0) warnings.push(line);
    }
  }
  var detail = result && result.result;
  if (detail) {
    var summary = "🎁 碎片 " + (detail.debrisCount || 0) + " · 能量 +" + (detail.walkVal || 0);
    if (detail.lotteryCount) summary += " · 七日奖励 " + detail.lotteryCount;
    if (detail.integralVal) summary += " · 极值 +" + detail.integralVal;
    out.push(summary);
    if (Array.isArray(detail.failed) && detail.failed.length && !warnings.some(function (w) { return /未领/.test(w); }))
      warnings.push("⚠️ 未领净 " + detail.failed.length + " 项，请查看日志");
  }
  if (pending.length) out.push("📋 待完成：" + pending.join("、"));
  if (result && result.ok === false && !warnings.length) warnings.push("❌ 执行失败，请查看日志");
  if (warnings.length > 5) warnings = warnings.slice(0, 5).concat(["⚠️ 更多异常请查看日志"]);
  return out.concat(warnings).join("\n") || "⚠️ 结果不完整，请查看日志";
}

// Limits are UTF-16 code units, with headroom for title and notifier formatting.
function zeekrQLSplit(text, limit) {
  var chunks = [], rest = String(text);
  while (rest.length > limit) {
    var separator = "\n──────────\n";
    var boundary = rest.lastIndexOf(separator, limit - separator.length);
    var cut = boundary > 0 ? boundary + separator.length : rest.lastIndexOf("\n", limit - 1);
    if (boundary <= 0) { if (cut < Math.floor(limit / 2)) cut = limit; else cut++; }
    if (cut > 0 && /[\uD800-\uDBFF]/.test(rest.charAt(cut - 1)) && /[\uDC00-\uDFFF]/.test(rest.charAt(cut))) cut--;
    chunks.push(rest.slice(0, cut)); rest = rest.slice(cut);
  }
  if (rest || !chunks.length) chunks.push(rest);
  return chunks;
}

/** 复制全局 ZEEKR_* 环境变量（每个账号一份，互不干扰） */
function zeekrQLBaseEnv() {
  var env = {};
  for (var k in process.env) {
    if (!Object.prototype.hasOwnProperty.call(process.env, k)) continue;
    // Credentials are injected below, never leave a global alias that can win
    // core's case-insensitive normalization for a different indexed account.
    if (/^ZEEKR_TOKEN(_\d+)?$/i.test(k) || /^(ZEEKR_)?VAL(_\d+)?$/i.test(k)) continue;
    if (/^ZEEKR/i.test(k)) env[k] = process.env[k];
  }
  if (ZEEKR_QL_SCHEDULE) {
    // Remove accepted case/separator aliases before pinning this task's mode.
    // Never mutate process.env or affect another task/account's configuration.
    for (var name in env) {
      if (!Object.prototype.hasOwnProperty.call(env, name)) continue;
      var normalized = zeekrNormKey(name);
      if (normalized === "MODE" || normalized === "TAG") delete env[name];
    }
    env.ZEEKR_MODE = ZEEKR_QL_SCHEDULE.mode;
    env.ZEEKR_TAG = ZEEKR_QL_SCHEDULE.tag;
  }
  return env;
}

(async function () {
  var tokens = zeekrQLTokens();
  var single = Object.prototype.hasOwnProperty.call(process.env, "ZEEKR_SINGLE_VARIABLE");
  if (single) {
    // ZEEKR_SINGLE_MODE_V336: capability marker for fail-closed launchers.
    var selected = process.env.ZEEKR_SINGLE_VARIABLE;
    // Deliberately exact and case-sensitive: never interpret a token as a name,
    // never fall back to another account, including VAL aliases.
    if (!/^ZEEKR_TOKEN(?:_\d+)?$/.test(selected) ||
        !Object.prototype.hasOwnProperty.call(process.env, selected) ||
        !String(process.env[selected]).trim() || /[\r\n&]/.test(process.env[selected]) ||
        String(process.env[selected]).trim().charAt(0) === "#") {
      console.log("[极氪签到] ❌ 单账号模式配置无效：请指定存在且仅含一个 Token 的环境变量名");
      process.exit(1);
      return;
    }
    tokens = tokens.filter(function (account) { return account.source === selected; });
    if (tokens.length !== 1) {
      console.log("[极氪签到] ❌ 单账号模式无法确定唯一账号，已停止");
      process.exit(1);
      return;
    }
    // A sync-triggered run is always a full run, regardless of entrypoint.
    ZEEKR_QL_SCHEDULE = { mode: "all", tag: "同步后签到" };
    console.log("[极氪签到] 单账号模式：仅执行 " + selected);
  }
  var vals = tokens.length || single ? [] : zeekrQLVals();
  var count = tokens.length || vals.length;

  if (!count) {
    var msg =
      "[极氪签到] ❌ 未找到环境变量 " +
      "ZEEKR_" +
      "TOKEN" +
      "（也没找到 zeekr_val / ZEEKR_VAL）";
    console.log(msg);
    await zeekrQLNotify("❌ 极氪签到未配置", msg);
    process.exit(1);
  }

  var nicknames = [];
  try {
    var parsedNames = JSON.parse(process.env.ZEEKR_NICKNAMES || "[]");
    if (Array.isArray(parsedNames)) nicknames = parsedNames;
  } catch (e) {} // Invalid optional nickname JSON must never block account execution.
  var blocks = [], chartRows = [];
  var fails = 0;
  for (var i = 0; i < count; i++) {
    var env = zeekrQLBaseEnv();
    var account = tokens.length ? tokens[i] : vals[i];
    var identity = zeekrQLIdentity(account.raw);
    if (tokens.length) env.ZEEKR_TOKEN = account.raw;
    else env.ZEEKR_VAL = account.raw;
    var official = null;
    var RT = {
      platform: "青龙",
      tokenHint:
        "❌ 缺少 Token：请在青龙环境变量里配置 ZEEKR_TOKEN（手机抓一次，把通知里那行 Bearer … 复制过来）",
      env: env,
      http: zeekrQLHttp,
      monthlyReward: function (receipt) { zeekrQLMonthlyRecord(identity.accountId, receipt); },
      monthlyOfficial: async function (ctx) { official = await zeekrQLOfficialSummary(ctx); },
      notify: null, // 多个账号合并成一条通知，最后统一发
      log: function (m) {
        console.log(m);
      },
      finish: function () {},
    };
    var r = null;
    try {
      r = await zeekrMain(RT);
    } catch (e) {
      fails++;
      r = {
        ok: false,
        lines: ["[极氪签到] ❌ 执行异常: " + ((e && e.message) || String(e))],
      };
    }
    if (r && r.ok === false) fails++;
    await zeekrQLReport(identity.accountId, r);
    // Explicit suffix matches TOKEN_n / VAL_n; unindexed input uses run position.
    // Then the JSON array (run order), then JWT nickname / userName.
    var originalPosition = account.position === undefined ? i : account.position;
    var nickname = zeekrQLDisplayText(process.env["ZEEKR_NICKNAME_" + (account.index || (originalPosition + 1))]) ||
      zeekrQLDisplayText(nicknames[originalPosition]) || identity.nickname;
    var detail = [identity.accountId, nickname].filter(function (s) { return !!s; }).join(" ");
    var label = "【账号 " + (i + 1) + "/" + count + (detail ? " · " + detail : "") + "】\n";
    var officialText = official && official.extreme ? "📊 官方极值：" + official.extreme.total + " KR（活跃 " + official.extreme.active + " · 盲盒 " + official.extreme.seven + " · 其他 " + official.extreme.other + "）" : "⚠️ 官方极值明细未获取";
    officialText += official && official.points ? "\n📊 官方极分：" + official.points.total + "（碎片 " + official.points.fragment + " · 生日 " + official.points.birthday + " · 锦鲤 " + official.points.koi + " · 其他 " + official.points.other + "）" : "\n⚠️ 官方极分明细未获取";
    blocks.push(label + zeekrQLCompact(r) + "\n" + officialText);
    var monthly = null;
    try { monthly = zeekrQLMonthlySummary(identity.accountId); } catch (e) {}
    chartRows.push(zeekrQLChartRows(i + 1, nickname, r, monthly, official));
  }

  var tag = String(
    ZEEKR_QL_SCHEDULE ? ZEEKR_QL_SCHEDULE.tag : (process.env.ZEEKR_TAG || "")
  ).trim();
  var title =
    (fails ? "❌" : "✅") +
    " 极氪签到（青龙" +
    (tag ? "·" + tag : "") +
    (count > 1 ? "，" + count + " 个账号" : "") +
    (fails ? "，失败 " + fails + " 个" : "") +
    "）";
  var body = blocks.join("\n──────────\n");
  console.log("\n" + title + "\n" + body);
  if (process.env.ZEEKR_NOTIFY !== "0") {
    var style = String(process.env.ZEEKR_NOTIFY_STYLE || 'image').trim().toLowerCase();
    var imageSent = style !== 'text' ? await zeekrQLPhotoNotify(title, tag, chartRows) : false;
    var chunks = zeekrQLSplit(body, 2800);
    for (var part = 0; part < chunks.length; part++)
      await zeekrQLNotify(title + (chunks.length > 1 ? "（" + (part + 1) + "/" + chunks.length + "）" : ""), chunks[part], imageSent);
  }
  process.exit(fails ? 1 : 0);
})();
