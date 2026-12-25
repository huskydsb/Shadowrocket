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

// Hulu (US) 解锁检测（移植自 RRC MediaUnlockTest_HuluUS）
// 方法：POST auth.hulu.com 登录接口（运行时随机假账号），看返回的错误名。
//       RRC 原版带写死 Cookie/CSRF/reCAPTCHA token 与固定账号，按规范不抄，改无 Cookie 版。
// 判据：返回 "name":"LOGIN_FORBIDDEN" → unlocked（地区通过、仅登录被拒）；
//       "GEO_BLOCKED" → locked；其他 name/无 name → error。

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
function headerOf(response, name) {
  const h = (response && response.headers) || {};
  return h[name] || h[name.toLowerCase()] || "";
}

const rand = Math.random().toString(36).slice(2, 12);
const formBody = "user_email=" + encodeURIComponent("check_" + rand + "@example.com") +
  "&password=" + encodeURIComponent("Check_" + rand + "!") +
  "&scenario=web_password_login";

$httpClient.post({
  url: "https://auth.hulu.com/v4/web/password/authenticate",
  timeout: 8000,
  headers: {
    "User-Agent": UA,
    "Accept": "application/json",
    "Accept-Language": "en-US,en;q=0.9",
    "Content-Type": "application/x-www-form-urlencoded; charset=utf-8",
    "Origin": "https://www.hulu.com",
    "Referer": "https://www.hulu.com/welcome"
  },
  body: formBody
}, function (err, response, data) {
  if (err) return finish("error", "", "Hulu: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const body = data || "";
  if (!body) return finish("error", "", "Hulu: 检测异常 (HTTP " + code + "，空响应)");

  let name = "";
  try {
    const parsed = JSON.parse(body);
    if (parsed && typeof parsed.name === "string") name = parsed.name;
  } catch (e) {
    const m = body.match(/"name"\s*:\s*"([^"]+)"/);
    if (m) name = m[1];
  }

  if (name === "LOGIN_FORBIDDEN") return finish("unlocked", "US", "Hulu: 已解锁 (地区: US)");
  if (name === "GEO_BLOCKED") return finish("locked", "", "Hulu: 未解锁 (地区受限)");
  return finish("error", "", "Hulu: 检测异常 (HTTP " + code + (name ? "，" + name : "，无判定字段") + ")");
});
