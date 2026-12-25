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

// IP 地址：直连出口 vs 代理出口对比
// 直连 API：myip.ipip.net（国内服务，规则应走 DIRECT/Mainland），备用 cip.cc
// 代理 API：api.ipify.org（规则应走代理/Global），备用 4.ipcheck.ing；IPv6 代理 6.ipcheck.ing
// Shadowrocket 模块需配合 [Rule]：
//   DOMAIN-SUFFIX,ipip.net,DIRECT / DOMAIN-SUFFIX,cip.cc,DIRECT
//   DOMAIN-SUFFIX,ipify.org,PROXY / DOMAIN-SUFFIX,ipcheck.ing,PROXY
// 判定：拿到代理 IPv4 → unlocked；只拿到直连 → partial；全失败 → error
(function () {
  var finished = false;
  function done(status, region, message) {
    if (finished) return;
    finished = true;
    $done({ response: { status: 200, headers: { "Content-Type": "application/json;charset=UTF-8" },
      body: JSON.stringify({ status: status, region: region || "", message: message }) } });
  }
  function get(url, cb) {
    $httpClient.get({ url: url, timeout: 6000, headers: { "User-Agent": "curl/8.0" } },
      function (err, resp, data) { cb(err, resp || {}, data || ""); });
  }
  var V4 = /\b(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\b/;
  var V6 = /\b([0-9a-fA-F]{0,4}(?::[0-9a-fA-F]{0,4}){2,7})\b/;
  function validV4(ip) {
    return ip && ip.split(".").every(function (n) { return +n >= 0 && +n <= 255; });
  }
  function pickV4(text) {
    var m = String(text).match(V4);
    return m && validV4(m[1]) ? m[1] : "";
  }
  function pickV6(text) {
    var m = String(text).match(V6);
    return m && m[1].indexOf(":") > -1 ? m[1] : "";
  }

  var directV4 = "", directLoc = "", directV6 = "", proxyV4 = "", proxyV6 = "";

  // 1) 直连 IPv4（带归属地）
  get("https://myip.ipip.net", function (err, resp, data) {
    if (!err && resp.status === 200) {
      directV4 = pickV4(data);
      var loc = data.match(/来自于：(.+)/);
      if (loc) directLoc = loc[1].trim();
    }
    if (directV4) return stepDirectV6();
    get("https://cip.cc", function (err2, resp2, data2) {
      if (!err2 && resp2.status === 200) {
        directV4 = pickV4(data2);
        var loc2 = data2.match(/地址\s*:\s*(.+)/);
        if (loc2) directLoc = loc2[1].trim();
      }
      stepDirectV6();
    });
  });

  // 2) 直连 IPv6（无 IPv6 直连时显示未获取，属正常）
  function stepDirectV6() {
    get("https://6.ipw.cn", function (err, resp, data) {
      if (!err && resp.status === 200) directV6 = pickV6(data);
      stepProxyV4();
    });
  }

  // 3) 代理 IPv4
  function stepProxyV4() {
    get("https://api.ipify.org", function (err, resp, data) {
      if (!err && resp.status === 200) proxyV4 = pickV4(data);
      if (proxyV4) return stepProxyV6();
      get("https://4.ipcheck.ing", function (err2, resp2, data2) {
        if (!err2 && resp2.status === 200) proxyV4 = pickV4(data2);
        stepProxyV6();
      });
    });
  }

  // 4) 代理 IPv6
  function stepProxyV6() {
    get("https://6.ipcheck.ing", function (err, resp, data) {
      if (!err && resp.status === 200) proxyV6 = pickV6(data);
      finish();
    });
  }

  function finish() {
    var lines = [
      "直连 IPv4: " + (directV4 || "未获取") + (directLoc ? "（" + directLoc + "）" : ""),
      "直连 IPv6: " + (directV6 || "未获取"),
      "代理 IPv4: " + (proxyV4 || "未获取"),
      "代理 IPv6: " + (proxyV6 || "未获取")
    ];
    if (directV4 && proxyV4) {
      lines.push(directV4 === proxyV4 ? "直连与代理出口相同（代理未生效或规则未分流）" : "直连与代理出口不同，分流正常");
    }
    var status = proxyV4 ? "unlocked" : (directV4 ? "partial" : "error");
    done(status, "", lines.join("\n"));
  }
})();
