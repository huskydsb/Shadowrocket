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

// Google Gemini 解锁检测（移植自 RRC WebTest_Gemini）
// 方法：GET gemini.google.com，检查页面内嵌数据标记。
// 判据：不可用文案 → locked；地区码(,2,1,200,"XXX") + 输入区标记 → unlocked；
//       仅有地区码 → partial；无法获取地区时返回 error。（RegionRestrictionCheck 旧标记 45631641 已失效，2026-12 实测后修正）

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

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
function headerOf(response, name) {
  const h = (response && response.headers) || {};
  return h[name] || h[name.toLowerCase()] || "";
}

$httpClient.get({
  url: "https://gemini.google.com",
  timeout: 8000,
  headers: { "User-Agent": UA, "Accept-Language": "en-US,en;q=0.9" }
}, function (err, response, data) {
  if (err) return finish("error", "", "Gemini: 连接失败 (" + err + ")");
  const code = response ? response.status : 0;
  const body = data || "";
  if (!body) return finish("error", "", "Gemini: 检测异常 (HTTP " + code + "，空响应)");

  const countryMatch = body.match(/,2,1,200,"([A-Z]{3})"/);
  const country3 = countryMatch ? countryMatch[1] : "";
  const MAP3 = {USA:"US",JPN:"JP",KOR:"KR",GBR:"GB",DEU:"DE",FRA:"FR",CAN:"CA",AUS:"AU",TWN:"TW",HKG:"HK",SGP:"SG",IND:"IN",BRA:"BR",MEX:"MX",ESP:"ES",ITA:"IT",NLD:"NL",CHE:"CH",SWE:"SE",NOR:"NO",DNK:"DK",FIN:"FI",POL:"PL",TUR:"TR",IDN:"ID",THA:"TH",VNM:"VN",PHL:"PH",MYS:"MY",NZL:"NZ",ZAF:"ZA",ARE:"AE",SAU:"SA",ISR:"IL",EGY:"EG",ARG:"AR",CHL:"CL",COL:"CO",PER:"PE",UKR:"UA",RUS:"RU",CHN:"CN"};
  const region = MAP3[country3] || "";

  // 地区不可用页面的明确文案（2026-12 实测：可用地区页面无此文案）
  if (/isn't available in your country|not available in your country|unavailable in your country/i.test(body)) {
    return finish("locked", region, "Gemini: 未解锁（该地区不可用）");
  }
  // RegionRestrictionCheck 旧标记 45631641,null,true 已失效（2026-12 实测可用地区页面无此标记）；
  // 新判据：获取到地区码且页面含输入区标记（input-area/ql-editor）时判定为已解锁
  const hasInput = body.indexOf("input-area") !== -1 || body.indexOf("ql-editor") !== -1;
  if (country3 && hasInput) {
    return finish("unlocked", region, "Gemini: 已解锁 (地区: " + country3 + ")");
  }
  if (country3) {
    return finish("partial", region, "Gemini: 取到地区 " + country3 + " 但无输入区标记，可能受限");
  }
  return finish("error", "", "Gemini: 检测异常（未取到地区信息，HTTP " + code + "）");
});
