// 流媒体解锁测试 · 前端 v2
// 入口: https://streaming.test （由模块 http-request 脚本拦截返回本页）
// 后端兼容两种返回:
//   旧: { message: "已解锁 (地区: US)" }
//   新: { status: "unlocked|locked|partial|error", region: "US", message: "...", latencyMs: 123 }

const html = `<!DOCTYPE html>
<html lang="zh">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#dfe9f7">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<title>流媒体解锁测试</title>
<style>
  /* Liquid Glass — iOS 液态玻璃材质
     要点：彩色壁纸底 + 半透明玻璃层 + 顶部镜面高光 + 内描边 + 大圆角 + 悬浮工具栏 */
  :root{
    --text:#101828; --sub:rgba(16,24,40,.62); --faint:rgba(16,24,40,.42);
    --glass:rgba(255,255,255,.42); --glass-hi:rgba(255,255,255,.58);
    --edge:rgba(255,255,255,.65); --line:rgba(255,255,255,.45);
    --ok:#0a9d62; --ok-bg:rgba(52,211,153,.22);
    --no:#e11d48; --no-bg:rgba(251,113,133,.20);
    --warn:#b45309; --warn-bg:rgba(251,191,36,.24);
    --err:#7c3aed; --err-bg:rgba(167,139,250,.22);
    --accent:#0071e3;
    --radius:28px;
    --shadow:0 18px 44px rgba(31,38,135,.16), 0 2px 10px rgba(31,38,135,.08);
    --specular:inset 0 1px 0 rgba(255,255,255,.85), inset 0 -1px 0 rgba(255,255,255,.25), inset 1px 0 0 rgba(255,255,255,.35), inset -1px 0 0 rgba(255,255,255,.35);
  }
  @media (prefers-color-scheme: dark){
    :root{
      --text:#f5f7fa; --sub:rgba(245,247,250,.66); --faint:rgba(245,247,250,.44);
      --glass:rgba(28,32,44,.38); --glass-hi:rgba(44,50,68,.52);
      --edge:rgba(255,255,255,.28); --line:rgba(255,255,255,.16);
      --ok:#34d399; --no:#fb7185; --warn:#fbbf24; --err:#a78bfa; --accent:#2997ff;
      --shadow:0 18px 44px rgba(0,0,0,.42), 0 2px 10px rgba(0,0,0,.30);
      --specular:inset 0 1px 0 rgba(255,255,255,.38), inset 0 -1px 0 rgba(255,255,255,.10), inset 1px 0 0 rgba(255,255,255,.16), inset -1px 0 0 rgba(255,255,255,.16);
    }
  }
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  html{scroll-behavior:smooth}
  body{
    margin:0;color:var(--text);min-height:100vh;
    font-family:-apple-system,BlinkMacSystemFont,"SF Pro Display","SF Pro Text","Helvetica Neue",Arial,sans-serif;
    background:#dfe9f7;
  }
  @media (prefers-color-scheme: dark){body{background:#0a0d16}}
  /* 壁纸：液态玻璃必须有彩色底衬，折射才看得出来 */
  .glow{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0;
    background:linear-gradient(160deg,#cfe4ff 0%,#e6dcff 38%,#ffd9e8 68%,#c9f2e4 100%)}
  @media (prefers-color-scheme: dark){
    .glow{background:linear-gradient(160deg,#0b1e3f 0%,#1c1440 42%,#33102e 72%,#06281f 100%)}
  }
  .glow i{position:absolute;border-radius:50%;filter:blur(70px)}
  .glow i:nth-child(1){width:62vw;height:62vw;left:-20vw;top:-24vw;background:rgba(56,150,255,.75)}
  .glow i:nth-child(2){width:52vw;height:52vw;right:-18vw;top:8vh;background:rgba(168,85,247,.62)}
  .glow i:nth-child(3){width:46vw;height:46vw;left:20vw;bottom:-26vw;background:rgba(45,212,191,.60)}
  .wrap{position:relative;z-index:1;max-width:1060px;margin:0 auto;padding:0 16px calc(44px + env(safe-area-inset-bottom))}

  header{margin:0;padding:calc(24px + env(safe-area-inset-top)) 4px 0}
  .brand{display:flex;align-items:center;justify-content:center;gap:14px;text-decoration:none;color:inherit;text-align:left}
  .brand img{
    width:56px;height:56px;border-radius:16px;flex:0 0 auto;background:#fff;object-fit:cover;
    box-shadow:var(--shadow), var(--specular);border:1px solid var(--edge);
  }
  .brand:active{opacity:.75}
  .eyebrow{font-size:11px;letter-spacing:.24em;color:var(--accent);font-weight:800;text-transform:uppercase}
  h1{margin:3px 0 0;font-size:31px;font-weight:800;letter-spacing:-.02em;line-height:1.12;
    background:linear-gradient(92deg,#0071e3 0%,#7d3ff2 38%,#e83e8c 68%,#ff7a18 100%);
    -webkit-background-clip:text;background-clip:text;color:transparent}
  .subtitle{color:var(--sub);font-size:11.5px;margin:10px 2px 0;line-height:1.4;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .subtitle b{color:var(--text);font-weight:700}

  .glass{
    background:var(--glass);
    backdrop-filter:blur(22px) saturate(1.9);-webkit-backdrop-filter:blur(22px) saturate(1.9);
    border:1px solid var(--edge);box-shadow:var(--shadow), var(--specular);
  }
  .summary{margin-top:14px;display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
  .stat{min-width:0;border-radius:22px;padding:14px 16px;
    background:var(--glass);backdrop-filter:blur(22px) saturate(1.9);-webkit-backdrop-filter:blur(22px) saturate(1.9);
    border:1px solid var(--edge);box-shadow:var(--shadow), var(--specular)}
  .stat .num{font-size:24px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums;letter-spacing:-.02em}
  .stat .lab{font-size:11.5px;color:var(--sub);margin-top:3px;font-weight:600}
  .stat.ok .num{color:var(--ok)} .stat.no .num{color:var(--no)} .stat.err .num{color:var(--err)}

  /* 悬浮玻璃工具栏 */
  .toolbar{
    position:relative;z-index:20;
    margin:12px 0 0;padding:12px;border-radius:26px;
    background:var(--glass);backdrop-filter:blur(26px) saturate(2);-webkit-backdrop-filter:blur(26px) saturate(2);
    border:1px solid var(--edge);box-shadow:var(--shadow), var(--specular);
  }
  .toolbar .row{display:flex;gap:8px;align-items:center}
  .toolbar.fixed{position:fixed;top:10px;left:16px;right:16px;max-width:1028px;margin:0 auto}
  .toolbar-ph{display:none}
  .btn{
    appearance:none;border:0;cursor:pointer;font:inherit;font-weight:700;font-size:14px;
    border-radius:999px;padding:12px 18px;
    transition:transform .28s cubic-bezier(.34,1.56,.64,1),opacity .15s ease;
  }
  .btn:active{transform:scale(.96)}
  .btn.primary{background:linear-gradient(180deg,rgba(90,170,255,.95),rgba(0,113,227,.95));color:#fff;
    box-shadow:0 10px 26px rgba(0,113,227,.38), inset 0 1px 0 rgba(255,255,255,.55);flex:1}
  .btn.ghost{background:var(--glass-hi);color:var(--text);border:1px solid var(--edge);
    box-shadow:var(--specular)}
  .btn[disabled]{opacity:.45;pointer-events:none}
  .chips{display:flex;gap:6px;margin-top:10px;flex-wrap:nowrap}
  .chips::-webkit-scrollbar{display:none}
  .chip{
    flex:1 1 0;appearance:none;cursor:pointer;font:inherit;font-size:12px;font-weight:700;
    color:var(--sub);background:transparent;border:1px solid var(--line);
    padding:8px 2px;border-radius:999px;white-space:nowrap;text-align:center;
    transition:all .28s cubic-bezier(.34,1.56,.64,1);
  }
  .chip.active{color:var(--text);background:var(--glass-hi);border-color:var(--edge);box-shadow:var(--specular)}

  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(158px,1fr));gap:12px;margin-top:16px}
  @media (max-width:480px){.grid{grid-template-columns:repeat(2,1fr);gap:10px} h1{font-size:27px}}
  .card{
    border-radius:var(--radius);padding:16px 14px 14px;cursor:pointer;position:relative;overflow:hidden;
    background:var(--glass);
    backdrop-filter:blur(22px) saturate(1.9);-webkit-backdrop-filter:blur(22px) saturate(1.9);
    border:1px solid var(--edge);box-shadow:var(--shadow), var(--specular);
    transition:transform .32s cubic-bezier(.34,1.56,.64,1),background .2s ease;
  }
  /* 玻璃上半部的高光渐变，模拟液态折射 */
  .card::after{
    content:"";position:absolute;inset:0;pointer-events:none;border-radius:inherit;
    background:linear-gradient(165deg,rgba(255,255,255,.34) 0%,rgba(255,255,255,.06) 34%,transparent 55%);
  }
  @media (prefers-color-scheme: dark){
    .card::after{background:linear-gradient(165deg,rgba(255,255,255,.16) 0%,rgba(255,255,255,.03) 34%,transparent 55%)}
  }
  .card:hover{transform:translateY(-3px);background:var(--glass-hi)}
  .card:active{transform:scale(.975)}
  .card::before{content:"";position:absolute;inset:0 0 auto;height:4px;background:transparent;transition:background .25s ease;z-index:1}
  .card[data-status="unlocked"]::before{background:linear-gradient(90deg,transparent,var(--ok),transparent)}
  .card[data-status="locked"]::before{background:linear-gradient(90deg,transparent,var(--no),transparent)}
  .card[data-status="partial"]::before{background:linear-gradient(90deg,transparent,var(--warn),transparent)}
  .card[data-status="error"]::before{background:linear-gradient(90deg,transparent,var(--err),transparent)}
  .card.hide{display:none}
  .card[data-status="unlocked"]{border-color:rgba(255,255,255,.35);box-shadow:0 6px 18px rgba(31,38,135,.10), var(--specular)}
  .card[data-status="locked"],.card[data-status="error"]{border-color:rgba(255,255,255,.75)}
  .card[data-status="untested"]{opacity:.82}
  .card.testing{animation:breathe 1.6s ease-in-out infinite}
  @keyframes breathe{0%,100%{box-shadow:0 0 0 0 rgba(0,113,227,.0),var(--shadow),var(--specular)}50%{box-shadow:0 0 0 3px rgba(0,113,227,.45),var(--shadow),var(--specular)}}
  .queue-badge{position:absolute;top:10px;right:10px;z-index:2;min-width:20px;height:20px;padding:0 6px;
    border-radius:999px;background:rgba(0,113,227,.85);color:#fff;font-size:11px;font-weight:800;
    display:flex;align-items:center;justify-content:center}
  .region-badge{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:800;
    color:var(--text);background:var(--glass-hi);border:1px solid var(--line);
    padding:3px 8px;border-radius:999px;font-variant-numeric:tabular-nums}
  .ring-wrap{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:10px 6px;text-align:center}
  .ring{width:46px;height:46px;flex:0 0 auto;transform:rotate(-90deg)}
  .ring .track{fill:none;stroke:rgba(120,130,160,.25);stroke-width:7}
  .ring .bar{fill:none;stroke:var(--ok);stroke-width:7;stroke-linecap:round;transition:stroke-dashoffset .6s ease}
  .ring-num{font-size:17px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}
  .ring-lab{font-size:11.5px;color:var(--sub);margin-top:3px;font-weight:600}
  .card-head{display:flex;align-items:center;gap:12px;position:relative;z-index:1}
  .card-head .right{flex:1;min-width:0}
  .logo-tile{
    flex:0 0 auto;width:52px;height:52px;border-radius:15px;background:rgba(255,255,255,.92);
    display:flex;align-items:center;justify-content:center;overflow:hidden;
    box-shadow:0 8px 20px rgba(31,38,135,.18), inset 0 1px 0 rgba(255,255,255,.9);
    border:1px solid rgba(255,255,255,.7);
  }
  .logo-tile img{width:76%;height:76%;object-fit:contain;display:block;border-radius:22%}
  .logo-tile img.raw{width:72%;height:72%;border-radius:0}
  .logo-tile .fallback{font-size:20px;font-weight:800;color:#334155}
  .card .name.long{font-size:12.5px}
  .card .name{font-size:15.5px;font-weight:800;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .card .meta{margin-top:5px;display:flex;align-items:center;gap:6px;min-height:22px;flex-wrap:wrap}
  .pill{
    font-size:11.5px;font-weight:800;padding:4px 10px;border-radius:999px;
    color:var(--faint);background:var(--glass-hi);border:1px solid var(--line);
    box-shadow:inset 0 1px 0 rgba(255,255,255,.5);
  }
  .pill.unlocked{color:var(--ok);background:var(--ok-bg);border-color:transparent}
  .pill.locked{color:var(--no);background:var(--no-bg);border-color:transparent}
  .pill.partial{color:var(--warn);background:var(--warn-bg);border-color:transparent}
  .pill.error{color:var(--err);background:var(--err-bg);border-color:transparent}
  .pill.testing,.pill.queued{color:var(--accent);background:rgba(0,113,227,.16);border-color:transparent}
  .region{font-size:12.5px;color:var(--sub);font-weight:700;font-variant-numeric:tabular-nums}
  .card .detail{
    margin-top:12px;font-size:12px;line-height:1.55;color:var(--sub);position:relative;z-index:1;
    display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;
    min-height:55px;word-break:break-word;
  }
  .spinner{
    width:12px;height:12px;border-radius:50%;flex:0 0 auto;
    border:2px solid rgba(0,113,227,.28);border-top-color:var(--accent);
    animation:spin .7s linear infinite;
  }
  @keyframes spin{to{transform:rotate(360deg)}}
  @keyframes pop{0%{transform:scale(.95)}60%{transform:scale(1.02)}100%{transform:scale(1)}}
  .card.done{animation:pop .45s cubic-bezier(.34,1.56,.64,1)}
  @media (prefers-reduced-motion: reduce){
    .card,.btn,.chip{transition:none}
    .card.done{animation:none}
  }

  footer{margin-top:26px;text-align:center;color:var(--faint);font-size:12px;line-height:1.8}

  .sheet-mask{
    position:fixed;inset:0;z-index:50;background:rgba(10,14,28,.34);
    backdrop-filter:blur(10px) saturate(1.5);-webkit-backdrop-filter:blur(10px) saturate(1.5);
    display:none;align-items:flex-end;justify-content:center;
  }
  .sheet-mask.on{display:flex}
  .sheet{
    width:100%;max-width:560px;max-height:82vh;overflow:auto;
    background:var(--glass-hi);
    backdrop-filter:blur(34px) saturate(2.1);-webkit-backdrop-filter:blur(34px) saturate(2.1);
    border:1px solid var(--edge);border-bottom:0;border-radius:34px 34px 0 0;
    box-shadow:var(--shadow), var(--specular);
    padding:14px 20px calc(20px + env(safe-area-inset-bottom));
    animation:up .38s cubic-bezier(.32,1.25,.36,1);
  }
  @media (min-width:640px){
    .sheet-mask{align-items:center;padding:20px}
    .sheet{border-radius:34px;border-bottom:1px solid var(--edge)}
  }
  @keyframes up{from{transform:translateY(44px) scale(.98);opacity:.4}to{transform:none;opacity:1}}
  .grab{width:40px;height:5px;border-radius:99px;background:var(--line);margin:0 auto 16px}
  .sheet-head{display:flex;align-items:center;gap:14px}
  .sheet-head .logo-tile{margin:0;width:56px;height:56px}
  .sheet-head h2{margin:0;font-size:20px;font-weight:800;letter-spacing:-.01em}
  .sheet-head .sub{color:var(--sub);font-size:12.5px;margin-top:3px}
  .kv{margin-top:18px;border:1px solid var(--line);border-radius:20px;overflow:hidden;
    background:var(--glass);box-shadow:var(--specular)}
  .kv .row{display:flex;gap:14px;padding:12px 14px;font-size:13.5px}
  .kv .row + .row{border-top:1px solid var(--line)}
  .kv .k{flex:0 0 76px;color:var(--faint);font-weight:700}
  .kv .v{flex:1;word-break:break-word;line-height:1.6}
  .sheet .actions{display:flex;gap:10px;margin-top:18px}
  .sheet .actions .btn{flex:1}
  .log-box{
    margin-top:12px;border:1px solid var(--line);border-radius:20px;
    background:rgba(8,12,24,.82);padding:13px 15px;
    font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
    font-size:11.5px;line-height:1.75;color:#a5f3c5;
    white-space:pre-wrap;word-break:break-all;
    max-height:180px;overflow:auto;box-shadow:var(--specular);
  }
  .log-title{
    margin-top:18px;font-size:13px;font-weight:800;color:var(--sub);letter-spacing:.08em;
    display:flex;align-items:center;gap:8px;cursor:pointer;padding:6px 2px;user-select:none;
  }
  .log-title .chev{transition:transform .3s cubic-bezier(.34,1.56,.64,1);font-size:11px}
  .log-title.open .chev{transform:rotate(90deg)}
  .log-title .count{font-weight:600;color:var(--faint);letter-spacing:0}
  .log-box{display:none}
  .log-box.open{display:block}
  .toast{
    position:fixed;left:50%;bottom:calc(28px + env(safe-area-inset-bottom));z-index:60;
    transform:translate(-50%,16px) scale(.96);opacity:0;pointer-events:none;
    background:rgba(20,26,40,.82);color:#f1f5f9;font-size:13.5px;font-weight:700;
    backdrop-filter:blur(18px) saturate(1.8);-webkit-backdrop-filter:blur(18px) saturate(1.8);
    border:1px solid rgba(255,255,255,.25);
    padding:12px 19px;border-radius:999px;box-shadow:0 16px 38px rgba(0,0,0,.32), inset 0 1px 0 rgba(255,255,255,.35);
    transition:all .32s cubic-bezier(.34,1.56,.64,1);max-width:88vw;text-align:center;
  }
  .toast.on{transform:translate(-50%,0) scale(1);opacity:1}
</style>
</head>
<body>
<div class="glow"><i></i><i></i><i></i></div>
<div class="wrap">
  <header>
    <a class="brand" href="https://t.me/ShadowrocketApp" target="_blank" rel="noopener">
      <img src="https://raw.githubusercontent.com/blackmatrix7/ios_rule_script/master/icon/color/shadowrocket.png" alt="Shadowrocket">
      <span>
        <span class="eyebrow">Streaming Unlock Check</span>
        <h1>常规流媒体服务解锁查询</h1>
      </span>
    </a>
    <p class="subtitle">基于当前出口节点的服务可用性与地区判定 · 点击卡片发起检测</p>
    <div class="summary">
      <div class="stat ok"><div class="num" id="stat-ok">–</div><div class="lab">已解锁</div></div>
      <div class="stat no"><div class="num" id="stat-no">–</div><div class="lab">未解锁</div></div>
      <div class="stat err"><div class="num" id="stat-err">–</div><div class="lab">异常</div></div>
      <div class="stat"><div class="num" id="stat-all">38</div><div class="lab">全部服务</div></div>
    </div>
  </header>

  <div class="toolbar">
    <div class="row">
      <button class="btn primary" id="btn-test-all">一键测试</button>
      <button class="btn ghost" id="btn-copy" style="flex:1">复制报告</button>
    </div>
    <p class="subtitle" style="margin-top:10px">检测任务串行调度，单请求执行，避免并发占用脚本引擎资源。</p>
    <div class="chips" id="chips">
      <button class="chip active" data-filter="all">全部</button>
      <button class="chip" data-filter="unlocked">已解锁</button>
      <button class="chip" data-filter="locked">未解锁</button>
      <button class="chip" data-filter="partial">部分可用</button>
      <button class="chip" data-filter="error">异常</button>
      <button class="chip" data-filter="untested">未测试</button>
    </div>
  </div>

  <main class="grid" id="grid"></main>
  <footer id="foot">结果来自各检测脚本的实时请求 · 地区为服务判定地区，不等同于 IP 归属地</footer>
</div>

<div class="sheet-mask" id="sheet-mask">
  <div class="sheet" role="dialog" aria-modal="true">
    <div class="grab"></div>
    <div class="sheet-head">
      <div class="logo-tile" id="sheet-logo"></div>
      <div>
        <h2 id="sheet-title">—</h2>
        <div class="sub" id="sheet-sub">—</div>
      </div>
    </div>
    <div class="kv" id="sheet-kv"></div>
    <div class="log-title" id="log-toggle"><span class="chev">▶</span>LOG<span class="count" id="log-count"></span></div>
    <div class="log-box" id="sheet-log">暂无日志</div>
    <div class="actions">
      <button class="btn ghost" id="sheet-copy-log">复制日志</button>
      <button class="btn ghost" id="sheet-retest">重新测试</button>
      <button class="btn primary" id="sheet-close">关闭</button>
    </div>
  </div>
</div>
<div class="toast" id="toast"></div>

<script>
(function(){
  "use strict";
  var BASE = "https://streaming.test";
  var TIMEOUT_MS = 25000;

  // logo 用 320px 缩略图即可，旧版 2560px 大图是首屏慢的主因
  var SERVICES = [
    {name:"YouTube",       endpoint:"youtube",       logo:"https://cdn.simpleicons.org/youtube/FF0000"},
    {name:"Netflix",       endpoint:"netflix",       logo:"https://cdn.simpleicons.org/netflix/E50914"},
    {name:"ChatGPT",       endpoint:"chatgpt",       logo:"https://www.google.com/s2/favicons?domain=chatgpt.com&sz=128"},
    {name:"Claude", endpoint:"claude", logo:"https://www.google.com/s2/favicons?domain=claude.ai&sz=128"},
    {name:"Gemini", endpoint:"gemini", logo:"https://www.google.com/s2/favicons?domain=gemini.google.com&sz=128"},
    {name:"TikTok",        endpoint:"tiktok",        logo:"https://cdn.simpleicons.org/tiktok/000000"},
    {name:"Disney+",       endpoint:"disney",        logo:"https://www.google.com/s2/favicons?domain=disneyplus.com&sz=128"},
    {name:"Hulu", endpoint:"hulu", logo:"https://www.google.com/s2/favicons?domain=hulu.com&sz=128"},
    {name:"Peacock", endpoint:"peacock", logo:"https://www.google.com/s2/favicons?domain=peacocktv.com&sz=128"},
    {name:"Apple TV+", endpoint:"appletv", logo:"https://www.google.com/s2/favicons?domain=tv.apple.com&sz=128"},
    {name:"Discovery+", endpoint:"discovery", logo:"https://www.google.com/s2/favicons?domain=discoveryplus.com&sz=128"},
    {name:"BBC iPlayer", endpoint:"bbciplayer", logo:"https://www.google.com/s2/favicons?domain=bbc.co.uk&sz=128"},
    {name:"Spotify",       endpoint:"spotify",       logo:"https://cdn.simpleicons.org/spotify/1DB954"},
    {name:"Scamalytics",   endpoint:"scamalytics",   logo:"https://www.google.com/s2/favicons?domain=scamalytics.com&sz=128"},
    {name:"Bing",          endpoint:"bing",          logo:"https://is1-ssl.mzstatic.com/image/thumb/Purple211/v4/59/61/cb/5961cb12-f3bf-251f-5086-6268f1e4614a/AppIcon-0-0-1x_U007epad-0-1-0-0-85-220.png/512x512bb.jpg"},
    {name:"Bilibili",      endpoint:"bilibili",      logo:"https://cdn.simpleicons.org/bilibili/00A1D6"},
    {name:"Steam",         endpoint:"steam",         logo:"https://cdn.simpleicons.org/steam/171A21"},
    {name:"Prime Video",   endpoint:"primevideo",    logo:"https://www.google.com/s2/favicons?domain=primevideo.com&sz=128"},
    {name:"HBO Max",       endpoint:"max",           logo:"https://cdn.simpleicons.org/hbomax/5822B4"},
    {name:"Bahamut",       endpoint:"bahamut",       logo:"https://www.google.com/s2/favicons?domain=ani.gamer.com.tw&sz=128"},
    {name:"ニコニコ",       endpoint:"nicovideo",     logo:"https://cdn.simpleicons.org/niconico/231815"},
    {name:"AbemaTV", endpoint:"abema", logo:"https://www.google.com/s2/favicons?domain=abema.tv&sz=128"},
    {name:"TVer", endpoint:"tver", logo:"https://www.google.com/s2/favicons?domain=tver.jp&sz=128"},
    {name:"Google Play",   endpoint:"googleplay",    logo:"https://cdn.simpleicons.org/googleplay/414141"},
    {name:"Wikipedia",     endpoint:"wikipedia",     logo:"https://cdn.simpleicons.org/wikipedia/000000"},
    {name:"Starz",         endpoint:"starz",         logo:"https://cdn.simpleicons.org/starz/000000"},
    {name:"iQIYI",         endpoint:"iqiyi",        logo:"https://www.google.com/s2/favicons?domain=iq.com&sz=128"},
    {name:"DAZN",          endpoint:"dazn",          logo:"https://cdn.simpleicons.org/dazn/000000"},
    {name:"Paramount+",    endpoint:"paramountplus", logo:"https://cdn.simpleicons.org/paramountplus/0064FF"},
    {name:"ViuTV",         endpoint:"viutv",        logo:"https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/de/9c/91/de9c91da-f067-8dce-4bb4-00a12bf482fe/AppIcon-0-0-1x_U007emarketing-0-8-0-85-220.png/512x512bb.jpg"},
    {name:"Now E",         endpoint:"nowe",          logo:"https://raw.githubusercontent.com/Koolson/Qure/master/IconSet/Color/nowe.png"},
    {name:"KKTV",          endpoint:"kktv",          logo:"https://www.google.com/s2/favicons?domain=kktv.me&sz=128"},
    {name:"LINE TV",       endpoint:"linetv",        logo:"https://cdn.simpleicons.org/line/00C300"},
    {name:"myTV SUPER", endpoint:"mytvsuper", logo:"https://www.google.com/s2/favicons?domain=mytvsuper.com&sz=128"},
    {name:"Coupang", endpoint:"coupangplay", logo:"https://is1-ssl.mzstatic.com/image/thumb/Purple221/v4/87/f1/fd/87f1fd49-402e-27e9-b2fa-c016333b9b3b/AppIcon-0-0-1x_U007epad-0-0-0-1-0-0-85-220.png/512x512bb.jpg"},
    {name:"Wavve", endpoint:"wavve", logo:"https://www.google.com/s2/favicons?domain=wavve.com&sz=128"},
    {name:"IP 地址",        endpoint:"ip",            logo:"https://cdn.jsdelivr.net/gh/huskydsb/Shadowrocket@main/Streaming/icon/ip.png"},
    {name:"DNS 解析",       endpoint:"dns",           logo:"https://cdn.jsdelivr.net/gh/huskydsb/Shadowrocket@main/Streaming/icon/dns.png"}
  ];

  var STATUS_LABEL = {unlocked:"已解锁", locked:"未解锁", partial:"部分可用", error:"异常", testing:"测试中", queued:"排队中", untested:"未测试"};
  var state = {};   // endpoint -> {status, region, message, latencyMs, testedAt}
  var logs = {};    // endpoint -> [log lines]
  var testing = {}; // endpoint -> true（正在跑的只有一个）
  var queue = [];   // 待测队列，依次执行
  var queued = {};  // endpoint -> true
  var batchMode = false; // 一键测试批量模式
  var filter = "all";
  var sheetEndpoint = null;

  var grid = document.getElementById("grid");
  var cards = {};

  function addLog(endpoint, text){
    if(!logs[endpoint]) logs[endpoint] = [];
    var now = new Date();
    var ts = now.toLocaleTimeString("zh-CN", {hour12:false}) + "." + String(now.getMilliseconds()).padStart(3, "0");
    logs[endpoint].push("[" + ts + "] " + text);
    if(logs[endpoint].length > 60) logs[endpoint].splice(0, logs[endpoint].length - 60);
    if(sheetEndpoint === endpoint) renderLog(endpoint);
  }
  function renderLog(endpoint){
    var box = document.getElementById("sheet-log");
    var lines = logs[endpoint] || [];
    document.getElementById("log-count").textContent = lines.length ? "（" + lines.length + " 条，点击展开）" : "";
    var show = lines.slice(-40);
    box.textContent = show.length ? show.join("\\n") : "暂无日志，点击「重新测试」开始";
    box.scrollTop = box.scrollHeight;
  }

  function flagOf(code){
    if(!code || code.length !== 2) return "";
    var a = code.toUpperCase().charCodeAt(0), b = code.toUpperCase().charCodeAt(1);
    if(a < 65 || a > 90 || b < 65 || b > 90) return "";
    return String.fromCodePoint(0x1F1E6 + a - 65, 0x1F1E6 + b - 65);
  }

  function logoTile(service){
    var tile = document.createElement("div");
    tile.className = "logo-tile";
    var img = document.createElement("img");
    img.src = service.logo;
    img.alt = service.name;
    img.loading = "lazy";
    if(service.endpoint === "ip") img.className = "raw"; // IP 图标保持原样，不裁圆角
    img.onerror = function(){
      tile.removeChild(img);
      var f = document.createElement("span");
      f.className = "fallback";
      f.textContent = service.name.charAt(0);
      tile.appendChild(f);
    };
    tile.appendChild(img);
    return tile;
  }

  function buildCards(){
    SERVICES.forEach(function(s){
      var card = document.createElement("div");
      card.className = "card";
      card.dataset.status = "untested";
      var head = document.createElement("div");
      head.className = "card-head";
      head.appendChild(logoTile(s));
      var right = document.createElement("div");
      right.className = "right";
      var name = document.createElement("div");
      name.className = "name" + (s.name.length > 9 ? " long" : "");
      name.textContent = s.name;
      right.appendChild(name);
      var meta = document.createElement("div");
      meta.className = "meta";
      right.appendChild(meta);
      head.appendChild(right);
      card.appendChild(head);
      var detail = document.createElement("div");
      detail.className = "detail";
      detail.textContent = "点击开始测试";
      card.appendChild(detail);
      card.addEventListener("click", function(){ onCardClick(s); });
      grid.appendChild(card);
      cards[s.endpoint] = {card:card, meta:meta, detail:detail, service:s};
      renderCard(s.endpoint);
    });
    document.getElementById("stat-all").textContent = SERVICES.length;
  }

  function renderCard(endpoint){
    var c = cards[endpoint];
    var r = state[endpoint];
    var status = testing[endpoint] ? "testing" : (queued[endpoint] ? "queued" : (r ? r.status : "untested"));
    c.card.dataset.status = status === "testing" ? (r ? r.status : "untested") : status;
    c.card.classList.toggle("testing", status === "testing");
    var oldBadge = c.card.querySelector(".queue-badge");
    if(oldBadge) oldBadge.remove();
    if(status === "queued"){
      var qb = document.createElement("span"); qb.className = "queue-badge";
      qb.textContent = queue.findIndex(function(s){ return s.endpoint === endpoint; }) + 1;
      c.card.appendChild(qb);
    }
    c.meta.innerHTML = "";
    if(status === "testing"){
      var sp = document.createElement("span"); sp.className = "spinner";
      c.meta.appendChild(sp);
    }
    var pill = document.createElement("span");
    pill.className = "pill" + (status !== "untested" ? " " + status : "");
    pill.textContent = STATUS_LABEL[status];
    c.meta.appendChild(pill);
    if(r && r.region){
      var rg = document.createElement("span");
      rg.className = "region-badge";
      rg.textContent = flagOf(r.region) + " " + r.region.toUpperCase();
      c.meta.appendChild(rg);
    }
    if(r && r.latencyMs != null){
      var lt = document.createElement("span");
      lt.className = "region";
      lt.textContent = r.latencyMs + " ms";
      c.meta.appendChild(lt);
    }
    c.detail.textContent = status === "testing" ? "请求中…" : (status === "queued" ? "排队等待中…" : (r ? cleanMessage(r.message) : ""));
    c.detail.style.minHeight = c.detail.textContent ? "55px" : "0";
    c.detail.style.marginTop = c.detail.textContent ? "12px" : "0";
    applyFilterTo(c, status === "testing" ? (r ? r.status : "untested") : status);
    renderSummary();
  }

  function applyFilterTo(c, status){
    c.card.classList.toggle("hide", filter !== "all" && filter !== status);
  }
  function applyFilter(){
    SERVICES.forEach(function(s){
      var r = state[s.endpoint];
      applyFilterTo(cards[s.endpoint], r ? r.status : "untested");
    });
  }

  function renderSummary(){
    var ok = 0, no = 0, err = 0, done = 0;
    SERVICES.forEach(function(s){
      var r = state[s.endpoint];
      if(!r) return;
      done++;
      if(r.status === "unlocked" || r.status === "partial") ok++;
      else if(r.status === "locked") no++;
      else err++;
    });
    document.getElementById("stat-ok").textContent = done ? ok : "–";
    document.getElementById("stat-no").textContent = done ? no : "–";
    document.getElementById("stat-err").textContent = done ? err : "–";
  }

  /* ---------- 后端结果解析 ----------
     新格式直接用字段；旧格式只有 message，从文案推断状态与地区。
     推断顺序：异常词 > 部分可用 > 未解锁 > 已解锁，避免「未解锁」被「解锁」子串误判。 */
  function parseResult(data){
    var message = (data && data.message != null) ? String(data.message) : "";
    var status = data && data.status;
    var region = data && data.region ? String(data.region) : "";
    if(!status){
      var m = message;
      if(/仅自制|originals/i.test(m)) status = "partial";
      else if(/未解锁|不支持|不受支持|服务受限|地区限制|即将登陆|未支持|不可用|🔴|❌/.test(m) || /(^|[^a-z])No([^a-z]|$)/.test(m)) status = "locked";
      else if(/失败|异常|错误|超时|未知|Failed|Error/i.test(m)) status = "error";
      else if(/已解锁|解锁|支持|可用|成功|✅|🟢/.test(m) || /(^|[^a-z])Yes([^a-z]|$)/.test(m)) status = "unlocked";
      else status = "error";
    }
    if(!region){
      var hit = message.match(/地区[:：]?\\s*([A-Za-z]{2})\\b/) ||
                message.match(/⟦([A-Za-z]{2})⟧/) ||
                message.match(/\\(([A-Za-z]{2})\\)/);
      if(hit) region = hit[1];
    }
    return {status:status, region:region.toUpperCase(), message:message};
  }

  // 卡片摘要：去掉与状态徽标重复的开头词和国旗 emoji，剩下的才是信息
  function stripHtml(text){
    return String(text || "")
      .replace(/<br\\s*\\/?>/gi, "\\n")
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">");
  }
  function cleanMessage(message){
    var t = stripHtml(message).replace(/\\s+/g, " ").trim();
    t = t.replace(/^[\\s✅❌🟢🔴⚠️🏳️\\u{1F1E6}-\\u{1F1FF}]+/u, "");
    t = t.replace(/^(已解锁|未解锁|解锁|支持|不支持|完整支持|服务受限)\\s*/, "");
    t = t.replace(/^[（(]地区[:：]?\\s*[A-Za-z]{2}[）)]\\s*/, "");
    t = t.replace(/^⟦[A-Za-z]{2}⟧\\s*/, "");
    return t || "—";
  }

  function fetchWithTimeout(url, endpoint){
    var ctrl = ("AbortController" in window) ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function(){ ctrl.abort(); }, TIMEOUT_MS) : null;
    return fetch(url, {method:"GET", cache:"no-store", signal: ctrl ? ctrl.signal : undefined})
      .then(function(res){
        if(timer) clearTimeout(timer);
        addLog(endpoint, "HTTP " + res.status + " " + (res.statusText || ""));
        if(!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      }, function(err){
        if(timer) clearTimeout(timer);
        throw err;
      });
  }

  // 串行执行：同一时间只发一个请求，避免 Shadowrocket 脚本引擎被并发压垮。
  // 连点多个卡片时依次排队，不并发、不丢弃。
  function runOne(service){
    if(testing[service.endpoint] || queued[service.endpoint]) return;
    queue.push(service);
    queued[service.endpoint] = true;
    addLog(service.endpoint, "加入队列，前面还有 " + (queue.length - 1) + " 个");
    renderCard(service.endpoint);
    pump();
  }

  function pump(){
    if(Object.keys(testing).length) return;
    var service = queue.shift();
    if(!service) return;
    delete queued[service.endpoint];
    testing[service.endpoint] = true;
    renderCard(service.endpoint);
    queue.forEach(function(s){ renderCard(s.endpoint); });
    var t0 = Date.now();
    addLog(service.endpoint, "开始测试 " + service.name);
    addLog(service.endpoint, "GET " + BASE + "/" + service.endpoint);
    fetchWithTimeout(BASE + "/" + service.endpoint, service.endpoint)
      .then(function(data){
        var r = parseResult(data);
        r.latencyMs = (data && data.latencyMs != null) ? data.latencyMs : (Date.now() - t0);
        r.testedAt = new Date();
        state[service.endpoint] = r;
        if(data && Array.isArray(data.steps)){
          addLog(service.endpoint, "— 后端检测过程 —");
          data.steps.forEach(function(line){ addLog(service.endpoint, line); });
        }
        var raw = {}; Object.keys(data || {}).forEach(function(k){ if(k !== "steps") raw[k] = data[k]; });
        addLog(service.endpoint, "原始返回 " + JSON.stringify(raw));
        addLog(service.endpoint, "解析结果 status=" + r.status + " region=" + (r.region || "-") + " latency=" + r.latencyMs + "ms");
      })
      .catch(function(err){
        state[service.endpoint] = {
          status:"error", region:"",
          message: (err && err.name === "AbortError") ? "请求超时（" + (TIMEOUT_MS/1000) + "s）" : "请求失败，请检查分流规则与脚本",
          latencyMs: Date.now() - t0, testedAt: new Date()
        };
        addLog(service.endpoint, "失败 " + ((err && err.name) || "Error") + ": " + ((err && err.message) || err) + "（" + (Date.now() - t0) + "ms）");
      })
      .then(function(){
        delete testing[service.endpoint];
        renderCard(service.endpoint);
        var card = cards[service.endpoint].card;
        card.classList.remove("done"); void card.offsetWidth; card.classList.add("done");
        addLog(service.endpoint, "测试结束");
        // 测试完成自动弹出结果页（排队连测时依次弹出最新一个，队列在后台继续）；
        // 一键测试批量模式不逐个弹，全部跑完 toast 提示
        if(batchMode){
          if(!queue.length){ batchMode = false; toast("全部测试完成"); }
        } else {
          openSheet(service);
        }
        pump();
      });
  }

  /* ---------- 详情弹层 ---------- */
  var mask = document.getElementById("sheet-mask");
  function onCardClick(service){
    if(state[service.endpoint] && !testing[service.endpoint]) openSheet(service);
    else runOne(service);
  }
  function openSheet(service){
    sheetEndpoint = service.endpoint;
    document.getElementById("sheet-log").classList.remove("open");
    document.getElementById("log-toggle").classList.remove("open");
    fillSheet(service);
    mask.classList.add("on");
  }
  function closeSheet(){
    mask.classList.remove("on");
    sheetEndpoint = null;
  }
  function fillSheet(service){
    var r = state[service.endpoint];
    document.getElementById("sheet-title").textContent = service.name;
    document.getElementById("sheet-sub").textContent = BASE + "/" + service.endpoint;
    var logoBox = document.getElementById("sheet-logo");
    logoBox.innerHTML = "";
    var tile = logoTile(service);
    while(tile.firstChild) logoBox.appendChild(tile.firstChild);
    var kv = document.getElementById("sheet-kv");
    kv.innerHTML = "";
    function row(k, v){
      var div = document.createElement("div"); div.className = "row";
      var kd = document.createElement("div"); kd.className = "k"; kd.textContent = k;
      var vd = document.createElement("div"); vd.className = "v"; vd.textContent = v;
      div.appendChild(kd); div.appendChild(vd); kv.appendChild(div);
    }
    if(!r){ row("状态", testing[service.endpoint] ? "测试中" : (queued[service.endpoint] ? "排队中" : "未测试")); renderLog(service.endpoint); return; }
    row("状态", STATUS_LABEL[r.status] || r.status);
    if(r.region) row("地区", flagOf(r.region) + " " + r.region);
    if(r.latencyMs != null) row("耗时", r.latencyMs + " ms");
    if(r.testedAt) row("测试时间", r.testedAt.toLocaleTimeString());
    // 原始 message 按行/分号拆开逐行展示，不再一坨挤在一起
    var lines = stripHtml(r.message || "—").split(/\\n|；|;/).map(function(x){ return x.trim(); }).filter(Boolean);
    row("详情", lines.join("\\n"));
    kv.querySelectorAll(".v").forEach(function(el){ el.style.whiteSpace = "pre-wrap"; });
    renderLog(service.endpoint);
  }
  mask.addEventListener("click", function(e){ if(e.target === mask) closeSheet(); });
  document.getElementById("log-toggle").addEventListener("click", function(){
    document.getElementById("sheet-log").classList.toggle("open");
    this.classList.toggle("open");
    var box = document.getElementById("sheet-log");
    box.scrollTop = box.scrollHeight;
  });
  document.getElementById("sheet-close").addEventListener("click", closeSheet);
  document.getElementById("sheet-copy-log").addEventListener("click", function(){
    var lines = logs[sheetEndpoint] || [];
    if(!lines.length){ toast("暂无日志"); return; }
    copyText(lines.join("\\n")).then(
      function(){ toast("日志已复制"); },
      function(){ toast("复制失败"); }
    );
  });
  document.getElementById("sheet-retest").addEventListener("click", function(){
    var s = SERVICES.filter(function(x){ return x.endpoint === sheetEndpoint; })[0];
    if(s) runOne(s);
  });

  /* ---------- 工具栏 ---------- */
  document.getElementById("chips").addEventListener("click", function(e){
    var chip = e.target.closest(".chip");
    if(!chip) return;
    document.querySelectorAll(".chip").forEach(function(c){ c.classList.remove("active"); });
    chip.classList.add("active");
    filter = chip.dataset.filter;
    applyFilter();
  });

  var toastTimer = null;
  function toast(text){
    var el = document.getElementById("toast");
    el.textContent = text;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ el.classList.remove("on"); }, 2200);
  }

  function copyText(text){
    if(navigator.clipboard && navigator.clipboard.writeText){
      return navigator.clipboard.writeText(text);
    }
    return new Promise(function(resolve, reject){
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      try{ document.execCommand("copy") ? resolve() : reject(new Error("copy failed")); }
      catch(e){ reject(e); }
      document.body.removeChild(ta);
    });
  }

  document.getElementById("btn-test-all").addEventListener("click", function(){
    batchMode = true;
    SERVICES.forEach(function(s){ runOne(s); });
    toast("已加入队列，依次测试 " + SERVICES.length + " 个服务");
  });
  document.getElementById("btn-copy").addEventListener("click", function(){
    var tested = SERVICES.filter(function(s){ return state[s.endpoint]; });
    if(!tested.length){ toast("还没有测试结果，先点卡片测试"); return; }
    var icon = {unlocked:"✅", locked:"❌", partial:"⚠️", error:"❓"};
    var lines = ["流媒体解锁测试 · " + new Date().toLocaleString()];
    SERVICES.forEach(function(s){
      var r = state[s.endpoint];
      if(!r){ lines.push("⬜ " + s.name + "：未测试"); return; }
      var region = r.region ? " " + flagOf(r.region) + r.region : "";
      lines.push(icon[r.status] + " " + s.name + "：" + STATUS_LABEL[r.status] + region + "（" + cleanMessage(r.message) + "）");
    });
    copyText(lines.join("\\n")).then(
      function(){ toast("报告已复制"); },
      function(){ toast("复制失败，请手动截图"); }
    );
  });

  buildCards();

  var toolbar = document.querySelector(".toolbar");
  var ph = document.createElement("div"); ph.className = "toolbar-ph";
  toolbar.parentNode.insertBefore(ph, toolbar);
  var tbTop = toolbar.offsetTop;
  window.addEventListener("scroll", function(){
    if(window.scrollY > tbTop - 10){
      if(!toolbar.classList.contains("fixed")){
        ph.style.height = (toolbar.offsetHeight + 10) + "px";
        ph.style.display = "block";
        toolbar.classList.add("fixed");
      }
    } else if(toolbar.classList.contains("fixed")){
      toolbar.classList.remove("fixed");
      ph.style.display = "none";
    }
  }, {passive:true});
})();
</script>
</body>
</html>`;

$done({
  response: {
    status: 200,
    headers: { "Content-Type": "text/html;charset=UTF-8", "Cache-Control": "no-store, no-cache, must-revalidate" },
    body: html
  }
});
