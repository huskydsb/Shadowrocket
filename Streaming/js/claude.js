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

// 方法：GET claude.ai/api/organizations（轻量接口，避免首页响应过大导致超时）
// 判据：app-unavailable-in-region/地区文案/451 → locked；401/403（需登录）或 200 → unlocked；
//       网络错误自动重试一次；其他 → error
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
let finished = false;
function finish(status, region, message) {
  if (finished) return;
  finished = true;
  $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
    body: JSON.stringify({ status: status, region: region || "", message: message }) } });
}
function attempt(n) {
  $httpClient.get({
    url: "https://claude.ai/api/organizations",
    timeout: 12000,
    headers: { "User-Agent": UA, "Accept": "application/json", "Accept-Language": "en-US,en;q=0.9" }
  }, function (err, response, data) {
    if (err) {
      if (n < 2) return attempt(n + 1);
      return finish("error", "", "Claude: 连接失败（重试后仍超时）");
    }
    const code = response ? response.status : 0;
    const body = String(data || "");
    if (/app-unavailable-in-region/i.test(body) ||
        /not available in your (country|region)/i.test(body) ||
        /Claude is not available/i.test(body) || code === 451) {
      return finish("locked", "", "Claude: 未解锁 (该地区不可用)");
    }
    if (code === 200 || code === 401 || code === 403) {
      return finish("unlocked", "", "Claude: 已解锁");
    }
    return finish("error", "", "Claude: 检测异常 (HTTP " + code + ")");
  });
}
attempt(1);
