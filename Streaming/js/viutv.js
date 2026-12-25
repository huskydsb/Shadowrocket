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

// ViuTV 解锁检测
// 方法：POST api.viu.now.com/p8/3/getLiveURL 取频道 099 直播地址（参参照原脚本与 RegionRestrictionCheck），deviceId 于运行时随机生成
// 判据：responseCode SUCCESS=unlocked（region HK）；GEO_CHECK_FAIL=locked；其他情况或解析失败时=error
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

function randHex(len) {
  let s = "";
  for (let i = 0; i < len; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}

function timestampRef() {
  const d = new Date();
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  return "" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
    pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

const body = JSON.stringify({
  callerReferenceNo: timestampRef(),
  contentId: "099",
  contentType: "Channel",
  channelno: "099",
  mode: "prod",
  deviceId: randHex(20), // 原脚本为固定 20 位 hex，改运行时随机，避免共用同一设备标识
  deviceType: "ANDROID_WEB"
});

$httpClient.post(
  {
    url: "https://api.viu.now.com/p8/3/getLiveURL",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    },
    body: body,
    timeout: 8000
  },
  function (err, resp, data) {
    if (err) return finish("error", "", "ViuTV: 网络连接失败");
    if (!resp || resp.status !== 200) {
      return finish("error", "", "ViuTV: 检测异常 (HTTP " + (resp ? resp.status : "?") + ")");
    }
    let parsed = null;
    try {
      parsed = JSON.parse(data);
    } catch (e) {
      return finish("error", "", "ViuTV: 检测异常（响应解析失败）");
    }
    const code = parsed && parsed.responseCode;
    if (code === "SUCCESS") finish("unlocked", "HK", "ViuTV: 已解锁 (地区: HK)");
    else if (code === "GEO_CHECK_FAIL") finish("locked", "", "ViuTV: 未解锁（地理位置不符合要求）");
    else finish("error", "", "ViuTV: 检测异常（错误代码: " + (code || "未知") + "）");
  }
);
