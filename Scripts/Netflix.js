// Netflix 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/netflix.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("Netflix 检测结果", "", msg);
    }
    __origDone({ title: "Netflix 检测结果", content: msg });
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

// Netflix 解锁测试（Shadowrocket / Loon 通用语法）
// 方法：RRC 双片交叉验证，串行请求一部非自制片与一部剧的 title 页。
// 判据：403→未解锁；两部影片的响应体均含 "Oh no!"→仅自制剧（partial）；
//       至少一部不含→完整支持，地区从 响应体的 countryName/id 或
//       X-Originating-URL 头提取，提无法获取留空（不默认判定为 US）。

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const TITLES = ["81280792", "70143836"]; // LEGO Ninjago（非自制）/ Breaking Bad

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

function extractRegion(response, body) {
  // 响应体内嵌数据：...,"id":"us","countryName":"United States",...
  let m = body.match(/"id"\s*:\s*"([a-z]{2})"\s*,\s*"countryName"/i);
  if (m) return m[1].toUpperCase();
  m = body.match(/"countryName"[^}]*?"id"\s*:\s*"([a-z]{2})"/i);
  if (m) return m[1].toUpperCase();
  const headers = (response && response.headers) || {};
  const ourl = headers["X-Originating-URL"] || headers["X-Originating-Url"] || headers["x-originating-url"] || "";
  const seg = String(ourl).split("/")[3] || "";
  const code = seg.split("-")[0];
  if (/^[a-z]{2}$/i.test(code)) return code.toUpperCase();
  return "";
}

const results = [];

function fetchTitle(index) {
  if (index >= TITLES.length) return judge();
  $httpClient.get(
    {
      url: "https://www.netflix.com/title/" + TITLES[index],
      timeout: 8000,
      headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
    },
    (err, response, data) => {
      results.push({ err: !!err, response: response || null, body: data ? String(data) : "" });
      fetchTitle(index + 1);
    }
  );
}

function judge() {
  if (results.some((r) => r.response && r.response.status === 403)) {
    return done("locked", "", "Netflix: 未解锁（该地区未支持或 IP 被封）");
  }
  const ok = results.filter((r) => !r.err && r.response && r.body);
  if (ok.length === 0) {
    return done("error", "", "Netflix: 检测失败（网络错误或空响应）");
  }
  const ohNo = ok.map((r) => r.body.indexOf("Oh no!") !== -1);
  if (ok.length === TITLES.length && ohNo.every(Boolean)) {
    const region = extractRegion(ok[0].response, ok[0].body);
    return done("partial", region, "Netflix: 仅支持自制剧");
  }
  if (ohNo.some((v) => !v)) {
    let region = "";
    for (const r of ok) {
      region = extractRegion(r.response, r.body);
      if (region) break;
    }
    return done("unlocked", region, "Netflix: 完整支持");
  }
  return done("error", "", "Netflix: 检测失败（响应异常）");
}

fetchTitle(0);
