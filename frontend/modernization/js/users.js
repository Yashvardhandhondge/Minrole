/* =========================================================
   EMDT - users.js  (modernization/users.html)
   View/Search users, Add user, Edit user, Change role, Activate/Deactivate, Reset password.
   Reads : GET /api/users?pageSize=500 (+ search / role / status = the filters), GET /api/users/roles
   Writes: POST /api/users, PUT /api/users/{id}, POST /api/users/{id}/role, POST /api/users/{id}/status,
           POST /api/users/{id}/reset-password   (the server writes the audit log)
   The temporary password (Temp@NNNNx) is made by the server and shown once in the "login details" popup.
   There is NO email in this app: "User Created" says the credentials were emailed (the faculty's wording) and shows the
   temporary password in a small "Demo only" box, so the new user can still log in.
   ========================================================= */
(function () {
  "use strict";
  if (!SS.session.current) return;

  var ROLES = ["Super Admin", "Admin", "Architect", "Executive"];   // filled from GET /api/users/roles below
  var roleIds = {};       // "Admin" -> 3
  var allUsers = [];      // every Modernization user (fresh after each change): duplicate email check
  var shown = [];         // the rows of the table (server result of the filters)
  var seq = 0;            // only the newest filter request may fill the table

  if (SS.param("status")) SS.$("#f-status").value = SS.param("status");

  var table = SS.ui.table({
    el: "#u-table", rows: [], pageSize: 10, unit: "users",
    columns: [
      { label: "#", render: function (r) { return '<span class="muted">' + SS.esc(r.code.replace("USR-", "")) + "</span>"; } },
      { label: "Full Name", render: function (r) { return '<span class="row" style="gap:8px"><span class="avatar" style="width:28px;height:28px;font-size:10px">' + SS.initials(r.fullName) + "</span><b>" + SS.esc(r.fullName) + "</b></span>"; } },
      { label: "Email", key: "email" },
      { label: "Phone Number", key: "phone" },
      { label: "Role", key: "role" },
      { label: "Status", render: function (r) { return SS.ui.badge(r.status); } },
      { label: "Actions", render: function (r) {
        return '<span class="row" style="gap:4px"><button class="btn btn-ghost btn-sm" data-view="' + r.userId + '">View</button>' +
               '<button class="btn btn-ghost btn-sm" data-edit="' + r.userId + '">Edit</button>' +
               '<button class="btn btn-ghost btn-sm" data-more="' + r.userId + '" aria-label="More actions">&#8943;</button></span>';
      } }
    ],
    afterRender: function (el) {
      SS.$$("[data-view]", el).forEach(function (b) { b.addEventListener("click", function () { viewUser(find(b.getAttribute("data-view"))); }); });
      SS.$$("[data-edit]", el).forEach(function (b) { b.addEventListener("click", function () { editRole(find(b.getAttribute("data-edit"))); }); });
      SS.$$("[data-more]", el).forEach(function (b) {
        b.addEventListener("click", function (e) {
          e.stopPropagation();
          var u = find(b.getAttribute("data-more"));
          SS.ui.menu(b, [
            { label: "View Details", icon: "eye", onClick: function () { viewUser(u); } },
            { label: "Edit User", icon: "edit", onClick: function () { userForm(u); } },
            { label: "Change Role", icon: "users", onClick: function () { editRole(u); } },
            { label: "Reset Password", icon: "lock", onClick: function () { resetPassword(u); } },
            "-",
            { label: u.status === "Active" ? "Deactivate User" : "Activate User", icon: "power", onClick: function () { toggleStatus(u); } }
          ]);
        });
      });
    }
  });

  function find(id) {
    id = Number(id);
    return shown.concat(allUsers).filter(function (u) { return u.userId === id; })[0];
  }

  /* fresh list from the server (after every change), then the filtered table */
  function refresh(keep) {
    return SS.api.get("/api/users" + SS.api.qs({ pageSize: 500 })).then(function (r) {
      allUsers = r.items;
      return apply(keep);
    });
  }

  function filters() {
    return { search: SS.$("#f-search").value.trim(), role: SS.$("#f-role").value, status: SS.$("#f-status").value };
  }

  /* the filters run on the server (search = name, email or phone; role name; status) */
  function apply(keep) {
    var f = filters(), my = ++seq;
    var none = !f.search && !f.role && !f.status;
    var rows = none ? Promise.resolve({ items: allUsers })
                    : SS.api.get("/api/users" + SS.api.qs({ search: f.search, role: f.role, status: f.status, pageSize: 500 }));
    return rows.then(function (r) {
      if (my !== seq) return;   // a newer search is running
      shown = r.items;
      SS.$("#u-count").textContent = "Users (" + shown.length + ")";
      table.update(shown, keep === true);
    });
  }
  var timer = null;
  function applyLater() { clearTimeout(timer); timer = setTimeout(function () { apply().catch(SS.api.toastError); }, 250); }
  function applyNow() { clearTimeout(timer); apply().catch(SS.api.toastError); }

  /* ----- View ----- */
  function viewUser(u) {
    SS.ui.modal({
      title: "User Details",
      body: '<div class="center"><div class="avatar" style="width:64px;height:64px;font-size:22px;margin:0 auto 8px">' + SS.initials(u.fullName) + "</div><h2>" + SS.esc(u.fullName) + "</h2>" +
            '<p class="muted small">' + SS.esc(u.email) + "</p></div>" +
            '<dl class="kv mt-lg"><dt>User ID</dt><dd>' + SS.esc(u.code) + "</dd><dt>Phone</dt><dd>" + SS.esc(u.phone || "-") + "</dd><dt>Role</dt><dd>" + SS.esc(u.role) +
            "</dd><dt>Status</dt><dd>" + SS.ui.badge(u.status) + "</dd><dt>Created On</dt><dd>" + SS.esc(u.createdOn) + "</dd></dl>",
      buttons: [{ label: "Close", cls: "btn-outline" }, { label: "Edit User", onClick: function () { setTimeout(function () { userForm(u); }, 0); } }]
    });
  }

  /* server field errors ("Email: Email already exists") under the matching inputs */
  var USER_FIELDS = { Name: "uf-name", Email: "uf-email", Phone: "uf-phone", Role: "uf-role" };

  /* ----- Add / Edit user form ----- */
  function userForm(u) {
    var isEdit = !!u;
    // Rules for this form: used live while typing (SS.ui.live) and again on submit (the server checks them again)
    function formRules1(root) {
      return [
      { id: "uf-name", label: "Name", rule: function (v) { return SS.V.name(v) ? "" : "Only letters and single spaces, 3-50 characters"; } },
      { id: "uf-email", label: "Email", rule: function (v) {
        if (!SS.V.email(v)) return "Enter a valid email (name@domain.com)";
        return allUsers.some(function (x) { return x.email.toLowerCase() === v.toLowerCase() && (!u || x.userId !== u.userId); }) ? "Email already exists" : ""; } },
      { id: "uf-phone", label: "Phone", rule: function (v) { return SS.V.phone(v) ? "" : "Exactly 10 digits, starting with 6, 7, 8 or 9"; } },
      { id: "uf-role", label: "Role" }
    ];
    }
    SS.ui.modal({
      live: formRules1,
      title: isEdit ? "Edit User" : "Add New User",
      body: '<div class="form-grid">' +
        '<div class="field full"><label>Full Name <span class="req">*</span></label><input class="input" id="uf-name" value="' + SS.esc(u ? u.fullName : "") + '"></div>' +
        '<div class="field"><label>Email <span class="req">*</span></label><input class="input" id="uf-email" value="' + SS.esc(u ? u.email : "") + '" placeholder="name@company.com"></div>' +
        '<div class="field"><label>Phone Number <span class="req">*</span></label><input class="input" id="uf-phone" value="' + SS.esc(u ? u.phone : "") + '" placeholder="10 digits"></div>' +
        '<div class="field"><label>Role <span class="req">*</span></label><select class="select" id="uf-role"' + (u && u.role === "Super Admin" ? " disabled" : "") + '><option value="">Select role</option>' +
          ROLES.map(function (r) { return "<option " + (u && u.role === r ? "selected" : "") + ">" + SS.esc(r) + "</option>"; }).join("") + "</select>" +
          (u && u.role === "Super Admin" ? '<span class="small muted">A Super Admin role cannot be removed.</span>' : "") + "</div>" +
        "</div>" + (isEdit ? "" : '<p class="small muted mt">After the account is created the login credentials go to the user (demo: the temporary password is shown on screen).</p>'),
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: isEdit ? "Save Changes" : "Create User", id: "uf-submit", onClick: function (close, root) {
        var ok = SS.ui.validate(root, formRules1(root));
        if (!ok) return false;
        var role = SS.$("#uf-role", root).value;
        var body = { fullName: SS.$("#uf-name", root).value.trim(), email: SS.$("#uf-email", root).value.trim(), phone: SS.$("#uf-phone", root).value.trim(),
                     roleId: isEdit && u.role === "Super Admin" ? u.roleId : (roleIds[role] || null) };   // a Super Admin keeps the role (server rule too)
        var btn = SS.$("#uf-submit", root);
        if (isEdit) {
          SS.api.busy(btn, SS.api.put("/api/users/" + u.userId, body)).then(function (saved) {
            close();
            SS.ui.toast(saved.fullName + " updated");
            return refresh(true);
          }).catch(function (err) { SS.api.fieldErrors(root, err, USER_FIELDS); });
        } else {
          SS.api.busy(btn, SS.api.post("/api/users", body)).then(function (r) {
            close();
            loginDetails(r.user, r.temporaryPassword, "User Created", true);   // popup only after a successful save
            return refresh(false);
          }).catch(function (err) { SS.api.fieldErrors(root, err, USER_FIELDS); });   // creation failed: the form stays open
        }
        return false;
      } }]
    });
  }

  /* ----- Popup after Add User / Reset Password (no email is sent by this app) -----
     created = true: the headline says the credentials were sent to the user's email; the temporary password stays
     visible in a small "Demo only" box so the user can still log in. Reset: the Super Admin shares it in person. */
  function loginDetails(u, pw, title, created) {
    var loginPage = new URL(SS.root() + "login.html", window.location.href).href;   // the frontend's own login page
    var text = "SecureShift login\nEmail: " + u.email + "\nTemporary password: " + pw + "\nLogin page: " + loginPage + "\nPlease change the password after the first login.";
    var account = '<dl class="kv mt"><dt>Name</dt><dd>' + SS.esc(u.fullName) + "</dd><dt>Role</dt><dd>" + SS.esc(u.role) +
            "</dd><dt>Email (login)</dt><dd>" + SS.esc(u.email) + "</dd>";
    SS.ui.modal({
      title: title,
      body: created
        ? '<div id="login-details"><div class="center"><div class="modal-icon">' + SS.icon("checkCircle", "ic-lg") + "</div>" +
            '<p id="created-msg"><b>User created successfully.</b> Login credentials have been sent to the user\'s email.</p></div>' + account + "</dl>" +
            '<div class="demo-box mt" id="demo-temp"><small>Demo only: temporary password</small><b class="mono" id="temp-pw">' + SS.esc(pw) + "</b></div></div>"
        : '<div id="login-details"><div class="center"><div class="modal-icon">' + SS.icon("lock", "ic-lg") + "</div>" +
            "<p>Share these login details with <b>" + SS.esc(u.fullName) + "</b> yourself (in person, phone or chat).</p></div>" + account +
            '<dt>Temporary password</dt><dd><b class="mono" id="temp-pw">' + SS.esc(pw) + "</b></dd></dl>" +
            '<p class="small muted mt">The password is shown only once. The user should change it on the Profile page after the first login.</p></div>',
      buttons: [
        { label: "Copy Details", cls: "btn-outline", id: "copy-details", onClick: function () { SS.ui.copy(text); SS.ui.toast("Login details copied", "check"); return false; } },
        { label: "Done", id: "details-ok" }
      ]
    });
  }

  /* ----- Reset password: a new temporary password from the server ----- */
  function resetPassword(u) {
    SS.api.post("/api/users/" + u.userId + "/reset-password").then(function (r) {
      loginDetails(r.user, r.temporaryPassword, "Password Reset");
      return refresh(true);
    }).catch(SS.api.toastError);
  }

  /* ----- Change role ----- */
  function editRole(u) {
    if (u.role === "Super Admin") { SS.ui.toast("A Super Admin role cannot be removed or changed", "alert"); return; }
    SS.ui.modal({
      title: "Edit User Role",
      body: '<p class="small muted">Change the role for <b>' + SS.esc(u.fullName) + "</b>. The new permissions apply on their next login.</p>" +
            '<div class="field mt"><label>Current Role</label><input class="input" value="' + SS.esc(u.role) + '" disabled></div>' +
            '<div class="field mt"><label>New Role <span class="req">*</span></label><select class="select" id="er-role" title="You can promote a user to Super Admin">' +
            ROLES.map(function (r) { return "<option " + (r === u.role ? "selected" : "") + ">" + SS.esc(r) + "</option>"; }).join("") + "</select></div>" +
            '<div class="field mt"><label>Reason</label><input class="input" id="er-reason" placeholder="Optional"></div>',
      buttons: [{ label: "Cancel", cls: "btn-outline" }, { label: "Update Role", id: "er-submit", onClick: function (close, root) {
        var nr = SS.$("#er-role", root).value;
        if (nr === u.role) { SS.ui.toast("Role is unchanged", "info"); return false; }
        SS.api.busy(SS.$("#er-submit", root), SS.api.post("/api/users/" + u.userId + "/role", { roleId: roleIds[nr], reason: SS.$("#er-reason", root).value.trim() }))
          .then(function (saved) {
            close();
            SS.ui.toast(saved.fullName + " is now " + saved.role);
            return refresh(true);
          }).catch(function (err) { SS.api.fieldErrors(root, err, { Role: "er-role", Reason: "er-reason" }); });
        return false;
      } }]
    });
  }

  /* ----- Activate / Deactivate ----- */
  function toggleStatus(u) {
    var deactivate = u.status === "Active";
    if (u.role === "Super Admin" && deactivate) { SS.ui.toast("A Super Admin cannot be deactivated or removed", "alert"); return; }
    SS.ui.confirm({
      title: deactivate ? "Confirm Deactivation" : "Confirm Activation",
      message: "Are you sure you want to " + (deactivate ? "deactivate" : "activate") + " <b>" + SS.esc(u.fullName) + "</b>?",
      note: deactivate ? "The user will not be able to log in to the platform until activated." : "The user will be able to log in again.",
      okLabel: deactivate ? "Deactivate" : "Activate",
      onOk: function () {
        SS.api.post("/api/users/" + u.userId + "/status", { active: !deactivate }).then(function (saved) {
          SS.ui.toast(saved.fullName + " " + (deactivate ? "deactivated" : "activated"));
          return refresh(true);
        }).catch(SS.api.toastError);
      }
    });
  }

  SS.$("#filter-form").addEventListener("submit", function (e) { e.preventDefault(); applyNow(); });
  SS.$("#f-role").addEventListener("change", applyNow);
  SS.$("#f-status").addEventListener("change", applyNow);
  SS.$("#f-search").addEventListener("input", applyLater);
  SS.$("#btn-clear").addEventListener("click", function () { SS.$("#filter-form").reset(); applyNow(); });
  SS.$("#btn-add").addEventListener("click", function () { userForm(null); });

  Promise.all([SS.api.get("/api/users/roles"), refresh(false)]).then(function (res) {
    ROLES = res[0].map(function (r) { roleIds[r.roleName] = r.roleId; return r.roleName; });
    var f = SS.$("#f-role"), cur = f.value;
    f.innerHTML = '<option value="">All Roles</option>' + ROLES.map(function (r) { return "<option>" + SS.esc(r) + "</option>"; }).join("");
    f.value = cur;
    if (SS.param("add")) userForm(null);
  }).catch(SS.api.toastError);
})();
