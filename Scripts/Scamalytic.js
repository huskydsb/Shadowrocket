// Scamalytics 解锁检测（独立运行版）
// 判定逻辑与流媒体解锁测试模块 Streaming/js/scamalytics.js 一致，结果以系统通知推送。
// 适用于 cron 定时任务或手动运行；模块版请使用 Sgmodule/流媒体解锁测试.module。
(function(){
  var __origDone = $done;
  $done = function(arg){
    var msg = "";
    try { msg = JSON.parse(arg.response.body).message || ""; } catch(e) {}
    if (typeof $notification !== "undefined" && $notification.post) {
      $notification.post("Scamalytics 检测结果", "", msg);
    }
    __origDone({ title: "Scamalytics 检测结果", content: msg });
  };
})();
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

// Scamalytics IP 欺诈评分
// 检测方法：ipwho.is 获取出口 IP、地理位置与 ISP → scamalytics.com/search 提取 <pre> 里的 score/risk
// 判据：score 必须为数字判定为成功；risk low → unlocked、medium → partial、
//       high/very high → locked；无法获取 score → error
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
  var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1";

  $httpClient.get({
    url: "https://ipwho.is/",
    timeout: 8000,
    headers: { "User-Agent": UA, "Accept": "application/json" }
  }, function (err, response, data) {
    if (err) return finish("error", "", "Scamalytics: 获取出口 IP 失败（网络）");
    if (!response || response.status !== 200 || !data) {
      return finish("error", "", "Scamalytics: 获取出口 IP 失败，状态码 " + (response ? response.status : "无响应"));
    }
    var info;
    try { info = JSON.parse(data); } catch (e) {
      return finish("error", "", "Scamalytics: 出口 IP 响应解析失败");
    }
    var ip = info && info.ip;
    if (!ip || info.success === false) {
      return finish("error", "", "Scamalytics: 未能获取出口 IP");
    }
    var region = (info.country_code || "").toUpperCase();
    var city = info.city || "";
    var country = info.country || region;
    var isp = (info.connection && info.connection.isp) || "";

    $httpClient.get({
      url: "https://scamalytics.com/search?ip=" + encodeURIComponent(ip),
      timeout: 8000,
      headers: {
        "User-Agent": UA,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9"
      }
    }, function (err2, response2, data2) {
      if (err2) return finish("error", region, "Scamalytics: 查询失败（网络）\nIP: " + ip);
      if (!response2 || response2.status !== 200 || !data2) {
        return finish("error", region, "Scamalytics: 查询失败，状态码 " + (response2 ? response2.status : "无响应") + "\nIP: " + ip);
      }
      var pre = data2.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
      var scope = pre ? pre[1] : data2;
      var sm = scope.match(/"?score"?\s*:\s*"?(\d+(?:\.\d+)?)"?/i);
      var rm = scope.match(/"?risk"?\s*:\s*"?(very high|high|medium|low)"?/i);
      if (!sm) {
        return finish("error", region, "Scamalytics: 未能解析欺诈分数\nIP: " + ip);
      }
      var score = sm[1];
      var risk = rm ? rm[1].toLowerCase() : "";
      var riskText = { "low": "低风险", "medium": "中等风险", "high": "高风险", "very high": "非常高风险" }[risk] || "未知风险";
      var status = risk === "low" ? "unlocked"
        : risk === "medium" ? "partial"
        : (risk === "high" || risk === "very high") ? "locked"
        : "partial";
      var lines = [
        "IP: " + ip,
        "地区: " + [country, city].filter(Boolean).join(" / "),
        isp ? "ISP: " + isp : "",
        "欺诈分数: " + score,
        "风险等级: " + riskText + (risk ? " (" + risk + ")" : "")
      ].filter(Boolean);
      return finish(status, region, lines.join("\n"));
    });
  });
})();
