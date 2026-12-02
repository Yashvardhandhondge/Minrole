/* =========================================================
   SecureShift - governance.js   display helpers of the Cloud Governance pages
   (was the top of js/data/governance-data.js; the DATA now comes from the API, see js/api.js)
   ========================================================= */
window.SS = window.SS || {};

(function (SS) {
  "use strict";
  SS.GOV = SS.GOV || {};

  /* identity score -> risk level (same rule as the server: GovernanceScoring.RiskOf) */
  SS.GOV.riskOf = function (score) { return score >= 70 ? "HIGH" : score >= 40 ? "MEDIUM" : "LOW"; };

  /* company average score -> risk band (GovernanceScoring.RiskBand) */
  SS.GOV.riskBand = function (avg) { return avg >= 60 ? "HIGH" : avg >= 40 ? "MEDIUM" : "LOW"; };

  /* "Rahul Verma" + "rahul.verma" (an identity row from the API: displayName, userName) */
  SS.GOV.identityCell = function (row) {
    return "<b>" + SS.esc(row.displayName || row.identityName || "") + '</b><div class="small muted mono">' + SS.esc(row.userName || "") + "</div>";
  };
})(window.SS);
