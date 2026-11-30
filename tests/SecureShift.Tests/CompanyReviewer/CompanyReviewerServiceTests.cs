using Microsoft.EntityFrameworkCore;
using Npgsql;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;

namespace SecureShift.Tests.CompanyReviewer;

/// <summary>
/// Company Reviewer (migration V002), service level, on a fresh database.
/// The most important rule: a reviewer can NEVER see or decide another company's report (these tests try).
/// Seed after V002: Rohan Iyer (UserId 26) reviews Northwind Traders (CompanyId 1); RPT-1110 (Northwind) is Sent,
/// RPT-1103 (Northwind) is Draft, RPT-1027 (Contoso, CompanyId 2) and RPT-1020 (Fabrikam) are Draft.
/// </summary>
public class CompanyReviewerSeedTests(FreshDatabase db) : IClassFixture<FreshDatabase>
{
    private const int Aarav = 25, Rohan = 26;
    private CompanyPortalService Portal => db.Get<CompanyPortalService>();
    private GovernanceService Gov => db.Get<GovernanceService>();

    private async Task<int> ReportIdAsync(string code)
    {
        await using var ctx = db.CreateContext();
        return await ctx.Reports.Where(r => r.Code == code).Select(r => r.ReportId).SingleAsync();
    }

    [Fact]
    public async Task Seeded_reviewer_sees_only_the_sent_reports_of_his_own_company()
    {
        var company = await Portal.MyCompanyAsync(Rohan);
        Assert.Equal("Northwind Traders", company.CompanyName);

        var reports = await Portal.ReportsAsync(Rohan);
        Assert.Equal(["RPT-1110"], reports.Select(r => r.Code));   // RPT-1103 is Northwind too, but still a Draft

        var dash = await Portal.DashboardAsync(Rohan);
        Assert.Equal("RPT-1110", dash.LatestReport!.Code);
        Assert.Equal(1, dash.WaitingForDecision);
        Assert.Equal(5, dash.Top5.Count);
        Assert.Equal(128, dash.High + dash.Medium + dash.Low);
        Assert.All(dash.Top5, i => Assert.Equal("AN-2026-1110", i.AnalysisCode));

        var detail = await Portal.ReportAsync(Rohan, await ReportIdAsync("RPT-1110"));
        Assert.Equal(3, detail.FixFirst.Count);
        Assert.Equal(37, detail.Findings.Count);
        Assert.Equal(5, detail.Roles.Count);
    }

    [Theory]
    [InlineData("RPT-1027")]   // Contoso Retail: another company
    [InlineData("RPT-1020")]   // Fabrikam Logistics: another company
    [InlineData("RPT-1103")]   // Northwind, but a Draft: not sent to the company yet
    public async Task Reviewer_cannot_open_or_decide_a_report_that_is_not_his(string code)
    {
        var id = await ReportIdAsync(code);
        Assert.Equal(CompanyPortalService.NotFound, (await Assert.ThrowsAsync<UserFacingException>(() => Portal.ReportAsync(Rohan, id))).Message);
        Assert.Equal(CompanyPortalService.NotFound, (await Assert.ThrowsAsync<UserFacingException>(() => Portal.DecideAsync(Rohan, id, true, null))).Message);
        Assert.Equal(CompanyPortalService.NotFound, (await Assert.ThrowsAsync<UserFacingException>(() => Portal.ReportAsync(Rohan, 99999))).Message);

        await using var ctx = db.CreateContext();
        Assert.Equal("Draft", await ctx.Reports.Where(r => r.Code == code).Select(r => r.Status).SingleAsync());
    }

    [Fact]
    public async Task Other_roles_cannot_use_the_company_portal()
    {
        foreach (var userId in new[] { Aarav, 1, 12, 13, 14 })   // Cloud Admin, Super Admin, Admin, Architect, Executive
            await Assert.ThrowsAsync<UserFacingException>(() => Portal.ReportsAsync(userId));
    }

    [Fact]
    public async Task Database_checks_a_reviewer_needs_a_company_and_nobody_else_has_one()
    {
        var noCompany = await Assert.ThrowsAsync<PostgresException>(() =>
            db.SqlAsync("UPDATE dev.\"Users\" SET \"CompanyId\" = NULL WHERE \"UserId\" = 26"));
        Assert.Equal("CK_Users_CompanyReviewer", noCompany.ConstraintName);
        var adminWithCompany = await Assert.ThrowsAsync<PostgresException>(() =>
            db.SqlAsync("UPDATE dev.\"Users\" SET \"CompanyId\" = 1 WHERE \"UserId\" = 25"));
        Assert.Equal("CK_Users_CompanyReviewer", adminWithCompany.ConstraintName);
        var rejectNoReason = await Assert.ThrowsAsync<PostgresException>(() =>
            db.SqlAsync("UPDATE dev.\"Reports\" SET \"Status\" = 'Rejected', \"DecidedBy\" = 26, \"DecidedAt\" = now(), \"DecisionComment\" = 'no' WHERE \"Code\" = 'RPT-1110'"));
        Assert.Equal("CK_Reports_RejectReason", rejectNoReason.ConstraintName);
    }

}

/// <summary>The Company Reviewer flow with writes (own fresh database, so the seed tests above stay exact).</summary>
public class CompanyReviewerFlowTests(FreshDatabase db) : IClassFixture<FreshDatabase>
{
    private const int Aarav = 25, Rohan = 26, Northwind = 1, Contoso = 2, Fabrikam = 3;
    private CompanyPortalService Portal => db.Get<CompanyPortalService>();
    private GovernanceService Gov => db.Get<GovernanceService>();

    [Fact]
    public async Task Cloud_Admin_creates_a_login_generates_sends_and_the_reviewer_accepts()
    {
        // validation like Add User, duplicate email refused
        var bad = await Assert.ThrowsAsync<UserFacingException>(() => Gov.CreateCompanyLoginAsync(Contoso, "M1", "not-an-email", "123", Aarav));
        Assert.Contains("Name: " + Validation.NameMessage, bad.Message);
        Assert.Contains("Email: " + Validation.EmailMessage, bad.Message);
        Assert.Contains("Phone: " + Validation.PhoneMessage, bad.Message);
        Assert.Contains(UserAdminService.EmailExistsMessage,
            (await Assert.ThrowsAsync<UserFacingException>(() => Gov.CreateCompanyLoginAsync(Contoso, "Some Body", "Rohan.Iyer@northwind.com", "9876501234", Aarav))).Message);

        // a report cannot be sent to a company without a login
        var draft = await Gov.GenerateReportAsync(Fabrikam, Aarav);
        Assert.Contains("has no active company login yet", (await Assert.ThrowsAsync<UserFacingException>(() => Gov.SendReportAsync(draft.ReportId, Aarav))).Message);

        var (meera, temp) = await Gov.CreateCompanyLoginAsync(Contoso, "Meera Joshi", "meera.joshi@contoso.com", "9876501234", Aarav);
        Assert.Matches("^Temp@[1-9][0-9]{3}x$", temp);
        Assert.Equal(("companyreviewer", Contoso, true, "Active"), (meera.Role.RoleCode, meera.CompanyId!.Value, meera.MustChangePassword, meera.Status));
        Assert.Equal(LoginStatus.Success, (await db.Get<AuthService>().LoginAsync("meera.joshi@contoso.com", temp)).Status);
        Assert.Empty(await Portal.ReportsAsync(meera.UserId));   // nothing sent yet (Contoso's RPT-1027 is a Draft)

        var report = await Gov.GenerateReportAsync(Contoso, Aarav);
        Assert.Equal("Draft", report.Status);
        var sent = await Gov.SendReportAsync(report.ReportId, Aarav);
        Assert.Equal(("Sent", Aarav), (sent.Status, sent.SentBy!.Value));
        Assert.Contains("already sent", (await Assert.ThrowsAsync<UserFacingException>(() => Gov.SendReportAsync(report.ReportId, Aarav))).Message);

        // Rohan (Northwind) still cannot see the Contoso report, Meera can
        await Assert.ThrowsAsync<UserFacingException>(() => Portal.ReportAsync(Rohan, report.ReportId));
        Assert.Equal([report.Code], (await Portal.ReportsAsync(meera.UserId)).Select(r => r.Code));

        var accepted = await Portal.DecideAsync(meera.UserId, report.ReportId, true, "");
        Assert.Equal(("Accepted", meera.UserId, (string?)null), (accepted.Status, accepted.DecidedBy!.Value, accepted.DecisionComment));
        Assert.Contains("already accepted", (await Assert.ThrowsAsync<UserFacingException>(() => Portal.DecideAsync(meera.UserId, report.ReportId, false, "changed my mind"))).Message);

        await using var ctx = db.CreateContext();
        Assert.True(await ctx.Notifications.AnyAsync(n => n.UserId == meera.UserId && n.Message == $"Report {report.Code} for Contoso Retail is ready for your review"));
        Assert.True(await ctx.Notifications.AnyAsync(n => n.UserId == Aarav && n.Message == $"Contoso Retail accepted {report.Code}"));
        var actions = await ctx.AuditLogs.Where(a => a.Target == report.Code || a.Target == "Meera Joshi").OrderBy(a => a.AuditLogId).Select(a => a.Action).ToListAsync();
        Assert.Equal(["Company Login Created", "Report Generated", "Report Sent", "Report Accepted"], actions.Where(a => a != "Logged In"));
    }

    [Fact]
    public async Task Reject_needs_a_reason_is_final_and_the_Cloud_Admin_resends_a_new_report()
    {
        // a fresh Northwind report, sent to Rohan (so this test does not depend on the seeded RPT-1110)
        var report = await Gov.SendReportAsync((await Gov.GenerateReportAsync(Northwind, Aarav)).ReportId, Aarav);
        Assert.Contains("can be re-sent", (await Assert.ThrowsAsync<UserFacingException>(() => Gov.ResendReportAsync(report.ReportId, Aarav))).Message);
        Assert.Equal(CompanyPortalService.RejectReasonMessage, (await Assert.ThrowsAsync<UserFacingException>(() => Portal.DecideAsync(Rohan, report.ReportId, false, " no "))).Message);

        var rejected = await Portal.DecideAsync(Rohan, report.ReportId, false, "Please re-check svc-github-ci, it is our break-glass pipeline");
        Assert.Equal("Rejected", rejected.Status);
        Assert.Contains("already rejected", (await Assert.ThrowsAsync<UserFacingException>(() => Portal.DecideAsync(Rohan, report.ReportId, true, null))).Message);

        var again = await Gov.ResendReportAsync(report.ReportId, Aarav);
        Assert.NotEqual(report.ReportId, again.ReportId);
        Assert.Equal(("Sent", report.AnalysisId), (again.Status, again.AnalysisId));

        await using var ctx = db.CreateContext();
        Assert.Equal("Rejected", await ctx.Reports.Where(r => r.ReportId == report.ReportId).Select(r => r.Status).SingleAsync());   // history kept
        Assert.True(await ctx.Notifications.AnyAsync(n => n.UserId == Aarav && n.Message.StartsWith($"Northwind Traders rejected {report.Code}: Please re-check")));
        Assert.True(await ctx.AuditLogs.AnyAsync(a => a.Action == "Report Re-sent" && a.Target == again.Code && a.Detail!.Contains("replaces " + report.Code)));
        Assert.Equal("Accepted", (await Portal.DecideAsync(Rohan, again.ReportId, true, "Thanks, fixed")).Status);
    }

    [Fact]
    public async Task Two_reviewers_deciding_at_the_same_time_only_one_decision_is_saved()
    {
        var (second, _) = await Gov.CreateCompanyLoginAsync(Northwind, "Kavya Menon", "kavya.menon@northwind.com", "9876512345", Aarav);
        var report = await Gov.SendReportAsync((await Gov.GenerateReportAsync(Northwind, Aarav)).ReportId, Aarav);
        var results = await Task.WhenAll(
            Try(() => Portal.DecideAsync(Rohan, report.ReportId, true, "ok")),
            Try(() => Portal.DecideAsync(second.UserId, report.ReportId, false, "Not ok for us")));
        Assert.Single(results, r => r is null);                                   // one decision saved
        Assert.Single(results, r => r is not null && r.Contains("already"));     // the other one was told so
        await using var ctx = db.CreateContext();
        Assert.Equal(1, await ctx.AuditLogs.CountAsync(a => (a.Action == "Report Accepted" || a.Action == "Report Rejected") && a.Target == report.Code));

        static async Task<string?> Try(Func<Task> f)
        {
            try { await f(); return null; }
            catch (UserFacingException ex) { return ex.Message; }
        }
    }

    [Fact]
    public async Task Inactive_reviewer_is_blocked_and_company_logins_can_be_reset()
    {
        var (kiran, _) = await Gov.CreateCompanyLoginAsync(Fabrikam, "Kiran Shah", "kiran.shah@fabrikam.com", "9876523456", Aarav);
        Assert.Single(await Gov.CompanyLoginsAsync(Fabrikam));
        var (_, temp) = await Gov.ResetCompanyLoginPasswordAsync(kiran.UserId, Aarav);
        await Gov.SetCompanyLoginStatusAsync(kiran.UserId, false, Aarav);
        Assert.Equal(LoginStatus.Inactive, (await db.Get<AuthService>().LoginAsync("kiran.shah@fabrikam.com", temp)).Status);
        await Assert.ThrowsAsync<UserFacingException>(() => Portal.ReportsAsync(kiran.UserId));
        await Assert.ThrowsAsync<UserFacingException>(() => Gov.ResetCompanyLoginPasswordAsync(Aarav, Aarav));   // not a company login
    }
}
