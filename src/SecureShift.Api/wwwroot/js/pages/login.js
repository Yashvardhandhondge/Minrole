/* =========================================================
   SecureShift - login.js  (login.html)
   1. Enter email + password (checked here AND on the server)
   2. POST /api/auth/login -> a JWT token + the user (role, home page)
   3. A temporary password must be changed first (Profile > Change Password); otherwise go to the role's dashboard
      (Cloud Admin / Company Reviewer -> Governance, Super Admin / Admin / Architect / Executive -> Modernization)
   ========================================================= */
(function () {
  "use strict";

  SS.$("#logo-mark").innerHTML = SS.icon("shieldCheck", "ic-lg");
  SS.$("#ic-mail").outerHTML = SS.icon("mail");
  SS.$("#ic-lock").outerHTML = SS.icon("lock");
  SS.$("#ic-arrow").outerHTML = SS.icon("arrowRight");
  SS.$("#pw-toggle").innerHTML = SS.icon("eye");
  SS.$("#auth-foot").innerHTML =
    "<span>" + SS.icon("lock") + "Secure Authentication</span><span>" + SS.icon("users") + "RBAC</span><span>" + SS.icon("shield") + "Governance</span>";

  // remembered email (a UI preference, the only thing kept in localStorage)
  var remembered = SS.store.get("rememberEmail", "");
  if (remembered) { SS.$("#email").value = remembered; SS.$("#remember").checked = true; }

  function showAlert(msg) {
    SS.$("#login-alert").innerHTML = '<div class="alert-box">' + SS.icon("alert") + "<span>" + SS.esc(msg) + "</span></div>";
  }

  // a message from the last page: "Your account is no longer active ...", "Your session has ended ..."
  var flash = SS.flash.take();
  if (flash) showAlert(flash);
  else if (SS.param("expired")) showAlert("Please log in to continue.");

  // already logged in (token still valid)? go to the dashboard
  var current = SS.session.get();
  if (current && SS.session.token() && !SS.param("expired") && !flash) {
    SS.api.get("/api/auth/me").then(function (me) {
      var s = SS.session.update(me);
      SS.go(s.mustChangePassword ? "profile.html?tab=password&forced=1" : s.home);
    }).catch(function () { SS.session.end(); });
  }

  SS.$("#pw-toggle").addEventListener("click", function () {
    var pw = SS.$("#password");
    pw.type = pw.type === "password" ? "text" : "password";
  });

  // No email is sent: the Super Admin (or, for a company login, the Cloud Admin) resets the password
  SS.$("#forgot").addEventListener("click", function () {
    SS.ui.modal({
      title: "Forgot Password",
      body: '<p class="muted">Please contact your <b>Super Admin</b> (company logins: your <b>SecureShift Cloud Admin</b>).</p>' +
            '<p class="muted small mt">They will reset your password and give you a temporary password directly. You change it at the next login.</p>',
      buttons: [{ label: "OK", id: "forgot-ok" }]
    });
  });

  SS.$("#login-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var email = SS.$("#email").value.trim().toLowerCase();
    var pw = SS.$("#password").value;
    if (!email || !pw) { showAlert("Please enter your email and password."); return; }
    if (!/^\S+@\S+\.\S+$/.test(email)) { showAlert("Please enter a valid email address."); return; }

    var btn = SS.$("#btn-login");
    btn.disabled = true;
    btn.textContent = "Signing in...";
    SS.api.post("/api/auth/login", { email: email, password: pw }).then(function (r) {
      if (SS.$("#remember").checked) SS.store.set("rememberEmail", email); else SS.store.remove("rememberEmail");
      SS.session.start(r);
      var s = SS.session.get();
      if (r.hashUpgraded) SS.flash.set("Your password was stored in an old format; it has been upgraded to the new secure format.");
      SS.go(s.mustChangePassword ? "profile.html?tab=password&forced=1" : s.home);   // role-specific dashboard
    }).catch(function (err) {
      btn.disabled = false;
      btn.innerHTML = 'LOGIN <span id="ic-arrow"></span>';
      SS.$("#ic-arrow").outerHTML = SS.icon("arrowRight");
      showAlert(err.message);
    });
  });
})();
