// [检测过程日志] 自动注入：记录每步请求/响应/判定，随结果 steps 返回前端 LOG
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
    _done(arg);
  };
})();

// Claude 解锁检测（移植自 RRC WebTest_Claude）
// 方法：GET claude.ai。RRC 用最终跳转 URL 判：停在 claude.ai → Yes，
//       跳 anthropic.com/app-unavailable-in-region → No，其他 → Yellow。
//       小火箭 $httpClient 拿不到最终 URL，改看 Location 头 + body 封锁标记。
// 判据：Location/body 含 app-unavailable-in-region 或地区不可用文案 → locked；
//       HTTP 200 且 body 含 Claude 页面标记 → unlocked；其他 → error。

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

let finished = false;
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
function headerOf(response, name) {
  const h = (response && response.headers) || {};
  return h[name] || h[name.toLowerCase()] || "";
}

$httpClient.get({
  url: "https://claude.ai/",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Claude: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const body = data || "";
  const location = headerOf(response, "Location");

  if (/app-unavailable-in-region/i.test(location) || /app-unavailable-in-region/i.test(body) ||
      /not available in your (country|region)/i.test(body) ||
      /Claude is not available/i.test(body)) {
    return finish("locked", "", "Claude: 未解锁 (该地区不可用)");
  }
  if (code === 200 && /claude/i.test(body) && body.length > 500) {
    return finish("unlocked", "", "Claude: 已解锁");
  }
  if (code === 403 || code === 451) {
    return finish("locked", "", "Claude: 未解锁 (HTTP " + code + ")");
  }
  return finish("error", "", "Claude: 检测异常 (HTTP " + code + "，页面标记缺失)");
});
