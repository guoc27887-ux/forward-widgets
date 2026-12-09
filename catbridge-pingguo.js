// 猫源桥接 Forward 模块
// 原理：猫源（CatPawOpen 整包）必须先在电脑或服务器上跑起来（node index.js，默认端口 9988），
// 本模块通过它对外提供的 spider 接口（POST /spider/<站点>/3/<动作>，JSON 请求体）取数据：
// - home 首页与分类表、category 分类列表、search 搜索、detail 详情（TVBox 格式）、play 播放解析；
// - play 返回自带 header（UA/Referer/Origin），桥接时原样透传给播放器（customHeaders）。
// 使用前在模块的全局参数里填：服务地址（如 http://192.168.1.10:9988）与站点名（如 guazi 瓜子、
// pingguo 苹果、juzhi 橘汁、rebo 热播，均为免登录的秒播组；4K/网盘组多需网盘登录态）。
// 分类模块的「分类ID」按站点首页分类填：瓜子是 1 电影 / 2 电视剧 / 3 动漫 / 4 综艺 / 64 短剧。
// 注意：服务冷启动后首轮调用偏慢（搜索约 10 秒、解析约 16 秒），属源本身特性。

WidgetMetadata = {
  id: "forward.catbridge.pingguo",
  title: "猫源桥接·苹果",
  version: "1.1.1",
  requiredVersion: "0.0.1",
  description: "桥接猫源（CatPawOpen）服务：在全局参数填服务地址与站点名，即可在 Forward 里浏览、搜索与播放",
  author: "Sahil",
  site: "https://github.com/jianbin0428/catvod",
  detailCacheDuration: 300,
  globalParams: [
    { name: "server", title: "猫源服务地址", type: "input", value: "https://cat-bridge.guoc27887-793.workers.dev" },
    { name: "site", title: "站点名（spider）", type: "input", value: "pingguo" },
  ],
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
      id: "home",
      title: "首页推荐",
      functionName: "loadHome",
      params: [{ name: "page", title: "页码", type: "page" }],
    },
    {
      id: "category",
      title: "分类浏览",
      functionName: "loadCategory",
      params: [
        { name: "tid", title: "分类ID", type: "input", value: "1" },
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

var CB_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1";

function cbBase(params) {
  var server = params && params.server ? String(params.server) : "";
  var site = params && params.site ? String(params.site) : "";
  // 有函数拿到全局参数时顺手存一份，供 loadDetail 等拿不到全局参数的入口兜底读取
  try {
    if (server) Widget.storage.set("cb_server", server);
    if (site) Widget.storage.set("cb_site_pingguo", site);
    if (!server) server = String(Widget.storage.get("cb_server") || "");
    if (!site) site = String(Widget.storage.get("cb_site_pingguo") || "");
  } catch (e) {}
  if (!server) server = "https://cat-bridge.guoc27887-793.workers.dev";
  if (!site) site = "pingguo";
  return server.replace(/\/+$/, "") + "/spider/" + site + "/3";
}

async function cbPost(params, action, body) {
  var url = cbBase(params) + "/" + action;
  var res = await Widget.http.post(url, body, {
    headers: { "User-Agent": CB_UA, "Content-Type": "application/json", Accept: "application/json" },
  });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("猫源服务请求失败（HTTP " + (res ? res.status : "?") + "）：" + action);
  }
  var data = res.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (e) { data = null; }
  }
  if (!data || typeof data !== "object") throw new Error("猫源服务返回无效数据：" + action);
  return data;
}

function cbMapItem(v) {
  if (!v || v.vod_id == null || !v.vod_name) return null;
  var desc = "";
  if (v.vod_year) desc = String(v.vod_year);
  if (v.vod_remarks) desc = (desc ? desc + " · " : "") + String(v.vod_remarks);
  return {
    id: String(v.vod_id),
    type: "url",
    title: String(v.vod_name),
    posterPath: String(v.vod_pic || ""),
    description: desc,
    link: "vod:" + String(v.vod_id),
  };
}

function cbMapList(list) {
  var out = [], seen = {};
  if (!Array.isArray(list)) return out;
  for (var i = 0; i < list.length; i++) {
    var b = cbMapItem(list[i]);
    if (b && !seen[b.id]) { seen[b.id] = 1; out.push(b); }
  }
  return out;
}

async function loadHome(params) {
  params = params || {};
  try {
    if (Number(params.page || 1) > 1) return [];
    var data = await cbPost(params, "home", {});
    var items = cbMapList(data.list);
    if (!items.length && Array.isArray(data.class) && data.class.length) {
      // 部分站点（如苹果、橘汁）首页不带推荐列表，改用第一个分类的第一页顶上
      var tid = String(data.class[0].type_id || "1");
      var cat = await cbPost(params, "category", { id: tid, page: 1 });
      items = cbMapList(cat.list);
    }
    return items;
  } catch (error) {
    console.error("[loadHome] 失败:", error.message || error);
    throw error;
  }
}

async function loadCategory(params) {
  params = params || {};
  try {
    var page = Number(params.page || 1);
    if (!(page >= 1)) page = 1;
    var data = await cbPost(params, "category", { id: String(params.tid || "1"), page: page });
    return cbMapList(data.list);
  } catch (error) {
    console.error("[loadCategory] 失败:", error.message || error);
    throw error;
  }
}

async function search(params) {
  params = params || {};
  try {
    var key = String(params.keyword || "").trim();
    if (!key) throw new Error("请输入搜索关键词");
    var page = Number(params.page || 1);
    if (!(page >= 1)) page = 1;
    var data = await cbPost(params, "search", { wd: key, page: page });
    return cbMapList(data.list);
  } catch (error) {
    console.error("[search] 失败:", error.message || error);
    throw error;
  }
}

// ---- 详情与选集 ----

async function cbDetailData(params, vodId) {
  var data = await cbPost(params, "detail", { id: isNaN(Number(vodId)) ? vodId : Number(vodId) });
  var det = null;
  if (Array.isArray(data.list) && data.list.length) det = data.list[0];
  else if (data.vod_id != null) det = data;
  if (!det) throw new Error("猫源详情为空");
  return det;
}

// 把 TVBox 的 vod_play_from / vod_play_url 拆成线路组与选集
function cbParseEpisodes(det) {
  var flags = String(det.vod_play_from || "").split("$$$");
  var groups = String(det.vod_play_url || "").split("$$$");
  var out = [];
  for (var g = 0; g < groups.length; g++) {
    var flag = flags[g] || "";
    var eps = String(groups[g] || "").split("#");
    for (var i = 0; i < eps.length; i++) {
      var seg = String(eps[i] || "");
      var dollar = seg.indexOf("$");
      if (dollar < 0) continue;
      var name = seg.slice(0, dollar);
      var token = seg.slice(dollar + 1);
      if (!token) continue;
      out.push({
        flag: flag,
        name: name || "第" + (i + 1) + "集",
        token: token,
        group: g,
        index: i,
        multi: groups.length > 1,
      });
    }
  }
  return out;
}

async function cbBuildDetail(params, vodId) {
  var det = await cbDetailData(params, vodId);
  var descParts = [];
  var kindLine = [];
  if (det.type_name) kindLine.push(String(det.type_name));
  if (det.vod_year) kindLine.push(String(det.vod_year));
  if (det.vod_area) kindLine.push(String(det.vod_area));
  if (kindLine.length) descParts.push(kindLine.join(" · "));
  if (det.vod_director) descParts.push("导演：" + String(det.vod_director));
  if (det.vod_actor) descParts.push("主演：" + String(det.vod_actor));
  if (det.vod_remarks) descParts.push(String(det.vod_remarks));
  var desc = descParts.join("\n");
  if (det.vod_content) desc += (desc ? "\n" : "") + String(det.vod_content).replace(/<[^>]+>/g, "").trim();

  var parsed = cbParseEpisodes(det);
  var episodes = [];
  for (var i = 0; i < parsed.length; i++) {
    var p = parsed[i];
    episodes.push({
      id: vodId + "|" + p.group + "|" + p.index,
      type: "url",
      title: (p.multi && p.flag ? p.flag + " · " : "") + p.name,
      link: "play:" + vodId + "|" + p.group + "|" + p.index,
    });
  }

  return {
    id: "vod:" + vodId,
    type: "url",
    title: String(det.vod_name || "影片"),
    posterPath: String(det.vod_pic || ""),
    backdropPath: String(det.vod_pic || ""),
    description: desc,
    link: "vod:" + vodId,
    episodeItems: episodes,
  };
}

async function cbResolvePlay(params, vodId, groupIdx, epIdx) {
  var det = await cbDetailData(params, vodId);
  var parsed = cbParseEpisodes(det);
  var target = null;
  for (var i = 0; i < parsed.length; i++) {
    if (parsed[i].group === groupIdx && parsed[i].index === epIdx) { target = parsed[i]; break; }
  }
  if (!target) throw new Error("本集不存在或线路已变化，请重新打开详情");
  var data = await cbPost(params, "play", { flag: target.flag, id: target.token });
  var url = String(data.url || "");
  if (!url) throw new Error("播放解析没有返回地址");
  if (Number(data.parse || 0) === 1) throw new Error("本集需要站外解析，桥接无法直接播放");
  var headers = {};
  if (data.header && typeof data.header === "object") {
    for (var k in data.header) headers[k] = String(data.header[k]);
  }
  if (!headers["User-Agent"]) headers["User-Agent"] = CB_UA;
  return { url: url, headers: headers, name: target.name };
}

// link 路由："vod:<vod_id>" 出详情+选集；"play:<vod_id>|<组>|<集>" 解析播放地址
async function loadDetail(link, params) {
  try {
    var key = String(link || "");
    var gp = params || {};
    if (key.indexOf("vod:") === 0) {
      return await cbBuildDetail(gp, key.slice(4));
    }
    if (key.indexOf("play:") === 0) {
      var p = key.slice(5).split("|");
      var r = await cbResolvePlay(gp, p[0], Number(p[1] || 0), Number(p[2] || 0));
      return {
        id: "play:" + key.slice(5),
        type: "url",
        title: r.name || "播放",
        link: "play:" + key.slice(5),
        videoUrl: r.url,
        customHeaders: r.headers,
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
    var r = await cbResolvePlay(params, p[0], Number(p[1] || 0), Number(p[2] || 0));
    return [
      {
        name: r.name || "猫源",
        url: r.url,
        customHeaders: r.headers,
        playerType: "system",
      },
    ];
  } catch (error) {
    console.error("[loadResource] 失败:", error.message || error);
    throw error;
  }
}
