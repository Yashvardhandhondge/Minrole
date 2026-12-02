using System.Net;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;

namespace SecureShift.Tests.Api;

/// <summary>
/// Cloud Admin through the API, with the brand-new company demo: add "CareWell Hospitals", upload its 3 JSON files
/// (samples/governance/carewell-hospitals), then identities, findings, generated roles, rules, patterns, dashboard.
/// </summary>
public class ApiGovernanceTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    private static readonly string CareWell = Path.Combine(AppContext.BaseDirectory, "samples", "governance", "carewell-hospitals");

    private static Dictionary<string, (string, byte[])> CareWellFiles() => new()
    {
        ["roleAssignments"] = ("role-assignments.json", File.ReadAllBytes(Path.Combine(CareWell, "role-assignments.json"))),
        ["activityLog"] = ("activity-log-90d.json", File.ReadAllBytes(Path.Combine(CareWell, "activity-log-90d.json"))),
        ["rolesCatalog"] = ("roles-catalog.json", File.ReadAllBytes(Path.Combine(CareWell, "roles-catalog.json"))),
    };

    private async Task<(ApiClient Ca, int CompanyId)> CareWellAsync()
    {
        var ca = await api.LoginAsync("cloudadmin");
        var list = (await ca.GetAsync("/api/companies")).Ok().Json.EnumerateArray().ToList();
        var existing = list.FirstOrDefault(c => c.GetProperty("name").GetString() == "CareWell Hospitals");
        if (existing.ValueKind == JsonValueKind.Object) return (ca, existing.GetProperty("companyId").GetInt32());
        var c = (await ca.PostAsync("/api/companies", new { name = "CareWell Hospitals", tenantId = "8a1f0c3e-2b4d-4e6f-9a7b-1c2d3e4f5a6b", subscriptions = 3 })).Ok().Json;
        return (ca, c.GetProperty("companyId").GetInt32());
    }

    private static Dictionary<string, string> Form(int companyId, bool validateOnly, string from = "2026-08-31", string to = "2026-11-28") => new()
    {
        ["companyId"] = companyId.ToString(), ["periodFrom"] = from, ["periodTo"] = to, ["validateOnly"] = validateOnly ? "true" : "false",
    };

    [Fact]
    public async Task Companies_add_with_the_prototype_rules()
    {
        var ca = await api.LoginAsync("cloudadmin");
        Assert.True((await ca.GetAsync("/api/companies")).Ok().Json.GetArrayLength() >= 10);   // 10 seeded (+ CareWell when that test ran first)
        var bad = (await ca.PostAsync("/api/companies", new { name = "Northwind Traders", tenantId = "x", subscriptions = "0" })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Company name: This company already exists", "Tenant ID: Enter a valid tenant ID", "Subscriptions: At least 1 (max 500)"], bad.Errors);
        var north = (await ca.GetAsync("/api/companies/1")).Ok().Json;
        Assert.Equal(("MEDIUM", "AN-2026-1110"), (north.GetProperty("riskLevel").GetString(), north.GetProperty("lastAnalysisCode").GetString()));
        Assert.False(north.TryGetProperty("logins", out _));   // no company logins any more
        Assert.Equal("PENDING", (await ca.GetAsync("/api/companies/4")).Ok().Json.GetProperty("riskLevel").GetString());
    }

    [Fact]
    public async Task New_company_uploads_its_3_files_validates_then_runs_the_analysis()
    {
        var (ca, id) = await CareWellAsync();

        // step 2: only the 4 checks
        var check = (await ca.UploadAsync("/api/analyses", Form(id, true), CareWellFiles())).Ok().Json;
        Assert.Equal(["Schema validation", "Missing fields check", "Duplicate data check", "Activity coverage"],
            check.GetProperty("steps").EnumerateArray().Select(s => s.GetProperty("name").GetString()));
        Assert.All(check.GetProperty("steps").EnumerateArray(), s => Assert.True(s.GetProperty("ok").GetBoolean()));
        Assert.Contains("for CareWell Hospitals", check.GetProperty("steps")[3].GetProperty("message").GetString());
        Assert.Equal(JsonValueKind.Null, check.GetProperty("analysis").ValueKind);
        await using (var ctx = api.Db.CreateContext()) Assert.Equal(4, await ctx.Analyses.CountAsync());   // nothing saved yet

        // step 3: scored and saved in one transaction
        var run = (await ca.UploadAsync("/api/analyses", Form(id, false), CareWellFiles())).Ok().Json;
        var a = run.GetProperty("analysis");
        Assert.Equal(("CareWell Hospitals", 12, 90, "Complete"), (a.GetProperty("company").GetString(), a.GetProperty("identities").GetInt32(), a.GetProperty("days").GetInt32(), a.GetProperty("status").GetString()));
        Assert.Equal(6, run.GetProperty("stages").GetArrayLength());
        var analysisId = a.GetProperty("analysisId").GetInt32();

        var ids = (await ca.GetAsync($"/api/identities?companyId={id}")).Ok().Json;
        Assert.Equal(analysisId, ids.GetProperty("analysis").GetProperty("analysisId").GetInt32());
        var items = ids.GetProperty("items").EnumerateArray().ToList();
        Assert.Equal(12, items.Count);
        Assert.Contains(items, i => i.GetProperty("userName").GetString() == "dr-anita-rao" && i.GetProperty("type").GetString() == "User");
        Assert.Contains(items, i => i.GetProperty("userName").GetString() == "svc-patient-portal" && i.GetProperty("risk").GetString() == "HIGH");
        Assert.True(items.Select(i => i.GetProperty("score").GetInt32()).SequenceEqual(items.Select(i => i.GetProperty("score").GetInt32()).OrderByDescending(x => x)));

        var portal = items.First(i => i.GetProperty("userName").GetString() == "svc-patient-portal");
        var detail = (await ca.GetAsync($"/api/identities/{portal.GetProperty("identityId").GetInt32()}?analysisId={analysisId}")).Ok().Json;
        Assert.Equal(3, detail.GetProperty("signals").GetArrayLength());
        Assert.True(detail.GetProperty("permissionsUsed").GetArrayLength() > 0);
        Assert.True(detail.GetProperty("unusedHighRisk").GetArrayLength() > 0);

        var findings = (await ca.GetAsync($"/api/findings?analysisId={analysisId}&severity=HIGH")).Ok().Json;
        Assert.Equal(a.GetProperty("highRisk").GetInt32(), findings.GetProperty("total").GetInt32());
        Assert.All(findings.GetProperty("items").EnumerateArray(), f => Assert.Equal("HIGH", f.GetProperty("severity").GetString()));

        var roles = (await ca.GetAsync($"/api/generated-roles?analysisId={analysisId}")).Ok().Json;
        Assert.Equal(run.GetProperty("rolesGenerated").GetInt32(), roles.GetProperty("items").GetArrayLength());
        var role = roles.GetProperty("items")[0];
        var roleId = role.GetProperty("generatedRoleId").GetInt32();
        Assert.StartsWith("az role definition create --role-definition ", role.GetProperty("azCommand").GetString());
        Assert.True((await ca.PostAsync($"/api/generated-roles/{roleId}/review", new { reviewed = true })).Ok().Json.GetProperty("reviewed").GetBoolean());
        Assert.False((await ca.PostAsync($"/api/generated-roles/{roleId}/baseline-read", new { include = false })).Ok().Json.GetProperty("includeBaselineRead").GetBoolean());
        Assert.Contains(roles.GetProperty("items").EnumerateArray(), r => r.GetProperty("rare").GetArrayLength() > 0);   // svc-patient-portal backup/action once

        var dash = (await ca.GetAsync("/api/analyses/dashboard")).Ok().Json;
        Assert.Equal(analysisId, dash.GetProperty("latest").GetProperty("analysisId").GetInt32());
        Assert.Equal(12, dash.GetProperty("high").GetInt32() + dash.GetProperty("medium").GetInt32() + dash.GetProperty("low").GetInt32());
        var notes = (await ca.GetAsync("/api/notifications")).Ok().Json;
        Assert.Contains(notes.GetProperty("items").EnumerateArray(), n => n.GetProperty("message").GetString() == $"Analysis {a.GetProperty("code").GetString()} completed for CareWell Hospitals");
        Assert.True((await ca.PostAsync("/api/notifications/read-all")).Ok().Json.GetProperty("marked").GetInt32() > 0);
        Assert.Equal(0, (await ca.GetAsync("/api/notifications")).Ok().Json.GetProperty("unread").GetInt32());
    }

    [Fact]
    public async Task Bad_files_and_bad_periods_are_refused_and_nothing_is_saved()
    {
        var (ca, id) = await CareWellAsync();
        await using var ctx = api.Db.CreateContext();
        var before = await ctx.Analyses.CountAsync();

        var broken = CareWellFiles();
        broken["activityLog"] = ("activity-log-broken.json", File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "samples", "governance", "bad", "activity-log-broken.json")));
        var r = (await ca.UploadAsync("/api/analyses", Form(id, false), broken)).Expect(HttpStatusCode.BadRequest);
        Assert.StartsWith("Schema validation failed: activity-log-broken.json is not valid JSON", r.Detail);
        Assert.False(r.Json.GetProperty("steps")[0].GetProperty("ok").GetBoolean());

        var missing = CareWellFiles();
        missing["roleAssignments"] = ("role-assignments-missing-fields.json", File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "samples", "governance", "bad", "role-assignments-missing-fields.json")));
        Assert.Contains("record 2 has no principalId, scope", (await ca.UploadAsync("/api/analyses", Form(id, true), missing)).Expect(HttpStatusCode.BadRequest).Detail);

        // the CareWell activity log has no events of these identities in 2025
        Assert.StartsWith("Activity coverage failed", (await ca.UploadAsync("/api/analyses", Form(id, true, "2025-01-01", "2025-03-31"), CareWellFiles())).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("Period must be at least 7 days", (await ca.UploadAsync("/api/analyses", Form(id, true, "2026-11-01", "2026-11-03"), CareWellFiles())).Expect(HttpStatusCode.BadRequest).Detail);
        var noFile = CareWellFiles();
        noFile.Remove("rolesCatalog");
        Assert.Equal("Roles Catalog (JSON): choose the JSON file.", (await ca.UploadAsync("/api/analyses", Form(id, true), noFile)).Expect(HttpStatusCode.BadRequest).Detail);
        var txt = CareWellFiles();
        txt["rolesCatalog"] = ("roles.txt", [1, 2, 3]);
        Assert.Equal("Roles Catalog (JSON): please choose a .json file (roles.txt).", (await ca.UploadAsync("/api/analyses", Form(id, true), txt)).Expect(HttpStatusCode.BadRequest).Detail);

        Assert.Equal(before, await ctx.Analyses.CountAsync());
    }

    [Fact]
    public async Task Sample_files_are_served_to_the_Cloud_Admin_only()
    {
        var ca = await api.LoginAsync("cloudadmin");
        var list = (await ca.GetAsync("/api/analyses/samples")).Ok().Json.EnumerateArray().Select(x => x.GetString()).ToList();
        Assert.Contains("carewell-hospitals/role-assignments.json", list);
        Assert.Contains("role-assignments.json", list);
        Assert.StartsWith("[", (await ca.GetAsync("/api/analyses/samples/carewell-hospitals/roles-catalog.json")).Ok().Text.TrimStart());
        (await ca.GetAsync("/api/analyses/samples/..%2F..%2Fappsettings.json")).Expect(HttpStatusCode.NotFound);
        (await (await api.LoginAsync("superadmin")).GetAsync("/api/analyses/samples")).Expect(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Rules_and_high_risk_patterns()
    {
        var ca = await api.LoginAsync("cloudadmin");
        Assert.Equal(50, (await ca.GetAsync("/api/rule-settings")).Ok().Json.GetProperty("weightUnused").GetInt32());
        Assert.Equal("Weights must add up to 100% before saving",
            (await ca.PutAsync("/api/rule-settings", new { weightUnused = 50, weightHighRisk = 30, weightScope = 30, defaultPeriodDays = 90, rareThreshold = 3, includeBaselineRead = true })).Expect(HttpStatusCode.BadRequest).Detail);
        var saved = (await ca.PutAsync("/api/rule-settings", new { weightUnused = 60, weightHighRisk = 20, weightScope = 20, defaultPeriodDays = 60, rareThreshold = 5, includeBaselineRead = false })).Ok().Json;
        Assert.Equal((60, "Aarav Mehta"), (saved.GetProperty("weightUnused").GetInt32(), saved.GetProperty("updatedBy").GetString()));
        Assert.Contains("\"unused\": 60", saved.GetProperty("json").GetString());

        Assert.Equal("Pattern: Only letters, numbers, . / * - are allowed", (await ca.PostAsync("/api/high-risk-patterns", new { pattern = "bad pattern!" })).Expect(HttpStatusCode.BadRequest).Detail);
        var after = (await ca.PostAsync("/api/high-risk-patterns", new { pattern = "Microsoft.Sql/*/write" })).Ok().Json.EnumerateArray().ToList();
        var added = after.First(p => p.GetProperty("pattern").GetString() == "Microsoft.Sql/*/write").GetProperty("patternId").GetInt32();
        Assert.Equal("Pattern: This pattern already exists", (await ca.PostAsync("/api/high-risk-patterns", new { pattern = "microsoft.sql/*/WRITE" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.False((await ca.PutAsync($"/api/high-risk-patterns/{added}", new { enabled = false })).Ok().Json.EnumerateArray().First(p => p.GetProperty("patternId").GetInt32() == added).GetProperty("enabled").GetBoolean());
        Assert.DoesNotContain((await ca.DeleteAsync($"/api/high-risk-patterns/{added}")).Ok().Json.EnumerateArray(), p => p.GetProperty("patternId").GetInt32() == added);

        var reset = (await ca.PostAsync("/api/rule-settings/reset")).Ok().Json;
        Assert.Equal((50, 30, 20, 90), (reset.GetProperty("weightUnused").GetInt32(), reset.GetProperty("weightHighRisk").GetInt32(), reset.GetProperty("weightScope").GetInt32(), reset.GetProperty("defaultPeriodDays").GetInt32()));
        Assert.Equal(4, (await ca.GetAsync("/api/high-risk-patterns")).Ok().Json.GetArrayLength());
    }
}
