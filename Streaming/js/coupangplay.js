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

// Coupang Play 解锁测试（移植自 RegionRestrictionCheck MediaUnlockTest_CoupangPlay）
// 检测方法：GET www.coupangplay.com/，RRC 检查最终跳转 URL 是否含 not-available；
//           Shadowrocket 的 $httpClient 无法获取最终 URL，改为查 Location 头与响应体中的 not-available 标记
// 判据：含 not-available 或 403 → locked；200 且无标记 → unlocked (KR)；其他 → error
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
    url: "https://www.coupangplay.com/",
    timeout: 8000,
    headers: {
      "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    }
  }, function (err, response, data) {
    if (err) return finish("error", "", "Coupang Play: 网络连接失败");
    if (!response) return finish("error", "", "Coupang Play: 无响应");
    var headers = response.headers || {};
    var location = headers.Location || headers.location || "";
    if (/not-available/i.test(location) || /not-available/i.test(data || "")) {
      return finish("locked", "", "Coupang Play: 未解锁（该地区不可用）");
    }
    if (response.status === 403) return finish("locked", "", "Coupang Play: 未解锁 (403)");
    if (response.status === 200) return finish("partial", "", "Coupang Play: 服务可达，地区判定信息不足，结果待确认");
    return finish("error", "", "Coupang Play: 请求失败，状态码 " + response.status);
  });
})();
