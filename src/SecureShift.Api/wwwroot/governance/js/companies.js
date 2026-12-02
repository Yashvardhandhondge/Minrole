/* =========================================================
   Governance - companies.js  (governance/companies.html)
   The customer companies (each one = an Azure tenant) with their latest analysis; "Open" shows the
   company's numbers and its analysis / report history.
   GET/POST /api/companies, GET /api/analyses + GET /api/reports (history of one company)
   ?open=<companyId> opens that company at once.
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

  /* ----- one company: numbers, actions, analysis / report history ----- */
  function openCompany(id) {
    var c = companies.filter(function (x) { return x.companyId === id; })[0];
    if (!c) { SS.ui.toast("Company not found.", "alert"); return; }
    selected = id; table.refresh();
    var m = SS.ui.modal({
      title: c.name, wide: true,
      body: '<div class="grid g-3">' +
        '<div class="card stat"><div><div class="stat-label">Identities</div><div class="stat-value">' + c.identities + "</div></div></div>" +
        '<div class="card stat"><div><div class="stat-label">Average Score</div><div class="stat-value">' + (c.lastAnalysisId ? Number(c.avgScore).toFixed(2) : "-") + "</div></div></div>" +
        '<div class="card stat"><div><div class="stat-label">High-Risk Unused</div><div class="stat-value">' + c.highRisk + "</div></div></div></div>" +
        '<dl class="kv mt-lg"><dt>Last analysis</dt><dd>' + SS.esc(c.lastAnalysisCode ? c.lastAnalysisCode + " on " + c.lastAnalysis : "Not analysed") +
        "</dd><dt>Risk level</dt><dd>" + SS.ui.badge(c.riskLevel) + "</dd><dt>Azure Tenant ID</dt><dd class='mono'>" + SS.esc(c.tenantId || "-") +
        "</dd><dt>Subscriptions</dt><dd>" + c.subscriptions + "</dd></dl>" +
        '<h3 class="mt-lg">Analysis history</h3>' +
        '<div id="history-table" class="mt"><p class="small muted">Loading...</p></div>',
      buttons: [
        { label: "Close", cls: "btn-outline" },
        { label: "Run New Analysis", id: "btn-company-analysis", onClick: function () { SS.go("governance/analysis.html?company=" + c.companyId); } },
        { label: "View Identities", id: "btn-company-identities", onClick: function () {
          if (!c.lastAnalysisId) { SS.ui.toast(c.name + " has no analysis yet. Run the Analysis Wizard first.", "alert"); return false; }
          SS.go("governance/identities.html?company=" + c.companyId);
        } }
      ]
    });
    renderHistory(c, m.el);
  }

  /* the company's analyses (newest first) and the reports generated from each one */
  function renderHistory(c, root) {
    Promise.all([SS.api.get("/api/analyses"), SS.api.get("/api/reports")]).then(function (res) {
      var analyses = res[0].filter(function (a) { return a.companyId === c.companyId; });
      var reports = res[1].filter(function (r) { return r.companyId === c.companyId; });
      SS.ui.table({
        el: SS.$("#history-table", root), rows: analyses, paging: false,
        empty: "No analysis yet. Run the Analysis Wizard with the company's 3 files.",
        columns: [
          { label: "Analysis", render: function (a) { return "<b>" + SS.esc(a.code) + '</b><div class="small muted">' + SS.esc(a.runAt) + "</div>"; } },
          { label: "Period", render: function (a) { return SS.esc(a.period) + '<div class="small muted">' + a.days + " days</div>"; } },
          { label: "Identities", right: true, key: "identities" },
          { label: "Avg Score", right: true, render: function (a) { return Number(a.avgScore).toFixed(2); } },
          { label: "High-Risk Unused", right: true, key: "highRisk" },
          { label: "Reports", render: function (a) {
            var mine = reports.filter(function (r) { return r.analysisId === a.analysisId; });
            return mine.length ? mine.map(function (r) { return '<span style="white-space:nowrap">' + SS.esc(r.code) + ' <span class="small muted">(' + SS.esc(r.date) + ")</span></span>"; }).join("<br>")
                               : '<span class="muted">-</span>'; } }
        ]
      });
    }).catch(SS.api.toastError);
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
        "</div><p class='small muted mt'>After adding, run the Analysis Wizard to upload this company's files.</p>",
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
