/* =========================================================
   Governance - company-dashboard.js  (governance/company-dashboard.html, Company Reviewer)
   GET /api/company-portal/dashboard : MY company (read from my account on the server, never from the page),
   the newest report sent to us, its risk bands and the top 5 identities to fix.
   ========================================================= */
(function () {
  "use strict";
  var s = SS.session.current;
  if (!s) return;

  SS.$("#welcome").textContent = "Welcome, " + s.name;

  SS.api.get("/api/company-portal/dashboard").then(function (d) {
    var c = d.company, r = d.latestReport;
    SS.$("#sub").textContent = "The Cloud Governance access review SecureShift made for " + c.name + ". You only see " + c.name + ".";
    SS.$("#company-kv").innerHTML = "<dt>Company</dt><dd>" + SS.esc(c.name) + "</dd><dt>Azure tenant</dt><dd class='mono small'>" + SS.esc(c.tenantId || "-") +
      "</dd><dt>Subscriptions</dt><dd>" + c.subscriptions + "</dd>" + (r ? "<dt>Analysis period</dt><dd>" + SS.esc(r.period) + "</dd>" : "");
    SS.$("#k-waiting").textContent = d.waiting;

    if (!r) {
      SS.$("#status-title").textContent = "No report has been sent to " + c.name + " yet";
      SS.$("#status-sub").textContent = "You will get a notification (the bell at the top) as soon as SecureShift sends you a report.";
      ["#k-total", "#k-avg", "#k-risk"].forEach(function (k) { SS.$(k).textContent = "0"; });
      SS.ui.donut(SS.$("#risk-donut"), [{ label: "No identities", value: 0 }], "Identities");
      SS.ui.table({ el: "#top-table", rows: [], paging: false, empty: "No report yet.", columns: [{ label: "Identity", key: "x" }] });
      return;
    }
    SS.$("#status-title").innerHTML = "Latest report " + SS.esc(r.code) + " &middot; " + SS.GOV.statusBadge(r.status) +
      (r.status === "Sent" ? ' <span class="small muted">waiting for your decision</span>' : "");
    SS.$("#status-sub").textContent = "Sent " + (r.sentAt || "-") + " by " + (r.sentBy || "-") + " · analysis " + r.analysisCode + " (" + r.period + ")" +
      (r.decidedAt ? " · " + r.status + " by " + r.decidedBy + " on " + r.decidedAt : "");
    var open = SS.$("#btn-open-latest");
    open.classList.remove("hidden");
    open.setAttribute("href", "company-report.html?id=" + r.reportId);
    open.textContent = r.status === "Sent" ? "Review and decide" : "Open report";
    SS.$("#k-total").textContent = r.identities;
    SS.$("#k-avg").textContent = Number(r.avgScore).toFixed(2);
    SS.$("#k-risk").textContent = r.highRisk;
    SS.$("#top-sub").textContent = r.code;

    SS.ui.donut(SS.$("#risk-donut"), [
      { label: "High (70-100)", value: d.high }, { label: "Medium (40-69)", value: d.medium }, { label: "Low (0-39)", value: d.low }
    ], "Identities");
    SS.ui.table({
      el: "#top-table", rows: d.top5, paging: false, empty: "No identity scores in this report.",
      columns: [
        { label: "Identity", render: function (x) { return SS.GOV.identityCell(x); } },
        { label: "Type", key: "type" },
        { label: "Current Role", key: "role" },
        { label: "Scope", key: "scope" },
        { label: "Score", render: function (x) { return SS.ui.scorebar(x.score); } }
      ]
    });
  }).catch(SS.api.toastError);
})();
