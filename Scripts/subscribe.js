// 机场流量查询
// 读取模块参数中的订阅链接，逐个请求并以系统通知推送流量与到期信息。
// 参数格式：机场订阅链接=<链接>，多个链接以空格、换行或逗号分隔。

const notify = (title, message) => {
  try {
    if (typeof $notification !== "undefined") $notification.post(title, "", message);
    else if (typeof $notify !== "undefined") $notify(title, "", message);
  } catch (e) { console.log("通知发送失败: " + e); }
};

let finished = false;
const done = () => { if (!finished) { finished = true; $done(); } };

// 解析参数：兼容 "机场订阅链接=..." 与直接传链接串两种形式
let subListRaw = "";
try {
  const raw = typeof $argument !== "undefined" ? String($argument || "") : "";
  const match = raw.match(/机场订阅链接=([\s\S]+)/);
  subListRaw = decodeURIComponent(match ? match[1] : raw).trim();
} catch (e) {
  notify("❗️参数解析失败", "错误: " + e);
  done();
}

// 按空白/逗号/分号分隔，保留链接内 & 等查询参数
const subList = subListRaw.split(/[\s,;，；]+/).filter(u => /^https?:\/\//.test(u));

if (!subList.length) {
  notify("❗️未填写机场订阅链接", "请检查模块参数");
  done();
}

function formatBytes(bytes) {
  if (bytes == null || isNaN(bytes)) return "未知";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  while (bytes >= 1024 && i < units.length - 1) { bytes /= 1024; i++; }
  return bytes.toFixed(2) + " " + units[i];
}

function formatDate(ts) {
  const d = new Date(ts * 1000);
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function base64Decode(str) {
  try {
    str = str.replace(/[-_]/g, m => (m === "-" ? "+" : "/"));
    while (str.length % 4 !== 0) str += "=";
    const b64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
    let output = "", buffer, bc = 0, bs, idx = 0;
    for (; (buffer = str.charAt(idx++)); ~buffer && (bs = bc % 4 ? bs * 64 + buffer : buffer,
      bc++ % 4) ? output += String.fromCharCode(255 & bs >> (-2 * bc & 6)) : 0) {
      buffer = b64.indexOf(buffer);
    }
    return output;
  } catch (e) { return ""; }
}

function parseUserinfo(headers) {
  let raw = null;
  for (const k in headers) {
    if (k.toLowerCase() === "subscription-userinfo") { raw = headers[k]; break; }
  }
  if (!raw) return null;
  const get = key => {
    const m = raw.match(new RegExp(key + "=(\\d+)"));
    return m ? parseInt(m[1], 10) : null;
  };
  return { upload: get("upload"), download: get("download"), total: get("total"), expire: get("expire") };
}

function parseBody(data) {
  const firstLine = (base64Decode(String(data || "").slice(0, 300)).split("\n")[0]) || "";
  const traffic = firstLine.match(/(\d+(?:\.\d+)?[KMGT]B)/gi);
  const total = firstLine.match(/TOT:? *(\d+(?:\.\d+)?[KMGT]B)/i);
  const expire = firstLine.match(/Expires:? *([0-9\-]+)/i);
  if (!traffic && !total && !expire) return null;
  return {
    uploadText: traffic && traffic[0], downloadText: traffic && traffic[1],
    totalText: total && total[1], expireText: expire && expire[1],
  };
}

function buildMessage(info) {
  if (info.uploadText !== undefined) {
    return `⬆️ 上传：${info.uploadText || "未知"}  ⬇️ 下载：${info.downloadText || "未知"}\n` +
           `🚀 总量：${info.totalText || "未知"}  ⏰ 到期：${info.expireText || "未知"}`;
  }
  const used = (info.upload || 0) + (info.download || 0);
  let line2 = `🚀 总量：${formatBytes(info.total)}`;
  if (info.total) {
    const remain = Math.max(info.total - used, 0);
    const pct = Math.min(used / info.total * 100, 100).toFixed(1);
    line2 += `  📦 剩余：${formatBytes(remain)}（已用 ${pct}%）`;
  }
  let expireText = "未知";
  if (info.expire && info.expire > 0 && info.expire < 9999999999) {
    const days = Math.ceil((info.expire * 1000 - Date.now()) / 86400000);
    expireText = formatDate(info.expire) + (days >= 0 ? `（剩 ${days} 天）` : "（已过期）");
  }
  return `⬆️ 上传：${formatBytes(info.upload)}  ⬇️ 下载：${formatBytes(info.download)}\n${line2}\n⏰ 到期：${expireText}`;
}

function requestOnce(url) {
  return new Promise(resolve => {
    $httpClient.get({
      url: url,
      headers: {
        "cache-control": "no-cache",
        "accept-language": "zh-CN,zh-Hans;q=0.9",
        "accept": "*/*",
        "user-agent": "Shadowrocket/2615 CFNetwork/3826.500.131 Darwin/24.5.0 iPhone14,3",
      },
      timeout: 10000,
    }, (error, response, data) => resolve({ error, response, data }));
  });
}

async function queryAirport(url, index) {
  let { error, response, data } = await requestOnce(url);
  if (error || !response || response.status !== 200) {
    ({ error, response, data } = await requestOnce(url)); // 失败重试一次
  }
  if (error || !response || response.status !== 200) {
    notify(`❌ 机场${index + 1} 请求失败`, String(error || `状态码 ${response && response.status}`));
    return;
  }
  const info = parseUserinfo(response.headers || {}) || parseBody(data);
  if (!info) {
    notify(`⚠️ 机场${index + 1} 无流量信息`, "响应头与订阅内容均未包含流量字段");
    return;
  }
  notify(`📊 机场${index + 1}流量信息`, buildMessage(info));
}

(async () => {
  for (let i = 0; i < subList.length; i++) {
    await queryAirport(subList[i], i);
  }
  done();
})();
