/* =========================================================
   SecureShift - landing.js  (index.html)
   ========================================================= */
(function () {
  "use strict";

  // fill icons
  SS.$("#logo-mark").innerHTML = SS.icon("shieldCheck");
  SS.$$("[data-icon]").forEach(function (el) {
    el.innerHTML = SS.icon(el.getAttribute("data-icon"), el.classList.contains("pc-icon") ? "ic-lg" : "");
  });

  // trust strip
  var trust = [
    ["cloud", "Cloud Governance", "Permission visibility"],
    ["network", "App Intelligence", "Dependency insights"],
    ["shield", "Secure by Design", "Offline, local analysis"]
  ];
  SS.$("#trust").innerHTML = trust.map(function (t) {
    return "<div>" + SS.icon(t[0], "ic-lg") + "<span><b>" + t[1] + "</b>" + t[2] + "</span></div>";
  }).join("");

  // features
  var features = [
    ["users", "Over-Privilege Score", "See every identity's granted vs used access as one 0-100 score."],
    ["key", "Least-Privilege Roles", "Generate minimal custom role JSON from real activity."],
    ["network", "Digital Twin", "Visual graph of apps, APIs, databases and services."],
    ["play", "What-if Simulation", "Estimate risk, cost and timeline before migrating."]
  ];
  SS.$("#features").innerHTML = features.map(function (f) {
    return '<div class="feature"><div class="ic-box">' + SS.icon(f[0]) + "</div><h3>" + f[1] + "</h3><p>" + f[2] + "</p></div>";
  }).join("");

  // products dropdown
  var dd = SS.$("#products-dd");
  SS.$("#products-btn").addEventListener("click", function (e) { e.stopPropagation(); dd.classList.toggle("open"); });
  document.addEventListener("click", function () { dd.classList.remove("open"); });

  // if already logged in, Login button goes straight to the dashboard
  var s = SS.session.get();
  if (s) {
    var btn = SS.$("#nav-login");
    btn.textContent = "Go to Dashboard";
    btn.setAttribute("href", s.home);
  }

  // Book an Appointment: POST /api/appointments (public, no login) saves it in dev."Appointments";
  // the Modernization Admin sees it on modernization/appointments.html. Checked here AND on the server.
  var PRODUCT_OPTIONS = ["Cloud Governance", "Application Modernization - EMDT", "Both"];
  var FIELD_IDS = { "Full Name": "ap-name", "Work Email": "ap-email", "Product": "ap-product", "Preferred Date": "ap-date" };
  function isoDay(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }

  function rules() {
    var today = isoDay(new Date());
    var last = new Date(); last.setDate(last.getDate() + 365);
    return [
      { id: "ap-name", label: "Full Name", rule: function (v) {
        if (!v) return "Full Name is required";
        return v.length >= 3 && v.length <= 100 && /^\p{L}[\p{L} .'-]*[\p{L}.]$/u.test(v) ? "" : "Letters, spaces and . ' - only, 3-100 characters";
      } },
      { id: "ap-email", label: "Work Email", rule: function (v) {
        if (!v) return "Work Email is required";
        if (v.length > 150) return "At most 150 characters";
        return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(v) ? "" : "Enter a valid email (name@domain.com)";
      } },
      { id: "ap-product", label: "Product", rule: function (v) { return PRODUCT_OPTIONS.indexOf(v) > -1 ? "" : "Choose a product"; } },
      { id: "ap-date", label: "Preferred Date", rule: function (v) {
        if (!v) return "Preferred Date is required";
        if (v < today) return "The date cannot be in the past";
        return v > isoDay(last) ? "Choose a date within the next 12 months" : "";
      } }
    ];
  }

  // the server answers 400 with one line per field ("Work Email: Enter a valid email ..."): show each under its field
  function showServerErrors(root, err) {
    var other = [];
    (err.errors && err.errors.length ? err.errors : [err.message]).forEach(function (line) {
      var i = String(line).indexOf(": ");
      var id = i > -1 ? FIELD_IDS[line.slice(0, i)] : null;
      var el = id ? SS.$("#" + id, root) : null;
      if (!el) { other.push(line); return; }
      el.classList.add("invalid");
      var e = document.createElement("div");
      e.className = "error-text"; e.textContent = line.slice(i + 2);
      (el.closest(".field") || el.parentNode).appendChild(e);
    });
    SS.$("#ap-alert", root).innerHTML = other.length
      ? '<div class="alert-box">' + SS.icon("alert") + "<span>" + SS.esc(other.join(" ")) + "</span></div>" : "";
  }

  SS.$("#btn-appointment").addEventListener("click", function () {
    var m = SS.ui.modal({
      title: "Book an Appointment",
      body:
        '<div id="ap-alert"></div>' +
        '<div class="form-grid">' +
        '<div class="field full"><label for="ap-name">Full Name <span class="req">*</span></label><input class="input" id="ap-name" maxlength="100" placeholder="Your name" autocomplete="name"></div>' +
        '<div class="field full"><label for="ap-email">Work Email <span class="req">*</span></label><input class="input" id="ap-email" type="email" maxlength="150" placeholder="name@company.com" autocomplete="email"></div>' +
        '<div class="field"><label for="ap-product">Product <span class="req">*</span></label><select class="select" id="ap-product">' +
          PRODUCT_OPTIONS.map(function (p) { return "<option>" + SS.esc(p) + "</option>"; }).join("") + "</select></div>" +
        '<div class="field"><label for="ap-date">Preferred Date <span class="req">*</span></label><input class="input" type="date" id="ap-date" min="' + isoDay(new Date()) + '"></div>' +
        "</div>",
      live: rules,
      buttons: [
        { label: "Cancel", cls: "btn-outline" },
        { label: "Book Demo", id: "ap-submit", onClick: function (close, root) {
          SS.$("#ap-alert", root).innerHTML = "";
          if (!SS.ui.validate(root, rules())) return false;
          var btn = SS.$("#ap-submit", root);
          btn.disabled = true; btn.textContent = "Saving...";
          SS.api.post("/api/appointments", {
            fullName: SS.$("#ap-name", root).value.trim(),
            workEmail: SS.$("#ap-email", root).value.trim(),
            product: SS.$("#ap-product", root).value,
            preferredDate: SS.$("#ap-date", root).value
          }).then(function (r) {
            close();   // only now: the server has saved it (201)
            SS.ui.modal({
              title: "Appointment booked",
              body: '<div class="center"><div class="modal-icon">' + SS.icon("checkCircle", "ic-lg") + "</div>" +
                    '<p id="ap-success">' + SS.esc(r.message) + "</p>" +
                    '<p class="muted small mt">Reference #' + r.appointmentId + "</p></div>",
              buttons: [{ label: "OK", id: "ap-ok" }]
            });
          }).catch(function (err) {
            btn.disabled = false; btn.textContent = "Book Demo";
            showServerErrors(root, err);
          });
          return false;   // the modal stays open until the server answers
        } }
      ]
    });
    return m;
  });
})();
