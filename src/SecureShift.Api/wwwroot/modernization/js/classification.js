/* =========================================================
   EMDT - classification.js  (modernization/classification.html?ent=...)
   Enterprise details -> validate -> EMSI score -> category -> pricing.
   Reads : GET /api/enterprises (saved answers + EMSI result, SS.EM)
   Writes: PUT /api/classifications/{enterpriseId} with the typed values; the server checks them with the
           same rules (Total applications 1-10,000 like the database), calculates and stores the EMSI.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  SS.EM.ready(["enterprises"]).then(function () {
  var C = SS.EMC;
  var id = SS.EM.entId();
  var e = SS.EM.ent(id);
  if (!e) { SS.ui.toast("Register an enterprise first", "alert"); return; }

  SS.EM.entPicker(SS.$("#ent-picker"));
  SS.$("#crumb-ent").textContent = e.name;
  SS.$("#crumb-ent").setAttribute("href", "enterprise.html?ent=" + e.id);
  SS.$("#btn-cancel").setAttribute("href", "enterprise.html?ent=" + e.id);
  SS.$("#form-title").textContent = "Portfolio Details - " + e.name;

  SS.$("#c-techs").innerHTML = Object.keys(C.TECH_VALUES).map(function (t) {
    return '<label class="check"><input type="checkbox" name="tech" value="' + t + '"> ' + t + ' <span class="muted small">(' + C.TECH_VALUES[t] + ")</span></label>";
  }).join("");
  SS.$("#c-policies").innerHTML = C.POLICIES.map(function (p) {
    return '<label class="check"><input type="checkbox" name="policy" value="' + p + '"> ' + p + "</label>";
  }).join("");

  var NUM = ["totalApps", "deps", "apis", "dbs", "storageGB", "envs", "units", "users", "loc"];
  var CRIT = ["low", "medium", "high", "critical"];

  /* fill form when editing */
  var c = e.classification;
  if (c) {
    NUM.forEach(function (k) { SS.$("#c-" + k).value = c[k]; });
    CRIT.forEach(function (k) { SS.$("#c-crit-" + k).value = c.crit[k]; });
    SS.$("#c-cloud").value = c.cloud;
    SS.$$('input[name="tech"]').forEach(function (x) { x.checked = c.techs.indexOf(x.value) > -1; });
    SS.$$('input[name="policy"]').forEach(function (x) { x.checked = c.policies.indexOf(x.value) > -1; });
  }

  function checked(name) { return SS.$$('input[name="' + name + '"]:checked').map(function (x) { return x.value; }); }
  function critSum() { return CRIT.reduce(function (t, k) { return t + (Number(SS.$("#c-crit-" + k).value) || 0); }, 0); }
  function showCritSum() {
    var total = Number(SS.$("#c-totalApps").value) || 0, sum = critSum();
    SS.$("#crit-sum").innerHTML = "Sum of levels: <b>" + sum + "</b> / Total applications: <b>" + total + "</b> " +
      (sum === total && total > 0 ? '<span class="badge badge-solid">Matches</span>' : '<span class="badge badge-strong">Must match</span>');
  }
  ["#c-totalApps"].concat(CRIT.map(function (k) { return "#c-crit-" + k; })).forEach(function (s) { SS.$(s).addEventListener("input", showCritSum); });

  function rules() {
    var r = [
      // the database allows 1-10,000 applications (the server uses the same limit and message)
      { id: "c-totalApps", rule: function (v) { return SS.V.int(v, 1, 10000) ? "" : "Whole number from 1 to 10,000"; } },
      { id: "c-deps", rule: function (v) { return SS.V.int(v, 0, 1000000) ? "" : "Whole number, 0 or more"; } },
      { id: "c-apis", rule: function (v) { return SS.V.int(v, 0, 100000) ? "" : "Whole number, 0 or more"; } },
      { id: "c-loc", rule: function (v) { return SS.V.int(v, 1000, 1000000000) ? "" : "Whole number from 1,000 to 1,000,000,000"; } },
      { id: "c-dbs", rule: function (v) { return SS.V.int(v, 1, 100000) ? "" : "At least 1 database"; } },
      { id: "c-storageGB", rule: function (v) { return SS.V.int(v, 1, 10000000) ? "" : "Whole number of GB, at least 1"; } },
      { id: "c-envs", rule: function (v) { return SS.V.int(v, 1, 20) ? "" : "Whole number from 1 to 20"; } },
      { id: "c-cloud", rule: function (v) { return v ? "" : "Select a cloud type"; } },
      { id: "c-units", rule: function (v) { return SS.V.int(v, 1, 500) ? "" : "Whole number from 1 to 500"; } },
      { id: "c-users", rule: function (v) { return SS.V.int(v, 1, 10000000) ? "" : "Whole number, at least 1"; } },
      { id: "c-techs", rule: function () { return checked("tech").length ? "" : "Select at least one technology"; } }
    ];
    CRIT.forEach(function (k) {
      r.push({ id: "c-crit-" + k, rule: function (v) { return SS.V.int(v, 0, 100000) ? "" : "0 or more"; } });
    });
    r.push({ id: "c-crit-critical", rule: function () {
      return critSum() === Number(SS.$("#c-totalApps").value) ? "" : "Low + Medium + High + Critical must equal Total applications"; } });
    // consistency checks
    r.push({ id: "c-apis", rule: function (v) {
      return Number(v) > Number(SS.$("#c-deps").value) * 2 + 50 ? "APIs look too high compared with dependencies - please check" : ""; } });
    return r;
  }

  /* the typed values as text: the server checks them with the same rules */
  function collect() {
    function v(sel) { return SS.$(sel).value.trim(); }
    return {
      totalApps: v("#c-totalApps"), deps: v("#c-deps"), apis: v("#c-apis"), loc: v("#c-loc"), dbs: v("#c-dbs"), storageGB: v("#c-storageGB"),
      envs: v("#c-envs"), cloud: SS.$("#c-cloud").value, units: v("#c-units"), users: v("#c-users"), techs: checked("tech"), policies: checked("policy"),
      critLow: v("#c-crit-low"), critMedium: v("#c-crit-medium"), critHigh: v("#c-crit-high"), critCritical: v("#c-crit-critical")
    };
  }
  /* server field names -> inputs */
  var FIELDS = { "Total applications": "c-totalApps", "Number of dependencies": "c-deps", "Number of APIs": "c-apis", "Lines of code": "c-loc",
    "Databases": "c-dbs", "Storage (GB)": "c-storageGB", "Environments": "c-envs", "Cloud type": "c-cloud", "Business units": "c-units",
    "Active users": "c-users", "Technologies": "c-techs", "Criticality Low": "c-crit-low", "Criticality Medium": "c-crit-medium",
    "Criticality High": "c-crit-high", "Criticality Critical": "c-crit-critical" };

  /* the server message starts with a header line ("... please fix these fields:"): the fields show it already */
  function fieldLines(err) {
    var lines = (err.errors && err.errors.length ? err.errors : [err.message]).filter(function (l) { return !/:s*$/.test(l); });
    return { message: err.message, errors: lines.length ? lines : [err.message] };
  }

  function showResult(r) {
    if (!r) {
      SS.$("#result").innerHTML = '<p class="muted small">Fill the form and click <b>Save &amp; Calculate EMSI</b>.</p>';
      return;
    }
    SS.$("#result").innerHTML =
      '<div class="center"><div class="emsi-ring" style="--p:' + r.score + ';margin:0 auto"><div><b id="r-score">' + r.score.toFixed(2) + '</b><span class="small muted">/ 100</span></div></div>' +
      '<div class="mt" style="font-size:22px;font-weight:900" id="r-category">' + r.category + "</div></div>" +
      '<div class="cat-scale">' + C.CATEGORIES.map(function (x) { return '<div class="' + (x.name === r.category ? "on" : "") + '"><b>' + x.name + "</b>" + x.min + "-" + Math.ceil(x.max) + "</div>"; }).join("") + "</div>" +
      '<div class="price mt"><b>' + r.plan.name + ' Plan</b><div class="grid g-2 mt"><div><div class="small muted">Monthly</div><div class="amt">₹' + SS.fmt(r.plan.monthly) +
      '</div></div><div><div class="small muted">Annual (-10%)</div><div class="amt">₹' + SS.fmt(r.plan.annual) + "</div></div></div></div>";
  }

  function focusFirstError(form) {
    var first = SS.$(".invalid", form) || SS.$(".error-text", form) || SS.$(".form-alert", form);
    if (first) first.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // every field is checked live while typing (red message below the field)
  SS.ui.live(SS.$("#cls-form"), rules);

  SS.$("#cls-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var form = this;
    SS.$$(".form-alert", form).forEach(function (b) { b.remove(); });
    var ok = SS.ui.validate(form, rules());
    if (!ok) {
      focusFirstError(form);
      SS.ui.toast("EMSI not calculated - please fix the highlighted fields", "alert");
      return;
    }
    SS.api.busy(SS.$("#btn-calc"), SS.api.put("/api/classifications/" + e.enterpriseId, collect())).then(function (saved) {
      e = saved;
      var r = saved.emsi;
      showResult(r);
      SS.ui.toast("EMSI " + r.score.toFixed(2) + " - " + r.category + " category");
      SS.$("#result-card").scrollIntoView({ behavior: "smooth", block: "start" });
      return SS.EM.reload(["enterprises"]);
    }).catch(function (err) {
      SS.api.fieldErrors(form, fieldLines(err), FIELDS);
      focusFirstError(form);
      SS.ui.toast(err.status === 400 && /EMSI not calculated/.test(err.message) ? "EMSI not calculated - please fix the highlighted fields" : err.message, "alert");
    });
  });

  showCritSum();
  showResult(e.emsi || C.entEmsi(e));
  }).catch(SS.api.toastError);
})();
