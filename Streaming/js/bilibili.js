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

// Bilibili 三区限定解锁检测（大陆 / 港澳台 / 台湾）
// 方法：串行请求三部地区限定番剧的 pgc/player/web/playurl 接口（参照 RegionRestrictionCheck 三个 Bilibili 函数）
// 判据：响应 JSON 的 code：0=该区解锁，-10403=未解锁，其他情况或解析失败时=异常；三区全解锁 unlocked、部分解锁 partial、全未解锁 locked、全异常 error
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

// 三部地区限定番剧 ep_id 固定（参参照原脚本与 RegionRestrictionCheck），番剧下架时需更换
const AREAS = [
  {
    name: "哔哩哔哩大陆限定",
    url: "https://api.bilibili.com/pgc/player/web/playurl?avid=82846771&qn=0&type=&otype=json&ep_id=307247&fourk=1&fnver=0&fnval=16&session={session}&module=bangumi"
  },
  {
    name: "哔哩哔哩港澳台限定",
    url: "https://api.bilibili.com/pgc/player/web/playurl?avid=18281381&cid=29892777&qn=0&type=&otype=json&ep_id=183799&fourk=1&fnver=0&fnval=16&session={session}&module=bangumi"
  },
  {
    name: "哔哩哔哩台湾限定",
    url: "https://api.bilibili.com/pgc/player/web/playurl?avid=50762638&cid=100279344&qn=0&type=&otype=json&ep_id=268176&fourk=1&fnver=0&fnval=16&session={session}&module=bangumi"
  }
];

function randSession() {
  let s = "";
  for (let i = 0; i < 32; i++) s += "0123456789abcdef"[Math.floor(Math.random() * 16)];
  return s;
}

const results = []; // {name, state: "unlocked"|"locked"|"error", note}

function testArea(index) {
  if (index >= AREAS.length) {
    const unlockedCount = results.filter(function (r) { return r.state === "unlocked"; }).length;
    const lockedCount = results.filter(function (r) { return r.state === "locked"; }).length;
    let status;
    if (unlockedCount === AREAS.length) status = "unlocked";
    else if (unlockedCount > 0) status = "partial";
    else if (lockedCount > 0) status = "locked";
    else status = "error";
    const message = results.map(function (r) { return r.name + ": " + r.note; }).join("\n");
    return finish(status, "", message);
  }

  const area = AREAS[index];
  $httpClient.get(
    { url: area.url.replace("{session}", randSession()), headers: { "User-Agent": UA }, timeout: 8000 },
    function (err, resp, data) {
      if (err) {
        results.push({ name: area.name, state: "error", note: "检测异常（网络错误）" });
      } else if (!resp || resp.status !== 200) {
        results.push({ name: area.name, state: "error", note: "检测异常 (HTTP " + (resp ? resp.status : "?") + ")" });
      } else {
        let code = null;
        try {
          const parsed = JSON.parse(data);
          if (parsed && typeof parsed.code === "number") code = parsed.code;
        } catch (e) {
          code = null;
        }
        if (code === 0) results.push({ name: area.name, state: "unlocked", note: "已解锁" });
        else if (code === -10403) results.push({ name: area.name, state: "locked", note: "未解锁" });
        else if (code === null) results.push({ name: area.name, state: "error", note: "检测异常（响应解析失败）" });
        else results.push({ name: area.name, state: "error", note: "检测异常 (code: " + code + ")" });
      }
      testArea(index + 1);
    }
  );
}

testArea(0);
