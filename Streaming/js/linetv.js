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

// 方法：GET linetv.tw/api/geo 返回出口国家（原节目接口已下架）
// 判据：country=TW → unlocked；其他国家 → locked 并显示判定地区
let finished = false;
function finish(status, region, message) {
  if (finished) return;
  finished = true;
  $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
    body: JSON.stringify({ status: status, region: region || "", message: message }) } });
}
$httpClient.get({
  url: "https://www.linetv.tw/api/geo",
  timeout: 8000,
  headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Referer": "https://www.linetv.tw/" }
}, function (err, resp, data) {
  if (err) return finish("error", "", "LINE TV: 网络连接失败");
  if (!resp || resp.status !== 200) return finish("error", "", "LINE TV: 检测异常 (HTTP " + (resp ? resp.status : "?") + ")");
  let country = "";
  try { country = String(JSON.parse(data).country || "").toUpperCase(); } catch (e) {}
  if (!country) return finish("error", "", "LINE TV: 检测异常（未取到地区信息）");
  if (country === "TW") return finish("unlocked", "TW", "LINE TV: 已解锁 (地区: TW)");
  return finish("locked", country, "LINE TV: 未解锁 (地区: " + country + "，仅台湾可用)");
});
