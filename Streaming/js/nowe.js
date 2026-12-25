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

// Now E 解锁检测
// 方法：POST api.viu.now.com getLiveURL（与 ViuTV 相同的接口，原 getVodURL 接口已返回 503）
// 判据：responseCode SUCCESS=unlocked(HK)；GEO_CHECK_FAIL=locked；其他=error
let finished = false;
function finish(status, region, message) {
  if (finished) return;
  finished = true;
  $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
    body: JSON.stringify({ status: status, region: region || "", message: message }) } });
}
$httpClient.post({
  url: "https://api.viu.now.com/p8/3/getLiveURL",
  timeout: 8000,
  headers: { "Content-Type": "application/json",
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36" },
  body: JSON.stringify({ callerReferenceNo: String(Date.now()), contentId: "099", contentType: "Channel",
    channelno: "099", mode: "prod", deviceId: "29b3cb117a635d5b56", deviceType: "ANDROID_WEB" })
}, function (err, resp, data) {
  if (err) return finish("error", "", "Now E: 网络连接失败");
  if (!resp || resp.status !== 200) return finish("error", "", "Now E: 检测异常 (HTTP " + (resp ? resp.status : "?") + ")");
  let code = "";
  try { code = JSON.parse(data).responseCode || ""; } catch (e) {}
  if (code === "SUCCESS") return finish("unlocked", "HK", "Now E: 已解锁 (地区: HK)");
  if (code === "GEO_CHECK_FAIL") return finish("locked", "", "Now E: 未解锁（地理位置不符合要求）");
  return finish("error", "", "Now E: 检测异常（错误代码: " + (code || "未知") + "）");
});
