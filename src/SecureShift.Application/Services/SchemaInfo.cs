namespace SecureShift.Application.Services;

/// <summary>
/// What the SecureShift part of schema dev must contain (same numbers as 03_verify_dev.sql)
/// after the baseline (01 + 02) AND every migration (V002 Company Reviewer) - i.e. right after "db setup".
/// </summary>
public static class SchemaInfo
{
    public const string Schema = "dev";
    public const string MigrationsTable = "__SchemaMigrations";
    /// <summary>Newest migration version in database/postgres/migrations (V002__company_reviewer.sql).</summary>
    public const int LatestVersion = 2;

    /// <summary>46 in the baseline + 3 from V002 (Users.CompanyId, Reports.SentBy, Reports.DecidedBy).</summary>
    public const int ExpectedForeignKeys = 49;

    /// <summary>Rows of 02_seed_data_postgresql_dev.sql alone (the baseline seed).</summary>
    public const int Seed02TotalRows = 569;

    /// <summary>Rows of a fresh database after db setup: 569 + V002 demo rows (1 role, 1 Company Reviewer, 1 notification).</summary>
    public const int SeedTotalRows = 572;

    /// <summary>The 28 tables, in the order 01/02 create and fill them (parents first).</summary>
    public static readonly IReadOnlyList<string> Tables =
    [
        "Roles", "Users", "AuditLogs",
        "Companies", "Analyses", "Identities", "IdentityScores", "PermissionUsage", "Findings",
        "GeneratedRoles", "GeneratedRoleActions", "RuleSettings", "HighRiskPatterns", "Reports", "Notifications",
        "Enterprises", "Classifications", "ClassificationTechnologies", "ClassificationPolicies",
        "Applications", "Components", "Dependencies", "Assessments", "AssessmentFactors",
        "Simulations", "SimulationImpacts", "Plans", "PlanPhases",
    ];

    public static readonly IReadOnlyList<string> Views =
    [
        "vw_UserLogin", "vw_LatestAssessment", "vw_PlanSummary", "vw_IdentityRisk",
    ];

    /// <summary>Rows per table of a fresh database (02 seed + the V002 demo rows).</summary>
    public static readonly IReadOnlyDictionary<string, int> SeedRowCounts = new Dictionary<string, int>
    {
        ["Roles"] = 6, ["Users"] = 26, ["AuditLogs"] = 8,
        ["Companies"] = 10, ["Analyses"] = 4, ["Identities"] = 128, ["IdentityScores"] = 128,
        ["PermissionUsage"] = 12, ["Findings"] = 37, ["GeneratedRoles"] = 5, ["GeneratedRoleActions"] = 16,
        ["RuleSettings"] = 1, ["HighRiskPatterns"] = 4, ["Reports"] = 4, ["Notifications"] = 4,
        ["Enterprises"] = 3, ["Classifications"] = 2, ["ClassificationTechnologies"] = 5, ["ClassificationPolicies"] = 6,
        ["Applications"] = 10, ["Components"] = 19, ["Dependencies"] = 20, ["Assessments"] = 5,
        ["AssessmentFactors"] = 55, ["Simulations"] = 6, ["SimulationImpacts"] = 18, ["Plans"] = 6, ["PlanPhases"] = 24,
    };

    /// <summary>Quoted, schema-qualified name, e.g. dev."Users". Only used with the fixed names above.</summary>
    public static string Qualified(string name) => $"{Schema}.\"{name.Replace("\"", "\"\"")}\"";
}
