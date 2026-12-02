/* =========================================================
   Governance - reports.js  (governance/reports.html)
   Same screen as the prototype; the data comes from the API:
   GET /api/reports, GET /api/reports/{id} (fix-first list + risk bands from the real scores),
   GET /api/reports/{id}/html (the full printable report: Open / Print / Download),
   POST /api/reports {companyId} (Generate New Report from the latest analysis of the company).
   ?id=<reportId> selects that report at once.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var reports = [];
  var current = null;     // ReportRow

  var table = SS.ui.table({
    el: "#rep-table", rows: [], pageSize: 6, unit: "reports",
    rowClass: function (r) { return current && r.reportId === current.reportId ? "selected" : ""; },
    onRowClick: function (r) { select(r.reportId); },
    columns: [
      { label: "Report ID", render: function (r) { return "<b>" + SS.esc(r.code) + "</b>"; } },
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
    }).catch(SS.api.toastError);
  }

  function previewHtml(d) {
    var r = d.report;
    return "<h3>Cloud Governance Report · " + SS.esc(r.code) + "</h3><div class='muted small'>" + SS.esc(r.company) + " · " + SS.esc(r.date) + "</div>" +
      "<div class='mini-stats'><div><b>" + r.identities + "</b>identities</div><div><b>" + Number(r.avgScore).toFixed(2) + "</b>avg score</div><div><b>" + r.highRisk + "</b>high-risk unused</div></div>" +
      "<b>Fix First</b>" + (d.fixFirst.length ? "<ol style='margin:6px 0 12px 18px'>" + d.fixFirst.map(function (i) {
        return "<li><b>" + SS.esc(i.displayName) + "</b> <span class='mono'>(" + SS.esc(i.userName) + ")</span> - score " + i.score + " (" + SS.esc(i.role) + ")</li>"; }).join("") + "</ol>"
        : "<p class='small muted'>No identity scores stored for this analysis.</p>") +
      "<b>Score by risk band</b>" + SS.ui.hbars([
        { label: "High (70-100)", value: d.high }, { label: "Medium (40-69)", value: d.medium }, { label: "Low (0-39)", value: d.low }
      ]);
  }

  function select(id) {
    return SS.api.get("/api/reports/" + id).then(function (d) {
      current = d.report;
      SS.$("#pv-title").textContent = "Report Preview - " + current.code;
      SS.$("#preview").innerHTML = previewHtml(d);
      table.refresh();
    }).catch(SS.api.toastError);
  }

  /* the full report as HTML, made by the server from the stored analysis */
  function withHtml(fn, onFail) {
    if (!current) { if (onFail) onFail(); return; }
    fetch(SS.apiUrl("/api/reports/" + current.reportId + "/html"), { headers: { Authorization: "Bearer " + SS.session.token() }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("The report could not be loaded (" + r.status + ")"); return r.text(); })
      .then(fn).catch(function (err) { if (onFail) onFail(); SS.api.toastError(err); });
  }

  SS.$("#btn-open").addEventListener("click", function () {
    withHtml(function (html) {
      SS.ui.modal({ title: current.code + " - Full Report", wide: true,
        body: '<iframe title="report" style="width:100%;height:60vh;border:1px solid #ddd;border-radius:8px" id="report-frame"></iframe>' });
      SS.$("#report-frame").srcdoc = html;
    });
  });
  SS.$("#btn-print").addEventListener("click", function () {
    var w = window.open("", "_blank");   // opened at once (inside the click), otherwise the browser blocks the pop-up
    if (!w) { SS.ui.toast("Allow pop-ups to print the report", "alert"); return; }
    withHtml(function (html) {
      w.document.write(html);
      w.document.close();
      w.focus();
      setTimeout(function () { w.print(); }, 300);
    }, function () { w.close(); });
  });
  SS.$("#btn-download").addEventListener("click", function () { withHtml(function (html) { SS.ui.download(current.code + ".html", html, "text/html"); }); });

  /* Generate New Report: the server uses the latest analysis of the company, so only analysed companies are listed */
  SS.$("#btn-generate").addEventListener("click", function () {
    SS.api.get("/api/companies").then(function (companies) {
      var analysed = companies.filter(function (c) { return !!c.lastAnalysisId; });
      if (!analysed.length) { SS.ui.toast("No company has an analysis yet. Run the Analysis Wizard first.", "alert"); return; }
      SS.ui.modal({
        title: "Generate New Report",
        body: '<div class="field"><label>Company</label><select class="select" id="g-company">' +
              analysed.map(function (c) { return '<option value="' + c.companyId + '">' + SS.esc(c.name) + "</option>"; }).join("") + "</select></div>" +
              '<p class="small muted mt">The report uses the latest analysis for the selected company.</p>',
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
