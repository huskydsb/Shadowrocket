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

// Surfshark DNS 出口测试
// 检测方法：以随机 UUID 子域请求 ipv4.surfsharkdns.com，返回实际递归 DNS 服务器列表
// 判据：存在记录时判定为 unlocked 并逐行列出全部记录；无记录或请求失败时 → error
(function () {
  var finished = false;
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

  var uuid = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    var r = (Math.random() * 16) | 0;
    var v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });

  $httpClient.get({
    url: "https://" + uuid + ".ipv4.surfsharkdns.com",
    timeout: 8000,
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "en-US,en;q=0.9"
    }
  }, function (err, response, data) {
    if (err) return finish("error", "", "DNS: 请求失败（网络）");
    if (!response || response.status !== 200 || !data) {
      return finish("error", "", "DNS: 请求失败，状态码 " + (response ? response.status : "无响应"));
    }
    var parsed;
    try { parsed = JSON.parse(data); } catch (e) {
      return finish("error", "", "DNS: 响应解析失败");
    }
    var items = [];
    if (Array.isArray(parsed)) items = parsed;
    else if (parsed && typeof parsed === "object") {
      Object.keys(parsed).forEach(function (k) {
        var v = parsed[k];
        if (v && typeof v === "object") items.push(v);
      });
    }
    items = items.filter(function (it) { return it && (it.IP || it.CountryCode); });
    if (!items.length) return finish("error", "", "DNS: 未获取到 DNS 记录");

    var lines = items.map(function (it) {
      var parts = [it.IP || "未知 IP"];
      var where = [it.CountryCode, it.City].filter(Boolean).join(" / ");
      if (where) parts.push(where);
      if (it.ISP) parts.push(it.ISP);
      return parts.join(" · ");
    });
    var region = (items[0].CountryCode || "").toUpperCase();
    return finish("unlocked", region, lines.join("\n"));
  });
})();
