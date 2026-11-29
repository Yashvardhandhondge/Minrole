using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Api.Controllers;

/// <summary>Which analysis a Governance screen shows: ?analysisId=, else the latest of ?companyId=, else the newest analysis.</summary>
internal static class AnalysisPicker
{
    public static async Task<Analysis> PickAsync(GovernanceService gov, int? analysisId, int? companyId)
    {
        if (analysisId is not null) return await gov.AnalysisAsync(analysisId.Value) ?? throw new UserFacingException("Analysis not found.");
        if (companyId is not null)
        {
            var c = await gov.CompanyAsync(companyId.Value) ?? throw new UserFacingException("Company not found.");
            var latest = GovernanceService.LatestOf(c) ?? throw new UserFacingException($"{c.CompanyName} has no analysis yet. Run the Analysis Wizard first.");
            return (await gov.AnalysisAsync(latest.AnalysisId))!;
        }
        return (await gov.AnalysesAsync()).FirstOrDefault() ?? throw new UserFacingException("No analysis yet. Run the Analysis Wizard first.");
    }
}

/// <summary>Cloud Admin > Companies (governance/js/companies.js) + the company logins (Company Reviewers, migration V002).</summary>
[ApiController]
[Route("api/companies")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class CompaniesController(GovernanceService gov) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<CompanyRow>> List() => (await gov.CompaniesAsync()).Select(CompanyRow.From).ToList();

    [HttpGet("{id:int}")]
    public async Task<CompanyRow> Get(int id) => CompanyRow.From(await gov.CompanyAsync(id) ?? throw new UserFacingException("Company not found."));

    /// <summary>"Add Company Data": name (3-100, unique), Azure tenant ID (8-36), subscriptions (1-500).</summary>
    [HttpPost]
    public async Task<CompanyRow> Add(CompanyRequest body)
    {
        var c = await gov.AddCompanyAsync(body.Name ?? "", body.TenantId ?? "", body.Subscriptions ?? "", this.MeId());
        return CompanyRow.From((await gov.CompanyAsync(c.CompanyId))!);
    }

    /// <summary>The Company Reviewer logins of this company.</summary>
    [HttpGet("{id:int}/logins")]
    public async Task<IReadOnlyList<CompanyLoginRow>> Logins(int id) => (await gov.CompanyLoginsAsync(id)).Select(CompanyLoginRow.From).ToList();

    /// <summary>"Create company login": a person of the customer company gets the Company Reviewer role for THIS company only.
    /// The temporary password is returned once (shown on screen, no email); it must be changed at the first login.</summary>
    [HttpPost("{id:int}/logins")]
    public async Task<CompanyLoginCreatedResponse> CreateLogin(int id, CompanyLoginRequest body)
    {
        var (u, temp) = await gov.CreateCompanyLoginAsync(id, body.FullName ?? "", body.Email ?? "", body.Phone ?? "", this.MeId());
        return new CompanyLoginCreatedResponse(CompanyLoginRow.From(u), u.Company!.CompanyName, temp);
    }

    [HttpPost("logins/{userId:int}/reset-password")]
    public async Task<CompanyLoginCreatedResponse> ResetLoginPassword(int userId)
    {
        var (u, temp) = await gov.ResetCompanyLoginPasswordAsync(userId, this.MeId());
        return new CompanyLoginCreatedResponse(CompanyLoginRow.From(u), u.Company!.CompanyName, temp);
    }

    [HttpPost("logins/{userId:int}/status")]
    public async Task<IActionResult> SetLoginStatus(int userId, ActiveRequest body)
    {
        await gov.SetCompanyLoginStatusAsync(userId, body.Active, this.MeId());
        return NoContent();
    }
}

/// <summary>Cloud Admin: the Analysis Wizard (upload the 3 JSON files the company exported) and the analyses / dashboard.</summary>
[ApiController]
[Route("api/analyses")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class AnalysesController(GovernanceService gov, AnalysisService analyses, TimeProvider clock) : ControllerBase
{
    private const long MaxUpload = 100L * 1024 * 1024;   // 100 MB per request (an Activity Log export can be big)

    /// <summary>Previous Analyses, newest first.</summary>
    [HttpGet]
    public async Task<IReadOnlyList<AnalysisRow>> List() => (await gov.AnalysesAsync()).Select(AnalysisRow.From).ToList();

    [HttpGet("{id:int}")]
    public async Task<AnalysisRow> Get(int id) => AnalysisRow.From(await gov.AnalysisAsync(id) ?? throw new UserFacingException("Analysis not found."));

    /// <summary>Governance dashboard: latest analysis, open findings, roles pending review, risk bands, top 5, score trend.</summary>
    /// <param name="trend">Number of analyses in the score trend (6 or 12).</param>
    [HttpGet("dashboard")]
    public async Task<GovernanceDashboardResponse> Dashboard(int trend = 6)
    {
        var d = await gov.DashboardAsync(trend);
        return new GovernanceDashboardResponse(d.Latest is null ? null : AnalysisRow.From(d.Latest), d.OpenFindings, d.PendingRoles, d.High, d.Medium, d.Low,
            d.Top5.Select(IdentityRow.From).ToList(), d.Trend.Select(t => new TrendPoint(t.Code, Fmt.Date(t.PeriodTo), t.AvgScore ?? 0)).ToList());
    }

    /// <summary>
    /// Analysis Wizard: multipart/form-data with companyId, periodFrom + periodTo (yyyy-MM-dd) and the 3 files
    /// roleAssignments (az role assignment list), activityLog (az monitor activity-log list), rolesCatalog (az role definition list).
    /// Runs the same 4 checks as the console (schema, missing fields, duplicates, activity coverage). validateOnly=true stops after
    /// the checks; otherwise the analysis is scored and saved in ONE transaction. Bad files: 400 with the "steps" list, nothing saved.
    /// </summary>
    [HttpPost]
    [RequestSizeLimit(MaxUpload)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxUpload)]
    [Consumes("multipart/form-data")]
    public async Task<AnalysisRunResponse> Run([FromForm] int companyId, [FromForm] DateOnly? periodFrom, [FromForm] DateOnly? periodTo,
        IFormFile? roleAssignments, IFormFile? activityLog, IFormFile? rolesCatalog, [FromForm] bool validateOnly = false)
    {
        var company = await gov.CompanyAsync(companyId) ?? throw new UserFacingException("Company: Select a company");
        if (periodFrom is null || periodTo is null) throw new UserFacingException("Choose both From and To dates");
        var error = GovernanceInputReader.CheckPeriod(periodFrom.Value, periodTo.Value, AppTime.DateOf(clock.GetUtcNow()));
        if (error.Length > 0) throw new UserFacingException(error);

        // the files are written to a temporary folder with their own names (so messages say "role-assignments.json record 2 ..."), then deleted
        var folder = Path.Combine(Path.GetTempPath(), "secureshift-upload-" + Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(folder);
        try
        {
            var a = await SaveAsync(folder, "a", roleAssignments, GovernanceInputReader.AssignmentsTitle);
            var e = await SaveAsync(folder, "e", activityLog, GovernanceInputReader.ActivityTitle);
            var c = await SaveAsync(folder, "c", rolesCatalog, GovernanceInputReader.CatalogTitle);
            var input = await GovernanceInputReader.LoadAsync(a, e, c, periodFrom.Value, periodTo.Value, company.CompanyName);
            var steps = input.Steps.Select(StepRow.From).ToList();
            if (validateOnly) return new AnalysisRunResponse(steps, input.Summary, AnalysisService.Stages, null, 0);

            var analysis = await analyses.RunAsync(company.CompanyId, input, this.MeId());
            var saved = (await gov.AnalysesAsync()).First(x => x.AnalysisId == analysis.AnalysisId);
            var roles = (await gov.RolesAsync(analysis.AnalysisId)).Count;
            return new AnalysisRunResponse(steps, input.Summary, AnalysisService.Stages, AnalysisRow.From(saved), roles);
        }
        finally
        {
            try { Directory.Delete(folder, recursive: true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
        }
    }

    private static string SamplesFolder => Path.Combine(AppContext.BaseDirectory, "samples", "governance");

    /// <summary>The sample input files that come with SecureShift (fictional companies): Northwind Traders, CareWell Hospitals, bad/ (error demo).</summary>
    [HttpGet("samples")]
    public IReadOnlyList<string> Samples() => !Directory.Exists(SamplesFolder) ? [] :
        Directory.GetFiles(SamplesFolder, "*.json", SearchOption.AllDirectories)
            .Select(f => Path.GetRelativePath(SamplesFolder, f).Replace('\\', '/')).OrderBy(f => f).ToList();

    /// <summary>One sample file, e.g. carewell-hospitals/role-assignments.json (the page uploads it like a chosen file).</summary>
    [HttpGet("samples/{**path}")]
    public IActionResult Sample(string path)
    {
        var root = Path.GetFullPath(SamplesFolder) + Path.DirectorySeparatorChar;
        var full = Path.GetFullPath(Path.Combine(root, path));
        if (!full.StartsWith(root, StringComparison.OrdinalIgnoreCase) || !full.EndsWith(".json", StringComparison.OrdinalIgnoreCase) || !System.IO.File.Exists(full))
            throw new UserFacingException("Sample file not found.");
        return PhysicalFile(full, "application/json", Path.GetFileName(full));
    }

    private static async Task<string> SaveAsync(string folder, string sub, IFormFile? file, string title)
    {
        if (file is null || file.Length == 0) throw new UserFacingException($"{title}: choose the JSON file.");
        var name = Path.GetFileName(file.FileName);
        if (!name.EndsWith(".json", StringComparison.OrdinalIgnoreCase)) throw new UserFacingException($"{title}: please choose a .json file ({name}).");
        var dir = Directory.CreateDirectory(Path.Combine(folder, sub)).FullName;
        var path = Path.Combine(dir, name);
        await using var stream = System.IO.File.Create(path);
        await file.CopyToAsync(stream);
        return path;
    }
}

/// <summary>Cloud Admin > Identities and the identity detail page (governance/js/identities.js, identity-detail.js).</summary>
[ApiController]
[Route("api/identities")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class IdentitiesController(GovernanceService gov) : ControllerBase
{
    /// <summary>The identities of one analysis, highest score first. type = User / Service Principal / Managed Identity; risk = HIGH / MEDIUM / LOW.</summary>
    [HttpGet]
    public async Task<IdentitiesResponse> List(int? analysisId, int? companyId, string? search, string? type, string? risk)
    {
        var a = await AnalysisPicker.PickAsync(gov, analysisId, companyId);
        return new IdentitiesResponse(AnalysisRow.From(a), (await gov.IdentitiesAsync(a.AnalysisId, search, type, risk)).Select(IdentityRow.From).ToList());
    }

    /// <summary>Why this score: the 3 signals, permissions used (from the Activity Log), unused high-risk permissions.</summary>
    [HttpGet("{identityId:int}")]
    public async Task<IdentityDetailResponse> Detail(int identityId, int? analysisId, int? companyId)
    {
        var a = await AnalysisPicker.PickAsync(gov, analysisId, companyId);
        var s = await gov.IdentityScoreAsync(a.AnalysisId, identityId) ?? throw new UserFacingException("Identity not found in this analysis.");
        var rules = await gov.ActiveRulesAsync();
        var usage = await gov.UsageAsync(a.AnalysisId, identityId);
        var unused = await gov.FindingsAsync(a.AnalysisId, identityId: identityId);
        var role = (await gov.RolesAsync(a.AnalysisId)).FirstOrDefault(r => r.IdentityId == identityId);
        var i = s.Identity;
        return new IdentityDetailResponse(AnalysisRow.From(a), i.IdentityId, i.UserName, i.DisplayName, i.IdentityType, i.AssignedRole,
            i.ScopeName is null ? i.Scope : $"{i.Scope} ({i.ScopeName})", i.ScopeName, s.SuggestedScope, s.RiskScore, s.RiskLevel ?? GovernanceScoring.RiskOf(s.RiskScore),
            [
                new("Unused permission ratio", GovernanceScoring.UnusedRatio(s.GrantedCount, s.UsedCount) + "%", rules.WeightUnused + "%"),
                new("Unused high-risk actions", s.UnusedHighRisk.ToString(), rules.WeightHighRisk + "%"),
                new("Scope breadth", GovernanceScoring.ScopeText(i.Scope, s.SuggestedScope), rules.WeightScope + "%"),
            ],
            s.GrantedCount, s.UsedCount, s.GrantedCount - s.UsedCount,
            usage.Select(u => new UsageRow(u.Action, Fmt.Date(u.FirstUsed), Fmt.Date(u.LastUsed), u.EventCount, u.ResourceGroup)).ToList(),
            unused.Select(f => new UnusedRow(f.Action, f.Category, f.Severity)).ToList(), role?.GeneratedRoleId, role?.RoleName);
    }
}

/// <summary>Cloud Admin > High-Risk Findings (governance/js/findings.js).</summary>
[ApiController]
[Route("api/findings")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class FindingsController(GovernanceService gov) : ControllerBase
{
    /// <param name="analysisId">Default: the newest analysis (or the latest of companyId).</param>
    /// <param name="companyId">Latest analysis of this company.</param>
    /// <param name="category">Delete, Network, Key Vault, Role Assignment.</param>
    /// <param name="identityId">Only this identity.</param>
    /// <param name="severity">HIGH, MEDIUM, LOW.</param>
    [HttpGet]
    public async Task<FindingsResponse> List(int? analysisId, int? companyId, string? category, int? identityId, string? severity)
    {
        var a = await AnalysisPicker.PickAsync(gov, analysisId, companyId);
        var all = await gov.FindingsAsync(a.AnalysisId);
        var open = all.Where(f => f.Status == "Open").ToList();
        var rows = all.Where(f => (category is null || f.Category == category) && (identityId is null || f.IdentityId == identityId) && (severity is null || f.Severity == severity));
        return new FindingsResponse(AnalysisRow.From(a), open.Count, GovernanceService.Categories.ToDictionary(c => c, c => open.Count(f => f.Category == c)),
            rows.Select(FindingRow.From).ToList(),
            all.Select(f => f.Identity).DistinctBy(x => x.IdentityId).OrderBy(x => x.DisplayName).Select(x => new IdentityOption(x.IdentityId, x.DisplayName, x.UserName)).ToList());
    }
}

/// <summary>Cloud Admin > Generated Roles (governance/js/roles.js): least-privilege custom roles, review status, baseline read.</summary>
[ApiController]
[Route("api/generated-roles")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class GeneratedRolesController(GovernanceService gov) : ControllerBase
{
    [HttpGet]
    public async Task<GeneratedRolesResponse> List(int? analysisId, int? companyId)
    {
        var a = await AnalysisPicker.PickAsync(gov, analysisId, companyId);
        var roles = await gov.RolesAsync(a.AnalysisId);
        return new GeneratedRolesResponse(AnalysisRow.From(a), roles.Count(r => r.IsReviewed), (await gov.ActiveRulesAsync()).RareThreshold, roles.Select(GeneratedRoleRow.From).ToList());
    }

    [HttpGet("{id:int}")]
    public async Task<GeneratedRoleRow> Get(int id) => GeneratedRoleRow.From(await gov.RoleAsync(id) ?? throw new UserFacingException("Role not found."));

    /// <summary>"Mark as Reviewed" (true) / "Mark as Pending" (false).</summary>
    [HttpPost("{id:int}/review")]
    public async Task<GeneratedRoleRow> Review(int id, ReviewedRequest body)
    {
        await gov.SetReviewedAsync(id, body.Reviewed, this.MeId());
        return GeneratedRoleRow.From((await gov.RoleAsync(id))!);
    }

    /// <summary>"Include baseline read actions" checkbox (stored per role).</summary>
    [HttpPost("{id:int}/baseline-read")]
    public async Task<GeneratedRoleRow> BaselineRead(int id, BaselineReadRequest body)
    {
        await gov.SetBaselineReadAsync(id, body.Include, this.MeId());
        return GeneratedRoleRow.From((await gov.RoleAsync(id))!);
    }
}

/// <summary>Cloud Admin > Rules Configuration (governance/js/rules.js): weights (must add up to 100), window, rare threshold.</summary>
[ApiController]
[Route("api/rule-settings")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class RuleSettingsController(GovernanceService gov) : ControllerBase
{
    [HttpGet]
    public async Task<RulesResponse> Get()
    {
        var r = await gov.ActiveRulesAsync();
        return new RulesResponse(r.WeightUnused, r.WeightHighRisk, r.WeightScope, r.DefaultPeriodDays, r.RareThreshold, r.IncludeBaselineRead,
            r.UpdatedByNavigation is null ? null : Fmt.DateTime(r.UpdatedAt), r.UpdatedByNavigation?.FullName, GovernanceService.PeriodPresets,
            GovernanceService.RulesJson(r, await gov.PatternsAsync()));
    }

    /// <summary>Saved as a NEW active row (the old one is kept as history).</summary>
    [HttpPut]
    public async Task<RulesResponse> Save(RulesRequest b)
    {
        await gov.SaveRulesAsync(b.WeightUnused, b.WeightHighRisk, b.WeightScope, b.DefaultPeriodDays, b.RareThreshold, b.IncludeBaselineRead, this.MeId());
        return await Get();
    }

    /// <summary>"Reset to default": weights 50/30/20, 90 days, rare &lt; 3, baseline read on, the 4 default patterns.</summary>
    [HttpPost("reset")]
    public async Task<RulesResponse> Reset()
    {
        await gov.ResetRulesAsync(this.MeId());
        return await Get();
    }
}

/// <summary>Cloud Admin > High-risk patterns: an unused granted action that matches an enabled pattern is a finding.</summary>
[ApiController]
[Route("api/high-risk-patterns")]
[Authorize(Policy = Policies.CloudAdmin)]
public sealed class HighRiskPatternsController(GovernanceService gov) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<PatternRow>> List() => (await gov.PatternsAsync()).Select(PatternRow.From).ToList();

    /// <summary>Letters, numbers, . / * - only; * is a wildcard (e.g. Microsoft.Compute/*/delete).</summary>
    [HttpPost]
    public async Task<IReadOnlyList<PatternRow>> Add(PatternRequest body)
    {
        await gov.AddPatternAsync(body.Pattern ?? "", this.MeId());
        return await List();
    }

    [HttpPut("{id:int}")]
    public async Task<IReadOnlyList<PatternRow>> SetEnabled(int id, EnabledRequest body)
    {
        await gov.SetPatternEnabledAsync(id, body.Enabled, this.MeId());
        return await List();
    }

    [HttpDelete("{id:int}")]
    public async Task<IReadOnlyList<PatternRow>> Delete(int id)
    {
        await gov.DeletePatternAsync(id, this.MeId());
        return await List();
    }
}

/// <summary>
/// Reports (governance/js/reports.js): the Cloud Admin generates them and sends them to the company; the Company Reviewer
/// of THAT company accepts or rejects (POST /api/reports/{id}/decision). Draft -> Sent -> Accepted | Rejected.
/// </summary>
[ApiController]
[Route("api/reports")]
public sealed class ReportsController(GovernanceService gov, CompanyPortalService portal) : ControllerBase
{
    [HttpGet]
    [Authorize(Policy = Policies.CloudAdmin)]
    public async Task<IReadOnlyList<ReportRow>> List() => (await gov.ReportsAsync()).Select(ReportRow.From).ToList();

    /// <summary>Report preview: fix-first list (top 3) and the risk bands from the real scores.</summary>
    [HttpGet("{id:int}")]
    [Authorize(Policy = Policies.CloudAdmin)]
    public async Task<ReportDetailResponse> Get(int id)
    {
        var r = await gov.ReportAsync(id) ?? throw new UserFacingException("Report not found.");
        var (fix, high, medium, low) = await gov.ReportDetailAsync(r.AnalysisId);
        return new ReportDetailResponse(ReportRow.From(r), fix.Select(IdentityRow.From).ToList(), high, medium, low);
    }

    /// <summary>The full printable report (HTML).</summary>
    [HttpGet("{id:int}/html")]
    [Authorize(Policy = Policies.CloudAdmin)]
    [Produces("text/html")]
    public async Task<ContentResult> Html(int id)
    {
        var r = await gov.ReportAsync(id) ?? throw new UserFacingException("Report not found.");
        return Content(await gov.ReportHtmlAsync(r), "text/html; charset=utf-8");
    }

    /// <summary>"Generate New Report" from the latest analysis of the company (Status Draft).</summary>
    [HttpPost]
    [Authorize(Policy = Policies.CloudAdmin)]
    public async Task<ReportRow> Generate(GenerateReportRequest body)
    {
        var r = await gov.GenerateReportAsync(body.CompanyId, this.MeId());
        return ReportRow.From((await gov.ReportAsync(r.ReportId))!);
    }

    /// <summary>"Send to company": Draft -> Sent; the company's active Company Reviewers get a notification.</summary>
    [HttpPost("{id:int}/send")]
    [Authorize(Policy = Policies.CloudAdmin)]
    public async Task<ReportRow> Send(int id) => ReportRow.From(await gov.SendReportAsync(id, this.MeId()));

    /// <summary>After a rejection: a NEW report from the latest analysis, sent at once (the rejected one stays as history).</summary>
    [HttpPost("{id:int}/resend")]
    [Authorize(Policy = Policies.CloudAdmin)]
    public async Task<ReportRow> Resend(int id) => ReportRow.From(await gov.ResendReportAsync(id, this.MeId()));

    /// <summary>
    /// Company Reviewer: Accept, or Reject with a reason (at least 5 characters). Only a Sent report of the reviewer's OWN company
    /// (any other id answers 404 "Report not found."). Final: the row is locked (SELECT ... FOR UPDATE); a second decision is refused.
    /// The Cloud Admin who sent it gets a notification; an audit row is written in the same transaction.
    /// </summary>
    [HttpPost("{id:int}/decision")]
    [Authorize(Policy = Policies.CompanyReviewer)]
    public async Task<ReportRow> Decision(int id, ReportDecisionRequest body)
    {
        var accept = (body.Decision ?? "").Trim().ToLowerInvariant() switch
        {
            "accept" or "accepted" => true,
            "reject" or "rejected" => false,
            _ => throw new UserFacingException("Decision: choose Accept or Reject"),
        };
        return ReportRow.From(await portal.DecideAsync(this.MeId(), id, accept, body.Comment));
    }
}

/// <summary>
/// Company Reviewer (a person FROM the customer company): only their own company's reports that were sent to them.
/// The company is never taken from the request: CompanyPortalService reads it from the logged-in user in the database.
/// </summary>
[ApiController]
[Route("api/company-portal")]
[Authorize(Policy = Policies.CompanyReviewer)]
public sealed class CompanyPortalController(CompanyPortalService portal, GovernanceService gov) : ControllerBase
{
    /// <summary>My company, the newest report sent to us, risk bands and the top 5 identities to fix.</summary>
    [HttpGet("dashboard")]
    public async Task<CompanyDashboardResponse> Dashboard()
    {
        var d = await portal.DashboardAsync(this.MeId());
        return new CompanyDashboardResponse(new CompanySummary(d.Company.CompanyId, d.Company.CompanyName, d.Company.TenantId, d.Company.Subscriptions),
            d.LatestReport is null ? null : ReportRow.From(d.LatestReport), d.WaitingForDecision, d.High, d.Medium, d.Low, d.Top5.Select(IdentityRow.From).ToList());
    }

    /// <summary>The reports sent to my company (never the Drafts), newest first.</summary>
    [HttpGet("reports")]
    public async Task<IReadOnlyList<ReportRow>> Reports() => (await portal.ReportsAsync(this.MeId())).Select(ReportRow.From).ToList();

    /// <summary>One report: fix-first list, risk bands, every finding and the generated least-privilege roles (read-only).</summary>
    [HttpGet("reports/{id:int}")]
    public async Task<CompanyReportResponse> Report(int id)
    {
        var d = await portal.ReportAsync(this.MeId(), id);
        return new CompanyReportResponse(ReportRow.From(d.Report), d.FixFirst.Select(IdentityRow.From).ToList(), d.High, d.Medium, d.Low,
            d.Findings.Select(FindingRow.From).ToList(), GovernanceService.Categories.ToDictionary(c => c, c => d.Findings.Count(f => f.Category == c)),
            d.Roles.Select(GeneratedRoleRow.From).ToList());
    }

    /// <summary>The full printable report (HTML) of one of my company's reports.</summary>
    [HttpGet("reports/{id:int}/html")]
    [Produces("text/html")]
    public async Task<ContentResult> Html(int id)
    {
        var d = await portal.ReportAsync(this.MeId(), id);   // throws "Report not found." for any report that is not mine
        return Content(await gov.ReportHtmlAsync(d.Report), "text/html; charset=utf-8");
    }
}
