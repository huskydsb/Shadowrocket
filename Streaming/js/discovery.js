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

// Discovery+ 解锁测试（移植自 RegionRestrictionCheck MediaUnlockTest_DiscoveryPlus）
// 检测方法：三步串行：bootstrapInfo 获取 baseApiUrl/realm → /token 获取匿名短期 token（deviceId 随机生成）
//           → cms/routes/tabbed-home 带 st cookie 查询首页内容
// 判据：realm=dplusapac → locked（亚太未开通）；响应含 unavailable/not yet available → locked；
//       含 relationships 字段 → unlocked+mainTerritoryCode 地区；两者均不存在 → error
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

  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";
  function headers(extra) {
    var h = {
      "Accept": "*/*",
      "Accept-Language": "en-US,en;q=0.9",
      "Origin": "https://www.discoveryplus.com",
      "Referer": "https://www.discoveryplus.com/",
      "User-Agent": UA,
      "x-disco-client": "WEB:UNKNOWN:dplus_us:2.46.0"
    };
    if (extra) for (var k in extra) h[k] = extra[k];
    return h;
  }
  function get(url, hdrs, cb) {
    $httpClient.get({ url: url, timeout: 8000, headers: hdrs }, function (err, response, data) {
      if (err || !response) return cb("network");
      if (response.status !== 200) return cb("http " + response.status);
      cb(null, data || "");
    });
  }
  function pick(text, field) {
    var m = new RegExp('"' + field + '"\\s*:\\s*"([^"]+)"').exec(text || "");
    return m ? m[1] : "";
  }
  function randomId() {
    var s = "";
    for (var i = 0; i < 32; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
    return s;
  }

  get("https://global-prod.disco-api.com/bootstrapInfo",
      headers({ "x-disco-params": "bid=dplus,hn=www.discoveryplus.com" }),
      function (err, data) {
    if (err) return finish("error", "", "Discovery+: 网络连接失败（bootstrapInfo）");
    var baseApiUrl = pick(data, "baseApiUrl");
    var realm = pick(data, "realm");
    if (!baseApiUrl || !realm) return finish("error", "", "Discovery+: bootstrapInfo 响应异常");
    if (realm === "dplusapac") {
      return finish("locked", "", "Discovery+: 未解锁（亚太地区未开通）");
    }
    var deviceId = randomId();
    get(baseApiUrl + "/token?deviceId=" + deviceId + "&realm=" + realm + "&shortlived=true",
        headers({
          "x-device-info": "dplus_us/2.46.0 (desktop/desktop; Windows/NT 10.0; " + deviceId + ")",
          "x-disco-params": "realm=" + realm + ",bid=dplus,hn=www.discoveryplus.com,hth=,features=ar"
        }),
        function (err2, data2) {
      if (err2) return finish("error", "", "Discovery+: 网络连接失败（token）");
      var token = pick(data2, "token");
      if (!token) return finish("error", "", "Discovery+: token 响应异常");
      get(baseApiUrl + "/cms/routes/tabbed-home?include=default&decorators=viewingHistory,isFavorite,playbackAllowed,contentAction",
          headers({
            "Cookie": "st=" + token,
            "x-disco-params": "realm=dplay,bid=dplus,hn=www.discoveryplus.com,hth=,features=ar"
          }),
          function (err3, data3) {
        if (err3) return finish("error", "", "Discovery+: 网络连接失败（首页）");
        var blocked = /is unavailable in your|not yet available/i.test(data3);
        var ok = /relationships/i.test(data3);
        var region = pick(data3, "mainTerritoryCode").toUpperCase();
        if (!blocked && !ok) return finish("error", "", "Discovery+: 首页响应异常");
        if (blocked) return finish("locked", region, "Discovery+: 未解锁（该地区不可用）");
        return finish("unlocked", region, "Discovery+: 已解锁" + (region ? " (地区: " + region + ")" : ""));
      });
    });
  });
})();
