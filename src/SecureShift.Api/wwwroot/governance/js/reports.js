/* =========================================================
   Governance - reports.js  (governance/reports.html)
   GET /api/reports, GET /api/reports/{id} (fix-first list + risk bands from the real scores),
   GET /api/reports/{id}/html (the full printable report), POST /api/reports {companyId} (generate, Draft),
   POST /api/reports/{id}/send (Draft -> Sent: the company's reviewers get a notification),
   POST /api/reports/{id}/resend (after a rejection: a NEW report from the latest analysis, sent at once).
   The Company Reviewer's decision (Accepted / Rejected + comment) is shown here.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var reports = [];
  var current = null;     // ReportRow
  var detail = null;      // ReportDetailResponse of current

  var table = SS.ui.table({
    el: "#rep-table", rows: [], pageSize: 6, unit: "reports",
    rowClass: function (r) { return current && r.reportId === current.reportId ? "selected" : ""; },
    onRowClick: function (r) { select(r.reportId); },
    columns: [
      { label: "Report ID", render: function (r) { return "<b>" + r.code + '</b><div style="margin-top:4px">' + SS.GOV.statusBadge(r.status) + "</div>"; } },
      { label: "Company", key: "company" }, { label: "Date", key: "date" },
      { label: "Identities", right: true, key: "identities" }, { label: "Avg Score", right: true, render: function (r) { return Number(r.avgScore).toFixed(2); } },
      { label: "Action", render: function (r) { return '<button class="btn btn-outline btn-sm" data-view="' + r.reportId + '">View</button>'; } }
    ],
    afterRender: function (el) {
      SS.$$("[data-view]", el).forEach(function (b) {
        b.addEventListener("click", function () { select(Number(b.getAttribute("data-view"))); });
      });
    }
  });

  function load(selectId) {
    return SS.api.get("/api/reports").then(function (list) {
      reports = list;
      table.update(reports, true);
      var id = selectId || (current && current.reportId) || (reports[0] && reports[0].reportId);
      if (id) return select(id);
      SS.$("#preview").innerHTML = '<p class="muted">No report yet. Generate one from the latest analysis of a company.</p>';
      SS.$("#status-box").innerHTML = "";
    }).catch(SS.api.toastError);
  }

  function previewHtml(d) {
    var r = d.report;
    return "<h3>Cloud Governance Report · " + r.code + "</h3><div class='muted small'>" + SS.esc(r.company) + " · " + r.date + " · analysis " + SS.esc(r.analysisCode) + " (" + SS.esc(r.period) + ")</div>" +
      "<div class='mini-stats'><div><b>" + r.identities + "</b>identities</div><div><b>" + Number(r.avgScore).toFixed(2) + "</b>avg score</div><div><b>" + r.highRisk + "</b>high-risk unused</div></div>" +
      "<b>Fix First</b>" + (d.fixFirst.length ? "<ol style='margin:6px 0 12px 18px'>" + d.fixFirst.map(function (i) {
        return "<li><b>" + SS.esc(i.displayName) + "</b> <span class='mono'>(" + SS.esc(i.userName) + ")</span> - score " + i.score + " (" + SS.esc(i.role) + ")</li>"; }).join("") + "</ol>"
        : "<p class='small muted'>No identity scores stored for this analysis.</p>") +
      "<b>Score by risk band</b>" + SS.ui.hbars([
        { label: "High (70-100)", value: d.high }, { label: "Medium (40-69)", value: d.medium }, { label: "Low (0-39)", value: d.low }
      ]);
  }

  function statusHtml(r) {
    var rows = [["Status", SS.GOV.statusBadge(r.status) + (r.status === "Sent" ? ' <span class="small muted">waiting for ' + SS.esc(r.company) + "</span>" : "") +
      (r.status === "Draft" ? '<div class="small muted" id="draft-hint">Next step: Send to Company. The company needs a Company Reviewer login first.</div>' : "")]];
    if (r.status === "Draft") rows.push(["Sent", "Not sent yet"]);
    if (r.sentAt) rows.push(["Sent", SS.esc(r.sentAt + " by " + (r.sentBy || "-"))]);
    if (r.decidedAt) rows.push(["Company decision", SS.esc(r.status + " by " + (r.decidedBy || "-") + " on " + r.decidedAt)]);
    if (r.comment) rows.push(["Company comment", "<b>" + SS.esc(r.comment) + "</b>"]);
    return '<dl class="kv">' + rows.map(function (x) { return "<dt>" + x[0] + "</dt><dd>" + x[1] + "</dd>"; }).join("") + "</dl>";
  }

  function select(id) {
    return SS.api.get("/api/reports/" + id).then(function (d) {
      detail = d;
      current = d.report;
      SS.$("#pv-title").textContent = "Report Preview - " + current.code;
      SS.$("#preview").innerHTML = previewHtml(d);
      SS.$("#status-box").innerHTML = statusHtml(current);
      SS.$("#btn-send").classList.toggle("hidden", current.status !== "Draft");
      SS.$("#btn-resend").classList.toggle("hidden", current.status !== "Rejected");
      table.refresh();
    }).catch(SS.api.toastError);
  }

  function withHtml(fn) {
    if (!current) return;
    fetch("/api/reports/" + current.reportId + "/html", { headers: { Authorization: "Bearer " + SS.session.token() } })
      .then(function (r) { if (!r.ok) throw new Error("The report could not be loaded (" + r.status + ")"); return r.text(); })
      .then(fn).catch(SS.api.toastError);
  }

  SS.$("#btn-open").addEventListener("click", function () {
    withHtml(function (html) {
      SS.ui.modal({ title: current.code + " - Full Report", wide: true,
        body: '<iframe title="report" style="width:100%;height:60vh;border:1px solid #ddd;border-radius:8px" id="report-frame"></iframe>' });
      SS.$("#report-frame").srcdoc = html;
    });
  });
  SS.$("#btn-print").addEventListener("click", function () {
    var w = window.open("", "_blank");
    if (!w) { SS.ui.toast("Allow pop-ups to print the report", "alert"); return; }
    withHtml(function (html) {
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(function () { w.print(); }, 300);
    });
  });
  SS.$("#btn-download").addEventListener("click", function () { withHtml(function (html) { SS.ui.download(current.code + ".html", html, "text/html"); }); });

  /* The company has nobody who can receive a report: explain the next step in a modal instead of an error toast */
  function sendError(r) {
    return function (err) {
      if (!/has no active company login/i.test((err && err.message) || "")) return SS.api.toastError(err);
      var c = SS.esc(r.company);
      SS.ui.confirm({ title: "Create a company login first", icon: "user",
        message: c + " has nobody to receive this report yet. Create a Company Reviewer login for " + c +
                 " (Companies &gt; " + c + " &gt; Create company login), then come back and click Send to Company.",
        okLabel: "Go to Companies",
        onOk: function () { SS.go("governance/companies.html" + (r.companyId ? "?open=" + r.companyId : "")); } });
    };
  }

  /* Send to company: Draft -> Sent */
  SS.$("#btn-send").addEventListener("click", function () {
    var r = current;
    SS.ui.confirm({ title: "Send report?", message: "Send <b>" + r.code + "</b> to <b>" + SS.esc(r.company) + "</b>?",
      note: "The company's Company Reviewers get a notification and can accept or reject the report. You cannot change it after sending.", okLabel: "Send",
      onOk: function () {
        SS.api.post("/api/reports/" + r.reportId + "/send").then(function (sent) {
          SS.ui.toast(sent.code + " sent to " + sent.company);
          load(sent.reportId);
        }).catch(sendError(r));
      } });
  });

  /* Re-send after a rejection: a NEW report (the rejected one stays as history) */
  SS.$("#btn-resend").addEventListener("click", function () {
    var r = current;
    SS.ui.confirm({ title: "Re-send report?", message: "Make a new report from the latest analysis of <b>" + SS.esc(r.company) + "</b> and send it?",
      note: r.code + " stays Rejected (with the reason " + (r.comment ? "\"" + SS.esc(r.comment) + "\"" : "given") + ") as history.", okLabel: "Re-send",
      onOk: function () {
        SS.api.post("/api/reports/" + r.reportId + "/resend").then(function (sent) {
          SS.ui.toast(sent.code + " sent to " + sent.company + " (replaces " + r.code + ")");
          load(sent.reportId);
        }).catch(sendError(r));
      } });
  });

  SS.$("#btn-generate").addEventListener("click", function () {
    SS.api.get("/api/companies").then(function (companies) {
      var analysed = companies.filter(function (c) { return !!c.lastAnalysisId; });
      SS.ui.modal({
        title: "Generate New Report",
        body: '<div class="field"><label>Company</label><select class="select" id="g-company">' +
              analysed.map(function (c) { return '<option value="' + c.companyId + '">' + SS.esc(c.name) + " (" + SS.esc(c.lastAnalysisCode) + ")</option>"; }).join("") + "</select></div>" +
              '<p class="small muted mt">The report uses the latest analysis for the selected company. It starts as a Draft; send it to the company afterwards.</p>',
        buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Generate", id: "btn-confirm-generate", onClick: function (close, root) {
          var companyId = Number(SS.$("#g-company", root).value);
          SS.api.busy(SS.$("#btn-confirm-generate", root), SS.api.post("/api/reports", { companyId: companyId })).then(function (rep) {
            close();
            SS.ui.toast(rep.code + " generated for " + rep.company);
            load(rep.reportId);
          }).catch(function (err) { SS.api.formError(root, err); });
          return false;
        } }]
      });
    }).catch(SS.api.toastError);
  });

  load(Number(SS.param("id")) || null);
})();
