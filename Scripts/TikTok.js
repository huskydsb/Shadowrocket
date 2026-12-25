// TikTok 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/tiktok.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("TikTok 检测结果", "", msg);
    }
    __origDone({ title: "TikTok 检测结果", content: msg });
  };
})();
// [检测过程日志] 自动注入：记录每步请求、响应与判定，随结果 steps 返回前端日志
var __steps = [], __t0 = Date.now();
function __log(m) { __steps.push("[" + ((Date.now() - __t0) / 1000).toFixed(2) + "s] " + m); }
(function () {
  function wrap(name, fn) {
    return function (opts, cb) {
      var url = (opts && opts.url) || String(opts);
      __log(name + " " + url);
      var t = Date.now();
      return fn.call($httpClient, opts, function (err, resp, data) {
        __log("→ " + (err ? "请求错误 " + err : "HTTP " + (resp && resp.status)) +
          "，" + (Date.now() - t) + "ms" + (data ? "，响应 " + String(data).length + " 字节" : "，无响应体"));
        cb(err, resp, data);
      });
    };
  }
  if ($httpClient.get) $httpClient.get = wrap("GET", $httpClient.get);
  if ($httpClient.post) $httpClient.post = wrap("POST", $httpClient.post);
  var _log = console.log;
  console.log = function () {
    var msg = Array.prototype.slice.call(arguments).join(" ");
    __log(msg.slice(0, 300));
    if (_log) _log.apply(console, arguments);
  };
  var _done = $done;
  $done = function (arg) {
    try {
      if (arg && arg.response && arg.response.body) {
        var o = JSON.parse(arg.response.body);
        __log("判定 status=" + o.status + " region=" + (o.region || "-") + " message=" + String(o.message || "").replace(/\n/g, " / "));
        o.steps = __steps;
        arg.response.body = JSON.stringify(o);
      }
    } catch (e) {}
    __finished = true;
    _done(arg);
  };
  var __finished = false;
  setTimeout(function () {
    if (__finished) return;
    __finished = true;
    __log("判定 status=error 检测超时（20s 看门狗）");
    _done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
      body: JSON.stringify({ status: "error", region: "", message: "检测超时（服务端响应过慢）", steps: __steps }) } });
  }, 20000);
})();

// TikTok 解锁测试（Shadowrocket / Loon 通用语法）
// 方法：请求 tiktok.com 首页，先判定封锁、后判定地区（RegionRestrictionCheck 无此项）。
// 判据：403/451 或封锁文案→未解锁；region 在封锁名单→未解锁；
//       有 region 且页面含正常内容标记→已解锁；只有 region→partial；
//       都没有→error。

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const BLOCKED_REGIONS = ["CN"];

let finished = false;
function done(status, region, message) {
  if (finished) return;
  finished = true;
  $done({
    response: {
      status: 200,
      headers: { "Content-Type": "application/json;charset=UTF-8" },
      body: JSON.stringify({ status: status, region: region || "", message: message }),
    },
  });
}

$httpClient.get(
  {
    url: "https://www.tiktok.com/",
    timeout: 8000,
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
  },
  (err, response, data) => {
    if (err || !response) {
      return done("error", "", "TikTok: 检测失败（网络错误）");
    }
    if (response.status === 403 || response.status === 451) {
      return done("locked", "", "TikTok: 未解锁（HTTP " + response.status + "）");
    }
    if (!data) {
      return done("error", "", "TikTok: 检测失败（空响应）");
    }
    const body = String(data);
    const m = body.match(/"region"\s*:\s*"([A-Za-z]{2})"/);
    const region = m ? m[1].toUpperCase() : "";
    if (region && BLOCKED_REGIONS.indexOf(region) !== -1) {
      return done("locked", region, "TikTok: 未解锁（地区 " + region + "）");
    }
    const hasContent = /SIGI_STATE|itemStruct|__UNIVERSAL_DATA/.test(body);
    // 先判定可用性：region + 正常内容标记 → 已解锁。
    // 注："not available in your country" 是页面 JS 包中的 i18n 文案，可用地区页面亦包含，
    // 不能单独作为封锁判据（2026-12 实测 US 可用地区页面包含此文案），仅在无内容标记时作为参考。
    if (region && hasContent) {
      return done("unlocked", region, "TikTok: 已解锁");
    }
    if (/not available in your country|isn't available in your/i.test(body)) {
      return done("locked", region, "TikTok: 未解锁（该地区不可用）");
    }
    if (region) {
      return done("partial", region, "TikTok: 检测到地区但无正常内容标记，可能受限");
    }
    return done("error", "", "TikTok: 检测失败（未取到地区信息）");
  }
);
