using System.Net;
using System.Text.Json;

namespace SecureShift.Tests.Api;

/// <summary>
/// Admin, Architect and Executive through the API: enterprise -> classification (EMSI) -> application -> component ->
/// dependency -> assessment -> simulation -> plan (phases 15/20/45/rest) -> submit -> executive decision.
/// The numbers are the prototype's (the same formulas the console tests check against the prototype JavaScript).
/// </summary>
public class ApiModernizationTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    [Fact]
    public async Task Seeded_enterprises_with_the_prototype_EMSI_and_lists_in_prototype_shapes()
    {
        var admin = await api.LoginAsync("admin");
        var ents = (await admin.GetAsync("/api/enterprises")).Ok().Json.EnumerateArray().ToList();
        Assert.True(ents.Count >= 3);
        var bank = ents.First(e => e.GetProperty("id").GetString() == "ENT-001");
        Assert.Equal("Northwind Bank", bank.GetProperty("name").GetString());
        var emsi = bank.GetProperty("emsi");
        Assert.Equal(12, emsi.GetProperty("rows").GetArrayLength());
        Assert.Equal(PrototypeData.Emdt.Items("enterprises").Single(e => e.Str("id") == "ENT-001").Num("score"), emsi.GetProperty("score").GetDouble());
        Assert.Equal(["Java", ".NET", "COBOL"], bank.GetProperty("classification").GetProperty("techs").EnumerateArray().Select(t => t.GetString()));
        Assert.Equal(JsonValueKind.Null, ents.First(e => e.GetProperty("id").GetString() == "ENT-003").GetProperty("emsi").ValueKind);

        var app = (await admin.GetAsync("/api/applications?enterpriseId=1")).Ok().Json.EnumerateArray().First(a => a.GetProperty("id").GetString() == "APP-001");
        Assert.Equal(("ENT-001", ".NET", "Yes", 14), (app.GetProperty("ent").GetString(), app.GetProperty("tech").GetString(), app.GetProperty("sensitive").GetString(), app.GetProperty("age").GetInt32()));
        Assert.Contains((await admin.GetAsync("/api/components?enterpriseId=1")).Ok().Json.EnumerateArray(), n => n.GetProperty("id").GetString() == "N-05" && n.GetProperty("app").GetString() == "APP-001");
        Assert.Contains((await admin.GetAsync("/api/dependencies?enterpriseId=1")).Ok().Json.EnumerateArray(), l => l.GetProperty("id").GetString() == "DEP-004" && l.GetProperty("source").GetString() == "N-05" && l.GetProperty("target").GetString() == "N-04");
    }

    [Fact]
    public async Task Admin_onboards_an_enterprise_classifies_registers_and_links()
    {
        var admin = await api.LoginAsync("admin");
        var bad = (await admin.PostAsync("/api/enterprises", new { name = "x", industry = "", city = "P1", contact = "", email = "no", phone = "1" })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(6, bad.Errors.Count);
        var ent = (await admin.PostAsync("/api/enterprises", new { name = "Tailspin Toys", industry = "Retail", city = "Pune", contact = "Kavita Desai", email = "kavita.desai@tailspin.com", phone = "9812300011" })).Ok().Json;
        var entId = ent.GetProperty("enterpriseId").GetInt32();
        Assert.Equal("This enterprise is already registered", (await admin.PostAsync("/api/enterprises", new { name = "TAILSPIN TOYS", industry = "Retail", city = "Pune", contact = "Kavita Desai", email = "kavita.desai@tailspin.com", phone = "9812300011" }))
            .Expect(HttpStatusCode.BadRequest).Errors.Single().Replace("Enterprise Name: ", ""));
        (await admin.PutAsync($"/api/enterprises/{entId}", new { city = "Mumbai", contact = "Kavita Desai", email = "kavita@tailspin.com", phone = "9812300011" })).Ok();

        // classification: the sum rule, then the EMSI from the server (FullWorkflowTests: 32.33 Growth)
        var form = new
        {
            totalApps = "12", deps = "20", apis = "8", loc = "250000", dbs = "3", storageGB = "400", envs = "2", cloud = "Public Cloud", units = "2", users = "30",
            techs = new[] { "Java", ".NET" }, policies = new[] { "HIPAA", "ISO 27001" }, critLow = "3", critMedium = "4", critHigh = "3", critCritical = "1",
        };
        var sumError = (await admin.PutAsync($"/api/classifications/{entId}", form)).Expect(HttpStatusCode.BadRequest);
        Assert.Contains("Criticality Critical: Low + Medium + High + Critical must equal Total applications", sumError.Errors);
        var classified = (await admin.PutAsync($"/api/classifications/{entId}", form with { critCritical = "2" })).Ok().Json;
        Assert.Equal((32.33, "Growth"), (classified.GetProperty("emsi").GetProperty("score").GetDouble(), classified.GetProperty("emsi").GetProperty("category").GetString()));

        // application (prototype rules, age 0-50 like the database)
        var appBody = new
        {
            enterpriseId = entId, name = "Flight Booking", unit = "Sales", owner = "Web Team", status = "Active", deployment = "Public Cloud", tech = "Java",
            framework = "Java 17", support = "Supported", age = "61", docQuality = "Good", complexity = "Medium", loc = "300000", criticality = "Critical",
            sensitive = "Yes", securityIssues = "1", downtime = "Low", compliance = "1",
        };
        Assert.Contains("Age (years): Whole number from 0 to 50", (await admin.PostAsync("/api/applications", appBody)).Expect(HttpStatusCode.BadRequest).Errors);
        var app = (await admin.PostAsync("/api/applications", appBody with { age = "6" })).Ok().Json;
        var appId = app.GetProperty("applicationId").GetInt32();
        var appCode = app.GetProperty("id").GetString();
        Assert.Contains("already exists", (await admin.PostAsync("/api/applications", appBody with { age = "6" })).Expect(HttpStatusCode.BadRequest).Detail);
        (await admin.PutAsync($"/api/applications/{appId}", appBody with { age = "7", name = "Flight Booking Portal" })).Ok();

        var comp = (await admin.PostAsync("/api/components", new { enterpriseId = entId, type = "Database", applicationId = appId, name = "Booking Database" })).Ok().Json;
        var compCode = comp.GetProperty("id").GetString();
        Assert.Contains("A component with this name already exists", (await admin.PostAsync("/api/components", new { enterpriseId = entId, type = "Database", applicationId = appId, name = "booking database" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("Target: A component cannot depend on its own parent application",
            (await admin.PostAsync("/api/dependencies", new { enterpriseId = entId, source = compCode, target = appCode, criticality = "High" })).Expect(HttpStatusCode.BadRequest).Detail);
        var link = (await admin.PostAsync("/api/dependencies", new { enterpriseId = entId, source = appCode, target = compCode, criticality = "Critical", desc = "Stores bookings" })).Ok().Json;
        Assert.Equal(("Database", 12), (link.GetProperty("type").GetString(), link.GetProperty("points").GetInt32()));
        Assert.Equal("Target: This link already exists", (await admin.PostAsync("/api/dependencies", new { enterpriseId = entId, source = appCode, target = compCode, criticality = "Low" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Contains("Remove the 1 link(s) using this component first", (await admin.DeleteAsync($"/api/components/{comp.GetProperty("componentId").GetInt32()}")).Expect(HttpStatusCode.BadRequest).Detail);

        // the Architect cannot change the inventory
        var arch = await api.LoginAsync("architect");
        (await arch.PostAsync("/api/enterprises", new { name = "Nope" })).Expect(HttpStatusCode.Forbidden);
        (await arch.DeleteAsync($"/api/applications/{appId}")).Expect(HttpStatusCode.Forbidden);

        // delete: the link and the component go too
        Assert.Equal(1, (await admin.DeleteAsync($"/api/applications/{appId}")).Ok().Json.GetProperty("linksRemoved").GetInt32());
        Assert.Contains("cannot be deleted", (await admin.DeleteAsync("/api/applications/1")).Expect(HttpStatusCode.BadRequest).Detail);   // APP-001 has assessments
    }

    [Fact]
    public async Task Architect_assesses_simulates_plans_and_the_Executive_decides()
    {
        var arch = await api.LoginAsync("architect");
        var a = (await arch.PostAsync("/api/assessments", new { applicationId = 2 })).Ok().Json;   // Customer360 (not assessed in the seed)
        var p = PrototypeData.Emdt.Items("seedApps").Single(x => x.Str("id") == "APP-002");
        Assert.Equal((p.Int("td"), p.Int("gr"), p.Int("di")), (a.GetProperty("td").GetInt32(), a.GetProperty("gr").GetInt32(), a.GetProperty("di").GetInt32()));
        Assert.Equal(5, a.GetProperty("tdFactors").GetArrayLength());

        Assert.Equal("Choose a strategy", (await arch.PostAsync("/api/simulations", new { applicationId = 2, strategy = "Teleport" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("That application is not assessed yet - assess it first", (await arch.PostAsync("/api/simulations", new { applicationId = 4, strategy = "Rehost" })).Expect(HttpStatusCode.BadRequest).Detail);
        var sim = (await arch.PostAsync("/api/simulations", new { applicationId = 2, strategy = "Refactor" })).Ok().Json;
        var effort = sim.GetProperty("effort").GetInt32();
        Assert.Equal(effort, sim.GetProperty("phases").EnumerateArray().Sum(x => x.GetProperty("weeks").GetInt32()));
        var simId = sim.GetProperty("simulationId").GetInt32();

        var discard = (await arch.PostAsync("/api/simulations", new { applicationId = 2, strategy = "Rehost" })).Ok().Json;
        (await arch.DeleteAsync($"/api/simulations/{discard.GetProperty("simulationId").GetInt32()}")).Expect(HttpStatusCode.NoContent);

        Assert.Equal("Plan name: Plan name must be 5-80 characters", (await arch.PostAsync("/api/plans", new { simulationId = simId, name = "Tiny", submit = false })).Expect(HttpStatusCode.BadRequest).Detail);
        var plan = (await arch.PostAsync("/api/plans", new { simulationId = simId, name = "Customer360 Refactor Plan", notes = "Phase it", submit = false })).Ok().Json;
        var planId = plan.GetProperty("planId").GetInt32();
        Assert.Equal(("Draft", 4, effort), (plan.GetProperty("status").GetString(), plan.GetProperty("phases").GetArrayLength(), plan.GetProperty("snapshot").GetProperty("effort").GetInt32()));
        Assert.Contains("already has a plan", (await arch.DeleteAsync($"/api/simulations/{simId}")).Expect(HttpStatusCode.BadRequest).Detail);

        // the Executive does not see drafts and cannot decide them
        var exec = await api.LoginAsync("executive");
        Assert.DoesNotContain((await exec.GetAsync("/api/plans")).Ok().Json.EnumerateArray(), x => x.GetProperty("planId").GetInt32() == planId);
        (await exec.GetAsync($"/api/plans/{planId}")).Expect(HttpStatusCode.NotFound);

        var submitted = (await arch.PutAsync($"/api/plans/{planId}", new { name = "Customer360 Refactor Plan", notes = "Phase it carefully", submit = true })).Ok().Json;
        Assert.Equal("Submitted", submitted.GetProperty("status").GetString());
        Assert.Contains("read-only", (await arch.PutAsync($"/api/plans/{planId}", new { name = "Changed name here", submit = false })).Expect(HttpStatusCode.BadRequest).Detail);
        (await arch.PostAsync($"/api/plans/{planId}/decision", new { decision = "Approve" })).Expect(HttpStatusCode.Forbidden);

        Assert.Equal("Please give a reason (at least 5 characters) to reject", (await exec.PostAsync($"/api/plans/{planId}/decision", new { decision = "Reject", comment = "no" })).Expect(HttpStatusCode.BadRequest).Detail);
        var approved = (await exec.PostAsync($"/api/plans/{planId}/decision", new { decision = "Approve" })).Ok().Json;
        Assert.Equal(("Approved", "Approved.", "Shivanand Kumatekar"), (approved.GetProperty("status").GetString(), approved.GetProperty("execComment").GetString(), approved.GetProperty("decidedBy").GetString()));
        Assert.Contains("was already approved", (await exec.PostAsync($"/api/plans/{planId}/decision", new { decision = "Reject", comment = "Changed my mind" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Contains((await exec.GetAsync("/api/enterprises")).Ok().Json.EnumerateArray(), e => e.GetProperty("name").GetString() == "Northwind Bank");
    }
}
