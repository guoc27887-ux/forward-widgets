// 飞快TV (feikuai.in) Forward 模块
// 站点为苹果CMS结构，页面服务端渲染，无登录、无验证墙：
// - 分类：/vodshow/{typeId}-----------.html，翻页 /vodshow/{typeId}--------{page}---.html
// - 搜索：/vodsearch/{关键词}-------------.html（仅第一页）
// - 详情/选集：/voddetail/{id}.html（线路标签 data-fk-line-sid 与选集面板对应）
// - 播放：/vodplay/{id}-{sid}-{nid}.html 里的 player_aaaa 配置，
//   encrypt=2 时 url = decodeURIComponent(base64Decode(decodeURIComponent(原始值)))
// 注意：播放 CDN 中非凡、dytt 两条线对海外出口按地区拒绝（403），播不了请切换其它线路。

WidgetMetadata = {
  id: "forward.feikuai",
  title: "飞快TV",
  version: "1.1.0",
  requiredVersion: "0.0.1",
  description: "飞快TV影视源：电影、剧集、综艺、动漫分类浏览与搜索，详情页选集播放",
  author: "Sahil",
  site: "https://feikuai.in",
  detailCacheDuration: 300,
  modules: [
    {
      id: "movie",
      title: "电影",
      functionName: "loadList",
      params: [
        { name: "typeId", title: "类型", type: "constant", value: "1" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "tv",
      title: "剧集",
      functionName: "loadList",
      params: [
        { name: "typeId", title: "类型", type: "constant", value: "2" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "variety",
      title: "综艺",
      functionName: "loadList",
      params: [
        { name: "typeId", title: "类型", type: "constant", value: "3" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "anime",
      title: "动漫",
      functionName: "loadList",
      params: [
        { name: "typeId", title: "类型", type: "constant", value: "4" },
        { name: "page", title: "页码", type: "page" },
      ],
    },
    {
      id: "loadResource",
      title: "加载资源",
      functionName: "loadResource",
      type: "stream",
      cacheDuration: 0,
      params: [],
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

var FK_HOST = "https://feikuai.in";
var FK_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.3 Mobile/15E148 Safari/604.1";

function fkHeaders() {
  return { "User-Agent": FK_UA, Referer: FK_HOST + "/" };
}

async function fkGet(path) {
  var res = await Widget.http.get(FK_HOST + path, { headers: fkHeaders() });
  if (!res || res.status < 200 || res.status >= 400) {
    throw new Error("飞快TV 请求失败（HTTP " + (res ? res.status : "?") + "）");
  }
  return String(res.data || "");
}

function fkText(html) {
  return String(html == null ? "" : html)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function fkAbs(u) {
  if (!u) return "";
  u = String(u);
  if (u.indexOf("//") === 0) return "https:" + u;
  if (u.indexOf("/") === 0) return FK_HOST + u;
  if (u.indexOf("http://") === 0) return "https://" + u.slice(7);
  return u;
}

// 纯 JS base64 解码（运行时不保证有 atob）
function fkBase64Decode(input) {
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=";
  var str = String(input).replace(/[^A-Za-z0-9+/=]/g, "");
  var output = "";
  var i = 0;
  while (i < str.length) {
    var e1 = chars.indexOf(str.charAt(i++));
    var e2 = chars.indexOf(str.charAt(i++));
    var e3 = chars.indexOf(str.charAt(i++));
    var e4 = chars.indexOf(str.charAt(i++));
    var c1 = (e1 << 2) | (e2 >> 4);
    var c2 = ((e2 & 15) << 4) | (e3 >> 2);
    var c3 = ((e3 & 3) << 6) | e4;
    output += String.fromCharCode(c1);
    if (e3 !== 64) output += String.fromCharCode(c2);
    if (e4 !== 64) output += String.fromCharCode(c3);
  }
  // UTF-8 还原
  var utf8 = "";
  var j = 0;
  while (j < output.length) {
    var ch = output.charCodeAt(j);
    if (ch < 128) {
      utf8 += String.fromCharCode(ch);
      j += 1;
    } else if (ch > 191 && ch < 224) {
      utf8 += String.fromCharCode(((ch & 31) << 6) | (output.charCodeAt(j + 1) & 63));
      j += 2;
    } else {
      utf8 += String.fromCharCode(
        ((ch & 15) << 12) | ((output.charCodeAt(j + 1) & 63) << 6) | (output.charCodeAt(j + 2) & 63)
      );
      j += 3;
    }
  }
  return utf8;
}

// 反复解码直到稳定：站里有的线路是多层百分号编码，还混有 %uXXXX 形式的旧式转义
function fkUnescapeDeep(s) {
  var prev = null;
  var cur = String(s);
  for (var i = 0; i < 4 && cur !== prev; i++) {
    prev = cur;
    cur = cur.replace(/%u([0-9a-fA-F]{4})/g, function (m0, hex) {
      return String.fromCharCode(parseInt(hex, 16));
    });
    try { cur = decodeURIComponent(cur); } catch (e) { /* 保持原样 */ }
  }
  return cur;
}

function fkDecodeUrl(u, encrypt) {
  if (!u) return "";
  if (encrypt === 2) {
    var s = String(u);
    try { s = decodeURIComponent(s); } catch (e) {}
    try { s = fkBase64Decode(s); } catch (e) {}
    return fkUnescapeDeep(s);
  }
  if (encrypt === 1) {
    return fkUnescapeDeep(String(u));
  }
  return String(u);
}

// 列表页解析：兼容搜索页（module-card-item-poster）与分类页（module-poster-item）两种模板。
function fkParseList(html) {
  var out = [];
  var seen = {};
  var re = /<a\s+href="\/voddetail\/(\d+)\.html"[^>]*?class="module-(?:card-item-poster|poster-item)[^"]*"[^>]*>/g;
  var marks = [];
  var m;
  while ((m = re.exec(html)) !== null) {
    marks.push({ id: m[1], tag: m[0], start: m.index, end: re.lastIndex });
  }
  for (var i = 0; i < marks.length; i++) {
    var it = marks[i];
    if (seen[it.id]) continue;
    var sliceEnd = i + 1 < marks.length ? marks[i + 1].start : Math.min(html.length, it.end + 2600);
    var slice = html.slice(it.start, Math.min(sliceEnd, it.end + 2600));
    var title = "";
    var tm = it.tag.match(/title="([^"]+)"/);
    if (tm) title = fkText(tm[1]);
    if (!title) {
      var am = slice.match(/<img[^>]+alt="([^"]+)"/);
      if (am) title = fkText(am[1]);
    }
    if (!title) {
      var sm = slice.match(/module-card-item-title">[\s\S]{0,200}?<strong>([^<]+)<\/strong>/);
      if (sm) title = fkText(sm[1]);
    }
    var cover = "";
    var cm = slice.match(/data-original="([^"]+)"/) || slice.match(/data-remote="([^"]+)"/);
    if (cm) cover = fkAbs(cm[1]);
    var note = "";
    var nm = slice.match(/module-item-note">([^<]*)</);
    if (nm) note = fkText(nm[1]);
    seen[it.id] = 1;
    out.push({
      id: it.id,
      type: "url",
      title: title || "影片 " + it.id,
      posterPath: cover,
      description: note,
      link: "vod:" + it.id,
    });
  }
  return out;
}

async function loadList(params) {
  params = params || {};
  try {
    var typeId = String(params.typeId || "1");
    var page = Number(params.page || 1);
    if (!(page >= 1)) page = 1;
    var path =
      page <= 1
        ? "/vodshow/" + typeId + "-----------.html"
        : "/vodshow/" + typeId + "--------" + page + "---.html";
    var html = await fkGet(path);
    return fkParseList(html);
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
    var html = await fkGet("/vodsearch/" + encodeURIComponent(key) + "-------------.html");
    return fkParseList(html);
  } catch (error) {
    console.error("[search] 失败:", error.message || error);
    throw error;
  }
}

// 详情页解析：返回 { meta, episodes:[{cid, title}] }
function fkParseDetail(html, fallbackTitle, fallbackCover) {
  var name = "";
  var dm = html.match(/<meta name="description" content="《([^》]+)》/);
  if (dm) name = dm[1];
  if (!name) {
    var tm = html.match(/module-info-tag-link"><span>([^<]+)<\/span>/);
    if (tm) name = fkText(tm[1]);
  }
  if (!name) {
    var tt = html.match(/<title>([^<]+)<\/title>/);
    if (tt) name = fkText(tt[1]).split(/\s/)[0];
  }
  var cover = "";
  var cm =
    html.match(/data-original="(https?:[^"]+)"/) ||
    html.match(/(https?:\/\/[^"]+\/upload\/vod\/[^"]+\.(?:jpg|webp|png))/);
  if (cm) cover = fkAbs(cm[1]);
  var intro = "";
  var im = html.match(/module-info-introduction-content[^>]*>([\s\S]{0,3000}?)<\/div>/);
  if (im) intro = fkText(im[1]);
  if (!intro) {
    var dm2 = html.match(/<meta name="description" content="([^"]+)"/);
    if (dm2) intro = fkText(dm2[1]);
  }
  var kinds = [];
  var kre = /module-info-tag-link"><a[^>]*>([^<]+)<\/a>/g;
  var km;
  while ((km = kre.exec(html)) !== null) {
    var t = fkText(km[1]);
    if (t && kinds.indexOf(t) < 0) kinds.push(t);
  }
  var note = "";
  var nm = html.match(/module-item-note">([^<]*)</);
  if (nm) note = fkText(nm[1]);

  // 线路名：sid -> 名称
  var names = {};
  var tre = /<div class="module-tab-item tab-item"[^>]*>/g;
  var t2;
  while ((t2 = tre.exec(html)) !== null) {
    var dv = t2[0].match(/data-dropdown-value="([^"]*)"/);
    var sv = t2[0].match(/data-fk-line-sid="(\d+)"/);
    if (dv && sv) names[sv[1]] = fkText(dv[1]);
  }
  // 选集面板：按 data-fk-line-sid 分块
  var episodes = [];
  var seen = {};
  var pre = /<div class="module-list sort-list[^"]*"[^>]*data-fk-line-sid="(\d+)"[^>]*>/g;
  var panels = [];
  var pm;
  while ((pm = pre.exec(html)) !== null) {
    panels.push({ sid: pm[1], start: pm.index, end: pre.lastIndex });
  }
  for (var i = 0; i < panels.length; i++) {
    var chunkEnd = i + 1 < panels.length ? panels[i + 1].start : html.length;
    var chunk = html.slice(panels[i].end, chunkEnd);
    var lineName = names[panels[i].sid] || "线路 " + panels[i].sid;
    var ere = /<a class="module-play-list-link" href="(\/vodplay\/(\d+)-(\d+)-(\d+)\.html)"[^>]*>(?:<span>)?([^<]*)/g;
    var em;
    while ((em = ere.exec(chunk)) !== null) {
      var cid = em[2] + "-" + em[3] + "-" + em[4];
      if (seen[cid]) continue;
      seen[cid] = 1;
      var ep = fkText(em[5]) || "第" + em[4] + "集";
      episodes.push({
        id: cid,
        type: "url",
        title: lineName + " · " + ep,
        link: "play:" + cid,
      });
    }
  }
  return {
    title: name || fallbackTitle || "",
    cover: cover || fallbackCover || "",
    intro: intro,
    kinds: kinds,
    note: note,
    episodes: episodes,
  };
}

async function fkLoadVodDetail(vodId) {
  var html = await fkGet("/voddetail/" + encodeURIComponent(vodId) + ".html");
  var d = fkParseDetail(html, "", "");
  if (!d.episodes.length) throw new Error("没有解析到选集（站点结构可能变了）");
  var desc = d.intro || "";
  var kindText = d.kinds.join(" · ");
  if (kindText) desc = kindText + (d.note ? " · " + d.note : "") + (desc ? "\n" + desc : "");
  return {
    id: "vod:" + vodId,
    type: "url",
    title: d.title || "影片 " + vodId,
    posterPath: d.cover,
    backdropPath: d.cover,
    description: desc,
    link: "vod:" + vodId,
    episodeItems: d.episodes,
  };
}

async function fkLoadPlay(cid) {
  var html = await fkGet("/vodplay/" + cid + ".html");
  var url = "";
  var encrypt = 0;
  var um = html.match(/player_aaaa=\{[\s\S]{0,4000}?"url":"([^"]*)"/);
  if (um) {
    url = um[1];
    var em = html.match(/player_aaaa=\{[\s\S]{0,200}?"encrypt":(\d+)/);
    if (em) encrypt = Number(em[1]);
  }
  if (!url) {
    var jm = html.match(/https?:\/\/[^"'\s]+\.m3u8[^"'\s]*/);
    if (jm) url = jm[0];
  }
  var video = fkDecodeUrl(url, encrypt);
  if (!video) throw new Error("本集没有返回播放地址");
  return {
    id: "play:" + cid,
    type: "url",
    title: "播放 " + cid,
    link: "play:" + cid,
    videoUrl: video,
    playerType: "system",
  };
}

// link 路由："vod:<id>" 出详情+选集；"play:<id>-<sid>-<nid>" 解析播放地址
async function loadDetail(link) {
  try {
    var key = String(link || "");
    if (key.indexOf("vod:") === 0) {
      return await fkLoadVodDetail(key.slice(4));
    }
    if (key.indexOf("play:") === 0) {
      return await fkLoadPlay(key.slice(5));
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
    var cid = "";
    if (link.indexOf("play:") === 0) cid = link.slice(5);
    else if (/^\d+-\d+-\d+$/.test(link)) cid = link;
    if (!cid) throw new Error("缺少播放参数（link=" + link + "）");
    var item = await fkLoadPlay(cid);
    return [
      {
        name: "飞快TV",
        url: item.videoUrl,
        customHeaders: fkHeaders(),
        playerType: "system",
      },
    ];
  } catch (error) {
    console.error("[loadResource] 失败:", error.message || error);
    throw error;
  }
}
