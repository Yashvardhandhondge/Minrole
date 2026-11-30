/* =========================================================
   Governance - dashboard.js  (governance/dashboard.html)
   GET /api/analyses/dashboard?trend=6|12 : latest analysis, open findings, roles pending review,
   risk bands, top 5 identities and the average score trend of the latest company.
   ========================================================= */
(function () {
  "use strict";
  var s = SS.session.current;
  if (!s) return;

  SS.$("#welcome").textContent = "Welcome back, " + s.name;
  // the trend shows analyses (not months): one point per analysis of the company
  SS.$("#trend-range").innerHTML = '<option value="6">Last 6 Analyses</option><option value="12">Last 12 Analyses</option>';

  function load(trend) {
    return SS.api.get("/api/analyses/dashboard" + SS.api.qs({ trend: trend })).then(render).catch(SS.api.toastError);
  }

  function render(d) {
    var a = d.latest;
    if (!a) {
      SS.$("#status-title").textContent = "No analysis yet";
      SS.$("#status-sub").textContent = "Add a company and run the Analysis Wizard with its 3 JSON files to see the first results.";
      ["#k-total", "#k-avg", "#k-risk", "#k-pending-roles"].forEach(function (k) { SS.$(k).textContent = "0"; });
      SS.$("#k-period").textContent = "-";
      SS.$("#trend-chart").innerHTML = '<p class="muted small">No analysis yet.</p>';
      SS.ui.donut(SS.$("#risk-donut"), [{ label: "No identities", value: 0 }], "Identities");
      SS.ui.table({ el: "#top-table", rows: [], paging: false, empty: "No analysis yet.", columns: [{ label: "Identity", key: "x" }] });
      return;
    }
    SS.$("#status-title").textContent = "Latest analysis complete - " + a.company;
    SS.$("#status-sub").textContent = a.identities + " identities analysed from " + a.days + " days of Activity Log (" + a.period + ") · " + a.code + " · " + a.runAt;
    SS.$("#k-total").textContent = a.identities;
    SS.$("#k-avg").textContent = Number(a.avgScore).toFixed(2);
    SS.$("#k-risk").textContent = d.openFindings;
    SS.$("#k-pending-roles").textContent = d.pendingRoles;
    SS.$("#k-period").textContent = a.period + " (" + a.days + " days)";
    SS.$("#lnk-identities").setAttribute("href", "identities.html?analysis=" + a.analysisId);

    /* trend chart: average score per analysis of this company (oldest -> newest) */
    SS.ui.lineChart(SS.$("#trend-chart"), d.trend.map(function (t) { return t.periodTo.slice(0, 5); }), d.trend.map(function (t) { return Number(t.avgScore); }), { max: 100 });

    /* risk donut */
    SS.ui.donut(SS.$("#risk-donut"), [
      { label: "High (70-100)", value: d.high }, { label: "Medium (40-69)", value: d.medium }, { label: "Low (0-39)", value: d.low }
    ], "Identities");

    /* top table */
    function detail(r) { return "identity-detail.html?id=" + r.identityId + "&analysis=" + a.analysisId; }
    SS.ui.table({
      el: "#top-table", rows: d.top5, paging: false, empty: "No identities in this analysis.",
      onRowClick: function (r) { SS.go("governance/" + detail(r)); },
      columns: [
        { label: "Identity", render: function (r) { return SS.GOV.identityCell(r); } },
        { label: "Type", key: "type" },
        { label: "Current Role", key: "role" },
        { label: "Scope", key: "scope" },
        { label: "Score", render: function (r) { return SS.ui.scorebar(r.score); } },
        { label: "Action", render: function (r) { return '<a class="btn btn-outline btn-sm" href="' + detail(r) + '">View</a>'; } }
      ]
    });
  }

  SS.$("#trend-range").addEventListener("change", function () { load(this.value); });
  load(6);
})();
