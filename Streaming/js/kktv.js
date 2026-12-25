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

// KKTV 解锁测试
// 检测方法：GET api.kktv.me/v3/ipcheck，服务端按出口 IP 返回 country 与 is_allowed
// 判据：country=TW 且 is_allowed → unlocked；TW 但 !is_allowed → partial（IP 位于台湾但被风控）；
//       非 TW → locked；解析失败或 data 缺失 → error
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
    url: "https://api.kktv.me/v3/ipcheck",
    timeout: 8000,
    headers: {
      "Accept": "application/json, text/javascript, */*; q=0.01",
      "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
      "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15"
    }
  }, function (err, response, data) {
    if (err) return finish("error", "", "KKTV: 网络连接失败");
    if (!response || response.status !== 200) {
      return finish("error", "", "KKTV: 请求失败，状态码 " + (response ? response.status : "无响应"));
    }
    var parsed;
    try { parsed = JSON.parse(data); } catch (e) {
      return finish("error", "", "KKTV: 响应解析失败");
    }
    var d = parsed && parsed.data;
    if (!d || typeof d.country !== "string" || !d.country) {
      return finish("error", "", "KKTV: 响应缺少地区字段");
    }
    var country = d.country.toUpperCase();
    if (country === "TW" && d.is_allowed) {
      return finish("unlocked", "TW", "KKTV: 已解锁 (地区: TW)");
    }
    if (country === "TW") {
      return finish("partial", "TW", "KKTV: IP 在台湾但未被允许 (is_allowed=false)");
    }
    return finish("locked", country, "KKTV: 未解锁 (地区: " + country + "，仅台湾可用)");
  });
})();
