/* =========================================================
   EMDT - audit-logs.js  (modernization/audit-logs.html)
   Reads GET /api/audit-logs/filters (the Action and Performed By lists) and
   GET /api/audit-logs?page=&pageSize=10&search=&action=&userId= (newest first, paged on the server).
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var PAGE_SIZE = 10;
  var state = { page: 1 };
  var seq = 0;

  var cols = [
    { label: "Time", key: "time" },
    { label: "Performed By", render: function (r) { return "<b>" + SS.esc(r.user) + "</b>"; } },
    { label: "Action", render: function (r) { return '<span class="badge">' + SS.esc(r.action) + "</span>"; } },
    { label: "Target", key: "target" },
    { label: "Details", key: "detail" }
  ];

  /* the same footer + pager as SS.ui.table, but the page numbers come from the server */
  function pagerHtml(p) {
    var start = (p.page - 1) * p.pageSize;
    var html = '<div class="table-foot"><span>Showing ' + (p.total ? start + 1 : 0) + "-" + Math.min(start + p.pageSize, p.total) +
               " of " + p.total + ' log entries</span><div class="pager">';
    html += '<button data-p="prev" ' + (p.page === 1 ? "disabled" : "") + ' aria-label="Previous">&lsaquo;</button>';
    for (var i = 1; i <= p.pages; i++) {
      if (p.pages > 7 && i > 3 && i < p.pages - 1 && Math.abs(i - p.page) > 1) {
        if (i === 4 || i === p.pages - 2) html += "<button disabled>…</button>";
        continue;
      }
      html += '<button data-p="' + i + '" class="' + (i === p.page ? "active" : "") + '">' + i + "</button>";
    }
    html += '<button data-p="next" ' + (p.page === p.pages ? "disabled" : "") + ' aria-label="Next">&rsaquo;</button></div></div>';
    return html;
  }

  function load() {
    var my = ++seq;
    var q = { page: state.page, pageSize: PAGE_SIZE, search: SS.$("#f-search").value.trim(), action: SS.$("#f-action").value, userId: SS.$("#f-user").value };
    return SS.api.get("/api/audit-logs" + SS.api.qs(q)).then(function (r) {
      if (my !== seq) return;   // a newer request is running
      var p = { page: r.page, pageSize: r.pageSize, total: r.total, pages: Math.max(1, r.pages) };
      if (r.total && state.page > p.pages) { state.page = p.pages; return load(); }
      var el = SS.$("#log-table");
      SS.ui.table({ el: el, rows: r.items, paging: false, empty: "No records found.", columns: cols });
      el.insertAdjacentHTML("beforeend", pagerHtml(p));
      SS.$$(".pager button[data-p]", el).forEach(function (b) {
        b.addEventListener("click", function () {
          var v = b.getAttribute("data-p");
          state.page = v === "prev" ? state.page - 1 : v === "next" ? state.page + 1 : parseInt(v, 10);
          load().catch(SS.api.toastError);
        });
      });
    });
  }
  function apply() { state.page = 1; load().catch(SS.api.toastError); }
  var timer = null;
  function applyLater() { clearTimeout(timer); timer = setTimeout(apply, 250); }

  SS.api.get("/api/audit-logs/filters").then(function (f) {
    SS.$("#f-action").innerHTML += f.actions.map(function (a) { return "<option>" + SS.esc(a) + "</option>"; }).join("");
    SS.$("#f-user").innerHTML += f.users.map(function (u) { return '<option value="' + u.userId + '">' + SS.esc(u.fullName) + "</option>"; }).join("");
  }).catch(SS.api.toastError);

  SS.$("#f-search").addEventListener("input", applyLater);
  SS.$("#f-action").addEventListener("change", apply);
  SS.$("#f-user").addEventListener("change", apply);
  SS.$("#btn-clear").addEventListener("click", function () { SS.$("#f-search").value = ""; SS.$("#f-action").value = ""; SS.$("#f-user").value = ""; clearTimeout(timer); apply(); });

  load().catch(SS.api.toastError);
})();
