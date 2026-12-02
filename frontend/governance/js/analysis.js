/* =========================================================
   Governance - analysis.js  (governance/analysis.html)
   4 step wizard: Upload -> Validate -> Run -> Results, with the company's 3 REAL files:
     role-assignments.json  (az role assignment list --all --include-inherited)
     activity-log-90d.json  (az monitor activity-log list --offset 90d)
     roles-catalog.json     (az role definition list)
   Step 2 = POST /api/analyses (multipart, validateOnly=true): the server runs the 4 checks.
   Step 3 = POST /api/analyses (multipart): the server scores every identity and saves everything in ONE transaction.
   "Use sample" uploads a sample file that comes with SecureShift (GET /api/analyses/samples/...).
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var companies = [];
  var files = [
    { key: "assign", field: "roleAssignments", title: "Role Assignments (JSON)", sample: "role-assignments.json", file: null },
    { key: "activity", field: "activityLog", title: "Activity Log (JSON)", sample: "activity-log-90d.json", file: null },
    { key: "catalog", field: "rolesCatalog", title: "Roles Catalog (JSON)", sample: "roles-catalog.json", file: null }
  ];
  var step = 1;
  var timers = [];
  var validated = null;   // the server's answer of step 2

  SS.$$("p.small.muted.mt.row").forEach(function (p) {
    if (/processed locally/.test(p.textContent))
      p.innerHTML = SS.icon("lock") + "The files are uploaded to the SecureShift server (this computer in the offline setup) and checked there. They are not sent anywhere else.";
  });

  /* ---------- Fixed analysis period (From / To) ---------- */
  function iso(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  function us(isoStr) { var p = isoStr.split("-"); return p[1] + "/" + p[2] + "/" + p[0]; }
  var today = new Date();
  SS.$("#p-to").max = iso(today); SS.$("#p-from").max = iso(today);
  function applyPreset() {
    var v = SS.$("#period").value;
    var custom = v === "custom";
    SS.$("#p-from").disabled = !custom; SS.$("#p-to").disabled = !custom;
    if (!custom) {
      var to = new Date(today); to.setDate(to.getDate() - 1);
      var from = new Date(to); from.setDate(from.getDate() - parseInt(v, 10) + 1);
      SS.$("#p-from").value = iso(from); SS.$("#p-to").value = iso(to);
    }
    checkPeriod();
  }
  /* returns {ok, days, text, error} - the same rules as the server (GovernanceInputReader.CheckPeriod) */
  function periodInfo() {
    var f = SS.$("#p-from").value, t = SS.$("#p-to").value;
    if (!f || !t) return { ok: false, error: "Choose both From and To dates" };
    var df = new Date(f + "T00:00:00"), dt = new Date(t + "T00:00:00");
    var days = Math.round((dt - df) / 86400000) + 1;
    if (dt > today) return { ok: false, error: "To date cannot be in the future" };
    if (days < 1) return { ok: false, error: "From date must be before To date" };
    if (days < 7) return { ok: false, error: "Period must be at least 7 days" };
    if (days > 180) return { ok: false, error: "Period cannot be longer than 180 days" };
    return { ok: true, days: days, text: us(f) + " - " + us(t), from: f, to: t };
  }
  function checkPeriod() {
    var p = periodInfo();
    SS.$("#period-summary").innerHTML = p.ok ? "<b>" + p.text + "</b> · " + p.days + " days" : '<span class="error-text">' + p.error + "</span>";
    renderNext();
  }
  SS.$("#period").addEventListener("change", applyPreset);
  SS.$("#p-from").addEventListener("change", checkPeriod);
  SS.$("#p-to").addEventListener("change", checkPeriod);
  function renderNext() {
    var all = files.every(function (f) { return !!f.file; });
    SS.$("#btn-next-1").disabled = !(all && periodInfo().ok && SS.$("#company").value);
  }
  SS.$("#company").addEventListener("change", renderNext);

  function size(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB"; }

  /* the sample set of the chosen company: CareWell Hospitals has its own files, every other company uses the Northwind samples */
  function sampleFolder() {
    var c = companies.filter(function (x) { return String(x.companyId) === SS.$("#company").value; })[0];
    return c && /carewell/i.test(c.name) ? "carewell-hospitals/" : "";
  }

  /* ---------- Step 1: uploads ---------- */
  function renderUploads() {
    SS.$("#uploads").innerHTML = files.map(function (f, i) {
      var done = !!f.file;
      return '<div class="upload ' + (done ? "ok" : "") + '" id="up-' + f.key + '">' +
        '<div class="u-head">' + SS.icon("fileJson") + f.title + "</div>" +
        '<div class="u-file">' + (done
          ? SS.icon("file") + "<div><b>" + SS.esc(f.file.name) + "</b><small>" + size(f.file.size) + "</small></div>"
          : '<span class="muted">No file selected</span>') + "</div>" +
        '<div class="row-between">' +
          (done ? '<span class="badge badge-solid">' + SS.icon("check") + "Uploaded</span>" : '<span class="badge badge-soft">' + SS.icon("clock") + "Pending</span>") +
          '<span class="row" style="gap:6px">' +
            (done ? '<button class="btn btn-ghost btn-sm" data-remove="' + i + '">Remove</button>'
                  : '<button class="btn btn-ghost btn-sm" data-sample="' + i + '">Use sample</button><label class="btn btn-outline btn-sm" for="file-' + f.key + '">Choose File</label>') +
          "</span></div>" +
        '<input type="file" accept=".json,application/json" id="file-' + f.key + '" data-file="' + i + '">' +
      "</div>";
    }).join("");

    SS.$$("[data-file]").forEach(function (inp) {
      inp.addEventListener("change", function () {
        var f = files[parseInt(inp.getAttribute("data-file"), 10)];
        var picked = inp.files && inp.files[0];
        if (!picked) return;
        if (!/\.json$/i.test(picked.name)) { SS.ui.toast("Please choose a .json file", "alert"); return; }
        f.file = { blob: picked, name: picked.name, size: picked.size };
        renderUploads();
        SS.ui.toast(picked.name + " uploaded");
      });
    });
    SS.$$("[data-sample]").forEach(function (b) {
      b.addEventListener("click", function () {
        var f = files[parseInt(b.getAttribute("data-sample"), 10)];
        var path = sampleFolder() + f.sample;
        fetch(SS.apiUrl("/api/analyses/samples/" + path), { headers: { Authorization: "Bearer " + SS.session.token() } })
          .then(function (r) { if (!r.ok) throw new Error("Sample file not found: " + path); return r.blob(); })
          .then(function (blob) {
            f.file = { blob: blob, name: f.sample, size: blob.size };
            renderUploads();
            SS.ui.toast(f.sample + " uploaded (sample" + (sampleFolder() ? " of CareWell Hospitals" : "") + ")");
          }).catch(SS.api.toastError);
      });
    });
    SS.$$("[data-remove]").forEach(function (b) {
      b.addEventListener("click", function () {
        files[parseInt(b.getAttribute("data-remove"), 10)].file = null;
        renderUploads();
      });
    });
    renderNext();
  }

  /* ---------- Step switching ---------- */
  function goStep(n) {
    step = n;
    SS.$$(".step").forEach(function (el) {
      var k = parseInt(el.getAttribute("data-step"), 10);
      el.classList.toggle("active", k === n);
      el.classList.toggle("done", k < n);
      el.querySelector(".dot").innerHTML = k < n ? SS.icon("check") : k;
    });
    SS.$$("[data-panel]").forEach(function (p) { p.classList.toggle("hidden", parseInt(p.getAttribute("data-panel"), 10) !== n); });
    if (n === 2) runValidation();
    if (n === 3) runAnalysis();
    window.scrollTo(0, 0);
  }

  function clearTimers() { timers.forEach(clearTimeout); timers = []; }

  function form(validateOnly) {
    var p = periodInfo();
    return {
      companyId: SS.$("#company").value, periodFrom: p.from, periodTo: p.to, validateOnly: validateOnly ? "true" : "false",
      roleAssignments: files[0].file, activityLog: files[1].file, rolesCatalog: files[2].file
    };
  }

  /* ---------- Step 2: validation (the server runs the 4 checks) ---------- */
  var CHECKS = ["Schema validation", "Missing fields check", "Duplicate data check", "Activity coverage"];
  function runValidation() {
    clearTimers();
    validated = null;
    SS.$("#btn-next-2").disabled = true;
    SS.$("#checks").innerHTML = CHECKS.map(function (c, i) {
      return '<div class="check-row run" id="chk-' + i + '"><span class="st"></span><div class="grow"><b>' + c + "</b><small>Checking...</small></div></div>";
    }).join("");
    var started = Date.now();
    SS.api.upload("/api/analyses", form(true)).then(function (r) {
      validated = r;
      showChecks(r.steps, started, function () {
        SS.$("#btn-next-2").disabled = false;
        SS.ui.toast("Validation passed");
        SS.$("#checks").insertAdjacentHTML("beforeend", '<p class="small muted mt">' + SS.esc(r.summary) + "</p>");
      });
    }).catch(function (err) {
      var steps = (err.steps || []).map(function (s) { return { name: s.name, ok: s.ok, message: s.message }; });
      if (!steps.length) steps = [{ name: CHECKS[0], ok: false, message: err.message }];
      showChecks(steps, started, function () {
        SS.$("#checks").insertAdjacentHTML("beforeend", '<div class="alert-box mt">' + SS.icon("alert") + "<span>Nothing was saved. Fix the file (or choose another one) and try again.</span></div>");
        SS.ui.toast("Validation failed", "alert");
      });
    });
  }
  /* shows the real results one after the other (like the prototype animation) */
  function showChecks(steps, started, done) {
    var wait = Math.max(0, 600 - (Date.now() - started));
    CHECKS.forEach(function (c, i) {
      timers.push(setTimeout(function () {
        var row = SS.$("#chk-" + i), s = steps[i];
        row.classList.remove("run");
        if (!s) SS.$("small", row).textContent = "Not checked (an earlier check failed)";
        else {
          row.classList.add(s.ok ? "ok" : "fail");
          SS.$(".st", row).innerHTML = SS.icon(s.ok ? "check" : "x");
          SS.$("small", row).textContent = s.message;
        }
        if (i === CHECKS.length - 1) done();
      }, wait + i * 350));
    });
  }

  /* ---------- Step 3: analysis (the server scores and saves; the 6 stages are shown while it works) ---------- */
  function runAnalysis() {
    clearTimers();
    var stages = (validated && validated.stages) || ["Data Processing & Validation", "Identity & Permission Analysis", "Usage & Telemetry Assessment",
                  "Over-Privilege & Evidence Scoring", "Recommendation Engine (least-privilege roles)", "Audit & Reporting"];
    SS.$("#stages").innerHTML = stages.map(function (st, i) {
      return '<div class="check-row" id="stg-' + i + '"><span class="st"></span><div class="grow"><b>' + st + "</b></div></div>";
    }).join("");
    SS.$("#progress-fill").style.width = "0"; SS.$("#progress-pct").textContent = "0%";
    var result = null, failed = null, shown = 0;
    function tick() {
      // the last stage waits for the server's answer
      if (shown === stages.length - 1 && !result && !failed) { timers.push(setTimeout(tick, 200)); return; }
      if (failed) {
        SS.$("#progress-text").textContent = "Stopped";
        SS.$("#stages").insertAdjacentHTML("beforeend", '<div class="alert-box mt">' + SS.icon("alert") + "<span>" + SS.esc(failed.message) + " Nothing was saved.</span></div>" +
          '<div class="row mt"><button class="btn btn-outline" id="btn-back-3">&larr; Back to Step 1</button></div>');
        SS.$("#btn-back-3").addEventListener("click", function () { goStep(1); });
        return;
      }
      var i = shown;
      SS.$("#stg-" + i).classList.add("run");
      SS.$("#progress-text").textContent = stages[i] + "...";
      timers.push(setTimeout(function () {
        var row = SS.$("#stg-" + i); row.classList.remove("run"); row.classList.add("ok");
        SS.$(".st", row).innerHTML = SS.icon("check");
        var pct = Math.round(((i + 1) / stages.length) * 100);
        SS.$("#progress-fill").style.width = pct + "%";
        SS.$("#progress-pct").textContent = pct + "%";
        shown++;
        if (shown < stages.length) tick();
        else { SS.$("#progress-text").textContent = "Done"; timers.push(setTimeout(function () { finish(result); }, 350)); }
      }, 380));
    }
    SS.api.upload("/api/analyses", form(false)).then(function (r) { result = r; }).catch(function (err) { failed = err; });
    tick();
  }

  function finish(r) {
    var a = r.analysis;
    SS.$("#r-id").textContent = a.code;
    SS.$("#r-date").textContent = a.runAt;
    SS.$("#r-company").textContent = a.company;
    SS.$("#r-period").textContent = a.period + " (" + a.days + " days)";
    SS.$("#r-ids").textContent = a.identities;
    SS.$("#r-avg").textContent = Number(a.avgScore).toFixed(2);
    SS.$("#r-risk").textContent = a.highRisk;
    SS.$("#r-roles").textContent = r.rolesGenerated;
    SS.$("#btn-view-identities").setAttribute("href", "identities.html?analysis=" + a.analysisId);
    SS.refreshNotifications();
    goStep(4);
    SS.ui.toast("Analysis " + a.code + " saved");
  }

  /* ---------- Buttons ---------- */
  SS.$("#btn-next-1").addEventListener("click", function () { goStep(2); });
  SS.$("#btn-back-2").addEventListener("click", function () { clearTimers(); goStep(1); });
  SS.$("#btn-next-2").addEventListener("click", function () { goStep(3); });
  SS.$("#btn-again").addEventListener("click", function () {
    files.forEach(function (f) { f.file = null; });
    renderUploads(); SS.$("#progress-fill").style.width = "0"; SS.$("#progress-pct").textContent = "0%";
    goStep(1);
  });
  SS.$("#btn-cancel-1").addEventListener("click", function () {
    SS.ui.confirm({ title: "Cancel analysis?", message: "Uploaded files will be cleared and you will return to the dashboard.",
      okLabel: "Yes, cancel", onOk: function () { SS.go("governance/dashboard.html"); } });
  });
  SS.$("#btn-previous").addEventListener("click", function () {
    SS.api.get("/api/analyses").then(function (list) {
      SS.ui.modal({
        title: "Previous Analyses", wide: true,
        body: '<div class="table-wrap"><table class="table"><thead><tr><th>Analysis ID</th><th>Company</th><th>Period</th><th>Completed</th><th>Identities</th><th>Avg Score</th><th>Status</th></tr></thead><tbody>' +
          (list.length ? list.map(function (a) {
            return "<tr><td><b>" + a.code + "</b></td><td>" + SS.esc(a.company) + "</td><td>" + a.period + "</td><td>" + a.runAt + "</td><td>" + a.identities +
                   "</td><td>" + Number(a.avgScore).toFixed(2) + "</td><td>" + SS.ui.badge(a.status) + "</td></tr>";
          }).join("") : '<tr><td class="empty" colspan="7">No analysis yet.</td></tr>') + "</tbody></table></div>"
      });
    }).catch(SS.api.toastError);
  });

  /* ---------- start: companies + the default analysis window from Rule Settings ---------- */
  Promise.all([SS.api.get("/api/companies"), SS.api.get("/api/rule-settings")]).then(function (res) {
    companies = res[0];
    SS.$("#company").innerHTML = companies.map(function (c) { return '<option value="' + c.companyId + '">' + SS.esc(c.name) + "</option>"; }).join("");
    var wanted = SS.param("company");
    if (wanted) SS.$("#company").value = wanted;
    var defDays = res[1].defaultPeriodDays;
    if ([30, 60, 90].indexOf(defDays) > -1) SS.$("#period").value = String(defDays);
    renderUploads();
    applyPreset();
    goStep(1);
  }).catch(SS.api.toastError);
})();
