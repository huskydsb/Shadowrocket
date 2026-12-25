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

// Starz 解锁检测
// 方法：两步法——先 GET starz.com header 接口拿 authorization 文本，
//       再带 AuthTokenAuthorization 头 GET auth.starz.com geolocation 接口。
// 判据：isAllowedAccess && isAllowedCountry && !isKnownProxy → unlocked+country；
//       isKnownProxy → locked（代理被识别）；!isAllowedCountry → locked（地区未开通）；
//       字段缺失/其余组合 → error。每步都判 err 与 HTTP 状态码，不打印 authorization。

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";
const HEADERS = { "User-Agent": UA, "Referer": "https://www.starz.com/us/en/" };
// 注意：URL 末尾 hash 为写死值（与 RRC 同款），站点轮换后此接口会失效，
// 届时需从 starz.com 首页动态提取或更新 hash。
const URL_AUTHORIZATION = "https://www.starz.com/sapi/header/v1/starz/us/09b397fc9eb64d5080687fc8a218775b";
const URL_GEOLOCATION = "https://auth.starz.com/api/v4/User/geolocation";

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
  url: URL_AUTHORIZATION,
  timeout: 8000,
  headers: HEADERS
}, function (err, response, data) {
  if (err) return finish("error", "", "Starz: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const authorization = (data || "").trim();
  if (code !== 200 || !authorization) {
    return finish("error", "", "Starz: 获取授权失败 (HTTP " + code + ")");
  }

  $httpClient.get({
    url: URL_GEOLOCATION,
    timeout: 8000,
    headers: Object.assign({}, HEADERS, { "AuthTokenAuthorization": authorization })
  }, function (err2, response2, data2) {
    if (err2) return finish("error", "", "Starz: 连接失败 (" + err2 + ")");
    const code2 = response2 ? response2.status : 0;
    if (code2 !== 200 || !data2) {
      return finish("error", "", "Starz: 检测异常 (HTTP " + code2 + ")");
    }

    let result;
    try {
      result = JSON.parse(data2);
    } catch (e) {
      return finish("error", "", "Starz: 检测异常 (响应非 JSON)");
    }

    const isAllowedAccess = result.isAllowedAccess;
    const isAllowedCountry = result.isAllowedCountry;
    const isKnownProxy = result.isKnownProxy;
    const country = result.country ? String(result.country).toUpperCase() : "";
    const region = /^[A-Z]{2}$/.test(country) ? country : "";

    if (typeof isAllowedAccess !== "boolean" ||
        typeof isAllowedCountry !== "boolean" ||
        typeof isKnownProxy !== "boolean") {
      return finish("error", region, "Starz: 检测异常 (判定字段缺失)");
    }
    if (isKnownProxy) {
      return finish("locked", region, "Starz: 未解锁 (代理被识别" + (region ? "，地区: " + region : "") + ")");
    }
    if (!isAllowedCountry) {
      return finish("locked", region, "Starz: 未解锁 (地区未开通" + (region ? ": " + region : "") + ")");
    }
    if (isAllowedAccess && isAllowedCountry && !isKnownProxy) {
      return finish("unlocked", region, "Starz: 已解锁" + (region ? " (地区: " + region + ")" : ""));
    }
    if (!isAllowedAccess) {
      return finish("locked", region, "Starz: 未解锁 (访问被拒" + (region ? "，地区: " + region : "") + ")");
    }
    return finish("error", region, "Starz: 检测异常 (未知字段组合)");
  });
});
