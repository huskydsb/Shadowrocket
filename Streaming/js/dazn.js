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

// DAZN 解锁检测
// 方法：POST startup.core.indazn.com 的 Startup 接口，读返回的 Region 字段。
// 判据：响应体含 "Security policy has been breached" → locked（IP 被封，与地区未开通区分）；
//       Region.isAllowed=true → unlocked+GeolocatedCountry；false → locked+region；
//       字段缺失/非布尔、odata.error、解析失败 → error。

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

$httpClient.post({
  url: "https://startup.core.indazn.com/misl/v5/Startup",
  timeout: 8000,
  headers: {
    "Content-Type": "application/json",
    "User-Agent": UA,
    "Origin": "https://www.dazn.com",
    "Referer": "https://www.dazn.com/"
  },
  body: JSON.stringify({
    "LandingPageKey": "generic",
    "Languages": "en-US",
    "Platform": "web",
    "PlatformAttributes": {},
    "Manufacturer": "",
    "PromoCode": "",
    "Version": "2"
  })
}, function (err, response, data) {
  if (err) return finish("error", "", "DAZN: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const body = data || "";

  if (/Security policy has been breached/i.test(body)) {
    return finish("locked", "", "DAZN: 未解锁 (IP 被封)");
  }
  if (!body) {
    return finish("error", "", "DAZN: 检测异常 (HTTP " + code + "，空响应)");
  }

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch (e) {
    return finish("error", "", "DAZN: 检测异常 (HTTP " + code + "，响应非 JSON)");
  }

  if (parsed["odata.error"]) {
    const oe = parsed["odata.error"];
    const detail = (oe.message && oe.message.value) ? oe.message.value : "拒绝访问";
    return finish("error", "", "DAZN: 检测异常 (" + detail + ")");
  }

  const regionObj = parsed.Region || {};
  const isAllowed = regionObj.isAllowed;
  const country = regionObj.GeolocatedCountry ? String(regionObj.GeolocatedCountry).toUpperCase() : "";
  const region = /^[A-Z]{2}$/.test(country) ? country : "";

  if (isAllowed === true) {
    return finish("unlocked", region, "DAZN: 已解锁" + (region ? " (地区: " + region + ")" : ""));
  }
  if (isAllowed === false) {
    return finish("locked", region, "DAZN: 未解锁" + (region ? " (地区: " + region + ")" : ""));
  }
  return finish("error", region, "DAZN: 检测异常 (HTTP " + code + "，isAllowed 字段缺失或非布尔)");
});
