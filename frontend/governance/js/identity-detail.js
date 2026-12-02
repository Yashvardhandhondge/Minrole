/* =========================================================
   Governance - identity-detail.js  (governance/identity-detail.html?id=<identityId>&analysis=<analysisId>)
   GET /api/identities/{id}?analysisId= : the 3 signals of the score, permissions used (from the Activity Log)
   and the unused high-risk permissions. The evidence is the stored summary per action (first / last seen,
   number of events, resource group): SecureShift does not keep the raw Activity Log events (decision 14).
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var id = SS.param("id"), analysisId = SS.param("analysis");
  if (!id) { SS.go("governance/identities.html"); return; }
  var showAll = false;
  var selected = 0;

  SS.api.get("/api/identities/" + encodeURIComponent(id) + SS.api.qs({ analysisId: analysisId })).then(render).catch(function (err) {
    SS.api.toastError(err);
    SS.$("#summary").innerHTML = "<dt>Identity</dt><dd>" + SS.esc(err.message) + "</dd>";
  });

  function render(d) {
    SS.$("#crumb-name").textContent = d.displayName;
    SS.$("#crumb-identities").setAttribute("href", "identities.html?analysis=" + d.analysis.analysisId);
    document.title = d.displayName + " - Governance - SecureShift";

    SS.$("#summary").innerHTML =
      "<dt>Display Name</dt><dd>" + SS.esc(d.displayName) + "</dd><dt>User Name</dt><dd class='mono'>" + SS.esc(d.userName) + "</dd><dt>Type</dt><dd>" + SS.esc(d.type) + "</dd>" +
      "<dt>Current Role</dt><dd>" + SS.esc(d.role) + "</dd><dt>Scope</dt><dd>" + SS.esc(d.scope) + "</dd>" +
      "<dt>Analysis</dt><dd>" + SS.esc(d.analysis.code + " · " + d.analysis.company) + "</dd>" +
      "<dt>Analysis Period</dt><dd>" + SS.esc(d.analysis.period) + "</dd><dt>Suggested Scope</dt><dd>" + SS.esc(d.suggestedScope ? d.suggestedScope + " (Resource Group)" : "-") + "</dd>";

    SS.$("#big-score").textContent = d.score;
    SS.$("#risk-badge").innerHTML = SS.ui.badge(d.risk);
    SS.$("#signals").innerHTML = d.signals.map(function (s) {
      return "<tr><td>" + SS.esc(s.signal) + "</td><td><b>" + SS.esc(s.value) + "</b></td><td>" + SS.esc(s.weight) + "</td></tr>";
    }).join("");

    SS.$("#k-granted").textContent = SS.fmt(d.granted);
    SS.$("#k-used").textContent = SS.fmt(d.used);
    SS.$("#k-unused").textContent = SS.fmt(d.unused);

    /* used permissions table (first 5, then "+ N more") */
    var used = d.permissionsUsed;
    var usedTable = SS.ui.table({
      el: "#used-table", paging: false, rows: used.slice(0, 5), empty: "No permission was used in this period.",
      rowClass: function (r) { return used.indexOf(r) === selected ? "selected" : ""; },
      onRowClick: function (r) { selected = used.indexOf(r); usedTable.refresh(); renderEvidence(); },
      columns: [
        { label: "Action", render: function (r) { return '<span class="mono small">' + SS.esc(r.action) + "</span>"; } },
        { label: "First Seen", key: "firstSeen" }, { label: "Last Seen", key: "lastSeen" },
        { label: "Events", right: true, key: "events" }, { label: "Resource Group", render: function (r) { return SS.esc(r.resourceGroup || "-"); } }
      ]
    });
    SS.$("#used-title").textContent = "Permissions Used (" + d.used + " of " + SS.fmt(d.granted) + ")";

    function updateMore() {
      var hidden = used.length - 5;
      var btn = SS.$("#btn-more");
      if (hidden <= 0) { btn.classList.add("hidden"); return; }
      btn.textContent = showAll ? "Show less" : "+ " + hidden + " more";
    }
    SS.$("#btn-more").addEventListener("click", function () {
      showAll = !showAll;
      usedTable.update(showAll ? used : used.slice(0, 5));
      updateMore();
    });
    updateMore();

    function renderEvidence() {
      var p = used[selected];
      if (!p) {
        SS.$("#evidence-title").textContent = "Evidence";
        SS.$("#evidence-table").innerHTML = '<p class="muted small">No Activity Log events of this identity in the analysis period.</p>';
        return;
      }
      SS.$("#evidence-title").innerHTML = 'Evidence for <span class="mono" style="font-size:13px">' + SS.esc(p.action) + "</span>";
      SS.ui.table({ el: "#evidence-table", paging: false, rows: [
        { k: "Caller", v: d.userName }, { k: "First seen", v: p.firstSeen }, { k: "Last seen", v: p.lastSeen },
        { k: "Successful events", v: String(p.events) }, { k: "Resource group", v: p.resourceGroup || "-" },
        { k: "Source", v: "Activity Log file of " + d.analysis.code }
      ], columns: [{ label: "Field", key: "k" }, { label: "Value", render: function (r) { return "<b>" + SS.esc(r.v) + "</b>"; } }] });
    }
    renderEvidence();

    SS.$("#unused-title").textContent = "Unused High-Risk Permissions (" + d.unusedHighRisk.length + ")";
    SS.$("#unused-list").innerHTML = d.unusedHighRisk.length ? d.unusedHighRisk.map(function (u) {
      return '<div class="row-between" style="padding:9px 0;border-bottom:1px solid var(--line-soft)"><span class="row mono small">' +
             SS.icon("alert") + SS.esc(u.action) + '</span><span class="row" style="gap:6px">' + SS.ui.badge(u.severity) + '<span class="badge badge-strong">Never used</span></span></div>';
    }).join("") : '<p class="muted small">None.</p>';

    /* role link: the generated least-privilege role of this identity (if one was generated) */
    var roleBtn = SS.$("#btn-view-role");
    if (d.generatedRoleId) roleBtn.setAttribute("href", "roles.html?id=" + d.generatedRoleId + "&analysis=" + d.analysis.analysisId);
    else roleBtn.addEventListener("click", function (e) {
      e.preventDefault();
      SS.ui.toast("No role was generated for this identity (it used no permission, or it uses all of them).", "info");
    });

    SS.$("#btn-export-evidence").addEventListener("click", function () {
      SS.ui.download(d.userName + "-evidence.json", JSON.stringify({
        identity: { userName: d.userName, displayName: d.displayName, type: d.type, role: d.role, scope: d.scope },
        analysis: d.analysis.code, score: d.score, riskLevel: d.risk, signals: d.signals, granted: d.granted, used: d.used,
        permissionsUsed: d.permissionsUsed, unusedHighRisk: d.unusedHighRisk, exportedAt: new Date().toISOString()
      }, null, 2));
    });
  }
})();
