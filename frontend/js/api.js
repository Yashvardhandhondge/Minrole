/* =========================================================
   SecureShift - api.js   THE data layer of the web pages.
   Loaded right after core.js on every page. Nothing is stored in the browser any more
   except the login token: every page reads and writes through the SecureShift Web API.
   The frontend and the backend are separate apps: every call goes to SS_CONFIG.API_BASE + "/api/..."
   (js/config.js, e.g. http://localhost:5080/api/companies). The API allows this origin with CORS.

     browser page -> SS.api.get/post/... (fetch API_BASE + path, "Authorization: Bearer <JWT>")
                  -> ASP.NET Core controller -> SecureShift.Application service -> EF Core -> PostgreSQL

   - SS.session : who is logged in (token + user) in sessionStorage (closed tab = logged out)
   - SS.api     : get / post / put / del / upload, errors as SS.api.ApiError (ProblemDetails from the server)
   - SS.EM      : Modernization (EMDT) data from the API in the prototype's shapes, so the pages and
                  emdt-calc.js work unchanged on the REAL database data (SS.EM.ready([...]) first)
   ========================================================= */

window.SS = window.SS || {};

(function (SS) {
  "use strict";

  /* ---------- where the API is: js/config.js (loaded first on every page) ---------- */
  var API_BASE = String((window.SS_CONFIG && window.SS_CONFIG.API_BASE) || "http://localhost:5080").replace(/\/+$/, "");
  SS.API_BASE = API_BASE;
  /* "/api/companies" -> "http://localhost:5080/api/companies" (a full URL is left as it is) */
  SS.apiUrl = function (path) { return /^https?:\/\//i.test(path) ? path : API_BASE + path; };

  /* ---------- product names (were in js/data/users.js) ---------- */
  SS.PRODUCTS = {
    governance: { name: "Cloud Governance", short: "Cloud Governance", tag: "Least-Privilege Access Suite",
               title: "Single Source of Truth Access Governance", subtitle: "Azure RBAC Least-Privilege Portal 2026" },
    emdt: { name: "Application Modernization - EMDT", short: "EMDT", tag: "Enterprise Modernization Digital Twin",
            title: "Enterprise Modernization Digital Twin", subtitle: "Plan, simulate and approve modernization 2026" }
  };

  /* ---------- sessionStorage (memory fallback if the browser blocks it) ---------- */
  var memory = {};
  var TOKEN_KEY = "secureshift.token", USER_KEY = "secureshift.session", FLASH_KEY = "secureshift.flash";
  function sget(k) { try { var v = window.sessionStorage.getItem(k); return v !== null ? v : (memory[k] || null); } catch (e) { return memory[k] || null; } }
  function sset(k, v) { memory[k] = v; try { window.sessionStorage.setItem(k, v); } catch (e) { /* memory only */ } }
  function sdel(k) { delete memory[k]; try { window.sessionStorage.removeItem(k); } catch (e) { /* ignore */ } }

  /* The user object the pages use (same fields as the prototype session). me = MeResponse from the API. */
  function toSession(me) {
    return {
      id: me.code, userId: me.userId, name: me.fullName, email: me.email, phone: me.phone, department: me.department,
      role: me.role, roleLabel: me.roleName, product: me.product, home: me.home,
      mustChangePassword: me.mustChangePassword, createdOn: me.createdOn, lastLogin: me.lastLogin,
      loginAt: (SS.session && SS.session.get() && SS.session.get().loginAt) || new Date().toISOString()
    };
  }

  SS.session = {
    get: function () { try { return JSON.parse(sget(USER_KEY) || "null"); } catch (e) { return null; } },
    token: function () { return sget(TOKEN_KEY); },
    /* after POST /api/auth/login */
    start: function (login) { sset(TOKEN_KEY, login.token); sdel(USER_KEY); sset(USER_KEY, JSON.stringify(toSession(login.user))); },
    /* after GET /api/auth/me or a profile / password change */
    update: function (me) { sset(USER_KEY, JSON.stringify(toSession(me))); return SS.session.get(); },
    end: function () { sdel(TOKEN_KEY); sdel(USER_KEY); }
  };

  /* A message for the next page (e.g. "Your account is no longer active ..." on the login page) */
  SS.flash = {
    set: function (msg) { sset(FLASH_KEY, msg); },
    take: function () { var m = sget(FLASH_KEY); sdel(FLASH_KEY); return m; }
  };

  /* ---------- errors ---------- */
  function ApiError(status, message, problem) {
    this.name = "ApiError";
    this.status = status;
    this.message = message || "Something went wrong.";
    this.errors = (problem && problem.errors) || (message ? String(message).split("\n") : []);
    this.steps = (problem && problem.steps) || null;
    this.problem = problem || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  function isLoginPage() { return /login\.html$|logout\.html$|index\.html$|\/$/.test(window.location.pathname); }

  function handleAuthFailure(status, problem) {
    var detail = (problem && problem.detail) || "";
    if (status === 401 && !isLoginPage()) {
      SS.session.end();
      SS.flash.set(detail && detail !== "Please log in to continue." ? detail : "Your session has ended. Please log in again.");
      window.location.href = SS.root() + "login.html?expired=1";
      return true;
    }
    if (status === 403 && /temporary password/i.test(detail) && !/profile\.html/.test(window.location.pathname)) {
      window.location.href = SS.root() + "profile.html?tab=password&forced=1";
      return true;
    }
    return false;
  }

  /* ---------- requests ---------- */
  // a request cut off because the user opens another page is not an error worth showing
  var leaving = false;
  window.addEventListener("beforeunload", function () { leaving = true; });
  window.addEventListener("pagehide", function () { leaving = true; });

  function request(method, path, body, form) {
    var headers = { "Accept": "application/json" };
    var token = SS.session.token();
    if (token) headers.Authorization = "Bearer " + token;
    var opts = { method: method, headers: headers, cache: "no-store" };
    if (form) opts.body = form;   // multipart: the browser sets the Content-Type with the boundary
    else if (body !== undefined) { headers["Content-Type"] = "application/json"; opts.body = JSON.stringify(body); }

    return fetch(SS.apiUrl(path), opts).then(function (res) {
      if (res.status === 204) return null;
      var type = res.headers.get("Content-Type") || "";
      var read = type.indexOf("json") > -1 ? res.json() : res.text();
      return read.then(function (data) {
        if (res.ok) return data;
        var problem = typeof data === "object" ? data : { detail: String(data || res.statusText) };
        if (handleAuthFailure(res.status, problem)) return new Promise(function () { /* page is changing */ });
        throw new ApiError(res.status, problem.detail || problem.title || ("Error " + res.status), problem);
      });
    }).then(null, function (err) {
      // the user opened another page while this request was running: not an error worth showing
      if (leaving) return new Promise(function () { /* page is changing */ });
      if (err instanceof ApiError) throw err;
      throw new ApiError(0, "Cannot reach the SecureShift API at " + API_BASE + ". Is the backend running (run\\start-backend.bat)?" +
        "The address is set in js/config.js.");
    });
  }

  SS.api = {
    ApiError: ApiError,
    get: function (path) { return request("GET", path); },
    post: function (path, body) { return request("POST", path, body === undefined ? {} : body); },
    put: function (path, body) { return request("PUT", path, body); },
    del: function (path) { return request("DELETE", path); },
    /* multipart/form-data (the Analysis Wizard files): fields = { name: value or File/Blob } */
    upload: function (path, fields) {
      var fd = new FormData();
      Object.keys(fields).forEach(function (k) {
        var v = fields[k];
        if (v && v.blob) fd.append(k, v.blob, v.name); else if (v !== undefined && v !== null) fd.append(k, v);
      });
      return request("POST", path, undefined, fd);
    },
    /* query string from an object, empty values left out: SS.api.qs({a: 1, b: ""}) -> "?a=1" */
    qs: function (o) {
      var p = Object.keys(o || {}).filter(function (k) { return o[k] !== undefined && o[k] !== null && o[k] !== ""; })
        .map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); });
      return p.length ? "?" + p.join("&") : "";
    },
    /* show a server error as a toast */
    toastError: function (err) {
      if (SS.ui && SS.ui.toast) SS.ui.toast((err && err.message) || String(err), "alert");
      if (window.console) console.warn("SecureShift API:", err);
    },
    /* show a server error inside a form / modal (red box at the top), the form stays open */
    formError: function (root, err) {
      var host = (root && (SS.$(".modal-body", root) || root)) || document.body;
      var box = SS.$(".form-alert", host);
      if (!box) { box = document.createElement("div"); box.className = "form-alert alert-box"; host.insertBefore(box, host.firstChild); }
      var lines = (err && err.errors && err.errors.length ? err.errors : [(err && err.message) || String(err)]);
      box.innerHTML = SS.icon("alert") + "<span>" + lines.map(SS.esc).join("<br>") + "</span>";
      box.scrollIntoView({ block: "nearest" });
      if (window.console) console.warn("SecureShift API:", err);
    },
    /* server field errors ("Name: Only letters ...") under the matching inputs, like the prototype's red text.
       map = { "Name": "uf-name", "Email": "uf-email" }; lines without a matching field go to the red box. */
    fieldErrors: function (root, err, map) {
      var rest = [];
      SS.$$(".form-alert", root).forEach(function (b) { b.remove(); });
      (err && err.errors && err.errors.length ? err.errors : [(err && err.message) || String(err)]).forEach(function (line) {
        var i = line.indexOf(": "), label = i > 0 ? line.slice(0, i) : "", id = map && map[label];
        var el = id && SS.$("#" + id, root);
        if (!el) { rest.push(line); return; }
        var holder = el.closest(".field") || el.parentNode;
        SS.$$(".error-text", holder).forEach(function (x) { x.remove(); });
        el.classList.add("invalid");
        var e = document.createElement("div");
        e.className = "error-text"; e.textContent = line.slice(i + 2);
        holder.appendChild(e);
      });
      if (rest.length) SS.api.formError(root, { errors: rest });
    },
    /* run a promise while a button shows "Saving..." (prevents double clicks) */
    busy: function (btn, promise, text) {
      if (!btn) return promise;
      var old = btn.innerHTML; btn.disabled = true; btn.textContent = text || "Please wait...";
      function done() { btn.disabled = false; btn.innerHTML = old; }
      return promise.then(function (v) { done(); return v; }, function (e) { done(); throw e; });
    }
  };

  /* =========================================================
     SS.EM : Modernization data from the API, in the prototype's object shapes
     (enterprises, apps, nodes, links, assessments, simulations, plans).
     Every page calls SS.EM.ready([...keys]) first; after a change it calls SS.EM.reload([...]) -
     every screen shows FRESH database data (nothing is kept between page loads).
     ========================================================= */
  var EM_PATHS = {
    enterprises: "/api/enterprises", apps: "/api/applications", nodes: "/api/components", links: "/api/dependencies",
    assessments: "/api/assessments", simulations: "/api/simulations", plans: "/api/plans"
  };
  function factorArray(list) { return (list || []).map(function (f) { return [f.name, f.value, f.points]; }); }
  var EM_MAP = {
    enterprises: function (e) { return e; },     // id, name, industry, city, contact, email, phone, registered, classifiedOn, classification, emsi
    apps: function (a) { return a; },            // id, ent, name, tech, framework, support, age, criticality, sensitive ... (prototype names)
    nodes: function (n) { return n; },           // id (N-05), ent, type, name, app
    links: function (l) { return l; },           // id (DEP-001), ent, source, target, criticality, desc
    assessments: function (a) {                  // newest first, factors as [name, value, points] like emdt-calc.js
      var o = Object.assign({}, a); o.tdFactors = factorArray(a.tdFactors); o.grFactors = factorArray(a.grFactors); return o;
    },
    simulations: function (s) { return s; },
    plans: function (p) { return p; }
  };
  var cache = {};

  SS.EM = {
    /* load these keys from the API (in parallel); resolves with the cache */
    ready: function (keys) {
      return Promise.all((keys || []).map(function (k) {
        if (!EM_PATHS[k]) return Promise.reject(new Error("SS.EM: unknown data " + k));
        return SS.api.get(EM_PATHS[k]).then(function (rows) { cache[k] = rows.map(EM_MAP[k]); });
      })).then(function () { return cache; });
    },
    reload: function (keys) { return SS.EM.ready(keys); },
    /* the loaded rows (synchronous, after ready) */
    load: function (key) { return cache[key] || []; },
    /* numeric database ids for the API calls: SS.EM.dbId("apps", "APP-003") -> 3 */
    dbId: function (key, code) {
      var idKey = { enterprises: "enterpriseId", apps: "applicationId", nodes: "componentId", links: "dependencyId",
                    assessments: "assessmentId", simulations: "simulationId", plans: "planId" }[key];
      var row = SS.EM.load(key).filter(function (r) { return r.id === code; })[0];
      return row ? row[idKey] : null;
    },
    /* Current enterprise (Admin and Architect work inside one enterprise): ?ent= or the last one chosen */
    entId: function () {
      var list = SS.EM.load("enterprises");
      var id = SS.param("ent") || SS.store.get("em.currentEnt", null);
      if (!list.some(function (e) { return e.id === id; })) id = list[0] ? list[0].id : null;
      if (id) SS.store.set("em.currentEnt", id);
      return id;
    },
    ent: function (id) {
      id = id || SS.EM.entId();
      return SS.EM.load("enterprises").filter(function (e) { return e.id === id; })[0] || null;
    },
    /* Renders an "Enterprise" dropdown. opts: { onChange(id), label } */
    entPicker: function (el, opts) {
      opts = opts || {};
      var list = SS.EM.load("enterprises");
      var cur = SS.EM.entId();
      el.innerHTML = '<div class="ent-picker"><span class="small muted">' + (opts.label || "Enterprise") + '</span><select class="select" id="ent-select" aria-label="Select enterprise">' +
        list.map(function (e) { return '<option value="' + e.id + '"' + (e.id === cur ? " selected" : "") + ">" + SS.esc(e.name) + " (" + e.id + ")</option>"; }).join("") + "</select></div>";
      SS.$("#ent-select", el).addEventListener("change", function () {
        SS.store.set("em.currentEnt", this.value);
        if (opts.onChange) opts.onChange(this.value);
        else window.location.href = window.location.pathname.split("/").pop() + "?ent=" + this.value;
      });
    }
  };
})(window.SS);
