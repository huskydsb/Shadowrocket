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

// Prime Video 解锁检测
// 方法：GET primevideo.com 首页，解析页面内嵌的服务受限标记与当前地区字段。
// 判据："isServiceRestricted":true → locked；为 false，或字段缺失且存在
//       "currentTerritory":"XX" → unlocked+region；两者均不存在 → error。
//       （旧版仅检查字段名而不检查值，字段常驻为 false 时会反向误报，故改为检查字段值。）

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

$httpClient.get({
  url: "https://www.primevideo.com/",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Prime Video: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const body = data || "";

  const restricted = body.match(/"isServiceRestricted"\s*:\s*(true|false)/);
  const territory = body.match(/"currentTerritory"\s*:\s*"([A-Za-z]{2})"/);
  const region = territory ? territory[1].toUpperCase() : "";

  if (restricted && restricted[1] === "true") {
    return finish("locked", region, "Prime Video: 服务受限" + (region ? " (地区: " + region + ")" : ""));
  }
  if (region) {
    return finish("unlocked", region, "Prime Video: 已解锁 (地区: " + region + ")");
  }
  if (restricted && restricted[1] === "false") {
    return finish("unlocked", "", "Prime Video: 已解锁 (地区未知)");
  }
  return finish("error", "", "Prime Video: 检测异常 (HTTP " + code + "，页面无受限标记与地区字段)");
});
