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

// iQIYI 国际版（iq.com）地区检测
// 方法：GET iq.com 首页，优先从响应头（Set-Cookie/Location）提取 mod 地区参数，备用方案为从响应体提取
// 判据：获取到合法 mod 值（2~3 字母，NTW→TW）=unlocked+region；无法获取=error（本项为地区测试，不作封锁判定）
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
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
};

function normalizeMod(value) {
  if (!value || !/^[A-Za-z]{2,3}$/.test(value)) return "";
  let code = value.toUpperCase();
  if (code === "NTW") code = "TW";
  // region 仅返回两字母代码；三字母且非 NTW 时不回填，避免前端国旗渲染错位
  return /^[A-Z]{2}$/.test(code) ? code : "";
}

$httpClient.get(
  { url: "https://www.iq.com/", headers: HEADERS, timeout: 8000 },
  function (err, resp, data) {
    if (err) return finish("error", "", "iQIYI: 网络连接失败");
    if (!resp || resp.status >= 400) {
      return finish("error", "", "iQIYI: 检测异常 (HTTP " + (resp ? resp.status : "?") + ")");
    }

    let region = "";
    // 1) 响应头优先（参照 RegionRestrictionCheck 读取响应头 mod；键名大小写均尝试，值可能是数组）
    const headers = resp.headers || {};
    const headerValues = [
      headers["Set-Cookie"], headers["set-cookie"],
      headers["Location"], headers["location"]
    ];
    for (let i = 0; i < headerValues.length && !region; i++) {
      let v = headerValues[i];
      if (!v) continue;
      if (Array.isArray(v)) v = v.join("\n");
      const m = String(v).match(/mod=([A-Za-z]{2,3})/);
      if (m) region = normalizeMod(m[1]);
    }
    // 2) 响应体备用：仅识别 "mod":"xx" 或 ?mod=/&mod= 形式，不取无前缀的 mod= 首个匹配
    if (!region) {
      const body = String(data || "");
      const m = body.match(/"mod"\s*:\s*"([A-Za-z]{2,3})"/) || body.match(/[?&]mod=([A-Za-z]{2,3})/);
      if (m) region = normalizeMod(m[1]);
    }

    if (!region && /mod[=:"']+int/i.test(String(data || ""))) {
      // mod=int 表示国际版（2026-12 实测 US 出口），可正常访问但不对应具体国家
      finish("unlocked", "", "iQIYI: 已解锁 (国际版)");
    } else if (region) {
      finish("unlocked", region, "iQIYI: 已解锁 (地区: " + region + ")");
    } else {
      finish("error", "", "iQIYI: 检测异常（未取到地区信息）");
    }
  }
);
