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

// Spotify 解锁测试
// 方法：GET spotify.com/premium/，站点按出口 IP 重定向至对应国家站（如 /us/premium/）
// 判据：页面含 Premium 价格 → unlocked，地区从页面国家字段/价格货币提取；
//       含 not available 文案 → locked；无法获取 → error
// 注：原注册接口判据已失效（2026-12 实测 US 出口返回 status 320 及 errors），已弃用
(function () {
  var finished = false;
  function done(status, region, message) {
    if (finished) return;
    finished = true;
    $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
      body: JSON.stringify({ status: status, region: region || "", message: message }) } });
  }
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
  $httpClient.get({
    url: "https://www.spotify.com/premium/",
    timeout: 8000,
    headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
  }, function (err, response, data) {
    if (err || !response) return done("error", "", "Spotify: 检测失败（网络错误）");
    var body = String(data || "");
    if (!body) return done("error", "", "Spotify: 检测失败（空响应，HTTP " + response.status + "）");
    var price = "";
    var re = /"primaryPriceDescription"\s*:\s*"([^"]+)"/g, m;
    while ((m = re.exec(body)) !== null) {
      if (m[1].indexOf("Free") === -1) price = m[1].trim();
    }
    var cm = body.match(/"countryCode"\s*:\s*"([A-Z]{2})"/) ||
             body.match(/spotify\.com\/([a-z]{2})(?:-[a-z]{2})?\/premium/) ||
             body.match(/"country"\s*:\s*"([A-Z]{2})"/);
    var region = cm ? cm[1].toUpperCase() : "";
    if (price) {
      return done("unlocked", region, "Spotify: 已解锁" + (region ? " (地区: " + region + ")" : "") + "\nPremium: " + price);
    }
    if (/not available in your country|isn't available in your/i.test(body)) {
      return done("locked", region, "Spotify: 未解锁（该地区未开通）");
    }
    if (response.status === 200 && /Premium/i.test(body)) {
      return done("partial", region, "Spotify: 页面可访问但未取到价格，可能受限");
    }
    return done("error", region, "Spotify: 检测异常 (HTTP " + response.status + "，未取到判定标记)");
  });
})();
