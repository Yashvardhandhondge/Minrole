/* =========================================================
   SecureShift - config.js   Loaded FIRST on every page (before core.js).
   The ONE place that says where the backend (the SecureShift Web API) is.
   The pages are plain HTML/CSS/JS: any static server can serve this folder (run\start-frontend.bat on
   http://localhost:5500, VS Code Live Server, python -m http.server 5500 ...). Every API call goes to
   API_BASE + "/api/...". The API must allow this page's origin (backend appsettings.json: Cors:AllowedOrigins).
   ========================================================= */
window.SS_CONFIG = { API_BASE: "http://localhost:5080" };
