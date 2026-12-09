// 101Movies (101movies.cc) Forward 模块
// 接口来自站点公开 API（无登录、无 WASM），请求需带 Referer 与浏览器 UA：
// - 搜索 /api/tmdb/search?q=&v=16
// - 详情 /api/tmdb/<movie|tv>/<tmdbId>?v=8（含 number_of_seasons）
// - 解析 /api/vod/resolve?type=<movie|tv>&id=<tmdbId>&v=15（TV 带 &season=N）
//   返回多个源，每个源 episodes[].url 为 m3u8 直链；不少源已死（404/403/返回 HTML）。
//   策略：出目录不探测任何源，用第一个有剧集的源；点播时才按源顺序逐个探测同一集，
//   自动换到第一个能播的源，探测成功过的源域名记下来后续优先。
// - 发现 /api/tmdb/trending/<movie|tv>?v=7、/api/tmdb/discover/<type>?year=&v=7

WidgetMetadata = {
  id: "forward.101movies",
  title: "101Movies",
  version: "1.1.0",
  requiredVersion: "0.0.1",
  description: "101Movies 影视源：热门与年度新片榜单、搜索，详情页选集，点播自动换源",
  author: "Sahil",
  site: "https://101movies.cc",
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
      id: "trendingMovie",
      title: "热门电影",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "trending" },
        { name: "type", title: "类型", type: "constant", value: "movie" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "trendingTv",
      title: "热门剧集",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "trending" },
        { name: "type", title: "类型", type: "constant", value: "tv" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "discoverMovie",
      title: "电影新片",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "discover" },
        { name: "type", title: "类型", type: "constant", value: "movie" },
        {
          name: "year",
          title: "年份",
          type: "enumeration",
          value: "2025",
          enumOptions: [
            { title: "2026", value: "2026" },
            { title: "2025", value: "2025" },
            { title: "2024", value: "2024" },
            { title: "2023", value: "2023" },
          ],
        },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "discoverTv",
      title: "剧集新片",
      functionName: "loadList",
      params: [
        { name: "mode", title: "模式", type: "constant", value: "discover" },
        { name: "type", title: "类型", type: "constant", value: "tv" },
        {
          name: "year",
          title: "年份",
          type: "enumeration",
          value: "2025",
          enumOptions: [
            { title: "2026", value: "2026" },
            { title: "2025", value: "2025" },
            { title: "2024", value: "2024" },
            { title: "2023", value: "2023" },
          ],
        },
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

var M101_HOST = "https://101movies.cc";
var M101_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
var M101_IMG = "https://image.tmdb.org/t/p/w500";

function mHeaders() {
  return { "User-Agent": M101_UA, Referer: M101_HOST + "/", Accept: "application/json" };
}

async function mGet(path) {
  var res = await Widget.http.get(M101_HOST + path, { headers: mHeaders() });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("101Movies 接口错误（HTTP " + (res ? res.status : "?") + "）");
  }
  var data = res.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (e) { data = null; }
  }
  if (!data || typeof data !== "object") throw new Error("101Movies 接口返回无效数据");
  return data;
}

function mMapItem(item) {
  if (!item || item.id == null) return null;
  var mt = item.media_type === "tv" ? "tv" : "movie";
  var name = String(item.zh_title || item.name || item.title || "");
  if (!name) return null;
  var date = String(item.first_air_date || item.release_date || "");
  var desc = (mt === "tv" ? "电视剧" : "电影") + (date ? " · " + date.slice(0, 4) : "");
  if (item.vote_average) desc += " · 评分 " + item.vote_average;
  return {
    id: mt + ":" + item.id,
    type: "url",
    title: name,
    posterPath: item.poster_path ? M101_IMG + item.poster_path : "",
    backdropPath: item.backdrop_path ? M101_IMG + item.backdrop_path : "",
    description: desc,
    link: "vod:" + mt + ":" + item.id,
  };
}

function mMapList(list) {
  var out = [];
  var seen = {};
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i++) {
    var b = mMapItem(list[i]);
    if (b && !seen[b.id]) {
      seen[b.id] = 1;
      out.push(b);
    }
  }
  return out;
}

async function loadList(params) {
  params = params || {};
  try {
    if (Number(params.page || 1) > 1) return [];
    var type = params.type === "tv" ? "tv" : "movie";
    var path;
    if (params.mode === "discover") {
      path = "/api/tmdb/discover/" + type + "?year=" + encodeURIComponent(String(params.year || "2025")) + "&v=7";
    } else {
      path = "/api/tmdb/trending/" + type + "?v=7";
    }
    var data = await mGet(path);
    return mMapList(data.results);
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
    var data = await mGet("/api/tmdb/search?q=" + encodeURIComponent(key) + "&v=16");
    return mMapList(data.results);
  } catch (error) {
    console.error("[search] 失败:", error.message || error);
    throw error;
  }
}

// ---- resolve 源：缓存、排序、探测 ----

function mResKey(mt, tid, season) {
  return "m101_res_" + mt + "_" + tid + "_" + (mt === "tv" ? season : 0);
}

function mSlimSources(sources) {
  var slim = [];
  for (var i = 0; i < sources.length; i++) {
    var eps = Array.isArray(sources[i].episodes) ? sources[i].episodes : [];
    var list = [];
    for (var j = 0; j < eps.length; j++) {
      list.push({ name: String(eps[j].name || ""), url: String(eps[j].url || "") });
    }
    slim.push({
      sourceId: String(sources[i].sourceId || ""),
      sourceName: String(sources[i].sourceName || ""),
      episodes: list,
    });
  }
  return slim;
}

async function mResolve(mt, tid, season) {
  var path = "/api/vod/resolve?type=" + mt + "&id=" + encodeURIComponent(tid) + "&v=15";
  if (mt === "tv") path += "&season=" + season;
  var data = await mGet(path);
  return Array.isArray(data.sources) ? data.sources : [];
}

async function mLoadSources(mt, tid, season, useCache) {
  if (useCache) {
    try {
      var raw = Widget.storage.get(mResKey(mt, tid, season));
      if (raw) {
        var arr = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (Array.isArray(arr) && arr.length) return arr;
      }
    } catch (e) { /* 缓存坏了就走网络 */ }
  }
  var sources = await mResolve(mt, tid, season);
  if (sources.length) {
    try {
      Widget.storage.set(mResKey(mt, tid, season), JSON.stringify(mSlimSources(sources)));
    } catch (e) { /* 忽略缓存失败 */ }
  }
  return sources;
}

function mFirstWithEpisodes(sources) {
  for (var i = 0; i < sources.length; i++) {
    var eps = Array.isArray(sources[i].episodes) ? sources[i].episodes : [];
    if (eps.length) return sources[i];
  }
  return sources.length ? sources[0] : null;
}

function mHostOf(url) {
  var m = String(url || "").match(/^https?:\/\/([^\/:?#]+)/i);
  return m ? m[1].toLowerCase() : "";
}

function mGoodHost() {
  try { return String(Widget.storage.get("m101_good_host") || ""); } catch (e) { return ""; }
}

function mSetGoodHost(host) {
  if (!host) return;
  try { Widget.storage.set("m101_good_host", host); } catch (e) { /* 忽略 */ }
}

function mOrderSources(sources, epIndex) {
  var good = mGoodHost();
  if (!good) return sources;
  var first = [];
  var rest = [];
  for (var i = 0; i < sources.length; i++) {
    var eps = Array.isArray(sources[i].episodes) ? sources[i].episodes : [];
    var ep = eps[epIndex];
    if (ep && ep.url && mHostOf(ep.url) === good) first.push(sources[i]);
    else rest.push(sources[i]);
  }
  return first.concat(rest);
}

async function mProbe(url) {
  try {
    var res = await Widget.http.get(url, { headers: mHeaders() });
    if (res && res.status >= 200 && res.status < 300 && typeof res.data === "string") {
      return res.data.replace(/^\s+/, "").indexOf("#EXTM3U") === 0;
    }
  } catch (e) { /* 探测失败视为不可播 */ }
  return false;
}

// ---- 详情与播放 ----

async function mLoadVodDetail(mt, tid) {
  var d = await mGet("/api/tmdb/" + mt + "/" + tid + "?v=8");
  var genres = [];
  if (Array.isArray(d.genres)) {
    for (var i = 0; i < d.genres.length; i++) {
      var g = d.genres[i];
      var gn = typeof g === "string" ? g : g && g.name ? String(g.name) : "";
      if (gn) genres.push(gn);
    }
  }
  var date = String(d.first_air_date || d.release_date || "");
  var desc = (mt === "tv" ? "电视剧" : "电影") + (date ? " · " + date.slice(0, 4) : "");
  if (genres.length) desc += " · " + genres.join("/");
  if (d.vote_average) desc += " · 评分 " + d.vote_average;
  var intro = String(d.zh_overview || d.overview || "");
  if (intro) desc += "\n" + intro;

  var episodeItems = [];
  if (mt === "movie") {
    var sources = await mLoadSources("movie", tid, 0, false);
    if (!sources.length) throw new Error("101Movies 没有返回播放源");
    var src = mFirstWithEpisodes(sources);
    var eps = Array.isArray(src.episodes) ? src.episodes : [];
    for (var i = 0; i < eps.length; i++) {
      episodeItems.push({
        id: "movie:" + tid + ":0:" + i,
        type: "url",
        title: String(eps[i].name || "正片"),
        videoUrl: String(eps[i].url || ""),
        link: "play:movie:" + tid + ":0:" + i,
      });
    }
    if (!episodeItems.length) throw new Error("101Movies 没有返回可播放的正片");
  } else {
    var seasons = Number(d.number_of_seasons || 0);
    if (!(seasons >= 1)) seasons = 1;
    for (var s = 1; s <= seasons; s++) {
      var ss = null;
      try { ss = await mLoadSources("tv", tid, s, false); } catch (e) { ss = null; }
      if (!ss || !ss.length) continue;
      var ssrc = mFirstWithEpisodes(ss);
      if (!ssrc) continue;
      var seps = Array.isArray(ssrc.episodes) ? ssrc.episodes : [];
      for (var j = 0; j < seps.length; j++) {
        episodeItems.push({
          id: "tv:" + tid + ":" + s + ":" + j,
          type: "url",
          title: "第" + s + "季 " + String(seps[j].name || "第" + (j + 1) + "集"),
          videoUrl: String(seps[j].url || ""),
          link: "play:tv:" + tid + ":" + s + ":" + j,
        });
      }
    }
    if (!episodeItems.length) throw new Error("101Movies 没有返回任何剧集");
  }

  return {
    id: "vod:" + mt + ":" + tid,
    type: "url",
    title: String(d.zh_title || d.name || d.title || ""),
    posterPath: d.poster_path ? M101_IMG + d.poster_path : "",
    backdropPath: d.backdrop_path ? M101_IMG + d.backdrop_path : "",
    description: desc,
    videoUrl: mt === "movie" && episodeItems.length ? episodeItems[0].videoUrl : undefined,
    link: "vod:" + mt + ":" + tid,
    episodeItems: episodeItems,
  };
}

async function mLoadPlay(mt, tid, season, idx) {
  var sources = [];
  try { sources = await mLoadSources(mt, tid, season, true); } catch (e) { sources = []; }
  var ordered = mOrderSources(sources, idx);
  var tried = {};
  var probes = 0;
  for (var i = 0; i < ordered.length && probes < 10; i++) {
    var eps = Array.isArray(ordered[i].episodes) ? ordered[i].episodes : [];
    var ep = eps[idx];
    if (!ep || !ep.url) continue;
    var url = String(ep.url);
    if (tried[url]) continue;
    tried[url] = 1;
    probes++;
    if (await mProbe(url)) {
      mSetGoodHost(mHostOf(url));
      return {
        id: "play:" + mt + ":" + tid + ":" + season + ":" + idx,
        type: "url",
        title: String(ep.name || "播放"),
        link: "play:" + mt + ":" + tid + ":" + season + ":" + idx,
        videoUrl: url,
        playerType: "system",
      };
    }
  }
  if (!sources.length) {
    throw new Error("本集没有播放地址：101Movies 未返回可用播放源，请换一部或稍后再试");
  }
  throw new Error("本集的播放源暂时都失效（未返回有效的 m3u8），请稍后再试或换一部影片");
}

// link 路由："vod:<movie|tv>:<tmdbId>" 出详情+选集；
// "play:<movie|tv>:<tmdbId>:<season>:<epIndex>" 探测换源后出播放地址
async function loadDetail(link) {
  try {
    var parts = String(link || "").split(":");
    if (parts[0] === "vod" && (parts[1] === "movie" || parts[1] === "tv") && parts[2]) {
      return await mLoadVodDetail(parts[1], parts[2]);
    }
    if (parts[0] === "play" && (parts[1] === "movie" || parts[1] === "tv") && parts[2]) {
      return await mLoadPlay(parts[1], parts[2], Number(parts[3] || 0), Number(parts[4] || 0));
    }
    return null;
  } catch (error) {
    console.error("[loadDetail] 失败:", error.message || error);
    throw error;
  }
}

// 起播时动态解析播放地址：客户端点播某集时调用，params 携带该集的 link/id 上下文。
// 逐源探测同一集，返回第一个能播的地址（详情里预填的 videoUrl 只是第一个源，未探测）。
async function loadResource(params) {
  params = params || {};
  try {
    var link = String(params.link || params.id || "");
    var parts = link.split(":");
    if (parts[0] !== "play" || (parts[1] !== "movie" && parts[1] !== "tv") || !parts[2]) {
      throw new Error("缺少播放参数（link=" + link + "）");
    }
    var item = await mLoadPlay(parts[1], parts[2], Number(parts[3] || 0), Number(parts[4] || 0));
    return [
      {
        name: "101Movies",
        url: item.videoUrl,
        customHeaders: mHeaders(),
        playerType: "system",
      },
    ];
  } catch (error) {
    console.error("[loadResource] 失败:", error.message || error);
    throw error;
  }
}
