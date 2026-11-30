/* =========================================================
   Governance - companies.js  (governance/companies.html)
   The customer companies (each one = an Azure tenant), their latest analysis and their
   company logins (Company Reviewers, migration V002).
   GET/POST /api/companies, GET/POST /api/companies/{id}/logins,
   POST /api/companies/logins/{userId}/reset-password, POST /api/companies/logins/{userId}/status
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var companies = [];
  var selected = null;

  var table = SS.ui.table({
    el: "#c-table", rows: [], pageSize: 10, unit: "companies",
    rowClass: function (r) { return r.companyId === selected ? "selected" : ""; },
    onRowClick: function (r) { selected = r.companyId; table.refresh(); },
    columns: [
      { label: "Company", render: function (r) { return "<b>" + SS.esc(r.name) + '</b><div class="small muted mono">' + SS.esc(r.tenantId || "") + "</div>"; } },
      { label: "Identities", right: true, key: "identities" },
      { label: "Avg Score", render: function (r) { return r.lastAnalysisId ? SS.ui.scorebar(Math.round(r.avgScore)) : '<span class="muted">-</span>'; } },
      { label: "High-Risk Unused", right: true, key: "highRisk" },
      { label: "Last Analysis", key: "lastAnalysis" },
      { label: "Risk Level", render: function (r) { return SS.ui.badge(r.riskLevel); } },
      { label: "Logins", right: true, render: function (r) { return r.logins ? String(r.logins) : '<span class="muted">0</span>'; } },
      { label: "Action", render: function (r) { return '<button class="btn btn-outline btn-sm" data-open="' + r.companyId + '">Open</button>'; } }
    ],
    afterRender: function (el) {
      SS.$$("[data-open]", el).forEach(function (b) {
        b.addEventListener("click", function () { openCompany(Number(b.getAttribute("data-open"))); });
      });
    }
  });

  function load() {
    return SS.api.get("/api/companies").then(function (list) {
      // newest company first (like the prototype, which put a new company on top), then the seeded order
      companies = list.slice().sort(function (a, b) { return b.createdAtUtc.localeCompare(a.createdAtUtc) || a.companyId - b.companyId; });
      if (selected === null && list.length) selected = list[0].companyId;
      SS.$("#c-sub").textContent = list.length + " companies analysed in this workspace";
      apply();
    }).catch(SS.api.toastError);
  }

  function apply() {
    var q = SS.$("#f-search").value.trim().toLowerCase(), g = SS.$("#f-risk").value;
    table.update(companies.filter(function (c) { return (!q || c.name.toLowerCase().indexOf(q) > -1) && (!g || c.riskLevel === g); }), true);
  }
  SS.$("#f-search").addEventListener("input", apply);
  SS.$("#f-risk").addEventListener("change", apply);

  /* ----- one company: numbers, actions, company logins ----- */
  function openCompany(id) {
    selected = id; table.refresh();
    var c = companies.filter(function (x) { return x.companyId === id; })[0];
    var m = SS.ui.modal({
      title: c.name, wide: true,
      body: '<div class="grid g-3">' +
        '<div class="card stat"><div><div class="stat-label">Identities</div><div class="stat-value">' + c.identities + "</div></div></div>" +
        '<div class="card stat"><div><div class="stat-label">Average Score</div><div class="stat-value">' + (c.lastAnalysisId ? Number(c.avgScore).toFixed(2) : "-") + "</div></div></div>" +
        '<div class="card stat"><div><div class="stat-label">High-Risk Unused</div><div class="stat-value">' + c.highRisk + "</div></div></div></div>" +
        '<dl class="kv mt-lg"><dt>Last analysis</dt><dd>' + SS.esc(c.lastAnalysisCode ? c.lastAnalysisCode + " on " + c.lastAnalysis : "Not analysed") +
        "</dd><dt>Risk level</dt><dd>" + SS.ui.badge(c.riskLevel) + "</dd><dt>Azure Tenant ID</dt><dd class='mono'>" + SS.esc(c.tenantId || "-") +
        "</dd><dt>Subscriptions</dt><dd>" + c.subscriptions + "</dd></dl>" +
        '<div class="row-between mt-lg"><h3>Company logins</h3><button class="btn btn-outline btn-sm" id="btn-create-login">' + SS.icon("plus") + "Create company login</button></div>" +
        '<p class="small muted">A Company Reviewer is a person of ' + SS.esc(c.name) + " who logs in, reads the reports we send and accepts or rejects them. They only ever see " + SS.esc(c.name) + ".</p>" +
        '<div id="login-table" class="mt"></div>',
      buttons: [
        { label: "Close", cls: "btn-outline" },
        { label: "Run New Analysis", id: "btn-company-analysis", onClick: function () { SS.go("governance/analysis.html?company=" + c.companyId); } },
        { label: "View Identities", id: "btn-company-identities", onClick: function () {
          if (!c.lastAnalysisId) { SS.ui.toast(c.name + " has no analysis yet. Run the Analysis Wizard first.", "alert"); return false; }
          SS.go("governance/identities.html?company=" + c.companyId);
        } }
      ]
    });
    SS.$("#btn-create-login", m.el).addEventListener("click", function () { createLogin(c, function () { renderLogins(c, m.el); }); });
    renderLogins(c, m.el);
  }

  function renderLogins(c, root) {
    SS.api.get("/api/companies/" + c.companyId + "/logins").then(function (logins) {
      SS.ui.table({
        el: SS.$("#login-table", root), rows: logins, paging: false, empty: "No company login yet. Create one before you send a report to " + SS.esc(c.name) + ".",
        columns: [
          { label: "Name", render: function (r) { return '<b style="white-space:nowrap">' + SS.esc(r.fullName) + '</b><div class="small muted">' + r.code + "</div>"; } },
          { label: "Email (login)", key: "email" },
          { label: "Status", render: function (r) { return SS.ui.badge(r.status); } },
          { label: "Last Login", render: function (r) { return SS.esc(r.lastLogin || (r.mustChangePassword ? "never (temporary password)" : "never")); } },
          { label: "", render: function (r) {
            return '<span class="row" style="gap:4px"><button class="btn btn-ghost btn-sm" data-reset="' + r.userId + '">Reset password</button>' +
              '<button class="btn btn-ghost btn-sm" data-toggle="' + r.userId + '" data-active="' + (r.status === "Active") + '">' + (r.status === "Active" ? "Deactivate" : "Activate") + "</button></span>"; } }
        ],
        afterRender: function (el) {
          SS.$$("[data-reset]", el).forEach(function (b) {
            b.addEventListener("click", function () {
              var u = logins.filter(function (x) { return x.userId === Number(b.getAttribute("data-reset")); })[0];
              SS.ui.confirm({ title: "Reset password?", message: "Give <b>" + SS.esc(u.fullName) + "</b> a new temporary password?", okLabel: "Reset",
                onOk: function () {
                  SS.api.post("/api/companies/logins/" + u.userId + "/reset-password").then(function (r) {
                    renderLogins(c, root);
                    setTimeout(function () { loginDetails(r, "Password Reset"); }, 0);
                  }).catch(SS.api.toastError);
                } });
            });
          });
          SS.$$("[data-toggle]", el).forEach(function (b) {
            b.addEventListener("click", function () {
              var active = b.getAttribute("data-active") === "true";
              SS.api.post("/api/companies/logins/" + b.getAttribute("data-toggle") + "/status", { active: !active }).then(function () {
                SS.ui.toast(active ? "Company login deactivated" : "Company login activated");
                renderLogins(c, root); load();
              }).catch(SS.api.toastError);
            });
          });
        }
      });
    }).catch(SS.api.toastError);
  }

  /* ----- Create company login: same rules as Add User; the temporary password is shown ONCE (no email) ----- */
  function createLogin(c, done) {
    function rules() {
      return [
        { id: "cl-name", label: "Name", rule: function (v) { return SS.V.name(v) ? "" : "Only letters and single spaces, 3-50 characters"; } },
        { id: "cl-email", label: "Email", rule: function (v) { return SS.V.email(v) ? "" : "Enter a valid email (name@domain.com)"; } },
        { id: "cl-phone", label: "Phone", rule: function (v) { return SS.V.phone(v) ? "" : "Exactly 10 digits, starting with 6, 7, 8 or 9"; } }
      ];
    }
    SS.ui.modal({
      live: rules,
      title: "Create company login - " + c.name,
      body: '<p class="small muted">The person gets the <b>Company Reviewer</b> role for ' + SS.esc(c.name) + ' only. After saving you will see the login details; share them yourself.</p>' +
        '<div class="form-grid mt">' +
        '<div class="field full"><label>Full Name <span class="req">*</span></label><input class="input" id="cl-name" placeholder="e.g. Meera Joshi"></div>' +
        '<div class="field"><label>Email <span class="req">*</span></label><input class="input" id="cl-email" placeholder="name@company.com"></div>' +
        '<div class="field"><label>Phone Number <span class="req">*</span></label><input class="input" id="cl-phone" placeholder="10 digits"></div></div>',
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Create Login", id: "cl-submit", onClick: function (close, root) {
        if (!SS.ui.validate(root, rules())) return false;
        SS.api.busy(SS.$("#cl-submit", root), SS.api.post("/api/companies/" + c.companyId + "/logins", {
          fullName: SS.$("#cl-name", root).value.trim(), email: SS.$("#cl-email", root).value.trim(), phone: SS.$("#cl-phone", root).value.trim()
        })).then(function (r) {
          close();
          load();
          if (done) done();
          setTimeout(function () { loginDetails(r, "Company Login Created"); }, 0);
        }).catch(function (err) { SS.api.fieldErrors(root, err, { Name: "cl-name", Email: "cl-email", Phone: "cl-phone" }); });
        return false;
      } }]
    });
  }

  /* the login details, shown once (users.js style): the Cloud Admin gives them to the company person directly */
  function loginDetails(r, title) {
    var u = r.user;
    var text = "SecureShift login (" + r.companyName + ")\nEmail: " + u.email + "\nTemporary password: " + r.temporaryPassword +
               "\nLogin page: " + window.location.origin + "/login.html\nYou must change the password at the first login.";
    SS.ui.modal({
      title: title,
      body: '<div id="login-details"><div class="center"><div class="modal-icon">' + SS.icon("lock", "ic-lg") + "</div>" +
            "<p>Share these login details with <b>" + SS.esc(u.fullName) + "</b> yourself (in person, phone or chat). No email is sent.</p></div>" +
            '<dl class="kv mt"><dt>Name</dt><dd>' + SS.esc(u.fullName) + "</dd><dt>Role</dt><dd>Company Reviewer (" + SS.esc(r.companyName) + ")" +
            "</dd><dt>Email (login)</dt><dd>" + SS.esc(u.email) + '</dd><dt>Temporary password</dt><dd><b class="mono" id="temp-pw">' + SS.esc(r.temporaryPassword) + "</b></dd></dl>" +
            '<p class="small muted mt">The password is shown only once. It must be changed at the first login.</p></div>',
      buttons: [
        { label: "Copy Details", cls: "btn-outline", id: "copy-details", onClick: function () { SS.ui.copy(text); SS.ui.toast("Login details copied", "check"); return false; } },
        { label: "Done", id: "details-ok" }
      ]
    });
  }

  /* ----- Add Company Data ----- */
  SS.$("#btn-add").addEventListener("click", function () {
    function rules() {
      return [
        { id: "n-name", label: "Company name", rule: function (v) {
          if (v.length < 3) return "Enter at least 3 characters";
          if (v.length > 100) return "Max 100 characters";
          return companies.some(function (c) { return c.name.toLowerCase() === v.toLowerCase(); }) ? "This company already exists" : ""; } },
        { id: "n-tenant", label: "Tenant ID", rule: function (v) { return v.length < 8 ? "Enter a valid tenant ID" : v.length > 36 ? "Max 36 characters (a GUID)" : ""; } },
        { id: "n-subs", label: "Subscriptions", rule: function (v) { return SS.V.int(v, 1, 500) ? "" : "At least 1 (max 500)"; } }
      ];
    }
    SS.ui.modal({
      live: rules,
      title: "Add Company Data",
      body: '<div class="form-grid">' +
        '<div class="field full"><label>Company Name <span class="req">*</span></label><input class="input" id="n-name" placeholder="e.g. Blue Yonder Retail"></div>' +
        '<div class="field"><label>Azure Tenant ID <span class="req">*</span></label><input class="input mono" id="n-tenant" placeholder="xxxxxxxx-xxxx-..."></div>' +
        '<div class="field"><label>Subscriptions <span class="req">*</span></label><input class="input" type="number" id="n-subs" value="1" min="1"></div>' +
        "</div><p class='small muted mt'>After adding, create a company login for the company's reviewer and run the Analysis Wizard with the company's 3 files.</p>",
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Add Company", id: "btn-confirm-company", onClick: function (close, root) {
        if (!SS.ui.validate(root, rules())) return false;
        SS.api.busy(SS.$("#btn-confirm-company", root), SS.api.post("/api/companies", {
          name: SS.$("#n-name", root).value.trim(), tenantId: SS.$("#n-tenant", root).value.trim(), subscriptions: SS.$("#n-subs", root).value.trim()
        })).then(function (c) {
          close();
          selected = c.companyId;
          load();
          SS.ui.toast(c.name + " added. Run the Analysis Wizard next.");
        }).catch(function (err) { SS.api.fieldErrors(root, err, { "Company name": "n-name", "Tenant ID": "n-tenant", Subscriptions: "n-subs" }); });
        return false;
      } }]
    });
  });

  load().then(function () {
    var open = SS.param("open");
    if (open) openCompany(Number(open));
  });
})();
