// Disney+ 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/disney.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("Disney+ 检测结果", "", msg);
    }
    __origDone({ title: "Disney+ 检测结果", content: msg });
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

// Disney+ 解锁测试（Shadowrocket / Loon 通用语法）
// 方法：POST bamgrid GraphQL registerDevice 一步完成，读取 session 中的
//       inSupportedLocation 与 countryCode。Authorization 为社区通用公开客户端 token（非账号凭据，与 RegionRestrictionCheck 等项目相同）。
// 判据：403 ERROR 或 forbidden-location 时判定为未解锁（IP 被封或地区受限）；
//       inSupportedLocation=true 时判定为已解锁并返回地区；false 时判定为该地区未开通（partial）。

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

$httpClient.post(
  {
    url: "https://disney.api.edge.bamgrid.com/graph/v1/device/graphql",
    timeout: 8000,
    headers: {
      "Accept-Language": "en",
      Authorization: "ZGlzbmV5JmJyb3dzZXImMS4wLjA.Cu56AgSfBTDag5NiRA81oLHkDZfu5L3CKadnefEAY84",
      "Content-Type": "application/json",
      "User-Agent": UA,
    },
    body: JSON.stringify({
      query:
        "mutation registerDevice($input: RegisterDeviceInput!) { registerDevice(registerDevice: $input) { grant { grantType assertion } } }",
      variables: {
        input: {
          applicationRuntime: "chrome",
          attributes: {
            browserName: "chrome",
            browserVersion: "131.0.0.0",
            manufacturer: "apple",
            model: null,
            operatingSystem: "macintosh",
            operatingSystemVersion: "10.15.7",
            osDeviceIds: [],
          },
          deviceFamily: "browser",
          deviceLanguage: "en",
          deviceProfile: "macosx",
        },
      },
    }),
  },
  (err, response, data) => {
    if (err || !response) {
      return done("error", "", "Disney+: 检测失败（网络错误）");
    }
    const body = data ? String(data) : "";
    if (body.indexOf("403 ERROR") !== -1 || body.indexOf("forbidden-location") !== -1) {
      return done("locked", "", "Disney+: 未解锁（IP 被封或地区受限）");
    }
    if (!body) {
      return done("error", "", "Disney+: 检测失败（空响应，HTTP " + response.status + "）");
    }
    let parsed;
    try {
      parsed = JSON.parse(body);
    } catch (e) {
      return done("error", "", "Disney+: 检测失败（响应解析失败，HTTP " + response.status + "）");
    }
    const session = parsed && parsed.extensions && parsed.extensions.sdk && parsed.extensions.sdk.session;
    if (!session || typeof session.inSupportedLocation !== "boolean") {
      return done("error", "", "Disney+: 检测失败（响应缺少 session，HTTP " + response.status + "）");
    }
    const country =
      session.location && session.location.countryCode ? String(session.location.countryCode).toUpperCase() : "";
    if (session.inSupportedLocation) {
      return done("unlocked", country, "Disney+: 已解锁");
    }
    return done("partial", country, "Disney+: 该地区未开通");
  }
);
