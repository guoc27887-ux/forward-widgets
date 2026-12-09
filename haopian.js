// 好片网（好片严选，haopianwang.com）Forward 模块
// 站点结构（苹果CMS 类）：
// - 搜索：GET /vodsearch.html?wd=<关键词>（服务端渲染，只出第一页）
// - 分类：/vodshow/<typeId>.html，翻页 /vodshow/<typeId>/page/<page>.html
// - 详情：GET /voddetail/<id>.html（JSON-LD + 详情信息块 + 按线路分组的选集）
// - 播放：播放页只有 iframe 指向 /Player/ec?episode=<id>-<sid>-<nid>，
//   播放器页 HTML 内嵌 window.HP_PLAYER_CONFIG JSON（明文，无 WASM、无浏览器端签名）：
//   主 url 可能是站方签发的 /api_hp.php?action=hls_clean&...&ext=.m3u8 代理地址，
//   或 CDN 明文 m3u8 直链；backupUrls 里有代理版与直链。
//   取链优先 api_hp 地址（本站中转，不受 CDN 对陌生出口 IP 的拦截影响），其次主 url。

WidgetMetadata = {
  id: "forward.haopianwang",
  title: "好片网",
  version: "1.0.0",
  requiredVersion: "0.0.1",
  description: "好片严选影视源：高分榜与电影、剧集、大陆剧、综艺、动漫、短剧、纪录片分类，搜索与选集播放",
  author: "Sahil",
  site: "https://haopianwang.com",
  detailCacheDuration: 300,
  modules: [
    {
      id: "loadResource",
      title: "加载资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: [],
    },
    {
      id: "rank",
      title: "高分热播榜",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "rank" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "movie",
      title: "电影",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "1" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "tv",
      title: "剧集",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "2" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "mainland",
      title: "大陆剧",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "15" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "variety",
      title: "综艺",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "3" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "anime",
      title: "动漫",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "4" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "short",
      title: "短剧",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "5" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "doc",
      title: "纪录片",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "cat" },
        { name: "typeId", title: "类型", type: "constant", value: "6" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
  ],
  search: {
    title: "搜索",
    functionName: "search",
    params: [
      { name: "keyword", title: "关键词", type: "input" },
      { name: "page", title: "页码", type: "page" },
    ],
  },
};

var HPW_HOST = "https://haopianwang.com";
var HPW_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

function hpwHeaders(extra) {
  var h = { "User-Agent": HPW_UA };
  if (extra) for (var k in extra) h[k] = extra[k];
  return h;
}

async function hpwGet(url, headers) {
  var res = await Widget.http.get(url, { headers: hpwHeaders(headers) });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("好片网请求失败（HTTP " + (res ? res.status : "?") + "）");
  }
  return String(res.data || "");
}

function hpwUnescape(s) {
  return String(s == null ? "" : s)
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&hellip;/g, "…")
    .replace(/&#(\d+);/g, function (m, n) { return String.fromCharCode(Number(n)); });
}

function hpwText(html) {
  return hpwUnescape(String(html == null ? "" : html).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function hpwAbs(u) {
  u = hpwUnescape(String(u == null ? "" : u).trim());
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  if (u.charAt(0) === "/") return HPW_HOST + u;
  return HPW_HOST + "/" + u;
}

// 解析 hp-card 卡片列表（搜索页 / 分类页 / 排行榜页共用同一套卡片结构）
function hpwParseCards(html) {
  var out = [];
  var seen = {};
  var re = /<a class="hp-card-poster" href="\/voddetail\/(\d+)\.html" title="([^"]*)">([\s\S]*?)<\/a>/g;
  var m;
  while ((m = re.exec(html)) !== null) {
    var id = m[1];
    if (seen[id]) continue;
    seen[id] = 1;
    var block = m[3];
    var cover = "";
    var fb = block.match(/data-fallback="([^"]+)"/);
    var src = block.match(/<img[^>]+src="([^"]+)"/);
    if (fb) cover = hpwAbs(fb[1]);
    else if (src) cover = hpwAbs(src[1]);
    var badge = block.match(/hp-card-badge-left">([^<]*)</);
    var sub = block.match(/hp-card-sub">([^<]*)</);
    var status = badge ? hpwUnescape(badge[1]).trim() : "";
    var kind = sub ? hpwUnescape(sub[1]).trim() : "";
    out.push({
      id: id,
      type: "url",
      title: hpwUnescape(m[2]).trim(),
      posterPath: cover,
      description: (kind ? kind + " · " : "") + status,
      link: "vod:" + id,
    });
  }
  return out;
}

async function loadList(params) {
  params = params || {};
  try {
    var page = Number(params.page || 1);
    if (!(page >= 1)) page = 1;
    var url = "";
    if (params.mode === "rank") {
      if (page > 1) return [];
      url = HPW_HOST + "/label/rank.html";
    } else {
      var typeId = String(params.typeId || "1");
      url = HPW_HOST + "/vodshow/" + typeId + (page > 1 ? "/page/" + page : "") + ".html";
    }
    var html = await hpwGet(url);
    return hpwParseCards(html);
  } catch (error) {
    console.error("[loadList] 失败:", error.message || error);
    throw error;
  }
}

async function search(params) {
  params = params || {};
  try {
    if (Number(params.page || 1) > 1) return [];
    var key = String(params.keyword || "").trim();
    if (!key) throw new Error("请输入搜索关键词");
    var html = await hpwGet(HPW_HOST + "/vodsearch.html?wd=" + encodeURIComponent(key));
    return hpwParseCards(html);
  } catch (error) {
    console.error("[search] 失败:", error.message || error);
    throw error;
  }
}

// ---- 详情与选集 ----

function hpwJsonLd(html) {
  var m = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  if (!m) return null;
  try {
    var d = JSON.parse(m[1]);
    var graph = Array.isArray(d["@graph"]) ? d["@graph"] : [d];
    for (var i = 0; i < graph.length; i++) {
      var t = String(graph[i]["@type"] || "");
      if (t === "TVSeries" || t === "Movie" || t === "VideoObject") return graph[i];
    }
    return graph[0] || null;
  } catch (e) { return null; }
}

function hpwPersonNames(list) {
  if (!Array.isArray(list)) return "";
  var names = [];
  for (var i = 0; i < list.length; i++) {
    var p = list[i];
    var n = typeof p === "string" ? p : p ? p.name : "";
    if (n) names.push(String(n));
  }
  return names.join("、");
}

function hpwParseDetail(html, vodId) {
  var ld = hpwJsonLd(html) || {};
  var name = "";
  var h1 = html.match(/<h1 class="hp-detail-title">([\s\S]*?)<\/h1>/);
  if (h1) name = hpwText(h1[1]);
  if (!name && ld.name) name = String(ld.name);

  var cover = "";
  var og = html.match(/property="og:image" content="([^"]+)"/);
  if (og) cover = hpwAbs(og[1]);
  if (!cover && ld.image) cover = hpwAbs(ld.image);

  var tagTexts = [];
  var tagRe = /class="hp-detail-tag"[^>]*>([\s\S]*?)<\/(?:a|span)>/g;
  var tm;
  while ((tm = tagRe.exec(html)) !== null) {
    var t = hpwText(tm[1]);
    if (t) tagTexts.push(t);
  }

  function lineVal(label) {
    var re = new RegExp("<strong>" + label + "：</strong>([\\s\\S]*?)</div>");
    var mm = html.match(re);
    return mm ? hpwText(mm[1]) : "";
  }
  var director = lineVal("导演") || hpwPersonNames(ld.director);
  var actors = lineVal("主演") || hpwPersonNames(ld.actor);
  var genres = lineVal("类型");
  if (!genres && Array.isArray(ld.genre)) genres = ld.genre.join(" · ");

  var intro = ld.description ? String(ld.description) : "";
  if (!intro) {
    var dm = html.match(/name="description" content="([^"]*)"/);
    if (dm) {
      intro = hpwUnescape(dm[1]);
      var p = intro.indexOf("剧情简介：");
      if (p >= 0) intro = intro.slice(p + 5);
    }
  }

  var descParts = [];
  if (tagTexts.length) descParts.push(tagTexts.join(" · "));
  if (genres) descParts.push("类型：" + genres);
  if (director) descParts.push("导演：" + director);
  if (actors) descParts.push("主演：" + actors);
  var desc = descParts.join("\n");
  if (intro) desc += (desc ? "\n" : "") + intro;

  // 选集：线路名按页面顺序与选集分组一一对应
  var lineNames = [];
  var lnRe = /data-line-raw-name="([^"]+)"/g;
  var lm;
  while ((lm = lnRe.exec(html)) !== null) lineNames.push(hpwUnescape(lm[1]).trim());

  var episodes = [];
  var seen = {};
  var parts = html.split("hp-ep-group");
  var groupIdx = 0;
  for (var i = 1; i < parts.length; i++) {
    var seg = parts[i];
    var epRe = /<a class="hp-ep-btn" href="\/vodplay\/(\d+)-(\d+)-(\d+)\.html"[^>]*>([\s\S]*?)<\/a>/g;
    var em;
    var groupEps = [];
    while ((em = epRe.exec(seg)) !== null) {
      var ep = em[1] + "-" + em[2] + "-" + em[3];
      if (seen[ep]) continue;
      seen[ep] = 1;
      groupEps.push({ ep: ep, sid: em[2], title: hpwText(em[4]) });
    }
    if (groupEps.length) {
      var lineName = lineNames[groupIdx] || "线路" + groupEps[0].sid;
      for (var j = 0; j < groupEps.length; j++) {
        episodes.push({
          id: groupEps[j].ep,
          type: "url",
          title: (parts.length > 2 ? lineName + " · " : "") + groupEps[j].title,
          link: "play:" + groupEps[j].ep,
        });
      }
      groupIdx++;
    }
  }

  return {
    id: "vod:" + vodId,
    type: "url",
    title: name || "影片 " + vodId,
    posterPath: cover,
    backdropPath: cover,
    description: desc,
    link: "vod:" + vodId,
    episodeItems: episodes,
  };
}

// 从播放器页提取 window.HP_PLAYER_CONFIG 的 JSON 对象（按大括号配平截取后 JSON.parse）
function hpwPlayerConfig(body) {
  var idx = body.indexOf("HP_PLAYER_CONFIG");
  if (idx < 0) return null;
  var start = body.indexOf("{", idx);
  if (start < 0) return null;
  var depth = 0, inStr = false, esc = false;
  for (var i = start; i < body.length; i++) {
    var c = body.charAt(i);
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
    } else if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(body.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

async function hpwResolvePlay(ep) {
  var res = await Widget.http.get(HPW_HOST + "/Player/ec?episode=" + encodeURIComponent(ep), {
    headers: hpwHeaders({ Referer: HPW_HOST + "/vodplay/" + ep + ".html" }),
  });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("好片网播放器页请求失败（HTTP " + (res ? res.status : "?") + "）");
  }
  var body = String(res.data || "");
  var candidates = [];
  var cfg = hpwPlayerConfig(body);
  if (cfg) {
    if (cfg.url) candidates.push(String(cfg.url));
    if (Array.isArray(cfg.backupUrls)) {
      for (var i = 0; i < cfg.backupUrls.length; i++) {
        if (cfg.backupUrls[i]) candidates.push(String(cfg.backupUrls[i]));
      }
    }
  }
  if (!candidates.length) {
    var clean = body.replace(/\\u0026/g, "&").replace(/\\\//g, "/").replace(/&amp;/g, "&");
    var m = clean.match(/"url"\s*:\s*"([^"]+)"/);
    if (m && m[1]) candidates.push(m[1]);
    var bIdx = clean.indexOf('"backupUrls"');
    if (bIdx >= 0) {
      var tail = clean.slice(bIdx, bIdx + 8000);
      var end = tail.indexOf("]");
      if (end > 0) tail = tail.slice(0, end);
      var strs = tail.match(/"([^"]+)"/g) || [];
      for (var j = 1; j < strs.length; j++) candidates.push(strs[j].slice(1, -1));
    }
  }
  var abs = [];
  for (var k = 0; k < candidates.length; k++) {
    var u = hpwAbs(candidates[k]);
    if (u) abs.push(u);
  }
  if (!abs.length) throw new Error("本集没有解析到播放地址");
  // 优先站方 api_hp 代理地址：本站签发与中转，不受 CDN 对陌生出口 IP 的拦截影响
  for (var n = 0; n < abs.length; n++) {
    if (abs[n].indexOf("api_hp.php") >= 0) return abs[n];
  }
  return abs[0];
}

// link 路由："vod:<id>" 出详情+选集；"play:<id>-<sid>-<nid>" 解析播放地址
async function loadDetail(link) {
  try {
    var key = String(link || "");
    if (key.indexOf("vod:") === 0) {
      var vodId = key.slice(4);
      var html = await hpwGet(HPW_HOST + "/voddetail/" + encodeURIComponent(vodId) + ".html");
      var detail = hpwParseDetail(html, vodId);
      if (!detail.episodeItems.length) throw new Error("没有解析到选集（站点结构可能变了）");
      return detail;
    }
    if (key.indexOf("play:") === 0) {
      var ep = key.slice(5);
      var url = await hpwResolvePlay(ep);
      return {
        id: "play:" + ep,
        type: "url",
        title: "播放 " + ep,
        link: "play:" + ep,
        videoUrl: url,
        playerType: "system",
      };
    }
    return null;
  } catch (error) {
    console.error("[loadDetail] 失败:", error.message || error);
    throw error;
  }
}

// 起播时动态解析播放地址：客户端点播某集时调用，params 携带该集的 link/id 上下文
async function loadResource(params) {
  params = params || {};
  try {
    var link = String(params.link || params.id || "");
    var ep = "";
    if (link.indexOf("play:") === 0) ep = link.slice(5);
    else if (/^\d+-\d+-\d+$/.test(link)) ep = link;
    if (!ep) throw new Error("缺少播放参数（link=" + link + "）");
    var url = await hpwResolvePlay(ep);
    return [
      {
        name: "好片网",
        url: url,
        customHeaders: hpwHeaders({ Referer: HPW_HOST + "/vodplay/" + ep + ".html" }),
        playerType: "system",
      },
    ];
  } catch (error) {
    console.error("[loadResource] 失败:", error.message || error);
    throw error;
  }
}
