// ChatGPT 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/chatgpt.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("ChatGPT 检测结果", "", msg);
    }
    __origDone({ title: "ChatGPT 检测结果", content: msg });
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

// ChatGPT 可用性测试（Shadowrocket / Loon 通用语法）
// 方法：串行两请求均发送：api.openai.com 合规接口查询国家限制，
//       ios.chat.openai.com 查询 VPN 限制。不包含任何硬编码凭据。
// 判据：unsupported_country→国家不支持；VPN 完整短语→App 受限；
//       组合映射为 unlocked/locked/partial；两请求均无明确响应时返回 error。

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

// 明确响应：无网络错误、状态码为 200/401/403 且响应体非空
function hasResponse(err, response, data) {
  return !err && !!response && [200, 401, 403].indexOf(response.status) !== -1 && !!data;
}

$httpClient.get(
  {
    url: "https://api.openai.com/compliance/cookie_requirements",
    timeout: 8000,
    headers: {
      "User-Agent": UA,
      "Accept-Language": "en-US,en;q=0.9",
      Accept: "*/*",
      Origin: "https://platform.openai.com",
      Referer: "https://platform.openai.com/",
    },
  },
  (err1, response1, data1) => {
    const countryBlocked = !!data1 && String(data1).toLowerCase().indexOf("unsupported_country") !== -1;
    const ok1 = hasResponse(err1, response1, data1);

    $httpClient.get(
      {
        url: "https://ios.chat.openai.com/",
        timeout: 8000,
        headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" },
      },
      (err2, response2, data2) => {
        const vpnBlocked = !!data2 && /using a VPN|VPN[^<]{0,40}not supported|turn off your VPN/i.test(String(data2));
        const ok2 = hasResponse(err2, response2, data2);

        if (countryBlocked && vpnBlocked) {
          return done("locked", "", "ChatGPT: 不可用（国家限制 + VPN 限制）");
        }
        if (countryBlocked) {
          return done("locked", "", "ChatGPT: 不可用（该国家/地区未支持）");
        }
        if (vpnBlocked) {
          return done("partial", "", "ChatGPT: 网页可用，App 受 VPN 限制");
        }
        if (ok1 || ok2) {
          return done("unlocked", "", "ChatGPT: 网页与 App 均可用");
        }
        return done("error", "", "ChatGPT: 检测失败（无明确响应）");
      }
    );
  }
);
