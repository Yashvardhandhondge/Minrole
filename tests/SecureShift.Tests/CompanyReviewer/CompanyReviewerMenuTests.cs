using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;

namespace SecureShift.Tests.CompanyReviewer;

/// <summary>
/// The whole Company Reviewer story through the console menus (scripted keystrokes, fresh database):
/// Cloud Admin creates a company login + generates + sends a report -> the reviewer changes the temporary
/// password and rejects with a reason -> Cloud Admin sees the notification and re-sends -> the reviewer accepts.
/// </summary>
public class CompanyReviewerMenuTests(FreshDatabase db) : IClassFixture<FreshDatabase>
{
    private static readonly string[] Logout = ["0", "y", "0"];
    private static readonly string[] CloudAdmin = ["1", "aarav.mehta@secureshift.io", "Cloud@2026"];

    [Fact]
    public async Task Create_login_send_reject_resend_accept()
    {
        // 1. Cloud Admin: Companies > Contoso Retail (row 2) > Company logins > A create; Analysis Wizard for Contoso with the
        //    3 sample files; Reports > G generate > open > 1 send
        var (_, o1) = await db.RunAppAsync([
            .. CloudAdmin,
            "3", "2", "4", "08/12/2026", "11/09/2026", Samples.Assignments, Samples.Activity, Samples.Catalog, "y",
            "2", "2", "3", "A", "Meera Joshi", "meera.joshi@contoso.com", "9876501234", "0", "0",
            "10", "G", "Contoso Retail", "1", "1", "y", "0",
            .. Logout]);
        Assert.Contains("Company Login Created", o1);
        Assert.Contains("Role               : Company Reviewer (Contoso Retail)", o1);
        Assert.Contains("RPT-1111 generated for Contoso Retail", o1);
        Assert.Contains("[OK] RPT-1111 sent to Contoso Retail. Status: Sent.", o1);
        var temp = Regex.Match(o1, "Temporary password : (Temp@[0-9]{4}x)").Groups[1].Value;
        Assert.NotEmpty(temp);

        // 2. Reviewer: forced password change, dashboard, reports > 1 > reject (too short first, then a reason)
        var (_, o2) = await db.RunAppAsync([
            "1", "meera.joshi@contoso.com", temp, temp, "Meera@2026x", "Meera@2026x",
            "1",
            "2", "1", "1", "2", "4", "no", "Please re-check the GitHub CI identity", "y", "0", "0",
            .. Logout]);
        Assert.Contains("Signed in as Meera Joshi (Company Reviewer).", o2);
        Assert.Contains("Company: Contoso Retail · you only see reports of Contoso Retail", o2);
        Assert.Contains("Contoso Retail - Cloud Governance overview", o2);
        Assert.Contains("Top 5 identities to fix", o2);
        Assert.Matches(@"Findings - unused high-risk permissions \([1-9][0-9]*\)", o2);
        Assert.Contains("Generated least-privilege roles", o2);
        Assert.Contains("Please give a reason (at least 5 characters) to reject", o2);
        Assert.Contains("[OK] RPT-1111 rejected. SecureShift was notified.", o2);
        Assert.DoesNotContain("Northwind", o2);   // never another company's data

        // 3. Cloud Admin: notification, then Reports > 1 (RPT-1111, Rejected) > 1 re-send
        var (_, o3) = await db.RunAppAsync([.. CloudAdmin, "11", "y", "10", "1", "1", "y", "0", .. Logout]);
        Assert.Contains("Contoso Retail rejected RPT-1111: Please re-check the GitHub CI identity", o3);
        Assert.Contains("Company comment", o3);
        Assert.Contains("[OK] RPT-1112 sent to Contoso Retail (replaces RPT-1111). Status: Sent.", o3);

        // 4. Reviewer accepts the new report
        var (_, o4) = await db.RunAppAsync(["1", "meera.joshi@contoso.com", "Meera@2026x", "2", "1", "3", "", "y", "0", "0", .. Logout]);
        Assert.Contains("[OK] RPT-1112 accepted. SecureShift was notified.", o4);

        await using var ctx = db.CreateContext();
        Assert.Equal(
            [("RPT-1111", "Rejected"), ("RPT-1112", "Accepted")],
            (await ctx.Reports.AsNoTracking().Where(r => r.ReportId > 4).OrderBy(r => r.ReportId).ToListAsync()).Select(r => (r.Code, r.Status)));
        Assert.Equal(
            ["Analysis Run", "Company Login Created", "Report Generated", "Report Sent", "Password Changed", "Report Rejected", "Report Re-sent", "Report Accepted"],
            await ctx.AuditLogs.Where(a => a.AuditLogId > 8 && a.Action != "Logged In" && a.Action != "Logged Out").OrderBy(a => a.AuditLogId).Select(a => a.Action).ToListAsync());
        foreach (var o in new[] { o1, o2, o3, o4 }) Assert.DoesNotContain("Exception", o);
    }
}
