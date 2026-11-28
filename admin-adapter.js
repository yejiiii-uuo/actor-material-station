/**
 * 管理后台适配层（admin.html 专用）
 * 把原版后台的 /api/admin/* 请求翻译成 Supabase 云数据库调用。
 * 登录密码校验见 config.js（adminPassword）。
 * 依赖：页面加载本文件前先加载 config.js
 */
(function () {
  "use strict";
  var CFG = (window.SUPA_CONFIG && window.SUPA_CONFIG.url && window.SUPA_CONFIG.anonKey)
    ? window.SUPA_CONFIG : null;
  var SB_URL = CFG ? String(CFG.url).replace(/\/+$/, "") : "";
  var SB_KEY = CFG ? CFG.anonKey : "";
  var ADMIN_OK_KEY = "actor_admin_ok_v1";
  var ADMIN_NAME_KEY = "actor_admin_name_v1";
  var _fetch = window.fetch.bind(window);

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
  function sb(path, opt) {
    opt = opt || {};
    opt.headers = headers(opt.headers);
    return _fetch(SB_URL + path, opt);
  }
  function adminName() {
    try { return String(localStorage.getItem(ADMIN_NAME_KEY) || "").slice(0, 20); } catch (e) { return ""; }
  }
  function adminOk() {
    try { return localStorage.getItem(ADMIN_OK_KEY) === "1"; } catch (e) { return false; }
  }
  function setAdminOk(v) {
    try { if (v) localStorage.setItem(ADMIN_OK_KEY, "1"); else localStorage.removeItem(ADMIN_OK_KEY); } catch (e) {}
  }
  function logRow(kind, name, result, action, target, detail) {
    if (!CFG) return Promise.resolve();
    return sb("/rest/v1/logs", {
      method: "POST",
      headers: { "Prefer": "return=minimal" },
      body: JSON.stringify({
        kind: kind || "", name: name || "", result: result || "",
        action: action || "", target: target || "", detail: detail || "",
        ua: navigator.userAgent || ""
      })
    }).catch(function () {});
  }
  function nowCn() {
    return new Date().toISOString();
  }

  /* ---------- 后台登录 / 会话 ---------- */
  function adminLogin(body) {
    var p = {};
    try { p = JSON.parse(body || "{}"); } catch (e) {}
    var name = String(p.name || "").trim().slice(0, 20);
    var pwd = String(p.password || "").trim();
    if (!name) return jres({ error: "请先填写你的花名" }, 400);
    if (!pwd) return jres({ error: "请先输入管理密码" }, 400);
    var expect = String((window.SUPA_CONFIG && window.SUPA_CONFIG.adminPassword) || "");
    if (pwd !== expect) {
      logRow("后台", name, "失败·密码错误");
      return jres({ error: "密码不对" }, 401);
    }
    setAdminOk(true);
    try { localStorage.setItem(ADMIN_NAME_KEY, name); } catch (e) {}
    logRow("后台", name, "成功");
    return jres({ ok: true, name: name });
  }

  /* ---------- 看板配置 ---------- */
  function getSettings() {
    return sb("/rest/v1/settings?select=data&id=eq.1")
      .then(function (r) {
        if (!r.ok) throw new Error("读取配置失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        return jres({ settings: rows && rows.length ? rows[0].data : null });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }
  function saveSettings(body) {
    var s = {};
    try { s = JSON.parse(body || "{}"); } catch (e) { return jres({ error: "请求格式错误" }, 400); }
    return sb("/rest/v1/settings?id=eq.1", {
      method: "PATCH",
      headers: { "Prefer": "return=minimal" },
      body: JSON.stringify({ data: s })
    }).then(function (r) {
      if (!r.ok && r.status !== 204) throw new Error("保存失败 HTTP " + r.status);
      logRow("后台", adminName(), "", "修改配置", "看板设置", "保存看板配置（前台刷新后生效）");
      return jres({ ok: true, settings: s });
    }).catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- 素材记录 ---------- */
  function fetchRecords() {
    return sb("/rest/v1/records?select=id,data,created_at&order=created_at.desc&limit=5000")
      .then(function (r) {
        if (!r.ok) throw new Error("读取数据失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        var out = (rows || []).map(function (r) {
          var d = r.data || {};
          d._id = r.id;
          return d;
        });
        return jres({ records: out });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }
  function updateRecord(rid, body) {
    var p = {};
    try { p = JSON.parse(body || "{}"); } catch (e) { return jres({ error: "请求格式错误" }, 400); }
    return sb("/rest/v1/records?select=data&id=eq." + encodeURIComponent(rid))
      .then(function (r) {
        if (!r.ok) throw new Error("读取记录失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        if (!rows || !rows.length) return jres({ error: "记录不存在" }, 404);
        var d = rows[0].data || {};
        var before = {
          actor: d["演员名称"], scene: d["场景"], project: d["拍摄项目"],
          note: d["备注"], links: d["链接"]
        };
        if (p.actor != null) d["演员名称"] = String(p.actor).trim();
        if (p.scene != null) d["场景"] = String(p.scene).trim();
        if (p.project != null) d["拍摄项目"] = String(p.project).trim();
        if (p.note != null) d["备注"] = String(p.note);
        if (Array.isArray(p.links)) d["链接"] = p.links.filter(Boolean).join("\n");
        return sb("/rest/v1/records?id=eq." + encodeURIComponent(rid), {
          method: "PATCH",
          headers: { "Prefer": "return=minimal" },
          body: JSON.stringify({ data: d })
        }).then(function (r2) {
          if (!r2.ok && r2.status !== 204) throw new Error("保存失败 HTTP " + r2.status);
          var changes = [];
          if (String(before.actor || "") !== String(p.actor || before.actor || "")) {
            changes.push("演员：" + (before.actor || "空") + " → " + d["演员名称"]);
          }
          if (String(before.project || "") !== String(d["拍摄项目"])) changes.push("项目已更新");
          if (String(before.note || "") !== String(d["备注"])) changes.push("备注已更新");
          if (Array.isArray(p.links) && String(before.links || "") !== String(d["链接"])) changes.push("链接已更新");
          logRow("后台", adminName(), "", "修改素材", d["演员名称"], changes.join("；") || "保存（内容未变）");
          return jres({ ok: true });
        });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }
  /* ---------- 撤回（软删除，数据保留）/ 恢复 ---------- */
  function deleteRecord(rid) {
    return sb("/rest/v1/records?select=data&id=eq." + encodeURIComponent(rid))
      .then(function (r) {
        if (!r.ok) throw new Error("读取记录失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        if (!rows || !rows.length) return jres({ error: "记录不存在" }, 404);
        var d = rows[0].data || {};
        var actor = d["演员名称"] || "";
        var proj = d["拍摄项目"] || "";
        d._deleted = true;
        d._deletedBy = adminName() || "管理员";
        d._deletedAt = new Date().toISOString();
        return sb("/rest/v1/records?id=eq." + encodeURIComponent(rid), {
          method: "PATCH",
          headers: { "Prefer": "return=minimal" },
          body: JSON.stringify({ data: d })
        }).then(function (r2) {
          if (!r2.ok && r2.status !== 204) throw new Error("撤回失败 HTTP " + r2.status);
          logRow("后台", adminName(), "", "撤回素材", actor, proj + " · 后台撤回（数据保留）");
          return jres({ ok: true });
        });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }
  function restoreRecord(rid) {
    return sb("/rest/v1/records?select=data&id=eq." + encodeURIComponent(rid))
      .then(function (r) {
        if (!r.ok) throw new Error("读取记录失败 HTTP " + r.status);
        return r.json();
      })
      .then(function (rows) {
        if (!rows || !rows.length) return jres({ error: "记录不存在" }, 404);
        var d = rows[0].data || {};
        var actor = d["演员名称"] || "";
        var proj = d["拍摄项目"] || "";
        delete d._deleted; delete d._deletedBy; delete d._deletedAt;
        return sb("/rest/v1/records?id=eq." + encodeURIComponent(rid), {
          method: "PATCH",
          headers: { "Prefer": "return=minimal" },
          body: JSON.stringify({ data: d })
        }).then(function (r2) {
          if (!r2.ok && r2.status !== 204) throw new Error("恢复失败 HTTP " + r2.status);
          logRow("后台", adminName(), "", "恢复素材", actor, proj + " · 已恢复，前台重新显示");
          return jres({ ok: true });
        });
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }

  /* ---------- 操作日志 / 登录记录（logs 表） ---------- */
  function fetchLogs() {
    return sb("/rest/v1/logs?select=ts,kind,name,result,action,target,detail,ua,ip&order=ts.desc&limit=1000")
      .then(function (r) {
        if (!r.ok) throw new Error("读取日志失败 HTTP " + r.status);
        return r.json();
      })
      .catch(function (e) { return jres({ error: String(e && e.message || e) }, 500); });
  }
  function getAudit() {
    return fetchLogs().then(function (rows) {
      if (!Array.isArray(rows)) return rows; /* 已是错误响应 */
      return jres({
        items: rows.filter(function (r) { return r.action; }).map(function (r) {
          return { ts: r.ts, name: r.name, action: r.action, target: r.target, detail: r.detail };
        })
      });
    });
  }
  function getLogins() {
    return fetchLogs().then(function (rows) {
      if (!Array.isArray(rows)) return rows;
      var items = rows.filter(function (r) { return r.result; }).map(function (r) {
        return { ts: r.ts, name: r.name, kind: r.kind, result: r.result, ip: r.ip || "", ua: r.ua || "" };
      });
      var people = {}, total = 0, fails = 0;
      items.forEach(function (it) {
        if (it.result === "成功") {
          total++;
          var p = people[it.name || "未填"] || (people[it.name || "未填"] = { name: it.name || "未填", count: 0, last: "", kinds: {} });
          p.count++;
          if (!p.last || it.ts > p.last) p.last = it.ts;
          if (it.kind) p.kinds[it.kind] = 1;
        } else if (String(it.result).indexOf("失败") === 0) {
          fails++;
        }
      });
      return jres({
        items: items,
        people: Object.keys(people).map(function (k) {
          return { name: people[k].name, count: people[k].count, last: people[k].last, kinds: Object.keys(people[k].kinds).join(",") };
        }).sort(function (a, b) { return String(b.last).localeCompare(String(a.last)); }),
        total: total, fails: fails, shown: items.length
      });
    });
  }

  /* ---------- 拦截 /api/* 与 /healthz ---------- */
  window.fetch = function (input, init) {
    init = init || {};
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = String(init.method || (input && input.method) || "GET").toUpperCase();
    if (!CFG) return _fetch(input, init);
    if (url === "/api/admin/login" && method === "POST") return adminLogin(init.body);
    if (url === "/api/admin/session" && method === "GET") return jres({ authed: adminOk(), name: adminName() });
    if (url === "/api/admin/logout" && method === "POST") {
      setAdminOk(false);
      return jres({ ok: true });
    }
    if (url === "/api/admin/settings") {
      if (method === "GET") return getSettings();
      if (method === "POST") return saveSettings(init.body);
    }
    if (url === "/api/admin/records" && method === "GET") return fetchRecords();
    var mr = /^\/api\/admin\/records\/([^\/]+)\/restore$/.exec(url);
    if (mr && method === "POST") return restoreRecord(decodeURIComponent(mr[1]));
    var m = /^\/api\/admin\/records\/([^\/]+)$/.exec(url);
    if (m && method === "PATCH") return updateRecord(decodeURIComponent(m[1]), init.body);
    if (m && method === "DELETE") return deleteRecord(decodeURIComponent(m[1]));
    if (url === "/api/admin/audit" && method === "GET") return getAudit();
    if (url === "/api/admin/logins" && method === "GET") return getLogins();
    if (url === "/api/session" && method === "GET") return jres({ authed: false, name: adminName() });
    if (url === "/healthz") return jres({ ok: true });
    return _fetch(input, init);
  };
})();
