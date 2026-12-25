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

// Wikipedia 可编辑测试
// 检测方法：GET 中文维基沙盒编辑页（与 RegionRestrictionCheck 的 WebTest_Wikipedia_Editable 相同，增加正向标记以防止空白页面误报）
// 判据：含 banned（大小写不敏感）→ locked；存在编辑框或沙盒标题且无 banned → unlocked；
//       两者均不存在 → error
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

  $httpClient.get({
    url: "https://zh.wikipedia.org/w/index.php?title=Wikipedia%3A%E6%B2%99%E7%9B%92&action=edit",
    timeout: 8000,
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
      "Accept-Language": "zh-CN,zh;q=0.9"
    }
  }, function (err, response, data) {
    if (err) return finish("error", "", "Wikipedia: 网络连接失败");
    if (!response || response.status !== 200 || !data) {
      return finish("error", "", "Wikipedia: 请求失败，状态码 " + (response ? response.status : "无响应"));
    }
    if (/banned/i.test(data)) {
      return finish("locked", "", "Wikipedia: 不可编辑 (IP 被封禁)");
    }
    var hasEditor = data.indexOf('name="wpTextbox1"') !== -1 ||
                    data.indexOf("wpTextbox1") !== -1 ||
                    data.indexOf("沙盒") !== -1;
    if (hasEditor) {
      return finish("unlocked", "", "Wikipedia: 可编辑");
    }
    return finish("error", "", "Wikipedia: 未能确认编辑页状态");
  });
})();
