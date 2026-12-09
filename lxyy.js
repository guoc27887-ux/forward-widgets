// 洛雪TV（tv.lxyy.club）Forward 模块
// 接口来自洛雪TV 网页版前端实际调用（/api/proxy.php），均为公开 JSON 接口，无需登录与 Cookie：
// - action=search 搜索（可翻页）、action=detail 详情、action=posters 封面补全；
// - 搜索可能返回 need_captcha，验证码是算术题（action=captcha 返回 question 与 token），模块自动作答后重试一次；
// - 只保留 m3u8 可直连的来源（mj/360zy/ik/md）。jl、dytt 的 m3u8 直连 403，qilin、fy 为平台页面地址，均已过滤；
// - 热门榜来自 /api/ranking.php，再用标题搜索落到可播来源。

WidgetMetadata = {
  id: "forward.lxyy",
  title: "洛雪TV",
  version: "1.0.0",
  requiredVersion: "0.0.1",
  description: "洛雪TV影视源：热门电影与热门剧集榜，搜索与选集播放（仅保留可直连来源）",
  author: "Sahil",
  site: "https://tv.lxyy.club",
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
      id: "hotMovie",
      title: "热门电影",
      functionName: "loadRanking",
      params: [
        { name: "mediaType", title: "类型", type: "constant", value: "movie" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "hotTv",
      title: "热门剧集",
      functionName: "loadRanking",
      params: [
        { name: "mediaType", title: "类型", type: "constant", value: "tv" },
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

var LX_HOST = "https://tv.lxyy.club";
var LX_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1";
var LX_PLAYABLE = { mj: 1, "360zy": 1, ik: 1, md: 1 };

async function lxGet(path) {
  var res = await Widget.http.get(LX_HOST + path, {
    headers: { "User-Agent": LX_UA, Accept: "application/json" },
  });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("洛雪TV接口请求失败（HTTP " + (res ? res.status : "?") + "）");
  }
  var data = res.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (e) { data = null; }
  }
  if (!data || typeof data !== "object") throw new Error("洛雪TV接口返回无效数据");
  return data;
}

function lxSolveCaptcha(question) {
  var m = String(question || "").match(/(\d+)\s*([+\-×x*÷\/])\s*(\d+)/);
  if (!m) return "";
  var a = Number(m[1]), b = Number(m[3]), op = m[2];
  if (op === "+") return String(a + b);
  if (op === "-") return String(a - b);
  if (op === "×" || op === "x" || op === "*") return String(a * b);
  if (op === "÷" || op === "/") return b ? String(Math.floor(a / b)) : "";
  return "";
}

async function lxSearch(key, page) {
  var url = "/api/proxy.php?action=search&wd=" + encodeURIComponent(key) + "&page=" + page;
  var data = await lxGet(url);
  if (data.need_captcha) {
    var ch = await lxGet("/api/proxy.php?action=captcha");
    var ans = lxSolveCaptcha(ch.question);
    if (ch.token && ans !== "") {
      data = await lxGet(url + "&captcha=" + encodeURIComponent(String(ch.token)) + "&captcha_answer=" + encodeURIComponent(ans));
    }
  }
  if (data.success === false) throw new Error("洛雪TV搜索失败" + (data.message ? "：" + data.message : ""));
  return Array.isArray(data.results) ? data.results : [];
}

async function lxPosters(rows) {
  var missing = [];
  for (var i = 0; i < rows.length; i++) {
    if (rows[i] && !rows[i].pic && rows[i].source && rows[i].id != null) {
      missing.push({ source: String(rows[i].source), id: rows[i].id });
    }
  }
  if (!missing.length) return;
  try {
    var data = await lxGet("/api/proxy.php?action=posters&items=" + encodeURIComponent(JSON.stringify(missing.slice(0, 40))));
    var items = Array.isArray(data.items) ? data.items : [];
    var map = {};
    for (var j = 0; j < items.length; j++) map[String(items[j].source) + "|" + String(items[j].id)] = items[j].pic || "";
    for (var k = 0; k < rows.length; k++) {
      if (!rows[k].pic) rows[k].pic = map[String(rows[k].source) + "|" + String(rows[k].id)] || "";
    }
  } catch (e) { /* 封面补全失败不影响结果 */ }
}

function lxMapItem(item) {
  if (!item || item.id == null || !item.name) return null;
  var src = String(item.source || "");
  if (!LX_PLAYABLE[src]) return null;
  var kind = String(item.type || "");
  if (item.year) kind = (kind ? kind + " · " : "") + String(item.year);
  var desc = kind;
  if (item.remarks) desc = (desc ? desc + " · " : "") + String(item.remarks);
  var srcName = String(item.source_name || src);
  return {
    id: src + "|" + String(item.id),
    type: "url",
    title: String(item.name),
    posterPath: String(item.pic || ""),
    description: (srcName ? srcName + " · " : "") + desc,
    link: "vod:" + src + "|" + String(item.id),
  };
}

function lxMapList(list) {
  var out = [], seen = {};
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i++) {
    var b = lxMapItem(list[i]);
    if (b && !seen[b.id]) { seen[b.id] = 1; out.push(b); }
  }
  return out;
}

async function search(params) {
  params = params || {};
  try {
    var key = String(params.keyword || "").trim();
    if (!key) throw new Error("请输入搜索关键词");
    var page = Number(params.page || 1);
    if (!(page >= 1)) page = 1;
    var rows = await lxSearch(key, page);
    await lxPosters(rows);
    return lxMapList(rows);
  } catch (error) {
    console.error("[search] 失败:", error.message || error);
    throw error;
  }
}

async function loadRanking(params) {
  params = params || {};
  try {
    var page = Number(params.page || 1);
    if (page > 1) return [];
    var want = String(params.mediaType || "");
    var data = await lxGet("/api/ranking.php");
    var items = Array.isArray(data.items) ? data.items : [];
    var picked = [];
    for (var i = 0; i < items.length && picked.length < 8; i++) {
      if (want && items[i].mediaType !== want) continue;
      if (items[i].title) picked.push(items[i]);
    }
    var resolved = await Promise.all(picked.map(async function (it) {
      var rows = [];
      try { rows = await lxSearch(String(it.title), 1); } catch (e) { rows = []; }
      var playable = [];
      for (var k = 0; k < rows.length; k++) {
        if (LX_PLAYABLE[String(rows[k].source || "")]) playable.push(rows[k]);
      }
      var row = playable[0] || null;
      if (!row) return null;
      var copy = {};
      for (var key in row) copy[key] = row[key];
      if (!copy.pic && it.posterPath) copy.pic = "https://image.tmdb.org/t/p/w342" + it.posterPath;
      return copy;
    }));
    var rowsOnly = [];
    for (var r = 0; r < resolved.length; r++) if (resolved[r]) rowsOnly.push(resolved[r]);
    await lxPosters(rowsOnly);
    return lxMapList(rowsOnly);
  } catch (error) {
    console.error("[loadRanking] 失败:", error.message || error);
    throw error;
  }
}

// ---- 详情与选集 ----

function lxIsDirect(url) {
  return /\.(m3u8|mp4)(\?|#|$)/i.test(url) || url.indexOf(".m3u8") >= 0;
}

async function lxDetailData(src, sid) {
  var data = await lxGet(
    "/api/proxy.php?action=detail&source=" + encodeURIComponent(src) + "&id=" + encodeURIComponent(sid)
  );
  var det = Array.isArray(data.details) ? data.details[0] : null;
  if (!det) throw new Error("洛雪TV详情为空");
  return det;
}

function lxSplitVodKey(key) {
  var parts = String(key || "").split("|");
  return { src: parts[0] || "", sid: parts.slice(1).join("|") };
}

async function lxBuildDetail(src, sid) {
  var d = await lxDetailData(src, sid);
  var kindParts = [];
  if (d.type) kindParts.push(String(d.type));
  if (d.area) kindParts.push(String(d.area));
  if (d.year) kindParts.push(String(d.year));
  var descParts = [];
  if (kindParts.length) descParts.push(kindParts.join(" · "));
  if (d.source_name) descParts.push("来源：" + String(d.source_name));
  if (d.director) descParts.push("导演：" + String(d.director));
  if (d.actor) descParts.push("主演：" + String(d.actor));
  if (d.lang) descParts.push("语言：" + String(d.lang));
  if (d.remarks) descParts.push(String(d.remarks));
  var desc = descParts.join("\n");
  if (d.content) desc += (desc ? "\n" : "") + String(d.content);

  var groups = Array.isArray(d.episodes) ? d.episodes : [];
  var episodes = [];
  for (var g = 0; g < groups.length; g++) {
    var eps = Array.isArray(groups[g].episodes) ? groups[g].episodes : [];
    var gname = String(groups[g].group || "");
    for (var i = 0; i < eps.length; i++) {
      var ep = eps[i];
      var url = String(ep.url || "");
      if (!url || !lxIsDirect(url)) continue;
      var title = String(ep.name || "第" + (i + 1) + "集");
      if (groups.length > 1 && gname) title = gname + " · " + title;
      episodes.push({
        id: src + "|" + sid + "|" + g + "|" + i,
        type: "url",
        title: title,
        link: "play:" + src + "|" + sid + "|" + g + "|" + i,
        videoUrl: url,
      });
    }
  }

  var key = src + "|" + sid;
  return {
    id: "vod:" + key,
    type: "url",
    title: String(d.name || "影片"),
    posterPath: String(d.pic || ""),
    backdropPath: String(d.pic || ""),
    description: desc,
    link: "vod:" + key,
    episodeItems: episodes,
  };
}

async function lxEpisodeUrl(src, sid, g, i) {
  var d = await lxDetailData(src, sid);
  var groups = Array.isArray(d.episodes) ? d.episodes : [];
  var grp = groups[g];
  var eps = grp && Array.isArray(grp.episodes) ? grp.episodes : [];
  var ep = eps[i];
  var url = ep ? String(ep.url || "") : "";
  if (!url || !lxIsDirect(url)) throw new Error("本集没有可直连的播放地址");
  return { url: url, name: ep && ep.name ? String(ep.name) : "" };
}

// link 路由："vod:<source>|<id>" 出详情+选集；"play:<source>|<id>|<组>|<集>" 解析播放地址
async function loadDetail(link) {
  try {
    var key = String(link || "");
    if (key.indexOf("vod:") === 0) {
      var v = lxSplitVodKey(key.slice(4));
      if (!v.src || !v.sid) throw new Error("缺少来源信息，请重新搜索打开");
      return await lxBuildDetail(v.src, v.sid);
    }
    if (key.indexOf("play:") === 0) {
      var p = key.slice(5).split("|");
      var r = await lxEpisodeUrl(p[0], p[1], Number(p[2] || 0), Number(p[3] || 0));
      return {
        id: "play:" + key.slice(5),
        type: "url",
        title: r.name || "播放",
        link: "play:" + key.slice(5),
        videoUrl: r.url,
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
    if (link.indexOf("play:") !== 0) throw new Error("缺少播放参数（link=" + link + "）");
    var p = link.slice(5).split("|");
    var r = await lxEpisodeUrl(p[0], p[1], Number(p[2] || 0), Number(p[3] || 0));
    return [
      {
        name: r.name || "洛雪TV",
        url: r.url,
        customHeaders: { "User-Agent": LX_UA, Referer: LX_HOST + "/" },
        playerType: "system",
      },
    ];
  } catch (error) {
    console.error("[loadResource] 失败:", error.message || error);
    throw error;
  }
}
