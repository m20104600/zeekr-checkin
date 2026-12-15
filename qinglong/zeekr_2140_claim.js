/*
new Env("极氪签到·晚间补领");
cron: 40 21 * * *
40 21 * * * zeekr_2140_claim.js
青龙订阅适配 v3.5.6；默认时区 UTC+8。
生成文件，请勿直接修改；时间在青龙定时任务中编辑。
*/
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
var ZEEKR_QL_SCHEDULE = {"mode": "claim", "tag": "晚间场·补领"};

/* ================= 以下为逻辑，一般不需要修改 ================= */

/* ==========================================================================
 * 极氪签到 · 核心逻辑（运行时无关）
 * 本文件由 build.py 内联进各个客户端模板，不要单独运行。
 * 依赖注入：RT = { platform, env, http(), notify(), log(), finish() }
 * ========================================================================== */

var ZEEKR_PORT_VERSION = "3.5.6";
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

/* Qinglong-only chart/photo delivery. Injected at build time. */
var ZEEKR_QL_CHART_SOURCE = "#!/usr/bin/env python3\n\"\"\"Qinglong chart renderer: JSON on stdin, PNG on stdout; no network access.\"\"\"\nimport sys, os, json, math\nfrom PIL import Image, ImageDraw, ImageFont\nspec=json.load(sys.stdin)\nrows=spec['accounts']\nif not rows: raise ValueError('empty chart')\nfont=os.environ.get('ZEEKR_CHART_FONT','/ql/data/scripts/.zeekr-chart-runtime/font.ttf')\nif not os.path.isfile(font): raise RuntimeError('chart font missing')\ncache={}\ndef F(n):\n    if n not in cache:\n        face=ImageFont.truetype(font,n)\n        try: face.set_variation_by_name('Regular')\n        except (OSError, ValueError, AttributeError): pass\n        cache[n]=face\n    return cache[n]\n# Keep both photos the same size, widening the plot beyond 15 columns.\ncapacity=max(len(rows),math.ceil(spec.get('total',len(rows))/spec.get('pages',1)))\nW,H=1800+100*max(0,capacity-15),2406\nif W+H>10000: raise ValueError('photo too large')\nim=Image.new('RGB',(W,H),'#f2f5fa'); d=ImageDraw.Draw(im)\ndef text(pos,s,size=30,fill='#17243b',anchor=None,stroke=0):\n    d.text(pos,str(s),font=F(size),fill=fill,anchor=anchor,stroke_width=stroke,stroke_fill=fill)\ndef mask_name(value):\n    name=str(value or '').strip()\n    return name[0]+'**' if len(name)>1 else '*'\ndef fit(s,width,size):\n    s=str(s)\n    if d.textlength(s,font=F(size))<=width: return s\n    while s and d.textlength(s+'\u2026',font=F(size))>width: s=s[:-1]\n    return s+'\u2026'\nfor dy in (7,4): d.rounded_rectangle((60,38+dy,W-60,222+dy),radius=28,fill='#e3eaf3')\nd.rounded_rectangle((60,38,W-60,222),radius=28,fill='white',outline='#dce5f0',width=2)\nd.rounded_rectangle((99,80,170,151),radius=20,fill='#315ee7')\ntext((134,90),'Z',46,'white',anchor='ma')\ntext((195,70),'ZEEKR',49,'#14233a',stroke=1)\ntext((195,139),fit('\u7b7e\u5230\u62a5\u544a \u00b7 '+spec.get('tag','\u7b7e\u5230'),900,31),31,'#41516b')\ntext((W-102,89),fit(spec.get('time',''),1000,30),30,'#31425c',anchor='ra')\ncount=str(spec.get('total',len(rows)))+' \u4e2a\u8d26\u53f7'\nif spec.get('pages',1)>1: count+='  \u00b7  '+str(spec['page'])+'/'+str(spec['pages'])\ntext((W-102,143),count,26,'#586a83',anchor='ra')\npanels=[('\u788e\u7247','\u672c\u6708\u811a\u672c\u8bb0\u5f55','frag','\u4e2a','#008f82'),('\u80fd\u91cf','\u672c\u6b21\u9886\u53d6','energy','g','#2464d9'),('\u6781\u503c','\u672c\u6708\u5230\u8d26','extreme','KR','#7952c7'),('\u4e03\u65e5\u6781\u503c','\u672c\u6708\u5230\u8d26','week','KR','#cc761a'),('\u6781\u5206','\u672c\u6708\u5230\u8d26','points','\u5206','#bc456a')]\nfor row,(title,subtitle,key,unit,color) in enumerate(panels):\n    top=248+row*406\n    d.rounded_rectangle((60,top+5,W-60,top+385),radius=26,fill='#e3eaf3')\n    d.rounded_rectangle((60,top,W-60,top+380),radius=26,fill='white',outline='#dce5f0',width=2)\n    d.rounded_rectangle((98,top+35,108,top+76),radius=5,fill=color)\n    text((126,top+27),title,38,'#14233a',stroke=1)\n    text((126+len(title)*39,top+37),'  /  '+subtitle,27,'#53647e')\n    text((W-108,top+39),'\u5355\u4f4d '+unit,25,'#53647e',anchor='ra')\n    left,right=155,W-140; y0=top+238; ytop=top+112\n    vals=[a.get(key) for a in rows if isinstance(a.get(key),(int,float)) and not isinstance(a.get(key),bool) and math.isfinite(a.get(key)) and a.get(key)>=0]\n    maximum=max(vals,default=0)\n    for j in range(3):\n        y=round(y0-(y0-ytop)*j/2); d.line((left-25,y,right+25,y),fill='#dfe6ef',width=2)\n    stride=(right-left)/len(rows)\n    for i,a in enumerate(rows):\n        xc=int(left+stride*(i+.5)); val=a.get(key)\n        unknown=not isinstance(val,(int,float)) or isinstance(val,bool) or not math.isfinite(val) or val<0\n        h=0 if unknown or maximum==0 else round(110*val/maximum)\n        if h: d.rounded_rectangle((xc-23,y0-h,xc+23,y0),radius=7,fill=color)\n        elif not unknown: d.ellipse((xc-5,y0-5,xc+5,y0+5),fill='#70829a')\n        marked=(key=='week' and a.get('week_unknown')) or (key=='extreme' and a.get('extreme_unknown'))\n        label='?' if unknown else str(val)+('*' if marked else '')\n        label=fit(label,stride-4,30)\n        bounds=d.textbbox((0,0),label,font=F(30))\n        lx=xc-d.textlength(label,font=F(30))/2\n        ly=y0-h-12-bounds[3]\n        text((int(lx),int(ly)),label,30,'#9a4910' if unknown or marked else '#172c47')\n        text((xc,y0+13),f\"{a['index']:02d}\",25,'#465a76',anchor='ma')\n        text((xc,y0+51),fit(mask_name(a.get('name')),stride-7,24),24,'#344761',anchor='ma')\ntext((90,2308),'? = \u6570\u636e\u672a\u83b7\u53d6\uff1b\u788e\u7247\u4ece\u65b0\u7248\u672c\u5f00\u59cb\u8bb0\u5f55\uff0c\u5386\u53f2\u53ef\u80fd\u4e0d\u5b8c\u6574\u3002',26,'#6d4c11')\ntext((90,2346),'\u6781\u503c\u4e0e\u6781\u5206\u4e3a\u5b98\u65b9\u672c\u6708\u5230\u8d26\uff1b\u4e03\u65e5\u6781\u503c\u5df2\u5305\u542b\u5728\u6781\u503c\u603b\u6570\u4e2d\u3002',25,'#475b76')\nim.save(sys.stdout.buffer,format='PNG',optimize=True)\n";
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
