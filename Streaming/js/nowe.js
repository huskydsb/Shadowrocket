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

// Now E 解锁检测
// 方法：POST webtvapi.nowe.com/16/1/getVodURL 取写死 contentId 的点播地址（照原脚本/RRC），deviceId 运行时随机生成
// 判据：两判据都读 OTTAPI_ResponseCode（原脚本 GEO 读错字段）：SUCCESS=unlocked（region HK）；GEO_CHECK_FAIL=locked；其他/解析失败=error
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

const body = JSON.stringify({
  contentId: "202310181863841", // 写死节目 ID，有下架风险
  contentType: "Vod",
  pin: "",
  deviceName: "Browser",
  // 原脚本为写死 w-xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxx，改运行时随机同格式，避免共用同一设备标识
  deviceId: "w-" + randHex(8) + "-" + randHex(4) + "-" + randHex(4) + "-" + randHex(4) + "-" + randHex(8),
  deviceType: "WEB",
  secureCookie: null,
  callerReferenceNo: "W" + Date.now() + Math.floor(Math.random() * 1000),
  profileId: null,
  mupId: null,
  // sessionId/trackId 保留原脚本写死值：随机化后服务端是否接受未经实测，实测通过后再改随机
  trackId: "738296446.226.1737037103860.2",
  sessionId: "c39f03e6-9e74-4d24-a82f-e0d0f328bb70"
});

$httpClient.post(
  {
    url: "https://webtvapi.nowe.com/16/1/getVodURL",
    headers: {
      "Accept": "application/json, text/javascript, */*; q=0.01",
      "Accept-Language": "zh-CN,zh;q=0.9,en-GB;q=0.8,en;q=0.7,en-US;q=0.6",
      "Content-Type": "text/plain",
      "Origin": "https://www.nowe.com",
      "Referer": "https://www.nowe.com/",
      "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0"
    },
    body: body,
    timeout: 8000
  },
  function (err, resp, data) {
    if (err) return finish("error", "", "Now E: 网络连接失败");
    if (!resp || resp.status !== 200) {
      return finish("error", "", "Now E: 检测异常 (HTTP " + (resp ? resp.status : "?") + ")");
    }
    let parsed = null;
    try {
      parsed = JSON.parse(data);
    } catch (e) {
      return finish("error", "", "Now E: 检测异常（响应解析失败）");
    }
    const code = parsed && parsed.OTTAPI_ResponseCode;
    if (code === "SUCCESS") finish("unlocked", "HK", "Now E: 已解锁 (地区: HK)");
    else if (code === "GEO_CHECK_FAIL") finish("locked", "", "Now E: 未解锁（地理位置不符合要求）");
    else finish("error", "", "Now E: 检测异常（错误代码: " + (code || "未知") + "）");
  }
);
