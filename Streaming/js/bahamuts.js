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

// Bahamut Anime（巴哈姆特动画疯）解锁检测
// 方法：getdeviceid.php 获取 deviceid，token.php 获取播放令牌，首页获取 data-geo 地区（参照 RegionRestrictionCheck MediaUnlockTest_BahamutAnime）
// 判据：token 响应含 animeSn 判定为已解锁（data-geo 只标注地区）；不含 animeSn 为未解锁；deviceid 无法获取/网络错误为异常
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

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const SN = "37783"; // 测试番剧 sn（固定，有下架风险，下架时需换 sn）

// 从响应头提取 Set-Cookie 的 name=value 部分，拼接为 Cookie 请求头手动转发
function cookieFrom(headers) {
  if (!headers) return "";
  let raw = headers["Set-Cookie"] || headers["set-cookie"] || "";
  if (Array.isArray(raw)) raw = raw.join("\n");
  if (!raw) return "";
  return raw
    .split(/\n|,(?=\s*[^;,=\s]+=[^;,]*)/)
    .map(function (part) { return part.split(";")[0].trim(); })
    .filter(function (pair) { return pair.indexOf("=") > 0; })
    .join("; ");
}

$httpClient.get(
  { url: "https://ani.gamer.com.tw/ajax/getdeviceid.php", headers: { "User-Agent": UA }, timeout: 8000 },
  function (err, resp, data) {
    if (err) return finish("error", "", "Bahamut Anime: 网络连接失败");
    if (!resp || resp.status !== 200) return finish("error", "", "Bahamut Anime: 获取设备 ID 失败 (HTTP " + (resp ? resp.status : "?") + ")");
    const m = String(data || "").match(/"deviceid"\s*:\s*"([^"]+)"/);
    if (!m) return finish("error", "", "Bahamut Anime: 无法提取设备 ID");
    const deviceid = m[1];
    const cookie1 = cookieFrom(resp.headers);

    const tokenHeaders = { "User-Agent": UA };
    if (cookie1) tokenHeaders["Cookie"] = cookie1;
    $httpClient.get(
      {
        url: "https://ani.gamer.com.tw/ajax/token.php?adID=89422&sn=" + SN + "&device=" + encodeURIComponent(deviceid),
        headers: tokenHeaders,
        timeout: 8000
      },
      function (err2, resp2, data2) {
        if (err2) return finish("error", "", "Bahamut Anime: 获取令牌失败（网络错误）");
        if (!resp2 || resp2.status !== 200) return finish("error", "", "Bahamut Anime: 获取令牌失败 (HTTP " + (resp2 ? resp2.status : "?") + ")");
        const hasAnimeSn = String(data2 || "").indexOf("animeSn") !== -1;
        const cookie2 = cookieFrom(resp2.headers) || cookie1;

        const homeHeaders = { "User-Agent": UA, "Accept-Language": "zh-CN,zh;q=0.9" };
        if (cookie2) homeHeaders["Cookie"] = cookie2;
        $httpClient.get(
          { url: "https://ani.gamer.com.tw/", headers: homeHeaders, timeout: 8000 },
          function (err3, resp3, data3) {
            let region = "";
            if (!err3 && resp3 && resp3.status === 200) {
              const gm = String(data3 || "").match(/data-geo="([^"]+)"/);
              if (gm && /^[A-Za-z]{2}$/.test(gm[1])) region = gm[1].toUpperCase();
            }
            if (hasAnimeSn) {
              finish("unlocked", region, "Bahamut Anime: 已解锁" + (region ? " (地区: " + region + ")" : ""));
            } else {
              finish("locked", region, "Bahamut Anime: 未解锁" + (region ? " (地区: " + region + ")" : ""));
            }
          }
        );
      }
    );
  }
);
