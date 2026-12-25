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

// Steam 地区/货币检测
// 方法：GET store.steampowered.com 游戏页，响应体中提取 priceCurrency 货币、
//       从响应头 Set-Cookie 解析 steamCountry 地区（两路互补，任一成功即可判定）。
// 判据：Steam 全球可用、无地区封锁语义，取到地区或货币 → unlocked，
//       message 写入「地区 XX · 货币 YYY」；均无法获取时 → error。已移除旧版货币对照表。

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
  url: "https://store.steampowered.com/app/761830",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Steam: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const headers = (response && response.headers) || {};
  const body = data || "";

  // 货币：响应体内嵌 JSON 的 priceCurrency
  let currency = "";
  const cm = body.match(/"priceCurrency"\s*:\s*"([A-Za-z]{3})"/);
  if (cm) currency = cm[1].toUpperCase();

  // 地区：Set-Cookie 中的 steamCountry=XX（值形如 US%7C...，仅取前两个字母）
  // headers 键名大小写不一，值可能为字符串或数组，均作兼容处理
  let region = "";
  let cookieRaw = headers["Set-Cookie"] || headers["set-cookie"] || headers["SET-COOKIE"] || "";
  if (Array.isArray(cookieRaw)) cookieRaw = cookieRaw.join("; ");
  const sm = String(cookieRaw).match(/steamCountry=([A-Za-z]{2})/);
  if (sm) region = sm[1].toUpperCase();

  if (region || currency) {
    const parts = [];
    if (region) parts.push("地区 " + region);
    if (currency) parts.push("货币 " + currency);
    return finish("unlocked", region, "Steam: " + parts.join(" · "));
  }
  return finish("error", "", "Steam: 检测异常 (HTTP " + code + "，未取到地区与货币)");
});
