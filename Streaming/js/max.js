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

// Max (HBO Max) 解锁检测
// 方法：GET max.com 首页（不截断 body），从页面语言路径动态提取当前开通国家集。
// 判据：名单 = body 里所有 "url":"/xx/xx" 的第一段国家码 + US；
//       region 优先 countryCode=XX（含重定向 Location 头），兜底 "userCountry":"XX"；
//       名单为空或 region 取不到 → error；region 在名单 → unlocked，否则 locked。
//       （旧版写死约 70 国名单会随扩区过期，且截断 10KB 可能截掉地区字段，故改动态名单。）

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
  url: "https://www.max.com/",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Max: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const headers = (response && response.headers) || {};
  const body = data || "";

  // 动态开通名单：语言路径 /国家/语言
  const opened = {};
  const urlRe = /"countryCode"\s*:\s*"([a-z]{2})"/g;
  let m;
  while ((m = urlRe.exec(body)) !== null) opened[m[1].toUpperCase()] = true;
  opened["US"] = true;
  const openedCount = Object.keys(opened).length;

  // 当前地区：countryCode=XX 优先（body 或 Location 头），兜底 userCountry
  let region = "";
  const cc = body.match(/countryCode=([A-Za-z]{2})/) ||
             String(headers["Location"] || headers["location"] || "").match(/countryCode=([A-Za-z]{2})/);
  if (cc) region = cc[1].toUpperCase();
  if (!region) {
    const uc = body.match(/"userCountry"\s*:\s*"([A-Za-z]{2})"/) ||
               body.match(/"country"\s*:\s*"([a-z]{2})"/);
    if (uc) region = uc[1].toUpperCase();
  }

  if (!region) {
    return finish("error", "", "Max: 检测异常 (HTTP " + code + "，未取到地区字段)");
  }
  if (openedCount <= 1) {
    return finish("error", region, "Max: 检测异常 (HTTP " + code + "，未取到开通国家名单，地区: " + region + ")");
  }
  if (opened[region]) {
    return finish("unlocked", region, "Max: 已解锁 (地区: " + region + ")");
  }
  return finish("locked", region, "Max: 未解锁 (地区: " + region + "，不在开通名单内)");
});
