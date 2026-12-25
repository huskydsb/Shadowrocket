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

// Paramount+ 解锁检测
// 方法：GET paramountplus.com 首页，多路提取站点判定的地区。
// 判据：依次看响应头 X-Real-Server 下划线前段、Location 头路径段、
//       响应体中 "countryCode":"XX" / locale / canonical 路径段；
//       提取到 INTL/INTERNATIONAL → locked；两字母地区且 HTTP 200 → unlocked+region；
//       200 但提无法获取 → error（不默认判定为 US，避免推测地区）；403 → locked；其他非 200 → error。
//       （RRC 用最终跳转 URL 判地区，Shadowrocket 的 $httpClient 无法获取最终 URL，故以多路提取替代。）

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

// 候选值归一化：INTL/INTERNATIONAL 原样返回，两字母转换为大写返回，其余视为无效
function normalize(v) {
  if (!v) return "";
  const s = String(v).trim().toUpperCase();
  if (s === "INTL" || s === "INTERNATIONAL") return s;
  if (/^[A-Z]{2}$/.test(s)) return s;
  return "";
}

$httpClient.get({
  url: "https://www.paramountplus.com/",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept": "text/html", "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Paramount+: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const headers = (response && response.headers) || {};
  const body = data || "";

  let region = "";

  // 1) X-Real-Server 下划线前段
  const xrs = headers["X-Real-Server"] || headers["x-real-server"] || "";
  if (xrs) region = normalize(String(xrs).split("_")[0]);

  // 2) Location 头路径第一段
  if (!region) {
    const loc = String(headers["Location"] || headers["location"] || "");
    const lm = loc.match(/^https?:\/\/[^\/]+\/([A-Za-z]{2,13})(?:\/|$)/) || loc.match(/^\/([A-Za-z]{2,13})(?:\/|$)/);
    if (lm) region = normalize(lm[1]);
  }

  // 3) 响应体中的 countryCode / locale / canonical 路径
  if (!region) {
    const cm = body.match(/"countryCode"\s*:\s*"([A-Za-z]{2,13})"/) ||
               body.match(/"country_code"\s*:\s*"([A-Za-z]{2,13})"/);
    if (cm) region = normalize(cm[1]);
  }
  if (!region) {
    const lm2 = body.match(/"locale"\s*:\s*"[a-z]{2}[-_]([A-Za-z]{2})"/);
    if (lm2) region = normalize(lm2[1]);
  }
  if (!region) {
    const km = body.match(/rel="canonical"[^>]*href="https?:\/\/[^\/"]+\/([A-Za-z]{2,13})(?:\/|")/) ||
               body.match(/href="https?:\/\/[^\/"]+\/([A-Za-z]{2,13})(?:\/[^"]*)?"[^>]*rel="canonical"/);
    if (km) region = normalize(km[1]);
  }

  if (region === "INTL" || region === "INTERNATIONAL") {
    return finish("locked", "", "Paramount+: 未解锁 (国际版落地页，地区受限)");
  }
  if (code === 403) {
    return finish("locked", region, "Paramount+: 未解锁 (HTTP 403" + (region ? "，地区: " + region : "") + ")");
  }
  if (code === 200 && region) {
    return finish("unlocked", region, "Paramount+: 已解锁 (地区: " + region + ")");
  }
  if (code === 200) {
    return finish("error", "", "Paramount+: 检测异常 (HTTP 200，但未提取到地区)");
  }
  return finish("error", region, "Paramount+: 检测异常 (HTTP " + code + ")");
});
