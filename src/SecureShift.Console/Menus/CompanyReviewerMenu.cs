using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;
using SecureShift.Data.Models.Generated;

namespace SecureShift.ConsoleApp.Menus;

/// <summary>
/// Company Reviewer (migration V002): a person FROM the customer company. Sees ONLY their own company's
/// reports that the Cloud Admin sent (dashboard, reports, report detail with fix-first list, findings and the
/// generated least-privilege roles, read-only) and accepts or rejects each report once (final).
/// All the company filtering happens in CompanyPortalService (the menu never passes a company id).
/// </summary>
public sealed class CompanyReviewerMenu(ConsoleUi ui, MenuRunner runner, ProfileMenu profile, CompanyPortalService portal, GovernanceService gov)
{
    public Task RunAsync(Session session) =>
        runner.RunAsync(session, "Company Reviewer · Cloud Governance", async me =>
        {
            var company = await portal.MyCompanyAsync(me.UserId);
            var waiting = (await portal.ReportsAsync(me.UserId)).Count(r => r.Status == ReportStatus.Sent);
            var unread = await gov.UnreadCountAsync(me.UserId);
            ui.WriteLine($"Company: {company.CompanyName} · you only see reports of {company.CompanyName}");
            return (IReadOnlyList<MenuItem>)
            [
                new("Dashboard", DashboardAsync),
                new($"Reports ({waiting} waiting for your decision)", m => ReportsAsync(session, m)),
                new($"Notifications ({unread} unread)", NotificationsAsync),
                .. profile.CommonItems(session),
            ];
        }, topLevel: true);

    /* ------------------------------------------------------------------ dashboard */

    private async Task DashboardAsync(User me)
    {
        var d = await portal.DashboardAsync(me.UserId);
        ui.Section($"{d.Company.CompanyName} - Cloud Governance overview");
        ui.WriteLine($"Welcome, {me.FullName}. This is the access review SecureShift made for {d.Company.CompanyName} (Azure tenant {d.Company.TenantId ?? "-"}).");
        if (d.LatestReport is null)
        {
            ui.WriteLine("No report has been sent to your company yet. You will get a notification when it is ready.");
            return;
        }
        var r = d.LatestReport;
        ui.KeyValues([
            ("Latest report", $"{r.Code} · {r.Status}{(r.Status == ReportStatus.Sent ? " (waiting for your decision)" : "")}"),
            ("Sent", $"{Fmt.DateTime(r.SentAt)} by {r.SentByNavigation?.FullName ?? "-"}"),
            ("Analysis", $"{r.Analysis.Code} · {Fmt.Date(r.Analysis.PeriodFrom)} - {Fmt.Date(r.Analysis.PeriodTo)} ({r.Analysis.PeriodDays} days)"),
            ("Identities analysed", r.IdentityCount.ToString()),
            ("Average score", Fmt.Dec2(r.AvgScore) + " (lower is better)"),
            ("High-risk unused permissions", r.HighRiskCount.ToString()),
            ("Reports waiting for you", d.WaitingForDecision.ToString()),
        ]);
        ui.Section("Identities by risk");
        var max = Math.Max(d.High, Math.Max(d.Medium, d.Low));
        ui.Table(["Risk", "Identities", ""],
        [
            ["High (70-100)", d.High.ToString(), ConsoleUi.Bar(d.High, max)],
            ["Medium (40-69)", d.Medium.ToString(), ConsoleUi.Bar(d.Medium, max)],
            ["Low (0-39)", d.Low.ToString(), ConsoleUi.Bar(d.Low, max)],
        ], 1);
        ui.Section("Top 5 identities to fix");
        IdentityTable(d.Top5);
    }

    private void IdentityTable(IReadOnlyList<VwIdentityRisk> rows) =>
        ui.Table(["Identity", "User Name", "Type", "Current Role", "Scope", "Granted", "Used", "Score", "Risk"],
            rows.Select(r => (IReadOnlyList<string>)[Fmt.Cut(r.DisplayName, 28), Fmt.Cut(r.UserName, 24), r.IdentityType ?? "", Fmt.Cut(r.AssignedRole, 22),
                Fmt.Cut(r.ScopeName ?? r.Scope, 16), Fmt.Indian(r.GrantedCount ?? 0), Fmt.Indian(r.UsedCount ?? 0), (r.RiskScore ?? 0).ToString(), r.RiskLevel ?? ""]).ToList(),
            5, 6, 7);

    /* ------------------------------------------------------------------ reports */

    private async Task ReportsAsync(Session session, User me)
    {
        while (true)
        {
            var reports = await portal.ReportsAsync(me.UserId);
            ui.Section("Reports sent to your company");
            if (reports.Count == 0)
            {
                ui.WriteLine("No report has been sent to your company yet.");
                return;
            }
            ui.Table(["#", "Report ID", "Sent", "Analysis", "Period", "Identities", "Avg Score", "High-Risk", "Status"],
                reports.Select((r, i) => (IReadOnlyList<string>)[(i + 1).ToString(), r.Code, Fmt.DateOf(r.SentAt ?? r.GeneratedAt), r.Analysis.Code,
                    $"{Fmt.Date(r.Analysis.PeriodFrom)} - {Fmt.Date(r.Analysis.PeriodTo)}", r.IdentityCount.ToString(), Fmt.Dec2(r.AvgScore), r.HighRiskCount.ToString(), r.Status]).ToList(),
                0, 5, 6, 7);
            ui.WriteLine("Type a row number to open a report (and accept or reject it), or 0 back");
            var answer = ui.Ask("Choose: ");
            if (answer == "0") return;
            var row = ListNav.RowIndex(answer, reports.Count);
            if (row < 0)
            {
                ui.Error($"Type a number from 0 to {reports.Count}.");
                continue;
            }
            await runner.SafeRunAsync(() => ReportDetailAsync(session, me, reports[row].ReportId));
            if (session.Ended) return;
        }
    }

    private async Task ReportDetailAsync(Session session, User me, int reportId)
    {
        while (true)
        {
            var d = await portal.ReportAsync(me.UserId, reportId);
            var r = d.Report;
            ui.Section($"Cloud Governance Report {r.Code} · {r.Analysis.Company.CompanyName} · {r.Status}");
            ui.KeyValues([
                ("Analysis", $"{r.Analysis.Code} · {Fmt.Date(r.Analysis.PeriodFrom)} - {Fmt.Date(r.Analysis.PeriodTo)} ({r.Analysis.PeriodDays} days of Azure Activity Log)"),
                ("Sent", $"{Fmt.DateTime(r.SentAt)} by {r.SentByNavigation?.FullName ?? "-"} (SecureShift Cloud Admin)"),
                ("Identities", r.IdentityCount.ToString()), ("Average score", Fmt.Dec2(r.AvgScore)), ("High-risk unused", r.HighRiskCount.ToString()),
            ]);
            ui.WriteLine("Fix First:");
            for (var i = 0; i < d.FixFirst.Count; i++)
                ui.WriteLine($"  {i + 1}. {d.FixFirst[i].DisplayName} ({d.FixFirst[i].UserName}) - score {d.FixFirst[i].RiskScore} ({d.FixFirst[i].AssignedRole} on {d.FixFirst[i].ScopeName ?? d.FixFirst[i].Scope})");
            var max = Math.Max(d.High, Math.Max(d.Medium, d.Low));
            ui.Table(["Band", "Identities", ""], [["High (70-100)", d.High.ToString(), ConsoleUi.Bar(d.High, max)], ["Medium (40-69)", d.Medium.ToString(), ConsoleUi.Bar(d.Medium, max)], ["Low (0-39)", d.Low.ToString(), ConsoleUi.Bar(d.Low, max)]], 1);
            ui.WriteLine($"Findings: {d.Findings.Count} unused high-risk permissions · " +
                         string.Join(" · ", GovernanceService.Categories.Select(c => $"{c} {d.Findings.Count(f => f.Category == c)}")));
            ui.WriteLine($"Generated least-privilege roles: {d.Roles.Count} (read-only)");
            if (r.Status == ReportStatus.Sent) ui.WriteLine("Your decision: not given yet. Accept the report, or reject it with a reason.");
            else ui.WriteLine($"Decision: {r.Status} by {r.DecidedByNavigation?.FullName ?? "-"} on {Fmt.DateTime(r.DecidedAt)}" +
                              (r.DecisionComment is null ? "" : $" · \"{r.DecisionComment}\"") + " (final)");

            ui.WriteLine("  1. View the findings");
            ui.WriteLine("  2. View the generated least-privilege roles");
            if (r.Status == ReportStatus.Sent)
            {
                ui.WriteLine("  3. Accept the report");
                ui.WriteLine("  4. Reject the report (a reason is required)");
            }
            ui.WriteLine("  0. Back");
            var c = ui.Ask("Choose: ");
            switch (c)
            {
                case "0": return;
                case "1": FindingsTable(d.Findings); break;
                case "2": RolesView(d.Roles); break;
                case "3" or "4" when r.Status == ReportStatus.Sent:
                    var accept = c == "3";
                    var comment = ui.AskValid(accept ? "Comment (optional, max 500)" : "Reason for rejection (at least 5 characters)",
                        v => v.Length > 500 ? "Max 500 characters" : !accept && v.Length < 5 ? CompanyPortalService.RejectReasonMessage : "", "");
                    ui.WriteLine("This decision cannot be changed later.");
                    if (!ui.AskYesNo($"{(accept ? "Accept" : "Reject")} report {r.Code} for {r.Analysis.Company.CompanyName}?"))
                    {
                        ui.Info("No decision was saved.");
                        break;
                    }
                    var decided = await portal.DecideAsync(me.UserId, r.ReportId, accept, comment);
                    ui.Ok($"{decided.Code} {decided.Status.ToLowerInvariant()}. SecureShift was notified.");
                    break;
                default: ui.Error("Unknown choice."); break;
            }
            if (session.Ended) return;
        }
    }

    private void FindingsTable(IReadOnlyList<Finding> findings)
    {
        ui.Section($"Findings - unused high-risk permissions ({findings.Count})");
        if (findings.Count == 0)
        {
            ui.WriteLine("None.");
            return;
        }
        ui.Table(["ID", "Identity", "Unused High-Risk Action", "Category", "Last Used", "Current Role", "Severity"],
            findings.Select(f => (IReadOnlyList<string>)[f.Code ?? "", Fmt.Cut(f.Identity.DisplayName, 26), f.Action, f.Category,
                f.LastUsed is null ? "Never" : Fmt.Date(f.LastUsed.Value), Fmt.Cut(f.GrantedByRole, 20), f.Severity]).ToList());
    }

    private void RolesView(IReadOnlyList<GeneratedRole> roles)
    {
        ui.Section($"Generated least-privilege roles ({roles.Count}) - read-only, your Azure admin can create them with the Azure CLI");
        if (roles.Count == 0)
        {
            ui.WriteLine("None.");
            return;
        }
        foreach (var r in roles)
        {
            ui.WriteLine($"  {r.RoleName}  ·  for {r.Identity.DisplayName} ({r.Identity.UserName})  ·  replaces {r.OriginalRole}  ·  scope {r.AssignableScope}  ·  {GovernanceService.RoleActions(r).Count} actions");
            foreach (var line in GovernanceService.RoleJson(r).Split('\n')) ui.WriteLine("      " + line.TrimEnd('\r'));
        }
        ui.WriteLine("  Azure CLI: az role definition create --role-definition <role name>.json");
    }

    /* ------------------------------------------------------------------ notifications */

    private async Task NotificationsAsync(User me)
    {
        var list = await gov.NotificationsAsync(me.UserId);
        ui.Section("Notifications");
        if (list.Count == 0)
        {
            ui.WriteLine("No notifications.");
            return;
        }
        foreach (var n in list) ui.WriteLine($"  {(n.IsRead ? " " : "*")} {n.Message}   ({Fmt.DateTime(n.CreatedAt)})");
        ui.WriteLine("  (* = unread)");
        if (list.Any(n => !n.IsRead) && ui.AskYesNo("Mark all read?"))
            ui.Ok($"All notifications marked as read ({await gov.MarkAllReadAsync(me.UserId)}).");
    }
}
