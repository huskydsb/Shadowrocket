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

// Niconico 解锁检测
// 方法：视频页 so23017073 查地区限制文案 → 直播首页取直播 ID → 直播页查 notAllowedCountry
// 判据：视频页含「同じ地域」=locked；直播页含 notAllowedCountry=partial（官方直播不可用）；两标记都无且视频页正向标记在=unlocked；正向标记不在=error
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

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  "Accept": "*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
  "Accept-Language": "en-US,en;q=0.9"
};

// 参照 RegionRestrictionCheck 的 liveID 过滤：切分后排除会员限定（isOfficialChannelMemberFree:true）、
// playerProgram / ON_AIR 段，只保留含「話」（集数）的官方直播剧，取第一个 lv ID
function extractLiveID(html) {
  // 页面结构已变更（isOfficialChannelMemberFree 标记已移除），取第一个 lv ID
  const m = String(html || "").match(/lv[0-9]{6,}/);
  return m ? m[0] : null;
}

$httpClient.get(
  { url: "https://www.nicovideo.jp/watch/so23017073", headers: HEADERS, timeout: 8000 },
  function (err, resp, data) {
    if (err) return finish("error", "", "Niconico: 网络连接失败");
    if (!resp || resp.status !== 200) return finish("error", "", "Niconico: 视频页请求失败 (HTTP " + (resp ? resp.status : "?") + ")");
    const videoPage = String(data || "");
    if (videoPage.indexOf("同じ地域") !== -1) {
      return finish("locked", "", "Niconico: 未解锁（地区限制）");
    }
    // 正向校验：确认获取到的是正常视频页（播放器/标题标记），防验证码页、空白页面误报解锁
    const hasPositiveMark =
      videoPage.indexOf("so23017073") !== -1 &&
      /<title[^>]*>[^<]*ニコニコ|watch-page|VideoPlayer|data-nico/i.test(videoPage);

    $httpClient.get(
      {
        url: "https://live.nicovideo.jp/?cmnhd_ref=device=pc&site=nicolive&pos=header_servicelink&ref=WatchPage-Anchor",
        headers: HEADERS,
        timeout: 8000
      },
      function (err2, resp2, data2) {
        if (err2) return finish("error", "", "Niconico: 直播首页请求失败（网络错误）");
        if (!resp2 || resp2.status !== 200) return finish("error", "", "Niconico: 直播首页请求失败 (HTTP " + (resp2 ? resp2.status : "?") + ")");
        const liveID = extractLiveID(data2);
        if (!liveID) return finish("error", "", "Niconico: 未找到符合条件的官方直播（页面结构可能已变化）");

        $httpClient.get(
          { url: "https://live.nicovideo.jp/watch/" + liveID, headers: HEADERS, timeout: 8000 },
          function (err3, resp3, data3) {
            if (err3) return finish("error", "", "Niconico: 直播页请求失败（网络错误）");
            if (!resp3 || resp3.status !== 200) return finish("error", "", "Niconico: 直播页请求失败 (HTTP " + (resp3 ? resp3.status : "?") + ")");
            if (String(data3 || "").indexOf("notAllowedCountry") !== -1) {
              return finish("partial", "", "Niconico: 部分可用（官方直播不可用，LiveID: " + liveID + "）");
            }
            if (!hasPositiveMark) {
              return finish("error", "", "Niconico: 检测异常（视频页未确认到正常内容标记）");
            }
            finish("unlocked", "", "Niconico: 已解锁 (LiveID: " + liveID + ")");
          }
        );
      }
    );
  }
);
