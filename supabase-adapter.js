/**
 * Supabase 云数据库适配层
 * 把页面里的 /api/* 请求翻译成 Supabase 的 REST 调用，
 * 原有交互逻辑（自动重试、草稿、防重复提交、看板统计）全部保留。
 * 配置见 config.js
 */
(function () {
  "use strict";
  var CFG = (window.SUPA_CONFIG && window.SUPA_CONFIG.url && window.SUPA_CONFIG.anonKey)
    ? window.SUPA_CONFIG : null;
  var SB_URL = CFG ? String(CFG.url).replace(/\/+$/, "") : "";
  var SB_KEY = CFG ? CFG.anonKey : "";
  var NAME_KEY = "actor_my_name_v1";
  var GATE_OK_KEY = "actor_gate_ok_v1";
  var _fetch = window.fetch.bind(window);
  var lastRecords = [];

  function headers(extra) {
    var h = {
      "apikey": SB_KEY,
      "Authorization": "Bearer " + SB_KEY,
      "Content-Type": "application/json"
    };
    if (extra) { for (var k in extra) { h[k] = extra[k]; } }
    return h;
  }
  function jres(obj, status) {
    return Promise.resolve(new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { "Content-Type": "application/json" }
    }));
  }
  function myName() {
    try { return String(localStorage.getItem(NAME_KEY) || "").slice(0, 20); } catch (e) { return ""; }
  }
  function sb(path, opt) {
    opt = opt || {};
    opt.headers = headers(opt.headers);
    return _fetch(SB_URL + path, opt);
  }

  /* ---------- /api/records : GET 拉取全部记录 ---------- */
  function fetchRecords() {
    return sb("/rest/v1/records?select=id,data,created_at&order=created_at.asc&limit=5000")
      .then(function (r) {
        if (!r.ok) throw new Error("读取数据失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        var out = (rows || []).filter(function (r) {
          return !(r.data && r.data._deleted); /* 已撤回的素材前台不显示，数据仍保留在云端 */
        }).map(function (r) {
          var d = r.data || {};
          d._id = r.id;
          return d;
        });
        lastRecords = out;
        return jres({ records: out });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- /api/records : POST 新增记录 ---------- */
  function createRecord(body) {
    var p = {};
    try { p = JSON.parse(body || "{}"); } catch (e) { return jres({ error: "请求格式错误" }, 400); }
    if (!p.actor || !p.scene || !p.project) {
      return jres({ error: "请完整填写演员、场景和拍摄项目" }, 400);
    }
    var row = {
      client_key: String(p.clientKey || ""),
      data: {
        "演员名称": String(p.actor || "").trim(),
        "性别": String(p.gender || "").trim(),
        "场景": String(p.scene || "").trim(),
        "拍摄项目": String(p.project || "").trim(),
        "链接": (p.links || []).join("\n"),
        "备注": String(p.note || "").trim(),
        "图片": (p.images || []).map(function (u) {
          return typeof u === "string" ? { imageUrl: u, title: "" } : u;
        }),
        "提交时间": new Date().toISOString(),
        "录入人": myName()
      }
    };
    var proceed = Promise.resolve();
    if (row.client_key) {
      // 幂等：同一 clientKey 已存在则不再插入（防止重试/刷新导致重复）
      proceed = sb("/rest/v1/records?select=id&client_key=eq." + encodeURIComponent(row.client_key))
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (rows) { if (rows && rows.length) throw { dup: true }; });
    }
    return proceed
      .then(function () {
        return sb("/rest/v1/records", {
          method: "POST",
          headers: { "Prefer": "return=minimal" },
          body: JSON.stringify(row)
        });
      })
      .then(function (r) {
        if (!r.ok && r.status !== 201) throw new Error("写入失败 HTTP " + r.status);
        return jres({ ok: true });
      })
      .catch(function (e) {
        if (e && e.dup) return jres({ ok: true });
        return jres({ error: String(e && e.message || e) }, 500);
      });
  }

  /* ---------- /api/records/:rid : DELETE 撤回记录（软删除，数据保留） ---------- */
  function deleteRecord(rid) {
    var who = myName();
    return sb("/rest/v1/records?select=data&id=eq." + encodeURIComponent(rid))
      .then(function (r) {
        if (!r.ok) throw new Error("读取记录失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        var d = (rows && rows[0] && rows[0].data) || {};
        var before = JSON.stringify(d);
        var actor = d["演员名称"] || "";
        var proj = d["拍摄项目"] || "";
        d._deleted = true;
        d._deletedBy = who || "未署名";
        d._deletedAt = new Date().toISOString();
        return sb("/rest/v1/records?id=eq." + encodeURIComponent(rid), {
          method: "PATCH",
          headers: { "Prefer": "return=minimal" },
          body: JSON.stringify({ data: d })
        }).then(function (r2) {
          if (!r2.ok && r2.status !== 204) throw new Error("撤回失败 HTTP " + r2.status);
          logRow("", who || "未署名", "", "撤回素材", actor, proj + " · 前台撤回（数据保留）");
          return jres({ ok: true });
        });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- /api/upload : POST 图片上传到 Supabase Storage ---------- */
  function uploadFile(body) {
    var file = null;
    try { file = body && body.get && body.get("file"); } catch (e) {}
    if (!file) return jres({ error: "没有收到图片文件" }, 400);
    var ext = (file.name && file.name.indexOf(".") >= 0)
      ? file.name.split(".").pop().toLowerCase() : "png";
    if (!/^[a-z0-9]{1,5}$/.test(ext)) ext = (String(file.type).split("/")[1] || "png").toLowerCase();
    var path = "uploads/" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + "." + ext;
    return _fetch(SB_URL + "/storage/v1/object/" + path, {
      method: "POST",
      headers: headers({
        "Content-Type": file.type || "application/octet-stream",
        "x-upsert": "true"
      }),
      body: file
    }).then(function (r) {
      if (!r.ok) throw new Error("图片上传失败 HTTP " + r.status);
      return jres({ url: SB_URL + "/storage/v1/object/public/" + path });
    }).catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- /api/settings : GET 看板与场景配置 ---------- */
  function getSettings() {
    return sb("/rest/v1/settings?select=data&id=eq.1")
      .then(function (r) {
        if (!r.ok) throw new Error("读取配置失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        var s = rows && rows.length ? rows[0].data : null;
        return jres({ settings: s });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- 会话、花名与访问密码 ---------- */
  function gateOk() {
    try { return localStorage.getItem(GATE_OK_KEY) === "1"; } catch (e) { return false; }
  }
  function ls(k, v) {
    try { if (v === undefined) return localStorage.getItem(k) || ""; localStorage.setItem(k, v); } catch (e) {}
    return "";
  }
  /* 登录/操作日志写入 Supabase logs 表（失败不影响主流程） */
  function logRow(kind, name, result, action, target, detail) {
    if (!CFG) return;
    try {
      sb("/rest/v1/logs", {
        method: "POST",
        headers: { "Prefer": "return=minimal" },
        body: JSON.stringify({
          kind: kind || "", name: name || "", result: result || "",
          action: action || "", target: target || "", detail: detail || "",
          ua: navigator.userAgent || ""
        })
      }).catch(function () {});
    } catch (e) {}
  }
  function getSession() {
    if (!gateOk()) return jres({ authed: false });
    var n = myName();
    return jres(n ? { authed: true, name: n } : { authed: true });
  }
  function postLogin(body) {
    var p = {};
    try { p = JSON.parse(body || "{}"); } catch (e) {}
    var name = String(p.name || "").trim().slice(0, 20);
    var pwd = String(p.password || "").trim();
    if (!name) return jres({ error: "请先填写你的花名" }, 400);
    if (!pwd) return jres({ error: "请先输入访问密码" }, 400);
    var expect = String((window.SUPA_CONFIG && window.SUPA_CONFIG.accessPassword) || "");
    if (pwd !== expect) {
      logRow("前台", name, "失败·密码错误");
      return jres({ error: "密码不对" }, 401);
    }
    ls(GATE_OK_KEY, "1");
    ls(NAME_KEY, name);
    logRow("前台", name, "成功");
    return jres({ ok: true, name: name });
  }
  function postProfile(body) {
    var p = {};
    try { p = JSON.parse(body || "{}"); } catch (e) {}
    var n = String(p.name || "").trim();
    if (!n) return jres({ error: "请填写花名" }, 400);
    n = n.slice(0, 20);
    ls(NAME_KEY, n);
    return jres({ ok: true, name: n });
  }

  /* ---------- 导出 CSV（浏览器本地生成） ---------- */
  function csvText() {
    var cols = ["演员名称", "性别", "场景", "拍摄项目", "图片数", "图片地址", "链接", "备注", "提交时间", "录入人"];
    function esc(v) {
      v = v == null ? "" : String(v);
      return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
    }
    var lines = [cols.join(",")];
    lastRecords.forEach(function (r) {
      var imgs = (r["图片"] || []).map(function (im) { return im && im.imageUrl; }).filter(Boolean);
      lines.push([
        r["演员名称"], r["性别"], r["场景"], r["拍摄项目"],
        imgs.length, imgs.join("|"), r["链接"] || "", r["备注"] || "",
        r["提交时间"] || "", r["录入人"] || ""
      ].map(esc).join(","));
    });
    return "\ufeff" + lines.join("\r\n");
  }
  function exportCsv() {
    var blob = new Blob([csvText()], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    var d = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    a.download = "演员素材_" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "_" + pad(d.getHours()) + pad(d.getMinutes()) + ".csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    return jres({ ok: true });
  }
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    while (t && t !== document) {
      if (t.tagName === "A" && String(t.getAttribute("href") || "").indexOf("export.csv") >= 0) {
        ev.preventDefault();
        exportCsv();
        return;
      }
      t = t.parentNode;
    }
  }, true);

  /* ---------- 拦截 /api/* 与 /healthz ---------- */
  window.fetch = function (input, init) {
    init = init || {};
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = String(init.method || (input && input.method) || "GET").toUpperCase();
    if (!CFG) return _fetch(input, init);
    if (url === "/api/records") {
      if (method === "GET") return fetchRecords();
      if (method === "POST") return createRecord(init.body);
    }
    var m = /^\/api\/records\/([^\/]+)$/.exec(url);
    if (m && method === "DELETE") return deleteRecord(decodeURIComponent(m[1]));
    if (url === "/api/upload" && method === "POST") return uploadFile(init.body);
    if (url === "/api/settings" && method === "GET") return getSettings();
    if (url === "/api/session" && method === "GET") return getSession();
    if (url === "/api/login" && method === "POST") return postLogin(init.body);
    if (url === "/api/profile" && method === "POST") return postProfile(init.body);
    if (url.indexOf("/api/export.csv") >= 0) return exportCsv();
    if (url === "/healthz") return jres({ ok: true });
    return _fetch(input, init);
  };
})();
