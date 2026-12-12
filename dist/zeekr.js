/**
 * 极氪汽车每日自动签到 · 多客户端通用版
 * 适用：Quantumult X（[task_local]）/ Loon / Stash / Surge / Node.js / 青龙（单账号）
 * 零依赖：SHA1、base64 全部用纯 JS 实现，不依赖 crypto / Buffer / fetch
 *
 * ── 用法 ──────────────────────────────────────────────────────────────
 * 1) 本地脚本：把 Token 填进下面的 ZEEKR_DEFAULT_CONFIG
 * 2) 远程脚本（推荐，Token 不进公网）：Token 走客户端参数
 *      QX    : script 的 # 参数（# 后面不会发到服务器）
 *      Loon  : argument="ZEEKR_TOKEN=*** xxx,ZEEKR_TAG=凌晨场"
 *      Stash : argument: '{"ZEEKR_TOKEN":"Bearer xxx","ZEEKR_TAG":"凌晨场"}'
 *      Surge : argument=%ZEEKR_TOKEN%;%ZEEKR_TAG% 或 argument="ZEEKR_TOKEN=*** xxx"
 * 2b) 或者完全不填 Token —— 配一条抓取规则（见 configs/），打开极氪 App 点一下：
 *      手机端自动把 Authorization 存进客户端持久化存储（键名 zeekr_val），
 *      并弹一条通知；通知里带完整 Token，**青龙没法自动抓，复制那行过去即可**。
 *      不想在通知里显示 Token：CAPSHOW=0（仍会存起来，定时任务照常用）。
 * 3) 参数：MODE=all|sign|claim  POLL=0|1  WAITS=45,60,75  SETTLE=180  MAX=600
 *          STEPS=10000|off    TAG=凌晨场    LIKE=1    NOTIFY=0    CAPSHOW=0    VERBOSE=1
 *          WALKTHRESHOLD=0（默认不积攒）；设置 2000 可按门槛积攒，跨天有效期待验证。
 *          前缀 ZEEKR_ 可有可无，大小写不敏感
 *
 * ── 为什么默认「只查一轮」────────────────────────────────────────────
 * 极氪的碎片/能量球是异步入账的（任务做完后 1~3 分钟才可领）。
 * 各客户端对脚本执行时长有限制，所以这里默认快跑（约 10~20 秒）：
 *   cron A：MODE=all    （签到 + 步数 + 任务 + 领一轮）
 *   cron B：MODE=claim  （10 分钟后只领取，收掉延迟入账的部分）
 * 客户端超时足够宽（Loon/Stash/Egern/青龙 可设 300~600 秒）时，
 * 也可以只留一条 cron，用 POLL=1 让脚本自己轮询到领完。
 */

/* ── 也可以直接把参数写在这里（本地脚本用法；远程脚本千万别写 Token！） ── */
var ZEEKR_DEFAULT_CONFIG = {
  // ZEEKR_TOKEN: "Bearer eyJhbGciOi...",
  // ZEEKR_MODE: "all",
  // ZEEKR_TAG: "凌晨场",
  // ZEEKR_POLL: "0",
  // ZEEKR_STEPS: "10000",   // 或 "off"
};

/* ================= 以下为逻辑，一般不需要修改 ================= */

/* ==========================================================================
 * 极氪签到 · 核心逻辑（运行时无关）
 * 本文件由 build.py 内联进各个客户端模板，不要单独运行。
 * 依赖注入：RT = { platform, env, http(), notify(), log(), finish() }
 * ========================================================================== */

var ZEEKR_PORT_VERSION = "3.5.4";
/* 签名密钥由 build.py 从本地 checkin.mjs 抽取后注入（避免密钥出现在源码/终端里被安全屏蔽器打码） */
var ZEEKR_SECRET = "MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQCz09z6e9WOcNq+nUMX8Vq1Xe2EmJxuR3XbturefioF)E(Fl";
var ZEEKR_BASE = "https://api-gw-toc.zeekrlife.com";
var ZEEKR_API = {
  signIn: "/zeekrlife-mp-val/toc/v1/zgreen/center",
  taskMsg: "/zeekrlife-mp-mkt/open/v1/taskProgress/taskMsg",
  walkData: "/zeekrlife-mp-val/v1/walkData/initDayWalkData",
  articleDetail: "/zeekrlife-bbs-theme/v1/invitation/pub/detail",
  squareList: "/zeekrlife-bbs-theme/v1/invitation/pub/list",
  fabulous: "/zeekrlife-bbs-theme/v1/clicks/fabulous",
  uncollected: "/zeekrlife-mp-val/v1/carEnergy/getUncollectedBallsPageNew",
  claimDebris: "/zeekrlife-mp-mkt/toc/v1/apply/batchApply",
  claimSevenDayLottery: "/zeekrlife-mp-mkt/toc/v1/applyV2/apply",
  claimWalk: "/zeekrlife-mp-val/v1/carEnergy/collectedAllEnergy",
  claimIntegral: "/zeekrlife-mp-val/v1/carEnergy/collectIntegralZeekrBalls",
  festival: "/zeekrlife-mp-sic/v1/feign/signincalendar/festival",
  taskGet: "/zeekrlife-mp-sic/v1/signinzgreen/toc/taskGet",
  behaviorTrack: "/zeekrlife-search-api/search/open/api/new/behaviorTrack",
  commentList: "/zeekrlife-bbs-theme/v1/comment/pub/list",
  recommend: "/zeekrlife-bbs-theme/v1/invitation/pub/recommend",
};
var ZEEKR_VAL_DEBRIS = "DEBRIS";
var ZEEKR_VAL_WALK = "CARBON_VALUE";
var ZEEKR_VAL_INTEGRAL = "ZEEKR_VALUE";
var ZEEKR_SCENE_SEVEN_DAY_LOTTERY = "SIGN_CONTINUOUS_7_LOTTERY";
var ZEEKR_RECORD_SEVEN_DAY_LOTTERY = "zgreen_7day_activity";
var ZEEKR_TASK_ARTICLE = "阅读文章";
var ZEEKR_TASK_WALK = "步行3000步";
var ZEEKR_TASK_PRAISE = "每周点赞帖子";

/* ---------------- 基础工具（纯 JS，不依赖任何客户端 API） ---------------- */

var ZEEKR__B64C =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function zeekrUtf8Bytes(str) {
  var out = [];
  for (var i = 0; i < str.length; i++) {
    var c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c >= 0xd800 && c <= 0xdbff) {
      var c2 = str.charCodeAt(++i);
      var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
      out.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 63),
        0x80 | ((cp >> 6) & 63),
        0x80 | (cp & 63)
      );
    } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function zeekrUtf8Decode(bytes) {
  var s = "";
  for (var i = 0; i < bytes.length; ) {
    var c = bytes[i++];
    if (c < 0x80) s += String.fromCharCode(c);
    else if (c < 0xe0)
      s += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
    else if (c < 0xf0)
      s += String.fromCharCode(
        ((c & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63)
      );
    else {
      var cp =
        ((c & 7) << 18) |
        ((bytes[i++] & 63) << 12) |
        ((bytes[i++] & 63) << 6) |
        (bytes[i++] & 63);
      cp -= 0x10000;
      s += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 1023));
    }
  }
  return s;
}

/** base64 编码（标准字母表 + 补 =，与 Node Buffer.toString("base64") 一致） */
function zeekrB64Encode(str) {
  var b = zeekrUtf8Bytes(str);
  var out = "";
  for (var i = 0; i < b.length; i += 3) {
    var n = b[i] << 16;
    var rem = b.length - i - 1;
    if (rem >= 1) n |= b[i + 1] << 8;
    if (rem >= 2) n |= b[i + 2];
    out += ZEEKR__B64C.charAt((n >> 18) & 63);
    out += ZEEKR__B64C.charAt((n >> 12) & 63);
    out += rem >= 1 ? ZEEKR__B64C.charAt((n >> 6) & 63) : "=";
    out += rem >= 2 ? ZEEKR__B64C.charAt(n & 63) : "=";
  }
  return out;
}

/** base64 解码为 UTF-8 字符串，兼容 JWT 的 base64url 与缺失补位 */
function zeekrB64Decode(str) {
  str = String(str)
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .replace(/[^A-Za-z0-9+/=]/g, "");
  var out = [];
  var buf = 0;
  var bits = 0;
  for (var i = 0; i < str.length; i++) {
    if (str.charAt(i) === "=") break;
    var idx = ZEEKR__B64C.indexOf(str.charAt(i));
    if (idx < 0) continue;
    buf = (buf << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((buf >> bits) & 255);
    }
  }
  return zeekrUtf8Decode(out);
}

/** SHA1（hex），与 Node crypto.createHash("sha1") 等价 —— 各客户端没有 crypto */
function zeekrSha1Hex(str) {
  var bytes = zeekrUtf8Bytes(str);
  var bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  bytes.push(0, 0, 0, 0);
  bytes.push(
    (bitLen >>> 24) & 255,
    (bitLen >>> 16) & 255,
    (bitLen >>> 8) & 255,
    bitLen & 255
  );

  var h0 = 0x67452301,
    h1 = 0xefcdab89,
    h2 = 0x98badcfe,
    h3 = 0x10325476,
    h4 = 0xc3d2e1f0;
  var w = new Array(80);

  for (var i = 0; i < bytes.length; i += 64) {
    for (var j = 0; j < 16; j++) {
      w[j] =
        (bytes[i + 4 * j] << 24) |
        (bytes[i + 4 * j + 1] << 16) |
        (bytes[i + 4 * j + 2] << 8) |
        bytes[i + 4 * j + 3];
    }
    for (var j2 = 16; j2 < 80; j2++) {
      var n = w[j2 - 3] ^ w[j2 - 8] ^ w[j2 - 14] ^ w[j2 - 16];
      w[j2] = ((n << 1) | (n >>> 31)) >>> 0;
    }
    var a = h0,
      b = h1,
      c = h2,
      d = h3,
      e = h4;
    for (var k = 0; k < 80; k++) {
      var f, kk;
      if (k < 20) {
        f = (b & c) | (~b & d);
        kk = 0x5a827999;
      } else if (k < 40) {
        f = b ^ c ^ d;
        kk = 0x6ed9eba1;
      } else if (k < 60) {
        f = (b & c) | (b & d) | (c & d);
        kk = 0x8f1bbcdc;
      } else {
        f = b ^ c ^ d;
        kk = 0xca62c1d6;
      }
      var t =
        ((((a << 5) | (a >>> 27)) >>> 0) + (f >>> 0) + e + kk + (w[k] >>> 0)) >>>
        0;
      e = d;
      d = c;
      c = ((b << 30) | (b >>> 2)) >>> 0;
      b = a;
      a = t;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
  }
  var hex = function (x) {
    var s = x.toString(16);
    while (s.length < 8) s = "0" + s;
    return s;
  };
  return hex(h0) + hex(h1) + hex(h2) + hex(h3) + hex(h4);
}

function zeekrSleep(ms) {
  return new Promise(function (r) {
    setTimeout(r, ms);
  });
}
function zeekrResolveStepCounts(value, rng) {
  var text = String(value == null ? "" : value).trim();
  var pick = rng || zeekrRand;
  if (/^(off|0|no|false)$/i.test(text)) return 0;
  var range = text.match(/^(\d+)\s*-\s*(\d+)$/);
  if (range) {
    var min = Number(range[1]), max = Number(range[2]);
    if (min > 0 && max >= min && max <= 9007199254740991) return pick(min, max);
  } else if (/^\d+$/.test(text)) {
    var fixed = Number(text);
    if (fixed > 0 && fixed <= 9007199254740991) return fixed;
  }
  return pick(15000, 25000);
}
function zeekrRand(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
// Opt-in time settings: strict integer/range, finite before sampling, bounded.
function zeekrResolveSeconds(value, cap) {
  var text = String(value == null ? "" : value).trim();
  var range = text.match(/^(\d+)\s*-\s*(\d+)$/), min, max;
  if (range) { min = Number(range[1]); max = Number(range[2]); }
  else if (/^\d+$/.test(text)) { min = max = Number(text); }
  else return 0;
  if (min < 0 || max < min || max > 9007199254740991) return 0;
  return zeekrRand(Math.min(min, cap), Math.min(max, cap));
}
function zeekrDailyRng(accountId) {
  var day = zeekrCSTDate(Date.now());
  return function (min, max) {
    var hash = parseInt(zeekrSha1Hex("zeekr-steps:" + day + ":" + (accountId || "")).slice(0, 12), 16);
    return min + (hash % (max - min + 1));
  };
}
function zeekrRandomString(len) {
  var chars = "ABCDEFGHJKMNPQRSTWXYZabcdefhijkmnprstwxyz1234567890";
  var s = "";
  for (var i = 0; i < len; i++)
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}
function zeekrPad2(n) {
  return n < 10 ? "0" + n : String(n);
}
/** 北京时间字符串，不依赖 Intl / 时区设置 */
function zeekrNowCST() {
  var d = new Date(Date.now() + 8 * 3600 * 1000);
  return (
    d.getUTCFullYear() +
    "/" +
    (d.getUTCMonth() + 1) +
    "/" +
    d.getUTCDate() +
    " " +
    zeekrPad2(d.getUTCHours()) +
    ":" +
    zeekrPad2(d.getUTCMinutes()) +
    ":" +
    zeekrPad2(d.getUTCSeconds())
  );
}
function zeekrCSTDate(ms) {
  var d = new Date(ms + 8 * 3600 * 1000);
  return (
    d.getUTCFullYear() + "/" + (d.getUTCMonth() + 1) + "/" + d.getUTCDate()
  );
}

/* ---------------- 参数读取 ---------------- */

/**
 * 清洗 Token：用户到处复制粘贴，常见带单/双引号、首尾空格、零宽字符
 * （零宽空格 U+200B、BOM U+FEFF、双向标记 U+200E/F 等），
 * 青龙环境变量里还经常写 ZEEKR_TOKEN="Bearer ..."，这里统一收拾干净。
 * 顺带：只粘了裸 JWT（没带 Bearer 前缀）也自动补上。
 */
function zeekrCleanToken(t) {
  var s = String(t == null ? "" : t);
  s = s.replace(/[\u200b-\u200f\ufeff\u2060\u00a0\t\r\n]/g, " ");
  s = s.replace(/^[\s"']+|[\s"']+$/g, "");
  var i = s.search(/Bearer\s/i);
  if (i > 0) s = s.slice(i);
  s = s.replace(/\s+/g, " ").trim();
  if (s && !/^Bearer\s/i.test(s) && /^eyJ[\w-]+\.[\w-]+\./.test(s))
    s = "Bearer " + s;
  // 极氪的 Token 一定是 JWT（脚本要用里面的 accountId / deviceId）。
  // 这里做一次校验，好处是：插件/配置里没替换掉的占位符（如 ${TOKEN}、<粘贴你的Token>）
  // 会被当成"没配 Token"，走自动抓取的兜底，而不是发一个假 Token 出去变成"登录已失效"。
  if (s && !/^Bearer\s+[\w-]+\.[\w-]+\.[\w-]*$/.test(s)) return "";
  return s;
}

/**
 * 从「存量字符串」里取出 Token。兼容常见极氪脚本（如 wf021325/qx）的存储格式：
 *   {"authorization":"Bearer eyJ..."}（键名 zeekr_val / ZEEKR_VAL）
 *   Bearer eyJ...
 *   authorization=Bearer%20eyJ...
 *   裸的 eyJ...
 * 抓取规则写进客户端的值就是这个格式，所以两边可以互通。
 */
function zeekrTokenFromStore(raw) {
  if (!raw) return "";
  var s = String(raw).trim();
  if (s.charAt(0) === "{") {
    try {
      var o = JSON.parse(s) || {};
      return zeekrCleanToken(
        o.authorization ||
          o.Authorization ||
          o.token ||
          o.TOKEN ||
          o.ZEEKR_TOKEN ||
          ""
      );
    } catch (e) {
      return "";
    }
  }
  var m = s.match(/authorization=([^&\n]+)/i);
  if (m) {
    s = m[1];
    try {
      s = decodeURIComponent(s);
    } catch (e2) {}
  }
  return zeekrCleanToken(s);
}

/**
 * 支持的参数（大小写不敏感，前缀 ZEEKR_ 可有可无）：
 *   TOKEN      必填，Bearer eyJ...
 *   MODE       all（默认，签到+步数+任务+领取）/ sign（只签到做任务）/ claim（只领取）
 *   TAG        场次标签，只影响通知标题，例如 凌晨场 / 早间场 / 晚间场
 *   STEPS      上报步数，数字；off 表示跳过上报
 *   POLL       1 = 领取阶段做长时间复查轮询（需要客户端超时 ≥ ZEEKR_MAX，默认 0 只查一轮）
 *   WAITS      复查间隔（秒，逗号分隔，默认 45,60,75）
 *   SETTLE     距最后一次成功领取至少观察多少秒（默认 180）
 *   MAX        领取阶段上限（秒，默认 600）
 *   APPVER     App 版本号，跳过 iTunes 查询，例如 4.9.33
 *   LIKE       1 = 不管本周是否已完成都点一次赞（排查用）
 *   NATIVE     1 + APP_SECRET + 非零 JWT 设备 ID 才为文章/点赞启用原生头；默认仍 H5
 *   NATIVE_REQUESTS  1 = 另启用原生阅读页行为/评论/推荐（仍需 NATIVE）
 *   PAGE_CONTEXT    1 = 可选 festival/taskGet 预请求（网络错误软失败；认证错误立即退出）
 *   UA / PHONE_MODEL / IOS_VERSION  可选覆盖 H5 UA / 原生机型 / 系统版本
 *   READWAIT / DELAY  阅读停留 / 启动延迟秒数或范围，默认 0，每项最多 120 秒
 *   DAILYSTEPS 1 = 按北京时间日期+账号固定范围步数；默认每次运行重新随机
 *   附加请求和等待共享预算：QX 5秒（不发附加请求）、其它手机15秒、Node/青龙120秒。
 *   NOTIFY     0 = 不发通知
 *   CAPSHOW    1(默认) = 抓到 Token 时在通知里显示完整 Token（方便复制到青龙）；
 *              0 = 只显示账号/有效期（Token 仍会存进客户端持久化存储）
 *              —— **仅 QX / Loon / Stash 版实现**，Egern 版恒显示完整 Token
 *   VERBOSE    1 = 打印明细
 */
function zeekrNormKey(k) {
  return String(k)
    .replace(/^ZEEKR[-_]/i, "")
    .replace(/[-_]/g, "")
    .toUpperCase();
}

function zeekrDeviceIdFromStore(raw) {
  if (!raw) return "";
  try {
    var o = typeof raw === "string" && raw.charAt(0) === "{" ? JSON.parse(raw) : null;
    return o && o.device_id ? String(o.device_id) : "";
  } catch (e) {
    return "";
  }
}

/** Select usable explicit credentials first; placeholders must not shadow storage.
 * Return metadata only: neither credential nor device ID belongs in diagnostics.
 */
function zeekrSelectStoredConfig(env, storedRaw) {
  var explicit = "";
  var hasDevice = false;
  for (var k in env) {
    if (!Object.prototype.hasOwnProperty.call(env, k)) continue;
    var name = zeekrNormKey(k);
    if (name === "DEVICEID" && env[k] != null && String(env[k]).trim() !== "") hasDevice = true;
    if (name !== "TOKEN") continue;
    var cleaned = String(env[k] == null ? "" : env[k]).split(/[\r\n&]+/).map(zeekrCleanToken).filter(function (value) { return !!value; }).join("\n");
    if (cleaned) explicit = cleaned;
    delete env[k];
  }
  var selected = explicit || zeekrTokenFromStore(storedRaw);
  if (selected) env.ZEEKR_TOKEN = selected;
  // A captured device belongs to the captured credential, never to an explicit one.
  if (!explicit && selected && !hasDevice) env.ZEEKR_DEVICE_ID = zeekrDeviceIdFromStore(storedRaw);
  return explicit ? "env" : selected ? "storage" : "missing";
}

function zeekrLoadConfig(RT) {
  var raw = RT.env || {};
  var v = {};
  for (var k in raw) {
    if (!Object.prototype.hasOwnProperty.call(raw, k)) continue;
    var val = raw[k];
    if (val === null || val === undefined) continue;
    v[zeekrNormKey(k)] = val;
  }
  var str = function (name, def) {
    var x = v[name];
    if (x === undefined || x === null || x === "") return def;
    return String(x).trim();
  };
  var cfg = {
    token: str("TOKEN", ""),
    deviceId: str("DEVICEID", ""),
    appSecret: str("APPSECRET", ""),
    native: str("NATIVE", "0") === "1",
    nativeRequests: str("NATIVEREQUESTS", "0") === "1",
    pageContext: str("PAGECONTEXT", "0") === "1",
    phoneModel: str("PHONEMODEL", "iPhone17,1"),
    iosVersion: str("IOSVERSION", "26.0"),
    ua: str("UA", ""),
    readWait: str("READWAIT", ""),
    delay: str("DELAY", ""),
    dailySteps: str("DAILYSTEPS", "0") === "1",
    mode: str("MODE", "all").toLowerCase(),
    tag: str("TAG", ""),
    stepsRaw: str("STEPS", ""),
    poll: str("POLL", "0") === "1",
    waits: str("WAITS", "45,60,75"),
    settle: parseInt(str("SETTLE", "180"), 10) || 180,
    max: parseInt(str("MAX", "600"), 10) || 600,
    appver: str("APPVER", ""),
    forceLike: str("LIKE", "0") === "1",
    walkThreshold: zeekrWalkThreshold(str("WALKTHRESHOLD", "0")),
    notify: str("NOTIFY", "1") !== "0",
    verbose: str("VERBOSE", "0") === "1",
  };
  var toks = [];
  if (cfg.token) {
    toks = String(cfg.token)
      .split(/[\r\n&]+/)
      .map(function (t) {
        return zeekrCleanToken(t);
      })
      .filter(function (t) {
        return t && t.charAt(0) !== "#";
      });
  } else if (v["VAL"]) {
    // 兼容常见极氪脚本的 zeekr_val / ZEEKR_VAL（值是 {"authorization":"Bearer ..."}）
    var one = zeekrTokenFromStore(v["VAL"]);
    if (one) toks = [one];
    if (!cfg.deviceId) cfg.deviceId = zeekrDeviceIdFromStore(v["VAL"]);
  }
  cfg.tokens = toks.length ? toks : [];
  cfg.token = cfg.tokens[0] || "";
  if (cfg.mode !== "sign" && cfg.mode !== "claim") cfg.mode = "all";
  return cfg;
}

// Protect integer lexemes only (not JSON strings) before native JSON parsing.
function zeekrParseJsonExact(raw) {
  return JSON.parse(raw.replace(
    /"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    function (value) { return /^-?\d{16,}$/.test(value) ? '"' + value + '"' : value; }
  ));
}

function zeekrParseToken(token) {
  var part = String(token).replace(/^Bearer\s+/i, "").split(".")[1] || "";
  var payload = {};
  try {
    payload = zeekrParseJsonExact(zeekrB64Decode(part));
  } catch (e) {
    payload = {};
  }
  var subRaw =
    typeof payload.sub === "string"
      ? payload.sub
      : JSON.stringify(payload.sub || {});
  var sub = {};
  try {
    sub = zeekrParseJsonExact(subRaw);
  } catch (e2) {
    sub = {};
  }
  var mAcc = subRaw.match(/"accountId"\s*:\s*"?(\d{10,})/);
  var accountId =
    (mAcc && mAcc[1]) ||
    String(
      (sub.accountInfoDTO && sub.accountInfoDTO.accountId) || ""
    );
  var mDev = subRaw.match(/"lastLoginDeviceId"\s*:\s*"([^"]+)"/);
  var deviceId =
    (mDev && mDev[1]) ||
    (sub.accountLoginInfoDTO && sub.accountLoginInfoDTO.lastLoginDeviceId) ||
    "";
  var exp = (payload.exp || 0) * 1000;
  var daysLeft = exp ? Math.floor((exp - Date.now()) / 86400000) : 999;
  var sourcePlatform = (sub.accountLoginInfoDTO && sub.accountLoginInfoDTO.platform) || "";
  return { accountId: accountId, deviceId: String(deviceId), sourcePlatform: sourcePlatform, exp: exp, daysLeft: daysLeft };
}

/* ---------------- 请求层 ---------------- */

function zeekrHeaders(token, appVersion, deviceId, sourcePlatform) {
  var timestamp = Date.now();
  var nonce = zeekrRandomString(15);
  return {
    "Content-Type": "application/json",
    Accept: "application/json, text/plain, */*",
    "Accept-Language": "zh-CN,zh-Hans;q=0.9",
    Authorization: token,
    x_ca_key: "H5-SIGN-SECRET-KEY",
    x_ca_nonce: nonce,
    x_ca_timestamp: String(timestamp),
    x_ca_sign: zeekrSha1Hex(
      [ZEEKR_SECRET, nonce, String(timestamp)].sort().join("")
    ),
    WorkspaceId: "prod",
    Version: "2",
    app_type: "h5",
    app_code: "toc_h5_green_zeekrapp",
    platform: sourcePlatform === "WEB_PC" ? "WEB_PC" : "",
    platform_h5: "IOS",
    risk_platform: "h5",
    riskTimeStamp: String(timestamp),
    riskVersion: "1",
    "device_id": deviceId || "",
    x_gray_code: "gray45",
    AppId: "ONEX97FB91F061405",
    "X-CORS-ONEX97FB91F061405-prod": "1",
    "Eagleeye-Sessionid": "",
    "Eagleeye-Traceid": "",
    Origin: "https://activity-h5.zeekrlife.com",
    Referer: "https://activity-h5.zeekrlife.com/",
    "User-Agent":
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) zeekr_iOS_v" +
      appVersion,
  };
}

// Keep the legacy four-argument H5 helper for Issue #6 consumers; endpoint
// selection belongs here, not in JWT parsing or runtime-specific wrappers.
function zeekrPathIn(list, path) {
  return list.indexOf(String(path).split("?")[0]) >= 0;
}
function zeekrH5Headers(ctx, path, method) {
  var h = zeekrHeaders(ctx.token, ctx.appVersion, ctx.deviceId, ctx.sourcePlatform);
  if (ctx.ua) h["User-Agent"] = ctx.ua;
  if (method === "GET") delete h["Content-Type"];
  if (!zeekrPathIn([ZEEKR_API.walkData, ZEEKR_API.uncollected], path)) delete h.x_gray_code;
  if (!zeekrPathIn([ZEEKR_API.claimDebris], path)) delete h.riskVersion;
  return h;
}
function zeekrNativeHeaders(ctx, method) {
  var timestamp = String(Date.now()), nonce = "";
  for (var i = 0; i < 8; i++) nonce += String(zeekrRand(0, 9));
  var h = {
    "User-Agent": "ZeekrLife/" + ctx.appVersion + " (iPhone; iOS " + ctx.iosVersion + "; Scale/3.00)" + ctx.nativeDeviceId,
    x_ca_sign: zeekrSha1Hex([ctx.appSecret, nonce, timestamp].sort().join("")),
    app_code: "toc_ios_zeekrapp", app_version: ctx.appVersion,
    device_id: ctx.nativeDeviceId, phone_version: ctx.iosVersion,
    x_ca_nonce: nonce, x_ca_key: "APP-SIGN-SECRET-KEY", Version: "2",
    x_ca_timestamp: timestamp, "request-original": "zeekr-app",
    WorkspaceId: "prod", riskVersion: "1", Authorization: ctx.token,
    "Accept-Language": "zh-Hans-CN;q=1", app_type: "IOS",
    phone_model: ctx.phoneModel, x_ca_secret: ctx.appSecret, Accept: "*/*",
  };
  if (method !== "GET") h["Content-Type"] = "application/json";
  return h;
}
function zeekrBuildHeaders(ctx, path, method) {
  if (ctx.nativeEnabled && zeekrPathIn([
    ZEEKR_API.articleDetail, ZEEKR_API.fabulous, ZEEKR_API.squareList,
    ZEEKR_API.behaviorTrack, ZEEKR_API.commentList, ZEEKR_API.recommend,
  ], path)) return zeekrNativeHeaders(ctx, method);
  return zeekrH5Headers(ctx, path, method);
}

// Optional page context/telemetry must never block the actual business action.
// Authentication exceptions deliberately escape to the main abort boundary.
async function zeekrOptionalRequest(ctx, path, method, body) {
  if (ctx.authDead) throw zeekrAuthError(ctx);
  // The existing QX adapter has no cancellation/deadline support. Exclude added
  // context HTTP there rather than promise a timeout it cannot actually enforce.
  if (ctx.RT.platform === "Quantumult X") return null;
  if (ctx.optionalRemainingMs <= 0) return null;
  var startedAt = Date.now();
  try {
    return await zeekrRequest(ctx, path, method, body, Math.min(5000, ctx.optionalRemainingMs));
  } catch (err) {
    if (err && err.zeekrAuth) throw err;
    ctx.vlog("可选页面请求失败，跳过");
    return null;
  } finally {
    ctx.optionalRemainingMs = Math.max(0, ctx.optionalRemainingMs - Math.max(0, Date.now() - startedAt));
  }
}
async function zeekrOptionalPause(ctx, value) {
  if (ctx.authDead) throw zeekrAuthError(ctx);
  var ms = Math.min(zeekrResolveSeconds(value, 120) * 1000, ctx.optionalRemainingMs);
  if (ms > 0) {
    ctx.optionalRemainingMs -= ms;
    await zeekrSleep(ms);
  }
}

// Authentication rejection is not necessarily expiration. Do not classify a
// temporary login-service outage merely because its message contains 登录.
function zeekrIsAuthDead(status, data) {
  if (Number(status) === 401 || Number(status) === 403) return true;
  if (!data || data.code === "000000") return false;
  if (String(data.code) === "000009") return true;
  return /认证失败|未授权|授权失败|登录(?:已)?(?:失效|过期)|未登录|请重新登录|请先登录|token\s*(?:失效|过期|无效|invalid|expired)/i.test(String(data.msg || data.message || ""));
}

function zeekrAuthError(ctx) {
  ctx.authDead = true;
  var err = new Error("认证失败，已停止本次后续请求；请检查或重新抓取 Token（不一定是过期）");
  err.zeekrAuth = true;
  return err;
}

async function zeekrRequest(ctx, path, method, body, timeoutMs) {
  if (ctx.authDead) throw zeekrAuthError(ctx);
  var res = await ctx.RT.http({
    method: method,
    url: ZEEKR_BASE + path,
    headers: zeekrBuildHeaders(ctx, path, method),
    body: method === "GET" ? null : JSON.stringify(body === undefined ? {} : body),
    timeoutMs: timeoutMs || 20000,
  });
  var text = res && res.body !== undefined && res.body !== null ? res.body : "";
  if (typeof text !== "string") {
    try {
      text = JSON.stringify(text);
    } catch (e) {
      text = String(text);
    }
  }
  var data;
  try {
    data = zeekrParseJsonExact(text);
  } catch (e2) {
    data = { code: "PARSE_ERROR", msg: "响应不是有效 JSON" };
  }
  if (zeekrIsAuthDead(res && res.status, data)) throw zeekrAuthError(ctx);
  if (path === ZEEKR_API.claimDebris && res && Number(res.status) >= 500) return { code: "HTTP_ERROR", msg: "领取服务响应异常" };
  // batchApply may report a successful outer envelope while an individual
  // command is rejected for authentication. Inspect before retry or any sleep.
  if (path === ZEEKR_API.claimDebris && data && Object.prototype.toString.call(data.data) === "[object Array]") {
    for (var authIndex = 0; authIndex < data.data.length; authIndex++) {
      if (zeekrIsAuthDead(200, data.data[authIndex])) throw zeekrAuthError(ctx);
    }
  }
  return data;
}

function zeekrGet(ctx, path) {
  return zeekrRequest(ctx, path, "GET", null);
}
function zeekrPost(ctx, path, body) {
  return zeekrRequest(ctx, path, "POST", body);
}

/** Encode the step field six times, matching the decoded phone request. */
function zeekrEncodeStepSecret(stepCounts, layers) {
  var out = stepCounts + "_salt";
  for (var i = 0; i < (layers || 6); i++) out = zeekrB64Encode(out);
  return out;
}

/* ---------------- 各业务动作 ---------------- */

async function zeekrSignIn(ctx) {
  if (ctx.pageContext) await zeekrOptionalRequest(ctx, ZEEKR_API.festival, "POST", {});
  var data = await zeekrPost(ctx, ZEEKR_API.signIn, {});
  if (data.code === "000000") {
    var info = (data.data && data.data.signInZgreenInfo) || [];
    var today = null,
      streak = null;
    for (var i = 0; i < info.length; i++) {
      var t = info[i] || {};
      if (t.taskName === "每日签到") today = t;
      if (t.taskName && String(t.taskName).indexOf("连续签到") === 0) streak = t;
    }
    ctx.out("✅ 签到成功" + (today && today.taskStatus ? "（今日已签到）" : ""));
    if (streak) ctx.out("🔥 " + streak.taskName);
    return true;
  }
  ctx.out("❌ 签到失败: " + (data.msg || JSON.stringify(data)));
  return false;
}

async function zeekrSyncWalk(ctx, steps, sourceType) {
  var base = {
    stepCounts: steps,
    stepCountsSecret: zeekrEncodeStepSecret(steps),
    sourceType: sourceType || 20,
  };
  var body = {};
  for (var k in base) body[k] = base[k];
  if (ctx.accountId) body.accountId = ctx.accountId;
  var data = await zeekrPost(ctx, ZEEKR_API.walkData, body);
  if (data.code !== "000000" && ctx.accountId) {
    ctx.out(
      "⚠️ 步数上报带 accountId 失败（" +
        data.code +
        " " +
        (data.msg || "") +
        "），改用不带 accountId 重试"
    );
    data = await zeekrPost(ctx, ZEEKR_API.walkData, base);
  }
  if (data.code === "000000") {
    ctx.out("🚶 步数上报成功: " + steps + " 步");
    return true;
  }
  ctx.out("❌ 步数上报失败: " + (data.msg || JSON.stringify(data)));
  return false;
}

async function zeekrGetTasks(ctx) {
  if (ctx.pageContext) await zeekrOptionalRequest(ctx, ZEEKR_API.taskGet, "GET");
  var data = await zeekrPost(ctx, ZEEKR_API.taskMsg, {
    activityRecord: "medal_compose_task_manage",
    optional: { fetchTaskTakeAndReachTimesInfo: true },
  });
  if (data.code !== "000000") {
    ctx.out("❌ 查询任务列表失败: " + (data.msg || JSON.stringify(data)));
    return [];
  }
  return (data.data && data.data.taskReachMsgList) || [];
}

async function zeekrReadArticle(ctx, tasks) {
  var task = null;
  for (var i = 0; i < tasks.length; i++)
    if (tasks[i].name === ZEEKR_TASK_ARTICLE) task = tasks[i];
  if (!task) return null;
  if (zeekrTaskDone(task)) {
    ctx.out("📖 阅读文章: 今日已完成，跳过");
    return null;
  }
  var url = (task.doc && task.doc.path) || "";
  var m = url.match(/acticleId=([^&]+)/);
  if (!m) {
    ctx.out("❌ 阅读文章: 任务里没拿到文章 ID");
    return null;
  }
  if (ctx.nativeRequests) await zeekrOptionalRequest(ctx, ZEEKR_API.behaviorTrack, "POST", {
    mobileType: "iOS", deviceId: ctx.nativeDeviceId, accountId: ctx.accountId,
    appVersion: ctx.appVersion, type: 1, businessId: m[1],
  });
  var data = await zeekrGet(ctx, ZEEKR_API.articleDetail + "?id=" + m[1]);
  if (data.code === "000000") {
    ctx.out(
      "📖 阅读文章成功: " + ((data.data && data.data.title) || m[1])
    );
    if (ctx.nativeRequests) {
      await zeekrOptionalRequest(ctx, ZEEKR_API.commentList + "?moduleId=" + m[1] + "&moduleType=1&pageNo=1&pageSize=15", "GET");
      await zeekrOptionalRequest(ctx, ZEEKR_API.recommend, "POST", { id: m[1] });
    }
    await zeekrOptionalPause(ctx, ctx.readWait);
    return data.data || { id: m[1] };
  }
  ctx.out("❌ 阅读文章失败: " + (data.msg || JSON.stringify(data)));
  return null;
}

async function zeekrLikeSquarePost(ctx) {
  var target = null;
  var pages = [1, 2, 3];
  for (var p = 0; p < pages.length; p++) {
    var list = await zeekrGet(
      ctx,
      ZEEKR_API.squareList +
        "?pageNo=" +
        pages[p] +
        "&pageSize=20&sort=0"
    );
    var items = (list && list.data && list.data.list) || [];
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it && it.isFabulous === 0 && it.id && it.accountId) {
        target = it;
        break;
      }
    }
    if (target || !items.length) break;
  }
  if (!target) {
    ctx.out("⚠️ 广场列表里没有可点赞的帖子（前三页都点过了）");
    return null;
  }
  return zeekrLikePost(ctx, target);
}

async function zeekrLikePost(ctx, target) {
  var data = await zeekrPost(ctx, ZEEKR_API.fabulous, {
    moduleId: String(target.id),
    accountId: ctx.accountId,
    fabulousState: 1,
    moduleType: 1,
    toAccountId: String(target.accountId),
    invitationType: 2,
  });
  if (data.code === "000000") {
    var label = target.title
      ? "《" + String(target.title).slice(0, 18) + "》"
      : "帖子 " + String(target.id).slice(-6);
    ctx.out("👍 社区点赞成功: " + label);
    return true;
  }
  ctx.out("❌ 社区点赞失败: " + (data.msg || JSON.stringify(data)));
  return null;
}

function zeekrTaskDone(t) {
  if (!t) return true;
  var dto = t.taskTakeDTO || {};
  return (dto.currentComplete || 0) >= (dto.maxCompleteLimit || 1);
}
function zeekrTaskLine(t) {
  return (zeekrTaskDone(t) ? "✅" : "⏳") + " " + t.name;
}

async function zeekrDoTasks(ctx, forceLike) {
  var tasks = await zeekrGetTasks(ctx);
  if (!tasks.length) {
    ctx.out("⚠️ 未取到任务列表（跳过做任务）");
    return { tasks: tasks };
  }
  var article = await zeekrReadArticle(ctx, tasks);
  var weekly = null;
  for (var i = 0; i < tasks.length; i++)
    if (tasks[i].name === ZEEKR_TASK_PRAISE) weekly = tasks[i];
  if (!forceLike && zeekrTaskDone(weekly)) {
    ctx.out("👍 每周点赞帖子: 本周已完成，跳过");
  } else {
    if (article && article.isFabulous === 0 && article.id && article.accountId) await zeekrLikePost(ctx, article);
    else await zeekrLikeSquarePost(ctx);
  }
  return { tasks: tasks };
}

async function zeekrGetUncollected(ctx) {
  var data = await zeekrPost(ctx, ZEEKR_API.uncollected, {
    accountId: ctx.accountId,
  });
  if (data.code !== "000000") {
    ctx.out("❌ 查询可领取奖品失败: " + (data.msg || JSON.stringify(data)));
    throw new Error("查询可领取奖品失败，无法确认是否还有奖励");
  }
  var items = (data.data && data.data.uncollectedVal) || [];
  var debrisList = [],
    walkList = [],
    integralList = [],
    lotteryList = [];
  for (var i = 0; i < items.length; i++) {
    var it = items[i] || {};
    if (it.sceneCode === ZEEKR_SCENE_SEVEN_DAY_LOTTERY) lotteryList.push(it);
    else if (it.valDefineCode === ZEEKR_VAL_DEBRIS) debrisList.push(it);
    else if (it.valDefineCode === ZEEKR_VAL_WALK) walkList.push(it);
    else if (it.valDefineCode === ZEEKR_VAL_INTEGRAL) integralList.push(it);
  }
  var summary =
    debrisList.length +
    " 个碎片, " +
    lotteryList.length +
    " 个七日抽奖球, " +
    walkList.length +
    " 个能量球, " +
    integralList.length +
    " 个极值";
  if (debrisList.length || lotteryList.length || walkList.length || integralList.length)
    ctx.out("📦 可领取: " + summary);
  else ctx.vlog("📦 可领取: " + summary);
  return { debrisList: debrisList, walkList: walkList, integralList: integralList, lotteryList: lotteryList };
}

/* 2026-09-21 加：把服务端返回的失败原因取出来（字段名不固定，都试一遍）——
   旧版把原因整个丢掉，导致「通知说领完了、App 里还在」查不出原因。 */
function zeekrFailReason(rec, fallback) {
  if (!rec || typeof rec !== "object") return (fallback || "") + "";
  var keys = ["msg", "message", "errorMsg", "remark"];
  for (var i = 0; i < keys.length; i++) {
    if (rec[keys[i]]) return String(rec[keys[i]]);
  }
  if (typeof rec.code === "string" && rec.code) return rec.code;
  return (fallback || JSON.stringify(rec).slice(0, 160)) + "";
}

function zeekrCountKeys(obj) {
  var n = 0;
  for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) n++;
  return n;
}

function zeekrFailedList(obj) {
  var out = [];
  for (var k in obj) if (Object.prototype.hasOwnProperty.call(obj, k)) out.push(obj[k]);
  return out;
}

function zeekrMergeFailed(target, list) {
  for (var i = 0; i < (list || []).length; i++) target[list[i].id] = list[i];
}

function zeekrDebrisName(r) {
  var snap = r && r.invoice && r.invoice.materialSnapshot;
  var name = (snap && snap.name) || "碎片";
  var fragment = (snap && snap.medalTemplateSnapshot && snap.medalTemplateSnapshot.name) || "";
  return fragment ? name + "(" + fragment + ")" : name;
}

/**
 * 批量领取碎片（与 App 一致：一次 batchApply 提交全部）；失败则**真的**逐个重试。
 *
 * ⚠️ 2026-09-21 修（真事故）：旧版遇到「批量里有 1 个失败」时只打了一句「逐个重试」
 * 的日志、**实际没有重试**，失败原因还被整个丢掉 —— 于是通知写「可取皆已领完」，
 * App 里那张碎片还在，只能手动领。现在返回 { claimed: [], failed: [{id,label,reason}] }，
 * 由 zeekrClaimAll 决定「下一轮再试」还是「进通知」。
 */
async function zeekrClaimDebris(ctx, debrisList) {
  if (!debrisList.length) return { claimed: [], failed: [] };
  var toCmd = function (item) {
    return {
      record: item.eventCode,
      payContent: { bubbleAssetsId: item.id },
      applyExt: { origin: item.sourceId },
    };
  };
  var labelOf = function (item) {
    return String(item.sourceId || item.sceneRemark || item.id);
  };

  var claimed = [];
  var pending = [];
  var markUnknown = function (item, reason) {
    var entry = { id: item.id, label: labelOf(item), reason: reason + "，结果未确认", unconfirmed: true };
    ctx.unconfirmedDebris = ctx.unconfirmedDebris || {};
    ctx.unconfirmedDebris[item.id] = entry;
    return entry;
  };
  var data;
  try {
    data = await zeekrPost(ctx, ZEEKR_API.claimDebris, { applyCmdList: debrisList.map(toCmd) });
  } catch (err) {
    if (err && err.zeekrAuth) throw err;
    data = { code: "NETWORK_ERROR" };
  }
  if (!data || data.code !== "000000" || Object.prototype.toString.call(data.data) !== "[object Array]" || data.data.length !== debrisList.length) {
    ctx.out("⚠️ 批量领取响应异常，结果未确认，本次不重复提交，稍后重新查询");
    return { claimed: [], failed: debrisList.map(function (item) {
      return markUnknown(item, "批量领取响应异常");
    }) };
  }
  var failed = [];
  for (var i = 0; i < data.data.length; i++) {
    var r = data.data[i], item = debrisList[i], why = zeekrFailReason(r, data.msg || "");
    if (r && r.success === true) {
      claimed.push(zeekrDebrisName(r));
      if (ctx.RT && typeof ctx.RT.monthlyReward === "function") {
        try { await ctx.RT.monthlyReward({kind:"debris", id:String(item.id || "")}); }
        catch (e) { ctx.out("⚠️ 本月碎片统计记录失败，请查看青龙存储权限"); }
      }
    }
    else if (!r || r.success !== false || /处理中|请勿重复|已核销/.test(why)) failed.push(markUnknown(item, "批量单项状态不明"));
    else pending.push({ item: item, reason: why });
  }
  if (pending.length) ctx.out("⚠️ 批量领取有 " + pending.length + " 个失败，改为逐个重试");

  for (var p = 0; p < pending.length; p++) {
    var it = pending[p].item;
    var one;
    try { one = await zeekrPost(ctx, ZEEKR_API.claimDebris, { applyCmdList: [toCmd(it)] }); }
    catch (err) { if (err && err.zeekrAuth) throw err; one = { code: "NETWORK_ERROR" }; }
    var arr = one && one.data;
    var isArr = Object.prototype.toString.call(arr) === "[object Array]";
    if (!one || one.code !== "000000" || !isArr || arr.length !== 1 || !arr[0] || typeof arr[0].success !== "boolean" || /处理中|请勿重复|已核销/.test(zeekrFailReason(arr[0], one.msg || ""))) {
      failed.push(markUnknown(it, "单项领取响应异常"));
      continue;
    }
    var anyOk = false;
    if (one.code === "000000" && isArr) {
      for (var q = 0; q < arr.length; q++) {
        if (arr[q] && arr[q].success) {
          anyOk = true;
          claimed.push(zeekrDebrisName(arr[q]));
          if (ctx.RT && typeof ctx.RT.monthlyReward === "function") {
            try { await ctx.RT.monthlyReward({kind:"debris", id:String(it.id || "")}); }
            catch (e) { ctx.out("⚠️ 本月碎片统计记录失败，请查看青龙存储权限"); }
          }
        }
      }
    }
    if (!anyOk) {
      var why = zeekrFailReason(
        isArr && arr.length ? arr[0] : null,
        one.msg || pending[p].reason
      );
      ctx.out("❌ 碎片领取失败（" + labelOf(it) + "）: " + why);
      failed.push({ id: it.id, label: labelOf(it), reason: why });
    }
    await zeekrSleep(zeekrRand(800, 1500));
  }
  if (claimed.length) ctx.out("🧩 碎片奖励: " + claimed.join("、"));
  return { claimed: claimed, failed: failed };
}

/* 领取能量球。返回 { val, failed }（失败要能被重试/上报，不能再静默吞掉）。 */
async function zeekrClaimSevenDayLottery(ctx, lotteryList) {
  if (!lotteryList.length) return { claimed: [], failed: [] };
  var claimed = [];
  var failed = [];
  for (var i = 0; i < lotteryList.length; i++) {
    var item = lotteryList[i];
    var label = String(item.sourceId || item.sceneRemark || "七日连签抽奖球");
    var data = await zeekrPost(ctx, ZEEKR_API.claimSevenDayLottery, {
      record: ZEEKR_RECORD_SEVEN_DAY_LOTTERY,
      fixedZgreenAssetId: item.id,
      optional: { mappingMsg: true },
    });
    var ok = data.code === "000000" && data.data && data.data.success;
    if (ok) {
      var prize =
        (data.data.invoice &&
          data.data.invoice.materialSnapshot &&
          data.data.invoice.materialSnapshot.name) ||
        "七日连签奖励";
      claimed.push(prize);
      if (ctx.RT && typeof ctx.RT.monthlyReward === "function") {
        try { await ctx.RT.monthlyReward({ kind: "seven", id: String(item.id || ""), prize: String(prize) }); }
        catch (e) { ctx.out("⚠️ 本月极值统计记录失败，请查看青龙存储权限"); }
      }
      ctx.out("🎁 七日连签奖励已领: " + prize);
    } else {
      var why = zeekrFailReason(data.data, data.msg || "七日连签领取失败");
      ctx.out("❌ 七日连签奖励领取失败（" + label + "）: " + why);
      failed.push({ id: item.id, label: label, reason: why });
    }
    await zeekrSleep(zeekrRand(1000, 2000));
  }
  return { claimed: claimed, failed: failed };
}

// 0/off disables reservation; malformed input fails safe to 2000g.
function zeekrWalkThreshold(raw) {
  var s = String(raw == null ? "" : raw).trim().toLowerCase();
  if (/^(0|off|false|no)$/.test(s)) return 0;
  if (!/^[1-9]\d{0,4}$/.test(s)) return 2000;
  var n = Number(s);
  return n <= 10000 ? n : 2000;
}

// Minimal sum >= threshold, using immutable backtracking nodes and O(threshold) memory.
// Null means values are invalid and must be deferred rather than spent.
function zeekrSelectWalkBalls(list, threshold) {
  if (!threshold) return list.slice();
  var paths = new Array(threshold), best = null, bestSum = Infinity, total = 0;
  paths[0] = { previous: null, index: -1 };
  for (var i = 0; i < list.length; i++) {
    var raw = list[i] && list[i].val;
    if (!list[i] || !list[i].id || (typeof raw !== "number" && typeof raw !== "string") || !/^\d+$/.test(String(raw))) return null;
    var value = Number(raw);
    if (!Number.isSafeInteger(value) || value < 0 || value > Number.MAX_SAFE_INTEGER - total) return null;
    total += value;
    if (!value) continue;
    for (var s = threshold - 1; s >= 0; s--) {
      if (!paths[s]) continue;
      var sum = s + value;
      if (sum >= threshold) {
        if (sum < bestSum) { bestSum = sum; best = { previous: paths[s], index: i }; }
      } else if (!paths[sum]) paths[sum] = { previous: paths[s], index: i };
    }
  }
  if (total < threshold || !best) return [];
  var selected = [];
  while (best && best.index >= 0) { selected.push(list[best.index]); best = best.previous; }
  return selected.reverse();
}

function zeekrCarbonTaskState(tasks) {
  var matches = (tasks || []).filter(function (t) { return t && t.name === "减碳2000g"; });
  if (matches.length !== 1) return "unknown";
  var d = matches[0].taskTakeDTO || {}, current = d.currentComplete, max = d.maxCompleteLimit;
  if (current === null || current === undefined || max === null || max === undefined || !/^\d+$/.test(String(current)) || !/^[1-9]\d*$/.test(String(max))) return "unknown";
  return Number(current) >= Number(max) ? "done" : "pending";
}

async function zeekrClaimWalk(ctx, walkList) {
  if (!walkList.length) return { val: 0, failed: [] };
  var total = 0;
  var failed = [];
  for (var i = 0; i < walkList.length; i++) {
    var it = walkList[i];
    var val = Number(it.val) || 0;
    var data = await zeekrPost(ctx, ZEEKR_API.claimWalk, { energyIds: [it.id] });
    if (data.code === "000000") {
      total += val;
      ctx.out("♻️ 能量球已领: +" + val);
    } else {
      var why = (data.msg || JSON.stringify(data)) + "";
      ctx.out("❌ 能量球领取失败（" + val + "g）: " + why);
      failed.push({ id: it.id, label: val + "g 能量球", reason: why.slice(0, 160) });
    }
    await zeekrSleep(zeekrRand(800, 1500));
  }
  return { val: total, failed: failed };
}

/* 领取极值。返回 { val, failed }。 */
async function zeekrClaimIntegral(ctx, integralList) {
  if (!integralList.length) return { val: 0, failed: [] };
  var total = 0;
  var failed = [];
  for (var i = 0; i < integralList.length; i++) {
    var it = integralList[i];
    var val = it.val || 0;
    var data = await zeekrPost(ctx, ZEEKR_API.claimIntegral, {
      energyIds: [it.id],
    });
    if (data.code === "000000") {
      total += val;
      if (ctx.RT && typeof ctx.RT.monthlyReward === "function") {
        try { await ctx.RT.monthlyReward({ kind: "integral", id: String(it.id || ""), value: val,
          source: [it.sourceId, it.sceneRemark, it.sceneCode, it.eventCode].filter(Boolean).join(" ") }); }
        catch (e) { ctx.out("⚠️ 本月极值统计记录失败，请查看青龙存储权限"); }
      }
      ctx.out("🏆 极值已领: +" + val);
    } else {
      var why = (data.msg || JSON.stringify(data)) + "";
      ctx.out("❌ 极值领取失败（" + val + "）: " + why);
      failed.push({ id: it.id, label: val + " 极值", reason: why.slice(0, 160) });
    }
    await zeekrSleep(zeekrRand(800, 1500));
  }
  return { val: total, failed: failed };
}

function zeekrParseWaits(str) {
  var parts = String(str || "").split(",");
  var out = [];
  for (var i = 0; i < parts.length; i++) {
    var n = parseFloat(parts[i]);
    if (!isNaN(n) && n > 0) out.push(Math.round(n * 1000));
  }
  return out.length ? out : [45000, 60000, 75000, 60000];
}

/**
 * 领取循环：先领能量球 → 领极值 → 批量领碎片 → 复查。
 * 顺序不能反：能量球入账会让「减碳2000g」任务达标，进而生成新碎片。
 * 奖励是异步入账的（1~3 分钟），所以：
 *   poll=0（默认）：只查一轮，把「延迟入账的补领」交给 10 分钟后的第二条 cron（ZEEKR_MODE=claim）
 *   poll=1        ：按 WAITS / SETTLE / MAX 做时间窗口轮询（客户端超时必须放宽到 ≥ MAX）
 */
async function zeekrClaimAll(ctx, cfg) {
  var waits = zeekrParseWaits(cfg.waits);
  var silentRounds = 3;
  var minSettleMs = cfg.settle * 1000;
  var maxMs = cfg.max * 1000;
  var startedAt = Date.now();
  var claimed = {};
  var attempts = {}; /* id → 已尝试次数：失败项下一轮再试，不再"领之前就记成已领" */
  var failedMap = {}; /* id → { id, label, reason } */
  ctx.unconfirmedDebris = ctx.unconfirmedDebris || {};
  for (var unknownId in ctx.unconfirmedDebris) if (Object.prototype.hasOwnProperty.call(ctx.unconfirmedDebris, unknownId)) failedMap[unknownId] = ctx.unconfirmedDebris[unknownId];
  var maxAttempts = 3;
  var debrisCount = 0,
    lotteryCount = 0,
    walkVal = 0,
    integralVal = 0,
    emptyStreak = 0,
    round = 0,
    lastClaimAt = 0;
  var conclusion = "";
  var deferredNote = "", carbonState = null, threshold = cfg.walkThreshold == null ? 0 : cfg.walkThreshold;
  var fresh = function (list) {
    var out = [];
    for (var i = 0; i < list.length; i++)
      if (!Object.prototype.hasOwnProperty.call(claimed, list[i].id))
        out.push(list[i]);
    return out;
  };
  /* 本轮还能尝试的项（每项最多 maxAttempts 次） */
  var bump = function (list) {
    var todo = [];
    for (var i = 0; i < list.length; i++) {
      var key = list[i].id;
      var n = (attempts[key] || 0) + 1;
      attempts[key] = n;
      if (n <= maxAttempts) todo.push(list[i]);
    }
    return todo;
  };
  /* 只有**确实领到**的项才记成已领（旧版领之前就记，失败后永不重试） */
  var settle = function (list, failList) {
    for (var i = 0; i < list.length; i++) {
      var bad = false;
      for (var j = 0; j < (failList || []).length; j++) {
        if (failList[j].id === list[i].id) {
          bad = true;
          break;
        }
      }
      if (!bad) {
        claimed[list[i].id] = 1;
        delete failedMap[list[i].id];
      }
    }
  };

  while (true) {
    round++;
    var got = await zeekrGetUncollected(ctx);
    var d = fresh(got.debrisList).filter(function (item) { return !Object.prototype.hasOwnProperty.call(ctx.unconfirmedDebris, item.id); });
    var w = fresh(got.walkList);
    var g = fresh(got.integralList);
    var l = fresh(got.lotteryList);
    var elapsed = Date.now() - startedAt;

    var wSel = w;
    if (threshold && w.length) {
      if (carbonState === null) {
        try { carbonState = zeekrCarbonTaskState(await zeekrGetTasks(ctx)); }
        catch (err) { carbonState = "unknown"; }
      }
      var remaining = Math.max(0, threshold - (ctx.carbonClaimedThisRun || 0));
      var selected = carbonState === "pending" && remaining > 0 ? zeekrSelectWalkBalls(w, remaining) : [];
      var sum = 0;
      for (var wi = 0; wi < w.length; wi++) sum += Number(w[wi].val) || 0;
      if (selected === null) { selected = []; deferredNote = "能量球数据异常，暂不领取"; }
      else if (carbonState === "unknown") deferredNote = "减碳任务状态未确认，能量球暂不领取";
      else if (carbonState === "done" || !remaining) deferredNote = "今日减碳任务已完成或本次已达门槛，保留 " + w.length + " 个能量球";
      else if (!selected.length) deferredNote = "能量球 " + w.length + " 个共 " + sum + "g，未达 " + threshold + "g，继续积攒";
      else deferredNote = selected.length < w.length ? "其余 " + (w.length - selected.length) + " 个能量球保留" : "";
      wSel = selected;
    }
    var wTry = bump(wSel),
      gTry = bump(g),
      dTry = bump(d),
      lTry = bump(l);

    if (!wTry.length && !gTry.length && !dTry.length && !lTry.length) {
      if (d.length || wSel.length || g.length || l.length) {
        /* 延后保留的能量不属于领取失败。 */
        var left = d.concat(wSel).concat(g).concat(l);
        for (var a1 = 0; a1 < left.length; a1++) {
          if (!failedMap[left[a1].id]) {
            failedMap[left[a1].id] = {
              id: left[a1].id,
              label: String(left[a1].sourceId || left[a1].sceneRemark || left[a1].id),
              reason: "重试 " + maxAttempts + " 次仍未领到",
            };
          }
        }
        conclusion =
          "⚠️ 仍有 " +
          zeekrCountKeys(failedMap) +
          " 项未领到（每项已重试 " +
          maxAttempts +
          " 次）";
        break;
      }
      emptyStreak++;
      var sinceClaim = Date.now() - (lastClaimAt || startedAt);
      if (!cfg.poll || (emptyStreak >= silentRounds && sinceClaim >= minSettleMs)) {
        if (zeekrCountKeys(failedMap)) {
          var fparts = [];
          var flist = zeekrFailedList(failedMap);
          for (var f1 = 0; f1 < flist.length; f1++)
            fparts.push(flist[f1].label + "(" + flist[f1].reason + ")");
          conclusion =
            "⚠️ 复查结束，但仍有 " + flist.length + " 项领取失败：" + fparts.join("、");
        } else {
          conclusion = deferredNote ? "ℹ️ 能量球暂不领取" : cfg.poll
            ? "✅ 复查确认：可取皆已领完（共 " +
              round +
              " 轮 / " +
              Math.round(elapsed / 1000) +
              "s）"
            : "✅ 本次查询无待领取奖励";
        }
        break;
      }
      var waitTry =
        waits[Math.max(0, Math.min(emptyStreak - 1, waits.length - 1))];
      if (elapsed + waitTry > maxMs) {
        conclusion =
          "⏰ 观察到 " + Math.round(elapsed / 1000) + "s，到领取窗口上限，结束复查";
        break;
      }
      ctx.vlog("第 " + round + " 轮暂无可领（已观察 " + Math.round(elapsed / 1000) + "s）...");
    } else {
      /* ⚠️ 2026-09-21 修：旧版在**领取之前**就把 id 记进 claimed，一次失败就永不重试，
         列表还会被过滤成空 → 打出「✅ 可取皆已领完」而东西仍在。 */
      var rw = await zeekrClaimWalk(ctx, wTry);
      walkVal += Number(rw.val) || 0;
      ctx.carbonClaimedThisRun = (ctx.carbonClaimedThisRun || 0) + (Number(rw.val) || 0);
      settle(wTry, rw.failed);
      zeekrMergeFailed(failedMap, rw.failed);

      var rg = await zeekrClaimIntegral(ctx, gTry);
      integralVal += rg.val || 0;
      settle(gTry, rg.failed);
      zeekrMergeFailed(failedMap, rg.failed);

      var rd = await zeekrClaimDebris(ctx, dTry);
      debrisCount += (rd.claimed || []).length;
      settle(dTry, rd.failed);
      zeekrMergeFailed(failedMap, rd.failed);

      var rl = await zeekrClaimSevenDayLottery(ctx, lTry);
      lotteryCount += (rl.claimed || []).length;
      settle(lTry, rl.failed);
      zeekrMergeFailed(failedMap, rl.failed);

      emptyStreak = 0;
      lastClaimAt = Date.now();
    }

    if (!cfg.poll) {
      var nfail = zeekrCountKeys(failedMap);
      conclusion = nfail
        ? "⚠️ 未领净 " + nfail + " 项（稍后的「只领取」任务会再试）"
        : "✅ 已领取一轮（延迟入账的奖励由稍后的「只领取」任务补上）";
      break;
    }

    var wait = waits[Math.max(0, Math.min(emptyStreak - 1, waits.length - 1))];
    if (Date.now() - startedAt + wait > maxMs) {
      conclusion = "⏰ 到领取窗口上限，结束复查";
      break;
    }
    ctx.vlog(Math.round(wait / 1000) + "s 后复查（新奖励可能还在入账路上）...");
    await zeekrSleep(wait);
  }

  if (conclusion) ctx.out(conclusion);
  if (deferredNote) ctx.out("⏳ " + deferredNote);
  return {
    deferredEnergy: deferredNote,
    debrisCount: debrisCount,
    lotteryCount: lotteryCount,
    walkVal: walkVal,
    integralVal: integralVal,
    rounds: round,
    failed: zeekrFailedList(failedMap),
  };
}

/* ---------------- 主流程 ---------------- */

async function zeekrMain(RT) {
  var cfg = zeekrLoadConfig(RT);
  var lines = [];
  var ctx = {
    RT: RT,
    token: cfg.token,
    accountId: "",
    deviceId: "",
    appVersion: cfg.appver || "",
    out: function (msg) {
      lines.push("[极氪签到] " + msg);
      RT.log("[极氪签到] " + msg);
    },
    vlog: function (msg) {
      if (cfg.verbose) RT.log("[极氪签到·明细] " + msg);
    },
    ok: true,
  };
  var title =
    "✅ 极氪签到" + (cfg.tag ? "（" + cfg.tag + "）" : "");

  var send = function () {
    if (!cfg.notify) return;
    if (RT.notify) {
      try {
        RT.notify(title, lines.join("\n"));
      } catch (e) {}
    }
  };

  if (!cfg.token) {
    ctx.ok = false;
    title = "❌ 极氪签到失败" + (cfg.tag ? "（" + cfg.tag + "）" : "");
    ctx.out(
      RT.tokenHint ||
        "❌ 缺少 Token：这台设备上还没有可用的 Bearer Token（各客户端的获取方式见 README）"
    );
    send();
    return { ok: false, lines: lines };
  }

  var info = zeekrParseToken(cfg.token);
  ctx.accountId = info.accountId;
  ctx.loginDeviceId = info.deviceId;
  ctx.sourcePlatform = info.sourcePlatform; // JWT issuer platform, not RT.platform (client runtime).
  ctx.deviceId = cfg.deviceId;
  ctx.nativeDeviceId = info.deviceId;
  // APP_SECRET alone never changes identity (particularly for WEB_PC JWTs).
  ctx.nativeEnabled = !!(cfg.native && cfg.appSecret && info.sourcePlatform !== "WEB_PC" && info.deviceId && info.deviceId !== "0");
  ctx.nativeRequests = ctx.nativeEnabled && cfg.nativeRequests;
  ctx.appSecret = cfg.appSecret;
  ctx.phoneModel = cfg.phoneModel;
  ctx.iosVersion = cfg.iosVersion;
  ctx.ua = cfg.ua;
  ctx.pageContext = cfg.pageContext;
  ctx.readWait = cfg.readWait;
  // Shared ceiling for added page-context HTTP and READWAIT/DELAY only.
  // Existing core requests/polling retain their explicit user-controlled limits.
  ctx.optionalRemainingMs = RT.platform === "Quantumult X" ? 5000 :
    /^(Node|青龙|Qinglong)$/i.test(RT.platform) ? 120000 : 15000;

  if (cfg.tokens.length > 1) {
    ctx.out("⚠️ 检测到 " + cfg.tokens.length + " 个 Token，本脚本只用第 1 个（多账号请用青龙版）");
  }
  if (!info.deviceId) {
    ctx.ok = false;
    title = "❌ 极氪签到失败" + (cfg.tag ? "（" + cfg.tag + "）" : "");
    ctx.out("❌ JWT 里没有设备 ID（accountLoginInfoDTO.lastLoginDeviceId），Token 可能不完整");
    send();
    return { ok: false, lines: lines };
  }

  ctx.out(
    zeekrNowCST() +
      " | 账号: " +
      info.accountId +
      " | 客户端: " +
      RT.platform
  );
  ctx.out("Token 来源: " + (RT.tokenSource || "env") +
    " | 签发平台: " + (["WEB_PC", "IOS", "ANDROID"].indexOf(info.sourcePlatform) >= 0 ? info.sourcePlatform : "未知"));
  ctx.out(
    "Token 过期: " +
      (info.exp ? zeekrCSTDate(info.exp) : "未知") +
      " (剩余 " +
      info.daysLeft +
      " 天)"
  );
  if (info.exp && info.exp <= Date.now()) {
    ctx.ok = false;
    title = "❌ 极氪签到失败（Token 过期）" + (cfg.tag ? "（" + cfg.tag + "）" : "");
    ctx.out("❌ Token 已过期，请重新抓包更新");
    send();
    return { ok: false, lines: lines };
  }
  if (info.daysLeft < 7) ctx.out("⚠️ Token 即将过期，请尽快更新！");

  // App 版本号：默认查 iTunes（失败退回 4.9.33），可用 APPVER 直接指定跳过查询
  if (!ctx.appVersion) {
    try {
      var vres = await RT.http({
        method: "GET",
        url: "https://itunes.apple.com/cn/lookup?id=1570277888",
        headers: {},
        body: null,
        timeoutMs: 8000,
      });
      var vjson = JSON.parse(vres.body || "{}");
      ctx.appVersion =
        (vjson.results && vjson.results[0] && vjson.results[0].version) || "4.9.33";
    } catch (e) {
      ctx.appVersion = "4.9.33";
    }
  }
  ctx.vlog("App 版本: v" + ctx.appVersion);

  try {
  await zeekrOptionalPause(ctx, cfg.delay);
  if (cfg.mode === "all" || cfg.mode === "sign") {
    var signOk = await zeekrSignIn(ctx);
    if (!signOk) {
      ctx.ok = false;
      title = "❌ 极氪签到失败（签到接口报错）" + (cfg.tag ? "（" + cfg.tag + "）" : "");
      send();
      return { ok: false, lines: lines };
    }
    var steps = zeekrResolveStepCounts(cfg.stepsRaw, cfg.dailySteps ? zeekrDailyRng(ctx.accountId) : undefined);
    var stepOff = steps === 0;
    var pushSteps = async function () {
      await zeekrSleep(zeekrRand(1200, 2200));
      return zeekrSyncWalk(ctx, steps, 20);
    };
    if (!stepOff) await pushSteps();
    await zeekrSleep(zeekrRand(1200, 2200));
    var t = await zeekrDoTasks(ctx, cfg.forceLike);
    if (t.tasks.length) ctx.vlog("📋 任务(初查): " + t.tasks.map(zeekrTaskLine).join("  "));
    ctx.stepOff = stepOff;
    ctx.pushSteps = pushSteps;
  }

  var res = { debrisCount: 0, walkVal: 0, integralVal: 0, rounds: 0 };
  if (cfg.mode === "all" || cfg.mode === "claim") {
    await zeekrSleep(zeekrRand(2000, 3500));
    res = await zeekrClaimAll(ctx, cfg);
  }

  if (cfg.mode === "all" || cfg.mode === "sign") {
    var finalTasks = await zeekrGetTasks(ctx);
    if (finalTasks.length) ctx.out("📋 任务: " + finalTasks.map(zeekrTaskLine).join("  "));
    var walkTask = null;
    for (var i = 0; i < finalTasks.length; i++)
      if (finalTasks[i].name === ZEEKR_TASK_WALK) walkTask = finalTasks[i];
    if (!ctx.stepOff && walkTask && !zeekrTaskDone(walkTask) && cfg.mode === "all") {
      ctx.out("🔁 「步行3000步」仍未达标：补报步数后重新扫描");
      await ctx.pushSteps();
      var again = await zeekrClaimAll(ctx, {
        poll: cfg.poll,
        waits: cfg.waits,
        settle: Math.min(cfg.settle, 120),
        max: cfg.max,
        walkThreshold: cfg.walkThreshold,
      });
      res = {
        deferredEnergy: again.deferredEnergy || res.deferredEnergy || "",
        debrisCount: res.debrisCount + again.debrisCount,
        lotteryCount: (res.lotteryCount || 0) + (again.lotteryCount || 0),
        walkVal: res.walkVal + again.walkVal,
        integralVal: res.integralVal + again.integralVal,
        rounds: res.rounds + again.rounds,
        failed: again.failed || [],
      };
    }
  }

  ctx.out(
    "🏁 本次领取: 碎片 " +
      res.debrisCount +
      " 个, 七日奖励 " +
      (res.lotteryCount || 0) +
      " 个, 能量球 +" +
      res.walkVal +
      ", 极值 +" +
      res.integralVal
  );
  var failures = res.failed || [];
  if (failures.length) {
    /* 还有没领掉的：正文写清楚、标题也要能一眼看出来，别再写「全部完成」 */
    var fmsg = [];
    for (var f2 = 0; f2 < failures.length; f2++)
      fmsg.push((failures[f2].label || "") + "→" + (failures[f2].reason || ""));
    ctx.out(
      "⚠️ 未领净 " + failures.length + " 项（稍后的补领任务会再试）：" + fmsg.join("；")
    );
    if (ctx.ok) title = "⚠️ 极氪签到（未领净）" + (cfg.tag ? "（" + cfg.tag + "）" : "");
  } else if (res.deferredEnergy) {
    ctx.out("✅ 其他任务处理完毕，能量球按积攒策略保留");
  } else {
    ctx.out("🎉 全部完成！");
  }
  if (typeof RT.monthlyOfficial === "function" && !ctx.authDead) {
    try { await RT.monthlyOfficial(ctx); }
    catch (e) { RT.log("[极氪签到] ⚠️ 官方月度明细查询失败，图片显示未获取"); }
  }
  send();
  return { ok: ctx.ok, lines: lines, result: res };
  } catch (err) {
    ctx.ok = false;
    title = err && err.zeekrAuth ? "❌ 极氪签到失败（认证失败）" : "❌ 极氪签到失败";
    if (cfg.tag) title += "（" + cfg.tag + "）";
    ctx.out("⛔ " + ((err && err.message) || "执行异常"));
    send();
    return { ok: false, lines: lines, authDead: !!ctx.authDead };
  }
}

/* ================= 运行时适配（QX / Loon / Stash / Surge / Node） ============ */

(function () {
  var isNode =
    typeof process !== "undefined" &&
    process.versions &&
    !!process.versions.node;
  var hasTask =
    typeof $task !== "undefined" && $task && typeof $task.fetch === "function";
  var hasHttpClient =
    typeof $httpClient !== "undefined" && $httpClient !== null;
  var platform = "Node";
  if (hasTask) platform = "Quantumult X";
  else if (hasHttpClient) {
    if (
      typeof $environment !== "undefined" &&
      $environment &&
      ($environment["stash-build"] || $environment["stash-version"])
    )
      platform = "Stash";
    else if (typeof $loon !== "undefined") platform = "Loon";
    else platform = "Loon/Stash/Surge";
  } else if (!isNode) platform = "未知客户端";

  function merge(target, obj) {
    if (!obj || typeof obj !== "object") return target;
    for (var k in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, k)) continue;
      var val = obj[k];
      if (val === undefined || val === null || val === "") continue;
      target[k] = val;
    }
    return target;
  }

  function parseArgString(str) {
    var out = {};
    str = String(str).trim();
    if (!str) return out;
    if (str.charAt(0) === "{") {
      try {
        var o = JSON.parse(str);
        if (o && typeof o === "object") return o;
      } catch (e) {}
    }
    var parts = str.split(/[&\n\r]+/);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (!p) continue;
      var idx = p.indexOf("=");
      var key = idx < 0 ? p : p.slice(0, idx).trim();
      var val = idx < 0 ? "1" : p.slice(idx + 1).trim();
      try {
        val = decodeURIComponent(val);
      } catch (e2) {}
      if (key) out[key] = val;
    }
    return out;
  }

  var env = {};
  merge(env, ZEEKR_DEFAULT_CONFIG);

  // Node / 青龙：环境变量
  if (isNode && process.env) {
    for (var pe in process.env) {
      if (!Object.prototype.hasOwnProperty.call(process.env, pe)) continue;
      if (/^ZEEKR/i.test(pe)) env[pe] = process.env[pe];
    }
  }

  // Loon / Stash / Surge：$argument
  try {
    if (typeof $argument !== "undefined" && $argument) {
      if (typeof $argument === "object") merge(env, $argument);
      else merge(env, parseArgString($argument));
    }
  } catch (e3) {}

  // Loon：$environment.params
  try {
    if (
      typeof $environment !== "undefined" &&
      $environment &&
      $environment.params
    ) {
      if (typeof $environment.params === "object")
        merge(env, $environment.params);
      else merge(env, parseArgString($environment.params));
    }
  } catch (e4) {}

  // Quantumult X：URL # 参数（不会发到服务器）
  try {
    if (
      typeof $environment !== "undefined" &&
      $environment &&
      $environment.variables
    ) {
      for (var vk in $environment.variables) {
        if (!Object.prototype.hasOwnProperty.call($environment.variables, vk))
          continue;
        var vv = $environment.variables[vk];
        if (typeof vv === "string") {
          try {
            vv = decodeURIComponent(vv);
          } catch (e5) {}
        }
        env[vk] = vv;
      }
    }
  } catch (e6) {}

  function http(o) {
    return new Promise(function (resolve, reject) {
      if (hasTask) {
        var qxReq = { url: o.url, method: o.method, headers: o.headers };
        if (o.body !== null && o.body !== undefined) qxReq.body = o.body;
        if (o.method === "GET") delete qxReq.body;
        qxReq.opts = {
          redirection: true,
          "skip-cert-verify": false,
          "auto-cookie": false,
        };
        $task.fetch(qxReq).then(
          function (r) {
            resolve({ status: r.statusCode, headers: r.headers, body: r.body });
          },
          function (e) {
            reject(
              new Error("请求失败: " + ((e && (e.error || e.message)) || e))
            );
          }
        );
        return;
      }
      if (hasHttpClient) {
        var req = { url: o.url, method: o.method, headers: o.headers };
        if (o.body !== null && o.body !== undefined) req.body = o.body;
        if (o.timeoutMs) {
          // Loon 的 $httpClient.timeout 单位是毫秒（默认 5000）。
          // Surge / Stash 沿用秒。传成 20 时 Loon 会在 20 毫秒就报 Request timeout。
          req.timeout =
            platform === "Loon"
              ? Math.max(1, Math.round(o.timeoutMs))
              : Math.max(1, Math.round(o.timeoutMs / 1000));
        }
        var fn =
          String(o.method || "GET").toUpperCase() === "GET"
            ? $httpClient.get
            : $httpClient.post;
        if (typeof fn !== "function") {
          reject(new Error("当前客户端不支持该请求方法"));
          return;
        }
        fn(req, function (err, resp, data) {
          if (err) {
            reject(new Error("请求失败: " + err));
            return;
          }
          resolve({
            status: (resp && resp.status) || 0,
            headers: (resp && resp.headers) || {},
            body: data,
          });
        });
        return;
      }
      if (isNode && typeof fetch === "function") {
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
          body:
            o.body === null || o.body === undefined ? undefined : o.body,
          signal: ctrl ? ctrl.signal : undefined,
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
      reject(new Error("当前运行环境没有可用的 HTTP 客户端"));
    });
  }

  function notify(title, body) {
    try {
      if (typeof $notify === "function") {
        $notify(title, "", body);
        return true;
      }
    } catch (e) {}
    try {
      if (
        typeof $notification !== "undefined" &&
        $notification &&
        typeof $notification.post === "function"
      ) {
        $notification.post(title, "", body);
        return true;
      }
    } catch (e2) {}
    return false;
  }

  function log(msg) {
    try {
      if (typeof console !== "undefined" && console.log) console.log(msg);
    } catch (e) {}
  }

  function finish() {
    try {
      if (typeof $done === "function") $done({});
    } catch (e) {}
  }

  /* ── 持久化存储 + Token 自动抓取 ────────────────────────────────────────
   * rewrite/HTTP 脚本上下文（App 请求经 MITM 时触发）：把请求头里的
   * Authorization 存进客户端持久化存储（键名 zeekr_val，与常见极氪脚本通用），
   * 之后定时任务不填 TOKEN 也能跑。
   * 定时任务上下文：env 里没 Token 就用存储里的兜底。
   * ─────────────────────────────────────────────────────────────────── */
  var ZEEKR_STORE_KEY = "zeekr_val";

  function storeRead() {
    try {
      if (typeof $persistentStore !== "undefined" && $persistentStore && $persistentStore.read)
        return $persistentStore.read(ZEEKR_STORE_KEY);
    } catch (e) {}
    try {
      if (typeof $prefs !== "undefined" && $prefs && $prefs.valueForKey)
        return $prefs.valueForKey(ZEEKR_STORE_KEY);
    } catch (e2) {}
    return null;
  }
  function storeWrite(val) {
    try {
      if (typeof $persistentStore !== "undefined" && $persistentStore && $persistentStore.write) {
        $persistentStore.write(val, ZEEKR_STORE_KEY);
        return true;
      }
    } catch (e) {}
    try {
      if (typeof $prefs !== "undefined" && $prefs && $prefs.setValueForKey) {
        $prefs.setValueForKey(val, ZEEKR_STORE_KEY);
        return true;
      }
    } catch (e2) {}
    return false;
  }
  /** 读一个布尔型参数（大小写不敏感、前缀 ZEEKR_ 可有可无） */
  function envFlag(name, def) {
    for (var k in env) {
      if (!Object.prototype.hasOwnProperty.call(env, k)) continue;
      if (zeekrNormKey(k) !== name) continue;
      var v = String(env[k]).trim().toLowerCase();
      if (v === "" || v === "0" || v === "false" || v === "off" || v === "no") return false;
      // 插件参数没被替换（如 ${CAPDEBUG}）时按默认值处理，别把占位符当成 true
      if (v.charAt(0) === "$" || v.charAt(0) === "<") return def;
      return true;
    }
    return def;
  }

  var scriptType = "";
  try {
    if (typeof $script !== "undefined" && $script && $script.type)
      scriptType = String($script.type);
  } catch (eS) {}
  var inRewrite = /request|response|http/i.test(scriptType)
    ? true
    : !scriptType && typeof $request !== "undefined" && !!$request && !!$request.headers;

  if (inRewrite) {
    // Capture control only: never erase saved credentials or gate scheduled tasks.
    if (!envFlag("CAPTURE", true)) {
      log("[极氪签到] 抓取 Token：关（v3.3.1）；保留已保存凭据与签到定时");
      finish();
      return;
    }
    var rawHeaders = ($request && $request.headers) || {};
    var lower = {};
    for (var hk in rawHeaders) {
      if (!Object.prototype.hasOwnProperty.call(rawHeaders, hk)) continue;
      lower[String(hk).toLowerCase()] = rawHeaders[hk];
    }
    var auth = lower["authorization"] || lower["Authorization"] || "";
    var capDebug = envFlag("CAPDEBUG", false);
    var showTokFlag = envFlag("CAPSHOW", true);
    if (capDebug) {
      var u = String(($request && $request.url) || "");
      notify(
        "🔍 极氪抓取调试（命中一条请求）",
        ($request && $request.method ? $request.method : "?") +
          " " +
          u.replace(/^https?:\/\/[^/]+/, "") +
          "\n" +
          (auth ? "带 Authorization ✓" : "没有 Authorization ✗") +
          "\n（把 CAPDEBUG 关掉就不会再弹）"
      );
    }
    if (auth && /^Bearer\s/i.test(String(auth))) {
      var prev = zeekrTokenFromStore(storeRead());
      var back = prev;
      var capturedDevice = lower["device_id"] == null ? "" : String(lower["device_id"]);
      var oldDevice = zeekrDeviceIdFromStore(storeRead());
      if (prev !== auth || (capturedDevice && capturedDevice !== oldDevice)) {
        storeWrite(
          JSON.stringify({
            authorization: auth,
            device_id: capturedDevice || (prev === auth ? oldDevice : ""),
            ts: Date.now(),
          })
        );
        // 回读一次，确认真的写进去了（有些客户端在 request 脚本里不允许写存储）
        back = zeekrTokenFromStore(storeRead());
      }
      var ti = zeekrParseToken(auth);
      var tip =
        "账号 " +
        (ti.accountId || "未知") +
        "，有效期至 " +
        (ti.exp ? zeekrCSTDate(ti.exp) : "未知") +
        "（剩余 " +
        ti.daysLeft +
        " 天）";
      var stored = back === auth;
      var ruleName = "";
      try {
        if (typeof $script !== "undefined" && $script && $script.name) ruleName = String($script.name);
      } catch (e) {}
      log(
        "[极氪签到] 🔐 已抓取 Token: " +
          tip +
          (stored ? "（已存 ✓）" : "（⚠️ 存储写入失败）") +
          (ruleName ? " 规则:" + ruleName : "")
      );
      var captureNotice = prev !== auth || capDebug;
      // Loon's capture switch must also confirm an already-saved Token.
      // Batch repeated API hits without changing other clients' notification policy.
      var captureNoticeAt = Date.now();
      if (platform === "Loon" && !captureNotice) {
        var previousNoticeAt = 0;
        try {
          previousNoticeAt = Number($persistentStore.read("zeekr_loon_cap_notice_at")) || 0;
        } catch (e) {}
        captureNotice = !previousNoticeAt || captureNoticeAt - previousNoticeAt >= 60000 || captureNoticeAt < previousNoticeAt;
      }
      if (captureNotice) {
        if (platform === "Loon") {
          try {
            $persistentStore.write(String(captureNoticeAt), "zeekr_loon_cap_notice_at");
          } catch (e) {}
        }
        var body =
          tip +
          "\n" +
          (stored ? "已存入客户端持久化存储 ✓，定时任务会自动使用" : "⚠️ 存储写入失败：定时任务无法自动使用，请改用参数手填 TOKEN") +
          (ruleName ? "\n触发规则：" + ruleName : "");
        if (showTokFlag) {
          body +=
            "\n\n青龙等无法自动抓取的平台，把这行复制过去当 Token：\n" + auth;
          // Full credentials stay in configured capture notifications only, never logs.
        }
        notify("✅ 极氪 Token 已自动保存", body);
      }
    } else {
      log("[极氪签到] ⚠️ 这条请求没有 Authorization 头，未抓取");
    }
    finish();
    return;
  }

  var tokenSource = zeekrSelectStoredConfig(env, storeRead());
  if (tokenSource === "missing") log("[极氪签到] ⚠️ 缺少 Token：请显式配置 TOKEN/ZEEKR_TOKEN，或打开极氪 App 抓取");

  var RT = {
    platform: platform,
    tokenHint:
      "❌ 缺少 Token：请在客户端参数的 TOKEN/ZEEKR_TOKEN 里填 Bearer Token（或先打开极氪 App 抓一次）",
    tokenSource: tokenSource,
    env: env,
    http: http,
    notify: notify,
    log: log,
    finish: finish,
  };

  zeekrMain(RT)
    .then(function (r) {
      RT.finish();
      if (isNode && r && r.ok === false) process.exit(1);
    })
    .catch(function (err) {
      var msg = "❌ 执行异常: " + ((err && err.message) || String(err));
      log("[极氪签到] " + msg);
      notify("❌ 极氪签到异常", msg);
      RT.finish();
      if (isNode) process.exit(1);
    });
})();
