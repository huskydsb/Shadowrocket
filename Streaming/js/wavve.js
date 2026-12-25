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

// Wavve 解锁测试（移植自 RegionRestrictionCheck MediaUnlockTest_Wavve）
// 检测方法：GET apis.wavve.com/fz/streaming 请求一部固定电影的 DASH 流地址，仅检查 HTTP 状态码
//           apikey 为 Wavve 网页端公开客户端参数（与 RRC 同款），非账号凭据；guid 于运行时随机生成
// 判据：200 → unlocked (KR)；403/550 → locked；其他状态码/网络失败 → error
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

  function uuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      return (c === "x" ? r : (r & 0x3 | 0x8)).toString(16);
    });
  }

  var url = "https://apis.wavve.com/fz/streaming?device=pc&partner=pooq" +
    "&apikey=E5F3E0D30947AA5440556471321BB6D9&credential=none&service=wavve&pooqzone=none&region=kor&drm=pr" +
    "&targetage=all&contentid=MV_C3001_C300000012559&contenttype=movie&hdr=sdr" +
    "&videocodec=avc&audiocodec=ac3&issurround=n&format=normal&withinsubtitle=n" +
    "&action=dash&protocol=dash&quality=auto&deviceModelId=Windows%2010" +
    "&guid=" + uuid() + "&lastplayid=none&authtype=cookie&isabr=y&ishevc=n";

  $httpClient.get({
    url: url,
    timeout: 8000,
    headers: {
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
    }
  }, function (err, response, data) {
    if (err || !response) return finish("error", "", "Wavve: 网络连接失败");
    if (response.status === 200 && /warning_kr|unlawfully using/i.test(data || "")) {
      return finish("locked", "", "Wavve: 未解锁（服务端警告页，仅韩国可用）");
    }
    if (response.status === 200) return finish("unlocked", "KR", "Wavve: 已解锁 (地区: KR)");
    if (response.status === 403 || response.status === 550) {
      return finish("locked", "", "Wavve: 未解锁 (状态码 " + response.status + "，仅韩国可用)");
    }
    return finish("error", "", "Wavve: 请求失败，状态码 " + response.status);
  });
})();
