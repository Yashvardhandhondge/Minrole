/* =========================================================
   Governance - company-report.js  (governance/company-report.html?id=<reportId>, Company Reviewer)
   GET /api/company-portal/reports/{id} : fix-first list, risk bands, every finding and the generated
   least-privilege roles (read-only). Any id that is not a report SENT to my company answers 404 "Report not found.".
   POST /api/reports/{id}/decision {decision: "Accept" | "Reject", comment} : final (the server locks the row).
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var id = Number(SS.param("id"));
  if (!id) { SS.go("governance/company-reports.html"); return; }
  var data = null;
  var findingsTable = null;
  var currentRole = 0;

  function load() {
    return SS.api.get("/api/company-portal/reports/" + id).then(render).catch(function (err) {
      SS.$("#r-title").textContent = err.status === 404 ? "Report not found" : "Report";
      SS.$("#r-sub").textContent = err.message;
      SS.$("#decision-card").innerHTML = '<div class="alert-box">' + SS.icon("alert") + "<span>" + SS.esc(err.message) +
        ' <a href="company-reports.html">Back to your reports</a></span></div>';
    });
  }

  function render(d) {
    data = d;
    var r = d.report;
    document.title = r.code + " - Governance - SecureShift";
    SS.$("#crumb-code").textContent = r.code;
    SS.$("#r-title").textContent = "Cloud Governance Report " + r.code;
    SS.$("#r-sub").textContent = r.company + " · analysis " + r.analysisCode + " (" + r.period + ") · sent " + (r.sentAt || "-") + " by " + (r.sentBy || "-") + " (SecureShift)";
    SS.$("#k-ids").textContent = r.identities;
    SS.$("#k-avg").textContent = Number(r.avgScore).toFixed(2);
    SS.$("#k-risk").textContent = r.highRisk;
    SS.$("#k-roles").textContent = d.roles.length;
    renderDecision(r);

    SS.$("#fix-first").innerHTML = d.fixFirst.length ? "<ol style='margin:4px 0 0 18px;line-height:1.9'>" + d.fixFirst.map(function (i) {
      return "<li><b>" + SS.esc(i.displayName) + "</b> <span class='mono small'>(" + SS.esc(i.userName) + ")</span> - score <b>" + i.score + "</b> · " +
             SS.esc(i.role) + " on " + SS.esc(i.scope) + "</li>"; }).join("") + "</ol>" : '<p class="muted small">No identity scores in this report.</p>';
    SS.$("#bands").innerHTML = SS.ui.hbars([
      { label: "High (70-100)", value: d.high }, { label: "Medium (40-69)", value: d.medium }, { label: "Low (0-39)", value: d.low }
    ]);

    SS.$("#findings-title").textContent = "Findings - unused high-risk permissions (" + d.findings.length + ")";
    findingsTable = SS.ui.table({ el: "#findings-table", rows: d.findings, pageSize: 8, unit: "findings", empty: "No unused high-risk permissions.",
      columns: [
        { label: "Identity", render: function (f) { return SS.GOV.identityCell({ displayName: f.identityName, userName: f.userName }); } },
        { label: "Unused High-Risk Action", render: function (f) { return '<span class="mono small">' + SS.esc(f.action) + "</span>"; } },
        { label: "Category", key: "category" },
        { label: "Last Used", key: "lastUsed" },
        { label: "Current Role", key: "role" },
        { label: "Severity", render: function (f) { return SS.ui.badge(f.severity); } }
      ] });

    SS.$("#roles-title").textContent = "Generated Least-Privilege Roles (" + d.roles.length + ")";
    renderRoles();
  }

  function renderRoles() {
    var roles = data.roles;
    if (!roles.length) {
      SS.$("#role-list").innerHTML = '<p class="muted small">No roles were generated in this analysis.</p>';
      SS.$("#role-json").textContent = ""; SS.$("#role-az").textContent = "";
      return;
    }
    var cur = roles[currentRole] || roles[0];
    SS.$("#role-list").innerHTML = roles.map(function (r, i) {
      return '<button class="list-item ' + (r === cur ? "active" : "") + '" data-role="' + i + '"><span><b class="mono small">' + SS.esc(r.roleName) + "</b><small>" +
        SS.esc(r.identityName) + " · replaces " + SS.esc(r.originalRole) + " · " + r.actions + " actions</small></span></button>";
    }).join("");
    SS.$$("[data-role]").forEach(function (b) {
      b.addEventListener("click", function () { currentRole = Number(b.getAttribute("data-role")); renderRoles(); });
    });
    SS.$("#role-json").textContent = cur.json;
    SS.$("#role-az").textContent = cur.azCommand;
  }

  /* the decision box: Accept / Reject while the report is Sent, the final decision afterwards */
  function renderDecision(r) {
    var box = SS.$("#decision-card");
    if (r.status !== "Sent") {
      box.innerHTML = '<div class="row" style="gap:14px">' + SS.icon(r.status === "Accepted" ? "checkCircle" : "xCircle", "ic-lg") +
        "<div><b>" + SS.esc(r.status) + "</b> by " + SS.esc(r.decidedBy || "-") + " on " + SS.esc(r.decidedAt || "-") +
        (r.comment ? '<div class="small mt">Comment: <b>' + SS.esc(r.comment) + "</b></div>" : "") +
        '<div class="small muted mt">This decision is final. SecureShift was notified.</div></div></div>';
      SS.fillIcons(box);
      return;
    }
    box.innerHTML =
      '<div class="row-between wrap" style="gap:12px"><div><b class="row">' + SS.icon("clipboard") + "Your decision</b>" +
      '<div class="small muted">Read the report, then accept it, or reject it with a reason. The decision cannot be changed later.</div></div>' +
      '<span class="row" style="gap:8px"><button class="btn btn-outline" id="btn-reject">' + SS.icon("xCircle") + "Reject</button>" +
      '<button class="btn" id="btn-accept">' + SS.icon("checkCircle") + "Accept</button></span></div>";
    SS.$("#btn-accept").addEventListener("click", function () { decide(true); });
    SS.$("#btn-reject").addEventListener("click", function () { decide(false); });
  }

  function decide(accept) {
    var r = data.report;
    function rules() {
      return [{ id: "d-comment", label: "Comment", rule: function (v) {
        if (v.length > 500) return "Max 500 characters";
        return !accept && v.length < 5 ? "Please give a reason (at least 5 characters) to reject" : "";
      } }];
    }
    SS.ui.modal({
      live: rules,
      title: (accept ? "Accept " : "Reject ") + r.code + "?",
      body: '<p class="small muted">' + (accept
          ? "You confirm that " + SS.esc(r.company) + " accepts this Cloud Governance report."
          : "Tell SecureShift why " + SS.esc(r.company) + " does not accept this report (for example an identity that needs its access).") + "</p>" +
        '<div class="field mt"><label>' + (accept ? "Comment (optional)" : 'Reason for rejection <span class="req">*</span>') + "</label>" +
        '<textarea class="input" id="d-comment" rows="4" maxlength="500" placeholder="' + (accept ? "Optional" : "At least 5 characters") + '"></textarea></div>' +
        '<p class="small mt"><b>This decision cannot be changed later.</b></p>',
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: accept ? "Accept Report" : "Reject Report", id: "d-confirm", onClick: function (close, root) {
        if (!SS.ui.validate(root, rules())) return false;
        SS.api.busy(SS.$("#d-confirm", root), SS.api.post("/api/reports/" + r.reportId + "/decision", {
          decision: accept ? "Accept" : "Reject", comment: SS.$("#d-comment", root).value.trim()
        })).then(function (done) {
          close();
          SS.ui.toast(done.code + " " + done.status.toLowerCase() + ". SecureShift was notified.");
          load();
        }).catch(function (err) { SS.api.fieldErrors(root, err, { Comment: "d-comment" }); });
        return false;
      } }]
    });
  }

  function withHtml(fn) {
    fetch("/api/company-portal/reports/" + id + "/html", { headers: { Authorization: "Bearer " + SS.session.token() } })
      .then(function (res) { if (!res.ok) throw new Error("The report could not be loaded (" + res.status + ")"); return res.text(); })
      .then(fn).catch(SS.api.toastError);
  }
  SS.$("#btn-full").addEventListener("click", function () {
    withHtml(function (html) {
      SS.ui.modal({ title: (data ? data.report.code : "Report") + " - Full Report", wide: true,
        body: '<iframe title="report" style="width:100%;height:60vh;border:1px solid #ddd;border-radius:8px" id="report-frame"></iframe>' });
      SS.$("#report-frame").srcdoc = html;
    });
  });
  SS.$("#btn-download").addEventListener("click", function () {
    withHtml(function (html) { SS.ui.download((data ? data.report.code : "report") + ".html", html, "text/html"); });
  });
  SS.$("#f-category").addEventListener("change", function () {
    var c = this.value;
    if (findingsTable) findingsTable.update(data.findings.filter(function (f) { return !c || f.category === c; }));
  });

  load();
})();
