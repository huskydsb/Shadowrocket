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

// LINE TV (TW) 解锁测试
// 检测方法：三步——首页找 main js → 下载提取 appId → 调节目 API 取 countryCode
// 判据：countryCode=228（台湾）→ unlocked；取不到任一步 → error；其他值 → locked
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
  var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

  function get(url, headers, cb) {
    $httpClient.get({ url: url, timeout: 8000, headers: headers }, function (err, response, data) {
      if (err) return cb("网络连接失败");
      if (!response || response.status !== 200 || !data) {
        return cb("请求失败，状态码 " + (response ? response.status : "无响应"));
      }
      cb(null, data);
    });
  }

  // 第一步：首页找 main js（正则按 RRC 放宽，不再要求 -prod 后缀）
  get("https://www.linetv.tw/", { "User-Agent": UA }, function (err, body) {
    if (err) return finish("error", "", "LINE TV: " + err + "（首页）");
    var m = body.match(/src="([^"]*\/main-[a-z0-9]{8}[^"]*\.js)"/) ||
            body.match(/(\/main-[a-z0-9]{8}[^"']*\.js)/);
    if (!m) return finish("error", "", "LINE TV: 未找到 main.js 链接");
    var mainJsUrl = m[1];
    if (mainJsUrl.indexOf("//") === 0) mainJsUrl = "https:" + mainJsUrl;
    else if (mainJsUrl.charAt(0) === "/") mainJsUrl = "https://www.linetv.tw" + mainJsUrl;

    // 第二步：下载 main js 提取 appId
    get(mainJsUrl, { "User-Agent": UA, "Referer": "https://www.linetv.tw/" }, function (err2, jsBody) {
      if (err2) return finish("error", "", "LINE TV: " + err2 + "（main.js）");
      var am = jsBody.match(/appId:"([^"]+)"/);
      if (!am) return finish("error", "", "LINE TV: 未找到 appId");
      var appId = am[1];

      // 第三步：节目 API 取 countryCode（228=台湾）
      var apiUrl = "https://www.linetv.tw/api/part/11829/eps/1/part?appId=" +
        encodeURIComponent(appId) + "&productType=FAST&version=10.38.0";
      get(apiUrl, { "User-Agent": UA, "Referer": "https://www.linetv.tw/" }, function (err3, apiBody) {
        if (err3) return finish("error", "", "LINE TV: " + err3 + "（API）");
        var cm = apiBody.match(/"countryCode"\s*:\s*(\d+)/);
        if (!cm) return finish("error", "", "LINE TV: 未能解析 countryCode");
        if (cm[1] === "228") {
          return finish("unlocked", "TW", "LINE TV: 已解锁 (地区: TW)");
        }
        return finish("locked", "", "LINE TV: 未解锁 (countryCode: " + cm[1] + "，仅台湾可用)");
      });
    });
  });
})();
