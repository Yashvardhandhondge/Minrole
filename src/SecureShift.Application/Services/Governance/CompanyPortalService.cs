using Microsoft.EntityFrameworkCore;
using SecureShift.Data.Context.Generated;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Application.Services.Governance;

/// <summary>dev."Reports"."Status" (migration V002): Draft -> Sent -> Accepted | Rejected. Accepted and Rejected are final.</summary>
public static class ReportStatus
{
    public const string Draft = "Draft";
    public const string Sent = "Sent";
    public const string Accepted = "Accepted";
    public const string Rejected = "Rejected";

    public static readonly string[] All = [Draft, Sent, Accepted, Rejected];
}

/// <summary>Numbers of the Company Reviewer dashboard (not an entity).</summary>
public sealed record CompanyDashboard(Company Company, Report? LatestReport, int WaitingForDecision, int High, int Medium, int Low,
    IReadOnlyList<VwIdentityRisk> Top5);

/// <summary>Everything a Company Reviewer sees for ONE report (not an entity copy: the entities of that report).</summary>
public sealed record CompanyReportDetail(Report Report, IReadOnlyList<VwIdentityRisk> FixFirst, int High, int Medium, int Low,
    IReadOnlyList<Finding> Findings, IReadOnlyList<GeneratedRole> Roles);

/// <summary>
/// The Company Reviewer (a person FROM the customer company, e.g. the IT security lead of Northwind Traders).
/// SAFETY RULE: every method takes the logged-in reviewer's user id and reads the company from the DATABASE
/// (dev."Users"."CompanyId"). A company id or report id typed by the user is never trusted: a report of another
/// company - or a Draft report that was not sent yet - simply says "Report not found.".
/// </summary>
public sealed class CompanyPortalService(IDbContextFactory<SecureShiftDbContext> factory, TimeProvider clock) : ServiceBase(factory, clock)
{
    public const string NotFound = "Report not found.";
    public const string RejectReasonMessage = "Please give a reason (at least 5 characters) to reject";

    /// <summary>The reviewer's own company (fresh read). Throws when the user is not an active Company Reviewer.</summary>
    public async Task<Company> MyCompanyAsync(int reviewerUserId)
    {
        await using var db = await NewDbAsync();
        return await MyCompanyAsync(db, reviewerUserId);
    }

    private static async Task<Company> MyCompanyAsync(SecureShiftDbContext db, int reviewerUserId)
    {
        var user = await db.Users.AsNoTracking().Include(u => u.Role).Include(u => u.Company)
            .FirstOrDefaultAsync(u => u.UserId == reviewerUserId);
        if (user is null || user.Role.RoleCode != RoleCodes.CompanyReviewer || user.Company is null || user.Status != "Active")
            throw new UserFacingException("Only an active Company Reviewer can open the company portal.");
        return user.Company;
    }

    /// <summary>The reports of MY company that were sent to us (never the Drafts), newest first.</summary>
    private static IQueryable<Report> MyReports(SecureShiftDbContext db, int companyId) =>
        db.Reports.AsNoTracking().Include(r => r.Analysis).ThenInclude(a => a.Company)
            .Include(r => r.SentByNavigation).Include(r => r.DecidedByNavigation)
            .Where(r => r.Analysis.CompanyId == companyId && r.Status != ReportStatus.Draft);

    public async Task<List<Report>> ReportsAsync(int reviewerUserId)
    {
        await using var db = await NewDbAsync();
        var company = await MyCompanyAsync(db, reviewerUserId);
        return await MyReports(db, company.CompanyId).OrderByDescending(r => r.SentAt).ThenByDescending(r => r.ReportId).ToListAsync();
    }

    /// <summary>Dashboard: the newest report sent to us, its risk bands and its top 5 identities to fix.</summary>
    public async Task<CompanyDashboard> DashboardAsync(int reviewerUserId)
    {
        await using var db = await NewDbAsync();
        var company = await MyCompanyAsync(db, reviewerUserId);
        var reports = await MyReports(db, company.CompanyId).OrderByDescending(r => r.SentAt).ThenByDescending(r => r.ReportId).ToListAsync();
        var latest = reports.FirstOrDefault();
        if (latest is null) return new CompanyDashboard(company, null, 0, 0, 0, 0, []);
        var scores = await db.VwIdentityRisks.AsNoTracking().Where(v => v.AnalysisId == latest.AnalysisId).ToListAsync();
        return new CompanyDashboard(company, latest, reports.Count(r => r.Status == ReportStatus.Sent),
            scores.Count(s => s.RiskScore >= 70), scores.Count(s => s.RiskScore is >= 40 and < 70), scores.Count(s => s.RiskScore < 40),
            scores.OrderByDescending(s => s.RiskScore).ThenBy(s => s.DisplayName).Take(5).ToList());
    }

    /// <summary>One report of MY company: fix-first list (top 3), risk bands, every finding and the generated roles (read-only).</summary>
    public async Task<CompanyReportDetail> ReportAsync(int reviewerUserId, int reportId)
    {
        await using var db = await NewDbAsync();
        var company = await MyCompanyAsync(db, reviewerUserId);
        var report = await MyReports(db, company.CompanyId).FirstOrDefaultAsync(r => r.ReportId == reportId) ?? throw new UserFacingException(NotFound);
        var scores = await db.VwIdentityRisks.AsNoTracking().Where(v => v.AnalysisId == report.AnalysisId)
            .OrderByDescending(v => v.RiskScore).ThenBy(v => v.DisplayName).ToListAsync();
        var findings = await db.Findings.AsNoTracking().Include(f => f.Identity).Where(f => f.AnalysisId == report.AnalysisId)
            .OrderBy(f => f.FindingId).ToListAsync();
        var roles = await db.GeneratedRoles.AsNoTracking().Include(r => r.Identity).Include(r => r.GeneratedRoleActions)
            .Where(r => r.AnalysisId == report.AnalysisId).OrderBy(r => r.GeneratedRoleId).ToListAsync();
        return new CompanyReportDetail(report, scores.Take(3).ToList(),
            scores.Count(s => s.RiskScore >= 70), scores.Count(s => s.RiskScore is >= 40 and < 70), scores.Count(s => s.RiskScore < 40),
            findings, roles);
    }

    /// <summary>
    /// Accept, or Reject with a reason (at least 5 characters; comment max 500). Only a Sent report of MY company.
    /// The decision is FINAL: the row is locked (SELECT ... FOR UPDATE) like the Executive's plan decision, so two
    /// reviewers of the same company cannot decide the same report at the same time. The Cloud Admin who sent the
    /// report gets a notification; the audit row is written in the same transaction.
    /// </summary>
    public async Task<Report> DecideAsync(int reviewerUserId, int reportId, bool accept, string? comment)
    {
        comment = (comment ?? "").Trim();
        if (!accept && comment.Length < 5) throw new UserFacingException(RejectReasonMessage);
        if (comment.Length > 500) throw new UserFacingException("Max 500 characters");

        int companyId;
        await using (var db = await NewDbAsync())
        await using (var tx = await db.Database.BeginTransactionAsync())
        {
            var company = await MyCompanyAsync(db, reviewerUserId);
            companyId = company.CompanyId;
            var report = await GovernanceService.LockReportAsync(db, reportId);
            var companyOfReport = await db.Analyses.Where(a => a.AnalysisId == report.AnalysisId).Select(a => a.CompanyId).SingleAsync();
            if (companyOfReport != company.CompanyId || report.Status == ReportStatus.Draft) throw new UserFacingException(NotFound);
            if (report.Status != ReportStatus.Sent)
                throw new UserFacingException($"{report.Code} was already {report.Status.ToLowerInvariant()}. The decision cannot be changed.");

            var now = UtcNow;
            report.Status = accept ? ReportStatus.Accepted : ReportStatus.Rejected;
            report.DecidedBy = reviewerUserId;
            report.DecidedAt = now;
            report.DecisionComment = comment.Length > 0 ? comment : null;
            var who = await db.Users.Where(u => u.UserId == reviewerUserId).Select(u => u.FullName).SingleAsync();
            var message = accept
                ? $"{company.CompanyName} accepted {report.Code}"
                : $"{company.CompanyName} rejected {report.Code}: {comment}";
            db.Notifications.Add(new Notification { UserId = report.SentBy ?? report.GeneratedBy, Message = Cut(message, 300), IsRead = false, CreatedAt = now });
            Audit.Add(db, reviewerUserId, accept ? "Report Accepted" : "Report Rejected", report.Code,
                $"{company.CompanyName} · {who}" + (comment.Length > 0 ? " · " + comment : ""), now);
            await db.SaveChangesAsync();
            await tx.CommitAsync();
        }
        await using var read = await NewDbAsync();   // fresh read of the decided report (one query)
        return await MyReports(read, companyId).FirstAsync(r => r.ReportId == reportId);
    }

    private static string Cut(string text, int max) => text.Length <= max ? text : text[..(max - 1)] + "…";
}
