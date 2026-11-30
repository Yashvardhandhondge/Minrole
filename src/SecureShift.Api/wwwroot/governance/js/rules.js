/* =========================================================
   Governance - rules.js  (governance/rules.html)
   GET/PUT /api/rule-settings (weights must add up to 100, window, rare threshold, baseline read;
   saved as a NEW row, the old one stays as history), POST /api/rule-settings/reset.
   High-risk patterns are saved at once: POST / PUT / DELETE /api/high-risk-patterns.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var rules = null;
  var patterns = [];

  function fill(r) {
    rules = r;
    SS.$("#w-unused").value = r.weightUnused;
    SS.$("#w-highRisk").value = r.weightHighRisk;
    SS.$("#w-scope").value = r.weightScope;
    SS.$("#s-window").value = r.defaultPeriodDays + " days";
    SS.$("#s-rare").value = r.rareThreshold;
    SS.$("#s-baseline").checked = r.includeBaselineRead;
    total();
  }

  function total() {
    var t = ["#w-unused", "#w-highRisk", "#w-scope"].reduce(function (a, s) { return a + (Number(SS.$(s).value) || 0); }, 0);
    SS.$("#w-total").textContent = t + "%";
    SS.$("#w-total-badge").innerHTML = t === 100 ? '<span class="badge badge-solid">Valid</span>' : '<span class="badge badge-strong">Must be 100%</span>';
    return t;
  }
  ["#w-unused", "#w-highRisk", "#w-scope"].forEach(function (s) { SS.$(s).addEventListener("input", total); });

  function loadPatterns() {
    return SS.api.get("/api/high-risk-patterns").then(renderPatterns).catch(SS.api.toastError);
  }

  function renderPatterns(list) {
    patterns = list;
    SS.$("#patterns").innerHTML = patterns.map(function (p) {
      return '<div class="pattern-row"><label class="check"><input type="checkbox" data-toggle="' + p.patternId + '" ' + (p.enabled ? "checked" : "") +
             '> <span class="mono small">' + SS.esc(p.pattern) + '</span></label><button class="btn btn-ghost btn-sm" data-del="' + p.patternId + '" aria-label="Delete pattern">' + SS.icon("trash") + "</button></div>";
    }).join("") || '<p class="muted small">No patterns. Add one.</p>';
    SS.$$("[data-toggle]").forEach(function (c) {
      c.addEventListener("change", function () {
        var on = c.checked;
        SS.api.put("/api/high-risk-patterns/" + c.getAttribute("data-toggle"), { enabled: on })
          .then(function (l) { renderPatterns(l); SS.ui.toast(on ? "Pattern enabled" : "Pattern disabled"); })
          .catch(function (err) { c.checked = !on; SS.api.toastError(err); });
      });
    });
    SS.$$("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = patterns.filter(function (x) { return x.patternId === Number(b.getAttribute("data-del")); })[0];
        SS.ui.confirm({ title: "Delete pattern?", message: "Remove <b class='mono'>" + SS.esc(p.pattern) + "</b>?", okLabel: "Delete",
          onOk: function () {
            SS.api.del("/api/high-risk-patterns/" + p.patternId).then(function (l) { renderPatterns(l); SS.ui.toast("Pattern removed"); }).catch(SS.api.toastError);
          } });
      });
    });
  }

  SS.$("#btn-add-pattern").addEventListener("click", function () {
    function rule() {
      return [{ id: "new-pattern", label: "Pattern", rule: function (v) {
        if (!v) return "Pattern is required";
        if (v.length > 200) return "Max 200 characters";
        if (!/^[A-Za-z0-9.\/*-]+$/.test(v)) return "Only letters, numbers, . / * - are allowed";
        if (patterns.some(function (p) { return p.pattern.toLowerCase() === v.toLowerCase(); })) return "This pattern already exists";
        return "";
      } }];
    }
    SS.ui.modal({
      live: rule,
      title: "Add High-Risk Pattern",
      body: '<div class="field"><label>Pattern <span class="req">*</span></label><input class="input mono" id="new-pattern" placeholder="e.g. Microsoft.Sql/*/delete"></div>' +
            '<p class="small muted mt">Use * as a wildcard. Example: <span class="code-inline">Microsoft.Compute/*/delete</span></p>',
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Add Pattern", id: "btn-confirm-pattern", onClick: function (close, root) {
        if (!SS.ui.validate(root, rule())) return false;
        SS.api.post("/api/high-risk-patterns", { pattern: SS.$("#new-pattern", root).value.trim() }).then(function (l) {
          close(); renderPatterns(l); SS.ui.toast("Pattern added");
        }).catch(function (err) { SS.api.fieldErrors(root, err, { Pattern: "new-pattern" }); });
        return false;
      } }]
    });
  });

  function collect() {
    return {
      weightUnused: Number(SS.$("#w-unused").value), weightHighRisk: Number(SS.$("#w-highRisk").value), weightScope: Number(SS.$("#w-scope").value),
      defaultPeriodDays: parseInt(SS.$("#s-window").value, 10), rareThreshold: Number(SS.$("#s-rare").value), includeBaselineRead: SS.$("#s-baseline").checked
    };
  }

  SS.$("#btn-save").addEventListener("click", function () {
    if (total() !== 100) { SS.ui.toast("Weights must add up to 100% before saving", "alert"); return; }
    var rare = Number(SS.$("#s-rare").value);
    if (!(rare >= 1 && rare <= 50)) { SS.ui.toast("Rare action threshold must be 1 to 50", "alert"); return; }
    SS.api.busy(SS.$("#btn-save"), SS.api.put("/api/rule-settings", collect())).then(function (r) {
      fill(r);
      SS.ui.toast("rules.json saved");
    }).catch(SS.api.toastError);
  });

  SS.$("#btn-reset").addEventListener("click", function () {
    SS.ui.confirm({ title: "Reset to default?", message: "All weights, patterns and settings will go back to the default values.", okLabel: "Reset",
      onOk: function () {
        SS.api.post("/api/rule-settings/reset").then(function (r) { fill(r); loadPatterns(); SS.ui.toast("Rules reset to default"); }).catch(SS.api.toastError);
      } });
  });

  SS.$("#btn-view-json").addEventListener("click", function () {
    SS.api.get("/api/rule-settings").then(function (r) {
      SS.ui.modal({ title: "rules.json (current values)", wide: true, body: '<pre class="code">' + SS.esc(r.json) + "</pre>" +
        (r.updatedBy ? '<p class="small muted mt">Last saved ' + SS.esc(r.updatedAt) + " by " + SS.esc(r.updatedBy) + "</p>" : ""),
        buttons: [{ label: "Close", cls: "btn-outline" }, { label: "Download", onClick: function () { SS.ui.download("rules.json", r.json); } }] });
    }).catch(SS.api.toastError);
  });

  SS.api.get("/api/rule-settings").then(fill).catch(SS.api.toastError);
  loadPatterns();
})();
