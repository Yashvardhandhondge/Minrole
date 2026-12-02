/* =========================================================
   EMDT - appointments.js  (modernization/appointments.html)   Modernization ADMIN only
   The "Book an Appointment" requests from the public home page (index.html), newest first.
   Reads : GET /api/appointments (+ search / status = the filters)   -> other roles get 403
   Writes: PUT /api/appointments/{id}/status  (New / Contacted / Closed; the server writes the audit log)
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var STATUSES = ["New", "Contacted", "Closed"];
  var rows = [];   // the rows of the table (server result of the filters)
  var seq = 0;     // only the newest request may fill the table

  function cut(text) {   // long text: "..." in the cell, the full text in the tooltip
    return '<span class="cell-cut" title="' + SS.esc(text) + '">' + SS.esc(text) + "</span>";
  }

  var table = SS.ui.table({
    el: "#ap-table", rows: [], pageSize: 10, unit: "appointments", empty: "No appointments yet",
    columns: [
      { label: "#", render: function (r) { return '<span class="muted">' + r.appointmentId + "</span>"; } },
      { label: "Name", render: function (r) { return "<b>" + cut(r.fullName) + "</b>"; } },
      { label: "Email", render: function (r) { return cut(r.workEmail); } },
      { label: "Product", render: function (r) { return cut(r.product); } },
      { label: "Preferred Date", key: "preferredDate" },
      { label: "Status", render: function (r) { return SS.ui.badge(r.status); } },
      { label: "Booked On", key: "bookedOn" },
      { label: "Mark As", render: function (r) {
        return '<select class="select select-sm" data-status="' + r.appointmentId + '" aria-label="Status of appointment ' + r.appointmentId + '">' +
          STATUSES.map(function (s) { return "<option" + (s === r.status ? " selected" : "") + ">" + s + "</option>"; }).join("") + "</select>";
      } }
    ],
    afterRender: function (el) {
      SS.$$("[data-status]", el).forEach(function (sel) {
        sel.addEventListener("change", function () { setStatus(Number(sel.getAttribute("data-status")), sel.value, sel); });
      });
    }
  });

  function filters() { return { search: SS.$("#f-search").value.trim(), status: SS.$("#f-status").value }; }

  function load(keepPage) {
    var f = filters(), my = ++seq;
    return SS.api.get("/api/appointments" + SS.api.qs(f)).then(function (list) {
      if (my !== seq) return;   // a newer search is running
      rows = list;
      var filtered = f.search || f.status;
      SS.$("#ap-count").textContent = "Appointments (" + rows.length + (filtered ? " found" : "") + ")";
      table.update(rows, keepPage);
      if (!rows.length && filtered) SS.$("#ap-table td.empty").textContent = "No appointments match the filters.";
    }).catch(SS.api.toastError);
  }

  function setStatus(id, status, sel) {
    var before = rows.filter(function (r) { return r.appointmentId === id; })[0];
    sel.disabled = true;
    SS.api.put("/api/appointments/" + id + "/status", { status: status }).then(function (r) {
      SS.ui.toast("Appointment #" + r.appointmentId + " (" + r.fullName + ") marked as " + r.status);
      return load(true);
    }).catch(function (err) {
      sel.disabled = false;
      if (before) sel.value = before.status;
      SS.api.toastError(err);
    });
  }

  SS.$("#filter-form").addEventListener("submit", function (e) { e.preventDefault(); load(); });
  SS.$("#f-status").addEventListener("change", function () { load(); });
  var timer = null;
  SS.$("#f-search").addEventListener("input", function () { clearTimeout(timer); timer = setTimeout(load, 300); });
  SS.$("#btn-clear").addEventListener("click", function () { SS.$("#f-search").value = ""; SS.$("#f-status").value = ""; load(); });

  load();
})();
