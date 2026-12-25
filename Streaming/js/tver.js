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

// TVer 解锁测试（移植自 RegionRestrictionCheck MediaUnlockTest_TVer）
// 检测方法：五步串行：创建匿名 platform 用户，callHome 获取一集节目 ID（海外出口返回空 result，表示地区受限） → statics 获取剧集信息
//           （accountID/playerID/videoID/videoRefID）→ Brightcove 播放器 JS 获取 policyKey
//           → Brightcove playback API 查询 error_subcode
// 判据：error_subcode=CLIENT_GEO → locked；无 error_subcode 时判定为 unlocked (JP)；
//       其他 error_subcode 或任一步骤失败时 → error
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
  function headers(origin) {
    return {
      "Accept-Language": "en-US,en;q=0.9",
      "Origin": origin,
      "Referer": origin + "/",
      "User-Agent": UA
    };
  }
  function req(method, url, hdrs, body, cb) {
    var opts = { url: url, timeout: 8000, headers: hdrs };
    if (body) opts.body = body;
    $httpClient[method](opts, function (err, response, data) {
      if (err || !response) return cb("network");
      if (response.status !== 200) return cb("http " + response.status);
      cb(null, data || "");
    });
  }
  function pick(text, field) {
    var m = new RegExp('"' + field + '"\\s*:\\s*"([^"]+)"').exec(text || "");
    return m ? m[1] : "";
  }
  function fail(step) { finish("error", "", "TVer: 检测失败（" + step + "）"); }

  // 1. 创建匿名 platform 用户
  var h1 = headers("https://s.tver.jp");
  h1["Content-Type"] = "application/x-www-form-urlencoded";
  req("post", "https://platform-api.tver.jp/v2/api/platform_users/browser/create", h1, "device_type=pc",
    function (err, data) {
    if (err) return fail("创建用户");
    var uid = pick(data, "platform_uid");
    var token = pick(data, "platform_token");
    if (!uid || !token) return fail("创建用户响应异常");

    // 2. callHome 获取一集节目 ID（海外出口返回空 result，表示地区受限）
    var h2 = headers("https://tver.jp");
    h2["x-tver-platform-type"] = "web";
    var url2 = "https://platform-api.tver.jp/service/api/v1/callHome?platform_uid=" +
      encodeURIComponent(uid) + "&platform_token=" + encodeURIComponent(token) +
      "";
    req("get", url2, h2, null, function (err2, data2) {
      if (err2) return fail("callHome");
      // 海外出口的 callHome 返回空 result（2026-12 实测），判定为地区受限
      if (/"result"\s*:\s*\{\s*\}/.test(data2)) {
        return finish("locked", "", "TVer: 未解锁（地区受限，仅日本可用）");
      }
      var episodeId = "";
      // 参照 RegionRestrictionCheck：优先取 variety.catchup.recomend 组件后的第一个 id
      var seg = data2.split(/variety\.catchup\.recomend/)[1] || "";
      seg = seg.split('"componentID"')[0];
      var m = /"id"\s*:\s*"([a-z0-9]{10,})"/.exec(seg);
      if (m) episodeId = m[1];
      if (!episodeId) {
        var m2 = /"id"\s*:\s*"([a-z0-9]{10,})"/.exec(data2);
        if (m2) episodeId = m2[1];
      }
      if (!episodeId) return fail("未取到节目 ID");

      // 3. 剧集信息
      req("get", "https://statics.tver.jp/content/episode/" + episodeId + ".json",
          headers("https://tver.jp"), null, function (err3, data3) {
        if (err3) return fail("剧集信息");
        var accountID = pick(data3, "accountID");
        var playerID = pick(data3, "playerID");
        var videoID = pick(data3, "videoID");
        var videoRefID = pick(data3, "videoRefID");
        if (!accountID || !playerID || (!videoID && !videoRefID)) return fail("剧集信息字段缺失");

        // 4. Brightcove 播放器 JS 获取 policyKey / deliveryConfigId
        req("get", "https://players.brightcove.net/" + accountID + "/" + playerID + "_default/index.min.js",
            { "Referer": "https://tver.jp/", "Accept-Language": "en-US,en;q=0.9", "User-Agent": UA },
            null, function (err4, data4) {
          if (err4) return fail("播放器信息");
          var pk = /policyKey:"([^"]+)"/.exec(data4);
          var policyKey = pk ? pk[1] : "";
          if (!policyKey) return fail("未取到 policyKey");

          // 5. Brightcove playback 最终检查
          var url5;
          if (videoRefID) {
            url5 = "https://edge.api.brightcove.com/playback/v1/accounts/" + accountID +
              "/videos/ref%3A" + encodeURIComponent(videoRefID);
          } else {
            var dc = /deliveryConfigId:"([^"]+)"/.exec(data4);
            url5 = "https://edge.api.brightcove.com/playback/v1/accounts/" + accountID +
              "/videos/" + videoID + "?config_id=" + (dc ? dc[1] : "");
          }
          var h5 = headers("https://tver.jp");
          h5["Accept"] = "application/json;pk=" + policyKey;
          req("get", url5, h5, null, function (err5, data5) {
            if (err5) return fail("播放检查");
            var subcode = pick(data5, "error_subcode");
            if (subcode === "CLIENT_GEO") {
              return finish("locked", "", "TVer: 未解锁（仅日本可用）");
            }
            if (!subcode) return finish("unlocked", "JP", "TVer: 已解锁 (地区: JP)");
            return finish("error", "", "TVer: 检测失败（error_subcode: " + subcode + "）");
          });
        });
      });
    });
  });
})();
