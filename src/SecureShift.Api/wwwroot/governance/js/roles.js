/* =========================================================
   Governance - roles.js  (governance/roles.html[?id=<roleId>][&analysis=<analysisId>])
   GET /api/generated-roles : the least-privilege custom roles of one analysis (default: the newest).
   POST /api/generated-roles/{id}/review {reviewed}, POST /api/generated-roles/{id}/baseline-read {include}.
   The role JSON is built by the server (roles.js roleJson() rules: used, non-rare actions; /read only with baseline read).
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var roles = [];
  var analysis = null;
  var rareThreshold = 3;
  var current = null;

  function load(keepId) {
    var a = SS.param("analysis");
    return SS.api.get("/api/generated-roles" + SS.api.qs({ analysisId: a })).then(function (r) {
      analysis = r.analysis;
      roles = r.items;
      rareThreshold = r.rareThreshold;
      var wanted = keepId || Number(SS.param("id"));
      current = roles.filter(function (x) { return x.generatedRoleId === wanted; })[0] || roles[0] || null;
      SS.$("h1").nextElementSibling.textContent = "Minimal roles built only from actions that were actually used · " + analysis.code + " · " + analysis.company;
      render();
    }).catch(SS.api.toastError);
  }

  function renderList() {
    SS.$("#role-count").textContent = roles.filter(function (r) { return r.reviewed; }).length + " of " + roles.length + " reviewed";
    SS.$("#role-list").innerHTML = roles.map(function (r) {
      return '<button class="list-item ' + (current && r.generatedRoleId === current.generatedRoleId ? "active" : "") + '" data-role="' + r.generatedRoleId + '"><span><b class="mono small">' +
             SS.esc(r.roleName) + "</b><small>" + SS.esc(r.identityName) + " · " + SS.esc(r.originalRole) + "</small></span>" +
             (r.reviewed ? '<span class="badge badge-solid">Reviewed</span>' : '<span class="badge badge-soft">Pending</span>') + "</button>";
    }).join("") || '<p class="muted small">No roles were generated in this analysis.</p>';
    SS.$$("[data-role]").forEach(function (b) {
      b.addEventListener("click", function () {
        current = roles.filter(function (r) { return r.generatedRoleId === Number(b.getAttribute("data-role")); })[0];
        render();
      });
    });
  }

  function render() {
    renderList();
    if (!current) {
      SS.$("#r-title").textContent = "No role selected";
      return;
    }
    SS.$("#r-title").innerHTML = '<span class="mono" style="font-size:15px">' + SS.esc(current.roleName) + "</span>";
    SS.$("#r-status").innerHTML = current.reviewed ? '<span class="badge badge-solid">Reviewed</span>' : '<span class="badge badge-soft">Pending review</span>';
    SS.$("#r-original").textContent = current.originalRole;
    SS.$("#r-scope").textContent = current.scope + " (Resource Group)";
    SS.$("#r-actions").textContent = current.actions;
    SS.$("#chk-baseline").checked = current.includeBaselineRead;
    SS.$("#r-json").textContent = current.json;
    SS.$("#az-cmd").textContent = current.azCommand;
    SS.$("#btn-reviewed").innerHTML = SS.icon(current.reviewed ? "refresh" : "check") + (current.reviewed ? "Mark as Pending" : "Mark as Reviewed");
    SS.$("#rare-box").innerHTML = current.rare.length
      ? '<b class="row">' + SS.icon("alert") + "Rare / Review Actions (" + current.rare.length + ")</b><ul>" +
        current.rare.map(function (r) { return '<li class="mono small">' + SS.esc(r.action + (r.note ? " - " + r.note : "")) + "</li>"; }).join("") + "</ul>" +
        '<p class="small muted mt">Used fewer than ' + rareThreshold + " times - confirm before keeping them in the role.</p>"
      : '<b class="row">' + SS.icon("checkCircle") + "No rare actions</b><p class='small muted'>Every action in this role was used regularly.</p>";
    history.replaceState(null, "", "roles.html?id=" + current.generatedRoleId + "&analysis=" + analysis.analysisId);
  }

  /* replace one role in the list with the server's answer */
  function updated(row) {
    roles = roles.map(function (r) { return r.generatedRoleId === row.generatedRoleId ? row : r; });
    current = row;
    render();
  }

  SS.$("#chk-baseline").addEventListener("change", function () {
    if (!current) return;
    var include = this.checked;
    SS.api.post("/api/generated-roles/" + current.generatedRoleId + "/baseline-read", { include: include })
      .then(function (row) { updated(row); SS.ui.toast(include ? "Baseline read actions included" : "Baseline read actions excluded"); })
      .catch(function (err) { SS.$("#chk-baseline").checked = !include; SS.api.toastError(err); });
  });
  SS.$("#btn-download").addEventListener("click", function () {
    if (current) SS.ui.download(current.roleName + ".json", current.json);
  });
  SS.$("#btn-copy-az").addEventListener("click", function () { SS.ui.copy(SS.$("#az-cmd").textContent); });
  SS.$("#btn-reviewed").addEventListener("click", function () {
    if (!current) return;
    var reviewed = !current.reviewed;
    SS.api.busy(SS.$("#btn-reviewed"), SS.api.post("/api/generated-roles/" + current.generatedRoleId + "/review", { reviewed: reviewed }))
      .then(function (row) {
        updated(row);
        SS.ui.toast(reviewed ? row.roleName + " marked as reviewed" : row.roleName + " moved back to pending");
      }).catch(SS.api.toastError);
  });

  load();
})();
