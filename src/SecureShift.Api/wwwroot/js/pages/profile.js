/* =========================================================
   SecureShift - profile.js  (profile.html, shared by all roles)
   GET /api/auth/me (fresh), PUT /api/auth/profile, POST /api/auth/change-password, GET /api/auth/activity.
   ?tab=password&forced=1 : the temporary password must be replaced before any other page opens.
   ========================================================= */
(function () {
  "use strict";
  var s = SS.session.current;
  if (!s) return;

  var forced = !!SS.param("forced") || s.mustChangePassword;
  var isGov = s.product === "governance";
  // Activity exists only in Cloud Governance; notification preferences were skipped by the owner (no table)
  SS.$$('[data-tab="notifications"], [data-panel="notifications"]').forEach(function (b) { b.remove(); });
  if (!isGov) {
    SS.$$("[data-gov-only]").forEach(function (b) { b.remove(); });
    SS.$$('[data-panel="activity"]').forEach(function (p) { p.remove(); });
  } else {
    SS.$("#profile-sub").textContent = "Manage your account details and password, and see your recent activity.";
  }
  SS.$("#crumb-home").setAttribute("href", SS.root() + s.home);

  function show(me) {
    SS.$("#p-avatar").textContent = SS.initials(me.fullName);
    SS.$("#p-name").textContent = me.fullName;
    SS.$("#p-email").textContent = me.email;
    SS.$("#p-role").textContent = me.roleName + (me.companyName ? " · " + me.companyName : "");
    SS.$("#p-product").textContent = SS.PRODUCTS[me.product].name;
    SS.$("#p-id").textContent = me.code;
    SS.$("#p-login").textContent = new Date(s.loginAt).toLocaleString();
    SS.$("#d-name").value = me.fullName;
    SS.$("#d-email").value = me.email;
    SS.$("#d-phone").value = me.phone || "";
    SS.$("#d-dept").value = me.department || "";
  }
  SS.api.get("/api/auth/me").then(function (me) { SS.session.update(me); show(me); }).catch(SS.api.toastError);

  /* tabs */
  function openTab(t) {
    SS.$$(".tabs button").forEach(function (b) { b.classList.toggle("active", b.getAttribute("data-tab") === t); });
    SS.$$("[data-panel]").forEach(function (p) { p.classList.toggle("hidden", p.getAttribute("data-panel") !== t); });
    if (t === "activity") loadActivity();
  }
  SS.$$(".tabs button").forEach(function (b) { b.addEventListener("click", function () { if (!forced) openTab(b.getAttribute("data-tab")); }); });
  if (forced) {
    openTab("password");
    SS.$("#form-password").insertAdjacentHTML("beforebegin",
      '<div class="alert-box" id="forced-box">' + SS.icon("lock") + "<span><b>You are using a temporary password.</b> Choose a new password before you continue. " +
      "Minimum 8 characters with an uppercase letter, a lowercase letter, a number and a special character.</span></div>");
    SS.$("#pw-current").previousElementSibling.textContent = "Current (temporary) password";
  } else if (SS.param("tab")) openTab(SS.param("tab"));

  /* Rules for both forms: checked live while typing (red text below the field), again on Save, and again on the server */
  function detailRules() {
    return [
    { id: "d-name", label: "Name", rule: function (v) { return SS.V.name(v) ? "" : "Only letters and single spaces, 3-50 characters"; } },
    { id: "d-phone", label: "Phone", rule: function (v) { return SS.V.phone(v) ? "" : "Exactly 10 digits, starting with 6, 7, 8 or 9"; } },
    { id: "d-dept", label: "Department", rule: function (v) { return SS.V.dept(v) ? "" : "Letters, numbers and spaces only, 3-150 characters"; } }
    ];
  }
  function passwordRules() {
    return [
    { id: "pw-current", label: "Current password", rule: function (v) { return v ? "" : "Current password is required"; } },
    { id: "pw-new", label: "New password", rule: function (v) {
      return SS.V.password(v) ? "" : "Min 8 characters with uppercase, lowercase, number and special character"; } },
    { id: "pw-confirm", label: "Confirm", rule: function (v) { return v && v === SS.$("#pw-new").value ? "" : "Passwords do not match"; } }
    ];
  }
  SS.ui.live(SS.$("#form-details"), detailRules);
  SS.ui.live(SS.$("#form-password"), passwordRules);

  /* save details */
  SS.$("#form-details").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = this;
    if (!SS.ui.validate(form, detailRules())) return;
    SS.api.busy(SS.$("#btn-save-details"), SS.api.put("/api/auth/profile", {
      fullName: SS.$("#d-name").value.trim(), phone: SS.$("#d-phone").value.trim(), department: SS.$("#d-dept").value.trim()
    })).then(function (me) {
      SS.session.update(me); show(me);
      SS.ui.toast("Profile updated");
    }).catch(function (err) { SS.api.fieldErrors(form, err, { Name: "d-name", Phone: "d-phone", Department: "d-dept" }); });
  });

  /* change password (the server checks the current password) */
  SS.$("#form-password").addEventListener("submit", function (e) {
    e.preventDefault();
    var form = this;
    if (!SS.ui.validate(form, passwordRules())) return;
    SS.api.busy(SS.$("#btn-change-pw"), SS.api.post("/api/auth/change-password", {
      currentPassword: SS.$("#pw-current").value, newPassword: SS.$("#pw-new").value, confirmPassword: SS.$("#pw-confirm").value
    })).then(function (me) {
      var now = SS.session.update(me);
      form.reset();
      SS.ui.toast("Password updated. Use the new password next time you log in.", "lock");
      if (forced) setTimeout(function () { SS.go(now.home); }, 900);
    }).catch(function (err) {
      SS.api.fieldErrors(form, err, { "Current password": "pw-current", "New password": "pw-new", Confirm: "pw-confirm" });
    });
  });

  /* activity (Cloud Governance): my last 20 audit rows */
  var activityLoaded = false;
  function loadActivity() {
    if (activityLoaded || !isGov) return;
    activityLoaded = true;
    SS.api.get("/api/auth/activity").then(function (rows) {
      SS.ui.table({ el: "#activity-table", rows: rows, pageSize: 6, unit: "activities", empty: "No activity yet.",
        columns: [{ label: "Time", key: "time" }, { label: "Action", render: function (r) { return "<b>" + SS.esc(r.action) + "</b>"; } },
                  { label: "Details", render: function (r) { return SS.esc([r.target, r.detail].filter(Boolean).join(" · ")); } }] });
    }).catch(SS.api.toastError);
  }
})();
