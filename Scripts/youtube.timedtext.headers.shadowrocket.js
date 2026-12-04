let h = $request.headers;
let u = h["User-Agent"] || h["user-agent"] || "";
if (u.indexOf("com.google.ios.youtube") === -1) {
  h["User-Agent"] = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36";
  delete h["user-agent"];
  h["sec-ch-ua"] = '"Chromium";v="158", "Not.A/Brand";v="24", "Google Chrome";v="158"';
  h["sec-ch-ua-mobile"] = "?0";
  h["sec-ch-ua-platform"] = '"Windows"';
}
h["Referer"] = "https://www.youtube.com/";
delete h["referer"];
h["Accept-Language"] = "zh-CN,zh;q=0.9,en;q=0.8";
delete h["accept-language"];
$done({headers: h});
