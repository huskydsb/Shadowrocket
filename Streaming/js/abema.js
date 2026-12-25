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

// AbemaTV 解锁测试（移植自 RegionRestrictionCheck MediaUnlockTest_AbemaTV）
// 检测方法：GET api.abema.io/v1/ip/check?device=android，服务端按出口 IP 返回 isoCountryCode
// 判据：JP → unlocked；非 JP → partial（Oversea Only，仅海外版内容）；无地区字段 → locked；网络/解析失败 → error
(function () {
  var finished = false;
  function finish(status, region, message) {
    if (finished) return;
    finished = true;
    $done({
      response: {
        status: 200,
        headers: { "Content-Type": "application/json;charset=UTF-8" },
        body: JSON.stringify({ status: status, region: region || "", message: message })
      }
    });
  }

  $httpClient.get({
    url: "https://api.abema.io/v1/ip/check?device=android",
    timeout: 8000,
    headers: {
      "Accept": "application/json",
      "User-Agent": "Mozilla/5.0 (Linux; Android 10; Pixel 4) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Mobile Safari/537.36"
    }
  }, function (err, response, data) {
    if (err) return finish("error", "", "AbemaTV: 网络连接失败");
    if (response && response.status === 403) {
      return finish("locked", "", "AbemaTV: 未解锁（IP 检查接口 403，非日本地区）");
    }
    if (!response || response.status !== 200) {
      return finish("error", "", "AbemaTV: 请求失败，状态码 " + (response ? response.status : "无响应"));
    }
    var parsed;
    try { parsed = JSON.parse(data); } catch (e) {
      return finish("error", "", "AbemaTV: 响应解析失败");
    }
    var region = parsed && typeof parsed.isoCountryCode === "string" ? parsed.isoCountryCode.toUpperCase() : "";
    if (!region) return finish("locked", "", "AbemaTV: 未解锁（未返回地区）");
    if (region === "JP") return finish("unlocked", "JP", "AbemaTV: 已解锁 (地区: JP)");
    return finish("partial", region, "AbemaTV: 仅海外版内容 (地区: " + region + ")");
  });
})();
