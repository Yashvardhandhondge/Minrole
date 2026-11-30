using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Api.Contracts;

/* ------------------------------------------------------------------ companies + company logins */

/// <param name="RiskLevel">HIGH / MEDIUM / LOW of the latest analysis (SS.GOV.riskBand), PENDING = not analysed.</param>
/// <param name="Logins">Active Company Reviewer accounts of this company.</param>
public sealed record CompanyRow(int CompanyId, string Name, string? TenantId, int Subscriptions, int Identities, decimal AvgScore, int HighRisk,
    string LastAnalysis, int? LastAnalysisId, string? LastAnalysisCode, string RiskLevel, int Logins, string CreatedOn, DateTime CreatedAtUtc)
{
    public static CompanyRow From(Company c)
    {
        var l = GovernanceService.LatestOf(c);
        return new CompanyRow(c.CompanyId, c.CompanyName, c.TenantId, c.Subscriptions, l?.IdentityCount ?? 0, l?.AvgScore ?? 0, l?.HighRiskCount ?? 0,
            l is null ? "Not analysed" : Fmt.DateOf(l.RunAt), l?.AnalysisId, l?.Code, l is null ? "PENDING" : GovernanceScoring.RiskBand(l.AvgScore ?? 0),
            c.Users.Count(u => u.Status == "Active"), Fmt.DateOf(c.CreatedAt), c.CreatedAt);
    }
}

/// <param name="Subscriptions">Text like the form field ("2"): the server checks "At least 1 (max 500)".</param>
public sealed record CompanyRequest(string? Name, string? TenantId, string? Subscriptions);

public sealed record CompanyLoginRow(int UserId, string Code, string FullName, string Email, string? Phone, string Status, bool MustChangePassword,
    string? LastLogin, string CreatedOn)
{
    public static CompanyLoginRow From(User u) => new(u.UserId, u.Code ?? "", u.FullName, u.Email, u.Phone, u.Status, u.MustChangePassword,
        u.LastLoginAt is null ? null : Fmt.DateTime(u.LastLoginAt.Value), Fmt.DateOf(u.CreatedAt));
}

public sealed record CompanyLoginRequest(string? FullName, string? Email, string? Phone);

/// <summary>Shown ONCE: the Cloud Admin gives these details to the company person directly (no email).</summary>
public sealed record CompanyLoginCreatedResponse(CompanyLoginRow User, string CompanyName, string TemporaryPassword);

public sealed record ActiveRequest(bool Active);

/* ------------------------------------------------------------------ analyses */

public sealed record AnalysisRow(int AnalysisId, string Code, int CompanyId, string Company, string PeriodFrom, string PeriodTo, string Period,
    int Days, string RunAt, string Status, int Identities, decimal AvgScore, int HighRisk, string? RunBy)
{
    public static AnalysisRow From(Analysis a) => new(a.AnalysisId, a.Code, a.CompanyId, a.Company?.CompanyName ?? "", Fmt.Date(a.PeriodFrom), Fmt.Date(a.PeriodTo),
        $"{Fmt.Date(a.PeriodFrom)} - {Fmt.Date(a.PeriodTo)}", a.PeriodDays ?? 0, Fmt.DateTime(a.RunAt), a.Status, a.IdentityCount ?? 0, a.AvgScore ?? 0,
        a.HighRiskCount ?? 0, a.RunByNavigation?.FullName);
}

public sealed record TrendPoint(string Code, string PeriodTo, decimal AvgScore);

public sealed record GovernanceDashboardResponse(AnalysisRow? Latest, int OpenFindings, int PendingRoles, int High, int Medium, int Low,
    IReadOnlyList<IdentityRow> Top5, IReadOnlyList<TrendPoint> Trend);

public sealed record StepRow(string Name, bool Ok, string Message)
{
    public static StepRow From(ValidationStep s) => new(s.Name, s.Ok, s.Message);
}

/// <param name="Analysis">null when only the files were checked (validateOnly = true).</param>
/// <param name="Stages">The 6 stages the page animates (analysis.js runAnalysis()).</param>
public sealed record AnalysisRunResponse(IReadOnlyList<StepRow> Steps, string Summary, IReadOnlyList<string> Stages, AnalysisRow? Analysis, int RolesGenerated);

/* ------------------------------------------------------------------ identities */

public sealed record IdentityRow(int IdentityId, string UserName, string DisplayName, string Type, string Role, string Scope, int Granted, int Used,
    int Score, string Risk)
{
    public static IdentityRow From(VwIdentityRisk v) => new(v.IdentityId ?? 0, v.UserName ?? "", v.DisplayName ?? "", v.IdentityType ?? "", v.AssignedRole ?? "",
        v.ScopeName ?? v.Scope ?? "", v.GrantedCount ?? 0, v.UsedCount ?? 0, v.RiskScore ?? 0, v.RiskLevel ?? GovernanceScoring.RiskOf(v.RiskScore ?? 0));
}

public sealed record IdentitiesResponse(AnalysisRow Analysis, IReadOnlyList<IdentityRow> Items);

public sealed record SignalRow(string Signal, string Value, string Weight);

public sealed record UsageRow(string Action, string FirstSeen, string LastSeen, int Events, string? ResourceGroup);

public sealed record UnusedRow(string Action, string Category, string Severity);

public sealed record IdentityDetailResponse(AnalysisRow Analysis, int IdentityId, string UserName, string DisplayName, string Type, string Role,
    string Scope, string? ScopeName, string? SuggestedScope, int Score, string Risk, IReadOnlyList<SignalRow> Signals, int Granted, int Used, int Unused,
    IReadOnlyList<UsageRow> PermissionsUsed, IReadOnlyList<UnusedRow> UnusedHighRisk, int? GeneratedRoleId, string? GeneratedRoleName);

/* ------------------------------------------------------------------ findings */

public sealed record FindingRow(int FindingId, string Code, int IdentityId, string IdentityName, string UserName, string Action, string Category,
    string LastUsed, string Role, string Severity, string Status)
{
    public static FindingRow From(Finding f) => new(f.FindingId, f.Code ?? "", f.IdentityId, f.Identity?.DisplayName ?? "", f.Identity?.UserName ?? "", f.Action,
        f.Category, f.LastUsed is null ? "Never" : Fmt.Date(f.LastUsed.Value), f.GrantedByRole, f.Severity, f.Status);
}

public sealed record IdentityOption(int IdentityId, string DisplayName, string UserName);

/// <param name="ByCategory">Open findings per category: Delete, Network, Key Vault, Role Assignment.</param>
public sealed record FindingsResponse(AnalysisRow Analysis, int Total, IReadOnlyDictionary<string, int> ByCategory, IReadOnlyList<FindingRow> Items,
    IReadOnlyList<IdentityOption> Identities);

/* ------------------------------------------------------------------ generated roles */

public sealed record RareRow(string Action, string? Note);

/// <param name="Json">The Azure custom role definition (roles.js roleJson()).</param>
/// <param name="AzCommand">az role definition create --role-definition &lt;name&gt;.json</param>
public sealed record GeneratedRoleRow(int GeneratedRoleId, string RoleName, int IdentityId, string IdentityName, string UserName, string OriginalRole,
    string Scope, int Actions, bool Reviewed, string? ReviewedBy, string? ReviewedAt, bool IncludeBaselineRead, IReadOnlyList<RareRow> Rare,
    string Json, string AzCommand)
{
    public static GeneratedRoleRow From(GeneratedRole r) => new(r.GeneratedRoleId, r.RoleName, r.IdentityId, r.Identity?.DisplayName ?? "", r.Identity?.UserName ?? "",
        r.OriginalRole, r.AssignableScope, GovernanceService.RoleActions(r).Count, r.IsReviewed, r.ReviewedByNavigation?.FullName,
        r.ReviewedAt is null ? null : Fmt.DateTime(r.ReviewedAt.Value), r.IncludeBaselineRead,
        r.GeneratedRoleActions.Where(a => a.IsRare).Select(a => new RareRow(a.Action, a.Note)).ToList(), GovernanceService.RoleJson(r),
        $"az role definition create --role-definition {r.RoleName}.json");
}

public sealed record GeneratedRolesResponse(AnalysisRow Analysis, int Reviewed, int RareThreshold, IReadOnlyList<GeneratedRoleRow> Items);

public sealed record ReviewedRequest(bool Reviewed);

public sealed record BaselineReadRequest(bool Include);

/* ------------------------------------------------------------------ rules + patterns */

public sealed record RulesResponse(int WeightUnused, int WeightHighRisk, int WeightScope, int DefaultPeriodDays, int RareThreshold, bool IncludeBaselineRead,
    string? UpdatedAt, string? UpdatedBy, IReadOnlyList<int> PeriodPresets, string Json);

public sealed record RulesRequest(int WeightUnused, int WeightHighRisk, int WeightScope, int DefaultPeriodDays, int RareThreshold, bool IncludeBaselineRead);

public sealed record PatternRow(int PatternId, string Pattern, bool Enabled)
{
    public static PatternRow From(HighRiskPattern p) => new(p.PatternId, p.Pattern, p.IsEnabled);
}

public sealed record PatternRequest(string? Pattern);

public sealed record EnabledRequest(bool Enabled);

/* ------------------------------------------------------------------ reports */

/// <param name="Status">Draft (not sent) -> Sent (waiting for the company) -> Accepted | Rejected (the company's final decision).</param>
public sealed record ReportRow(int ReportId, string Code, int AnalysisId, string AnalysisCode, string Period, int CompanyId, string Company, string Date,
    int Identities, decimal AvgScore, int HighRisk, string Status, string? SentAt, string? SentBy, string? DecidedAt, string? DecidedBy, string? Comment)
{
    public static ReportRow From(Report r) => new(r.ReportId, r.Code, r.AnalysisId, r.Analysis?.Code ?? "",
        r.Analysis is null ? "" : $"{Fmt.Date(r.Analysis.PeriodFrom)} - {Fmt.Date(r.Analysis.PeriodTo)}", r.Analysis?.CompanyId ?? 0, r.Analysis?.Company?.CompanyName ?? "",
        Fmt.DateOf(r.GeneratedAt), r.IdentityCount, r.AvgScore, r.HighRiskCount, r.Status,
        r.SentAt is null ? null : Fmt.DateTime(r.SentAt.Value), r.SentByNavigation?.FullName,
        r.DecidedAt is null ? null : Fmt.DateTime(r.DecidedAt.Value), r.DecidedByNavigation?.FullName, r.DecisionComment);
}

/// <param name="FixFirst">The 3 identities with the highest score.</param>
public sealed record ReportDetailResponse(ReportRow Report, IReadOnlyList<IdentityRow> FixFirst, int High, int Medium, int Low);

public sealed record GenerateReportRequest(int CompanyId);

/// <param name="Decision">"Accept" or "Reject".</param>
/// <param name="Comment">Optional when accepting; a reason of at least 5 characters when rejecting (max 500).</param>
public sealed record ReportDecisionRequest(string? Decision, string? Comment);

/* ------------------------------------------------------------------ company portal (Company Reviewer) */

public sealed record CompanySummary(int CompanyId, string Name, string? TenantId, int Subscriptions);

/// <param name="Waiting">Reports sent to the company that are not decided yet.</param>
public sealed record CompanyDashboardResponse(CompanySummary Company, ReportRow? LatestReport, int Waiting, int High, int Medium, int Low,
    IReadOnlyList<IdentityRow> Top5);

public sealed record CompanyReportResponse(ReportRow Report, IReadOnlyList<IdentityRow> FixFirst, int High, int Medium, int Low,
    IReadOnlyList<FindingRow> Findings, IReadOnlyDictionary<string, int> FindingsByCategory, IReadOnlyList<GeneratedRoleRow> Roles);
