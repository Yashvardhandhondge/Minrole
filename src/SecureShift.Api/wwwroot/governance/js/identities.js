/* =========================================================
   Governance - identities.js  (governance/identities.html[?analysis=ID | ?company=ID])
   GET /api/identities?analysisId= | companyId= : the identities of one analysis (dev."vw_IdentityRisk"),
   highest score first. Search / type / score filters and the CSV export work on the loaded rows.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var all = [];
  var analysis = null;
  var companies = [];

  var table = SS.ui.table({
    el: "#id-table", rows: [], pageSize: 8, unit: "identities",
    onRowClick: function (r) { SS.go("governance/" + detail(r)); },
    columns: [
      { label: "Identity", render: function (r) { return SS.GOV.identityCell(r); } },
      { label: "Type", key: "type" },
      { label: "Current Role", key: "role" },
      { label: "Scope", key: "scope" },
      { label: "Granted", right: true, render: function (r) { return SS.fmt(r.granted); } },
      { label: "Used", right: true, render: function (r) { return SS.fmt(r.used); } },
      { label: "Score", render: function (r) { return SS.ui.scorebar(r.score); } },
      { label: "Risk", render: function (r) { return SS.ui.badge(r.risk); } },
      { label: "Action", render: function (r) { return '<a class="btn btn-outline btn-sm" href="' + detail(r) + '">View</a>'; } }
    ]
  });
  function detail(r) { return "identity-detail.html?id=" + r.identityId + "&analysis=" + analysis.analysisId; }

  function filtered() {
    var q = SS.$("#f-search").value.trim().toLowerCase();
    var type = SS.$("#f-type").value;
    var risk = SS.$("#f-score").value;
    return all.filter(function (r) {
      return (!q || (r.displayName + " " + r.userName + " " + r.role + " " + r.scope).toLowerCase().indexOf(q) > -1) &&
             (!type || r.type === type) && (!risk || r.risk === risk);
    });
  }
  function apply() { table.update(filtered()); }

  /* one analysis: ?analysis=, else the latest analysis of the chosen company */
  function load(query) {
    return SS.api.get("/api/identities" + SS.api.qs(query)).then(function (r) {
      analysis = r.analysis;
      all = r.items;
      SS.$("#f-company").value = String(analysis.companyId);
      SS.$("h1").nextElementSibling.textContent = "Review granted vs used access for every identity · " + analysis.code + " · " + analysis.company + " · " + analysis.period;
      apply();
    }).catch(function (err) {
      all = []; apply();
      SS.api.toastError(err);
    });
  }

  ["#f-search"].forEach(function (s) { SS.$(s).addEventListener("input", apply); });
  ["#f-type", "#f-score"].forEach(function (s) { SS.$(s).addEventListener("change", apply); });
  SS.$("#f-company").addEventListener("change", function () { load({ companyId: this.value }); });
  SS.$("#btn-clear").addEventListener("click", function () {
    SS.$("#f-search").value = ""; SS.$("#f-type").value = ""; SS.$("#f-score").value = "";
    apply();
  });
  SS.$("#btn-export").addEventListener("click", function () {
    SS.ui.download("identities-export.csv", SS.ui.csv(filtered(), [
      { label: "Name", key: "displayName" }, { label: "User Name", key: "userName" }, { label: "Type", key: "type" }, { label: "Role", key: "role" },
      { label: "Scope", key: "scope" }, { label: "Granted", key: "granted" }, { label: "Used", key: "used" }, { label: "Score", key: "score" }, { label: "Risk", key: "risk" }
    ]), "text/csv");
  });

  SS.api.get("/api/companies").then(function (list) {
    companies = list.filter(function (c) { return !!c.lastAnalysisId; });   // only companies with an analysis have identities
    SS.$("#f-company").innerHTML = companies.map(function (c) { return '<option value="' + c.companyId + '">' + SS.esc(c.name) + "</option>"; }).join("");
    var a = SS.param("analysis"), c = SS.param("company");
    return load(a ? { analysisId: a } : c ? { companyId: c } : {});
  }).catch(SS.api.toastError);
})();
