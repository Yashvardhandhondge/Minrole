/* =========================================================
   EMDT - superadmin-dashboard.js  (modernization/superadmin-dashboard.html)
   Reads GET /api/users/dashboard (fresh on every page load):
   user totals (Modernization users only), users by role, the 5 most recent actions
   (sign-in rows hidden) and the 6 most recent access changes.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  SS.api.get("/api/users/dashboard").then(function (d) {
    SS.$("#k-total").textContent = d.total;
    SS.$("#k-active").textContent = d.active;
    SS.$("#k-inactive").textContent = d.inactive;
    SS.$("#k-roles").textContent = d.byRole.length;

    SS.$("#by-role").innerHTML = SS.ui.hbars(d.byRole.map(function (r) { return { label: r.role, value: r.count }; }));

    SS.$("#recent-activity").innerHTML = d.recentActivity.length ? d.recentActivity.map(function (l) {
      return '<div class="row" style="padding:9px 0;border-bottom:1px solid var(--line-soft);gap:12px"><span class="avatar" style="width:30px;height:30px;font-size:11px">' +
             SS.initials(l.user) + '</span><div style="flex:1"><b class="small">' + SS.esc(l.action) + "</b> · <span class='small'>" + SS.esc(l.target) +
             '</span><div class="small muted">' + SS.esc(l.user) + " · " + SS.esc(l.time) + "</div></div></div>";
    }).join("") : '<p class="muted small">No activity yet.</p>';

    SS.ui.table({ el: "#access-table", rows: d.accessChanges, paging: false, empty: "No access changes yet.", columns: [
      { label: "User Name", render: function (r) { return "<b>" + SS.esc(r.target) + "</b>"; } },
      { label: "Action", key: "action" },
      { label: "Details", key: "detail" },
      { label: "Changed By", key: "user" },
      { label: "Updated On", key: "time" }
    ] });
  }).catch(SS.api.toastError);
})();
