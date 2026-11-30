using System.Net;
using Microsoft.EntityFrameworkCore;

namespace SecureShift.Tests.Api;

/// <summary>
/// The whole Company Reviewer story through the API: company login -> generate -> send -> the reviewer rejects with a
/// reason -> the Cloud Admin re-sends -> the reviewer accepts. And the most important rule, tried every way:
/// a reviewer NEVER sees or decides another company's report.
/// </summary>
public class ApiCompanyReviewerTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    [Fact]
    public async Task Seeded_reviewer_sees_only_the_report_sent_to_his_company()
    {
        var rohan = await api.LoginAsync("companyreviewer");
        var dash = (await rohan.GetAsync("/api/company-portal/dashboard")).Ok().Json;
        Assert.Equal("Northwind Traders", dash.GetProperty("company").GetProperty("name").GetString());
        Assert.Equal(5, dash.GetProperty("top5").GetArrayLength());
        var reports = (await rohan.GetAsync("/api/company-portal/reports")).Ok().Json.EnumerateArray().ToList();
        Assert.All(reports, r => Assert.Equal("Northwind Traders", r.GetProperty("company").GetString()));
        Assert.Contains(reports, r => r.GetProperty("code").GetString() == "RPT-1110");
        Assert.DoesNotContain(reports, r => r.GetProperty("code").GetString() == "RPT-1103");   // a Northwind Draft: not sent yet

        var one = (await rohan.GetAsync("/api/company-portal/reports/1")).Ok().Json;
        Assert.Equal((3, 37, 5), (one.GetProperty("fixFirst").GetArrayLength(), one.GetProperty("findings").GetArrayLength(), one.GetProperty("roles").GetArrayLength()));
        Assert.Contains("RPT-1110", (await rohan.GetAsync("/api/company-portal/reports/1/html")).Ok().Text);
    }

    [Theory]
    [InlineData(2)]      // RPT-1103: Northwind, but still a Draft
    [InlineData(3)]      // RPT-1027: Contoso Retail
    [InlineData(4)]      // RPT-1020: Fabrikam Logistics
    [InlineData(99999)]  // does not exist
    public async Task Reviewer_tries_reports_that_are_not_his_and_always_gets_not_found(int reportId)
    {
        var rohan = await api.LoginAsync("companyreviewer");
        Assert.Equal("Report not found.", (await rohan.GetAsync($"/api/company-portal/reports/{reportId}")).Expect(HttpStatusCode.NotFound).Detail);
        Assert.Equal("Report not found.", (await rohan.GetAsync($"/api/company-portal/reports/{reportId}/html")).Expect(HttpStatusCode.NotFound).Detail);
        Assert.Equal("Report not found.", (await rohan.PostAsync($"/api/reports/{reportId}/decision", new { decision = "Accept" })).Expect(HttpStatusCode.NotFound).Detail);
        // and the Cloud Admin area is closed to him
        (await rohan.GetAsync($"/api/reports/{reportId}")).Expect(HttpStatusCode.Forbidden);
        (await rohan.GetAsync("/api/companies")).Expect(HttpStatusCode.Forbidden);
        (await rohan.GetAsync("/api/identities?companyId=2")).Expect(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Login_send_reject_resend_accept_with_notifications_and_audit()
    {
        var ca = await api.LoginAsync("cloudadmin");

        // Contoso Retail has no login yet: a report cannot be sent
        var draft = (await ca.PostAsync("/api/reports", new { companyId = 2 })).Ok().Json;
        Assert.Equal("Draft", draft.GetProperty("status").GetString());
        var draftId = draft.GetProperty("reportId").GetInt32();
        Assert.StartsWith("Contoso Retail has no active company login yet.", (await ca.PostAsync($"/api/reports/{draftId}/send")).Expect(HttpStatusCode.BadRequest).Detail);

        // create the company login (temporary password, shown once)
        var bad = (await ca.PostAsync("/api/companies/2/logins", new { fullName = "M", email = "x", phone = "1" })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(3, bad.Errors.Count);
        var login = (await ca.PostAsync("/api/companies/2/logins", new { fullName = "Meera Joshi", email = "meera.joshi@contoso.com", phone = "9876501234" })).Ok().Json;
        Assert.Equal("Contoso Retail", login.GetProperty("companyName").GetString());
        var temp = login.GetProperty("temporaryPassword").GetString()!;
        Assert.Single((await ca.GetAsync("/api/companies/2/logins")).Ok().Json.EnumerateArray());

        // send: Draft -> Sent (twice is refused)
        Assert.Equal("Sent", (await ca.PostAsync($"/api/reports/{draftId}/send")).Ok().Json.GetProperty("status").GetString());
        Assert.Contains("is already sent", (await ca.PostAsync($"/api/reports/{draftId}/send")).Expect(HttpStatusCode.BadRequest).Detail);
        // the Cloud Admin cannot decide for the company
        (await ca.PostAsync($"/api/reports/{draftId}/decision", new { decision = "Accept" })).Expect(HttpStatusCode.Forbidden);

        // the reviewer: temporary password first, then the report
        var meera = await api.LoginAsync("meera.joshi@contoso.com", temp);
        (await meera.GetAsync("/api/company-portal/reports")).Expect(HttpStatusCode.Forbidden);
        (await meera.PostAsync("/api/auth/change-password", new { currentPassword = temp, newPassword = "Meera@2026x", confirmPassword = "Meera@2026x" })).Ok();
        var mine = (await meera.GetAsync("/api/company-portal/reports")).Ok().Json.EnumerateArray().ToList();
        Assert.Equal([draft.GetProperty("code").GetString()], mine.Select(r => r.GetProperty("code").GetString()));
        Assert.Contains((await meera.GetAsync("/api/notifications")).Ok().Json.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("message").GetString() == $"Report {draft.GetProperty("code").GetString()} for Contoso Retail is ready for your review");
        // Meera cannot see Northwind's RPT-1110, Rohan cannot see Meera's report
        (await meera.GetAsync("/api/company-portal/reports/1")).Expect(HttpStatusCode.NotFound);
        (await (await api.LoginAsync("companyreviewer")).GetAsync($"/api/company-portal/reports/{draftId}")).Expect(HttpStatusCode.NotFound);

        // reject: a reason is required, then final
        Assert.Equal("Please give a reason (at least 5 characters) to reject",
            (await meera.PostAsync($"/api/reports/{draftId}/decision", new { decision = "Reject", comment = "no" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("Decision: choose Accept or Reject", (await meera.PostAsync($"/api/reports/{draftId}/decision", new { decision = "Maybe" })).Expect(HttpStatusCode.BadRequest).Detail);
        var rejected = (await meera.PostAsync($"/api/reports/{draftId}/decision", new { decision = "Reject", comment = "svc-github-ci is our break-glass pipeline" })).Ok().Json;
        Assert.Equal(("Rejected", "Meera Joshi"), (rejected.GetProperty("status").GetString(), rejected.GetProperty("decidedBy").GetString()));
        Assert.Contains("already rejected", (await meera.PostAsync($"/api/reports/{draftId}/decision", new { decision = "Accept" })).Expect(HttpStatusCode.BadRequest).Detail);

        // the Cloud Admin sees it (notification + status + comment) and re-sends a NEW report
        Assert.Contains((await ca.GetAsync("/api/notifications")).Ok().Json.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("message").GetString()!.StartsWith($"Contoso Retail rejected {draft.GetProperty("code").GetString()}: svc-github-ci"));
        var row = (await ca.GetAsync($"/api/reports/{draftId}")).Ok().Json.GetProperty("report");
        Assert.Equal(("Rejected", "svc-github-ci is our break-glass pipeline"), (row.GetProperty("status").GetString(), row.GetProperty("comment").GetString()));
        var again = (await ca.PostAsync($"/api/reports/{draftId}/resend")).Ok().Json;
        var againId = again.GetProperty("reportId").GetInt32();
        Assert.NotEqual(draftId, againId);
        Assert.Equal("Sent", again.GetProperty("status").GetString());

        // accept (comment optional)
        Assert.Equal("Accepted", (await meera.PostAsync($"/api/reports/{againId}/decision", new { decision = "Accept" })).Ok().Json.GetProperty("status").GetString());
        Assert.Contains((await ca.GetAsync("/api/notifications")).Ok().Json.GetProperty("items").EnumerateArray(),
            n => n.GetProperty("message").GetString() == $"Contoso Retail accepted {again.GetProperty("code").GetString()}");

        await using var ctx = api.Db.CreateContext();
        Assert.Equal(["Company Login Created", "Report Sent", "Password Changed", "Report Rejected", "Report Re-sent", "Report Accepted"],
            await ctx.AuditLogs.Where(a => a.AuditLogId > 8 && new[] { "Company Login Created", "Report Sent", "Password Changed", "Report Rejected", "Report Re-sent", "Report Accepted" }.Contains(a.Action))
                .OrderBy(a => a.AuditLogId).Select(a => a.Action).ToListAsync());
    }

    [Fact]
    public async Task Company_login_reset_and_deactivate()
    {
        var ca = await api.LoginAsync("cloudadmin");
        var login = (await ca.PostAsync("/api/companies/3/logins", new { fullName = "Kiran Shah", email = "kiran.shah@fabrikam.com", phone = "9876523456" })).Ok().Json;
        var userId = login.GetProperty("user").GetProperty("userId").GetInt32();
        var temp = (await ca.PostAsync($"/api/companies/logins/{userId}/reset-password")).Ok().Json.GetProperty("temporaryPassword").GetString();
        (await ca.PostAsync($"/api/companies/logins/{userId}/status", new { active = false })).Expect(HttpStatusCode.NoContent);
        Assert.Equal("Your account is inactive. Please contact your Super Admin.",
            (await api.Anonymous().PostAsync("/api/auth/login", new { email = "kiran.shah@fabrikam.com", password = temp })).Expect(HttpStatusCode.Forbidden).Detail);
        Assert.Equal("Company login not found.", (await ca.PostAsync("/api/companies/logins/25/reset-password")).Expect(HttpStatusCode.NotFound).Detail);
    }
}
