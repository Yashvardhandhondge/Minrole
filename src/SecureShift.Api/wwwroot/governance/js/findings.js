/* =========================================================
   Governance - findings.js  (governance/findings.html[?analysis=ID | ?company=ID])
   GET /api/findings : the unused high-risk permissions of one analysis (default: the newest),
   counts per category; the filters and the CSV export work on the loaded rows.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var findings = [];
  var analysis = null;

  function renderCards(byCategory, total) {
    var cards = [
      ["alert", "Total Findings", total, ""], ["trash", "Delete Actions", byCategory["Delete"] || 0, "Delete"],
      ["network", "Network (NSG)", byCategory["Network"] || 0, "Network"], ["key", "Key Vault", byCategory["Key Vault"] || 0, "Key Vault"],
      ["users", "Role Assignment", byCategory["Role Assignment"] || 0, "Role Assignment"]
    ];
    SS.$("#summary-cards").innerHTML = cards.map(function (c) {
      return '<button class="card stat" data-cat="' + c[3] + '" style="cursor:pointer;text-align:left;font:inherit;width:100%"><div class="stat-icon">' + SS.icon(c[0]) +
             '</div><div><div class="stat-label">' + c[1] + '</div><div class="stat-value">' + c[2] + "</div></div></button>";
    }).join("");
    SS.$$("[data-cat]").forEach(function (b) {
      b.addEventListener("click", function () { SS.$("#f-category").value = b.getAttribute("data-cat"); apply(); });
    });
  }

  var table = SS.ui.table({
    el: "#f-table", rows: [], pageSize: 6, unit: "findings",
    columns: [
      { label: "Identity", render: function (r) { return SS.GOV.identityCell({ displayName: r.identityName, userName: r.userName }); } },
      { label: "Unused High-Risk Action", render: function (r) { return '<span class="mono small">' + SS.esc(r.action) + "</span>"; } },
      { label: "Category", key: "category" },
      { label: "Last Used", key: "lastUsed" },
      { label: "Current Role", key: "role" },
      { label: "Severity", render: function (r) { return SS.ui.badge(r.severity); } },
      { label: "Action", render: function (r) {
        return '<a class="btn btn-outline btn-sm" href="identity-detail.html?id=' + r.identityId + "&analysis=" + analysis.analysisId + '">View Identity</a>'; } }
    ]
  });

  function filtered() {
    var c = SS.$("#f-category").value, i = SS.$("#f-identity").value, s = SS.$("#f-severity").value;
    return findings.filter(function (f) {
      return (!c || f.category === c) && (!i || String(f.identityId) === i) && (!s || f.severity === s);
    });
  }
  function apply() { table.update(filtered()); }

  ["#f-category", "#f-identity", "#f-severity"].forEach(function (s) { SS.$(s).addEventListener("change", apply); });
  SS.$("#btn-clear").addEventListener("click", function () {
    SS.$("#f-category").value = ""; SS.$("#f-identity").value = ""; SS.$("#f-severity").value = ""; apply();
  });
  SS.$("#btn-export").addEventListener("click", function () {
    SS.ui.download("high-risk-findings.csv", SS.ui.csv(filtered(), [
      { label: "Identity", key: "userName" }, { label: "Action", key: "action" }, { label: "Category", key: "category" },
      { label: "Last Used", key: "lastUsed" }, { label: "Role", key: "role" }, { label: "Severity", key: "severity" }
    ]), "text/csv");
  });

  var a = SS.param("analysis"), c = SS.param("company");
  SS.api.get("/api/findings" + SS.api.qs(a ? { analysisId: a } : c ? { companyId: c } : {})).then(function (r) {
    analysis = r.analysis;
    findings = r.items;
    var sub = SS.$("h1") && SS.$("h1").nextElementSibling;
    if (sub) sub.textContent = (sub.textContent || "").replace(/\s*·.*$/, "") + " · " + analysis.code + " · " + analysis.company;
    SS.$("#f-identity").innerHTML = '<option value="">All</option>' + r.identities.map(function (p) {
      return '<option value="' + p.identityId + '">' + SS.esc(p.displayName) + "</option>"; }).join("");
    renderCards(r.byCategory, r.total);
    apply();
  }).catch(SS.api.toastError);
})();
