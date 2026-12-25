// YouTube 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/youtube.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("YouTube 检测结果", "", msg);
    }
    __origDone({ title: "YouTube 检测结果", content: msg });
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

// YouTube Premium + CDN 解锁测试（Shadowrocket / Loon 通用语法）
// 方法：串行请求 youtube.com/premium 判定 Premium 可用性与地区，再请求
//       redirector.googlevideo.com/report_mapping 获取 CDN 节点位置。
// 判据：google.cn→CN 未解锁；"Premium is not available"→未解锁；
//       ad-free 与 INNERTUBE_CONTEXT_GL 同时命中→已解锁；仅命中其一时→error。
//       CDN 信息仅写入 message，不影响 status。

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

function testCDN(base) {
  $httpClient.get(
    { url: "https://redirector.googlevideo.com/report_mapping", timeout: 8000, headers: { "User-Agent": UA } },
    (err, response, data) => {
      let cdn = "";
      if (!err && response && response.status === 200 && data) {
        const firstLine = String(data).split("\n")[0];
        const m = firstLine.match(/=>\s*([a-z]{3})/i);
        if (m) cdn = m[1].toUpperCase();
      }
      const message = cdn ? base.message + "\nCDN: " + cdn : base.message;
      done(base.status, base.region, message);
    }
  );
}

$httpClient.get(
  {
    url: "https://www.youtube.com/premium",
    timeout: 8000,
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
  },
  (err, response, data) => {
    if (err || !response) {
      return testCDN({ status: "error", region: "", message: "YouTube Premium: 检测失败（网络错误）" });
    }
    if (response.status !== 200 || !data) {
      return testCDN({ status: "error", region: "", message: "YouTube Premium: 检测失败（HTTP " + response.status + "）" });
    }
    const body = String(data);
    if (body.indexOf("www.google.cn") !== -1) {
      return testCDN({ status: "locked", region: "CN", message: "YouTube Premium: No（中国地区）" });
    }
    if (/Premium is not available in your country/i.test(body)) {
      return testCDN({ status: "locked", region: "", message: "YouTube Premium: No（该地区未开通）" });
    }
    const gl = body.match(/"INNERTUBE_CONTEXT_GL"\s*:\s*"([A-Za-z]{2})"/);
    const adFree = /ad-free/i.test(body);
    if (adFree && gl) {
      return testCDN({ status: "unlocked", region: gl[1].toUpperCase(), message: "YouTube Premium: Yes" });
    }
    return testCDN({ status: "error", region: "", message: "YouTube Premium: 检测失败（页面异常）" });
  }
);
