/* =========================================================
   Governance - company-reports.js  (governance/company-reports.html, Company Reviewer)
   GET /api/company-portal/reports : the reports SecureShift SENT to my company (never the Drafts, never another company).
   ========================================================= */
(function () {
  "use strict";
  var s = SS.session.current;
  if (!s) return;

  if (s.companyName) SS.$("#company-name").textContent = s.companyName;
  var reports = [];

  var table = SS.ui.table({
    el: "#rep-table", rows: [], pageSize: 10, unit: "reports", empty: "No report has been sent to your company yet.",
    onRowClick: function (r) { SS.go("governance/company-report.html?id=" + r.reportId); },
    columns: [
      { label: "Report ID", render: function (r) { return "<b>" + r.code + "</b>"; } },
      { label: "Sent", render: function (r) { return SS.esc(r.sentAt || "-"); } },
      { label: "Analysis Period", key: "period" },
      { label: "Identities", right: true, key: "identities" },
      { label: "Avg Score", right: true, render: function (r) { return Number(r.avgScore).toFixed(2); } },
      { label: "High-Risk", right: true, key: "highRisk" },
      { label: "Status", render: function (r) { return SS.GOV.statusBadge(r.status); } },
      { label: "Action", render: function (r) {
        return '<a class="btn ' + (r.status === "Sent" ? "" : "btn-outline ") + 'btn-sm" href="company-report.html?id=' + r.reportId + '">' + (r.status === "Sent" ? "Review" : "Open") + "</a>"; } }
    ]
  });

  function apply() {
    var st = SS.$("#f-status").value;
    table.update(reports.filter(function (r) { return !st || r.status === st; }));
  }
  SS.$("#f-status").addEventListener("change", apply);

  SS.api.get("/api/company-portal/reports").then(function (list) {
    reports = list;
    if (list[0]) SS.$("#company-name").textContent = list[0].company;
    apply();
  }).catch(SS.api.toastError);
})();
