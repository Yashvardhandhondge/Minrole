using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Modernization;

namespace SecureShift.Api.Controllers;

using SecureShift.Data.Models.Generated;   // inside the namespace: "Application" = the entity

/// <summary>Admin > Enterprises (admin-dashboard.js, enterprise.js). Admin, Architect and Executive can read; only the Admin registers / edits.</summary>
[ApiController]
[Route("api/enterprises")]
[Authorize(Policy = Policies.ModernizationRead)]
public sealed class EnterprisesController(ModernizationService emdt) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<EnterpriseRow>> List() => (await emdt.EnterprisesAsync()).Select(EnterpriseRow.From).ToList();

    [HttpGet("{id:int}")]
    public async Task<EnterpriseRow> Get(int id) => EnterpriseRow.From(await emdt.EnterpriseAsync(id) ?? throw new UserFacingException("Enterprise not found."));

    /// <summary>"Register New Enterprise" (step 1 of onboarding).</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<EnterpriseRow> Register(EnterpriseRequest b)
    {
        var e = await emdt.RegisterEnterpriseAsync(b.Name ?? "", b.Industry ?? "", b.City ?? "", b.Contact ?? "", b.Email ?? "", b.Phone ?? "", this.MeId());
        return await Get(e.EnterpriseId);
    }

    /// <summary>"Edit Registration": city, contact person, email, phone.</summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<EnterpriseRow> Update(int id, EnterpriseRequest b)
    {
        await emdt.UpdateRegistrationAsync(id, b.City ?? "", b.Contact ?? "", b.Email ?? "", b.Phone ?? "", this.MeId());
        return await Get(id);
    }
}

/// <summary>Admin > Classification (EMSI) (classification.js): the 12 answers -> EMSI score, category, subscription plan.</summary>
[ApiController]
[Route("api/classifications")]
[Authorize(Policy = Policies.Modernization)]
public sealed class ClassificationsController(ModernizationService emdt) : ControllerBase
{
    /// <summary>The saved answers and the EMSI result of one enterprise (null = not classified yet).</summary>
    [HttpGet("{enterpriseId:int}")]
    public async Task<EnterpriseRow> Get(int enterpriseId) =>
        EnterpriseRow.From(await emdt.EnterpriseAsync(enterpriseId) ?? throw new UserFacingException("Enterprise not found."));

    /// <summary>"Save &amp; Calculate EMSI" with the prototype rules (Low + Medium + High + Critical = Total applications ...).</summary>
    [HttpPut("{enterpriseId:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<EnterpriseRow> Save(int enterpriseId, ClassificationRequest body)
    {
        await emdt.ClassifyAsync(enterpriseId, body.ToForm(), this.MeId());
        return await Get(enterpriseId);
    }
}

/// <summary>Application Inventory (applications.js, register-application.js). Admin manages, Architect reads.</summary>
[ApiController]
[Route("api/applications")]
[Authorize(Policy = Policies.Modernization)]
public sealed class ApplicationsController(ModernizationService emdt) : ControllerBase
{
    /// <summary>All applications, or only those of ?enterpriseId=.</summary>
    [HttpGet]
    public async Task<IReadOnlyList<AppRow>> List(int? enterpriseId)
    {
        var rows = new List<AppRow>();
        foreach (var e in (await emdt.EnterprisesAsync()).Where(e => enterpriseId is null || e.EnterpriseId == enterpriseId))
            rows.AddRange((await emdt.ApplicationsAsync(e.EnterpriseId)).Select(a => AppRow.From(a, e.Code ?? "")));
        return rows;
    }

    [HttpGet("{id:int}")]
    public async Task<AppRow> Get(int id)
    {
        var a = await emdt.ApplicationAsync(id) ?? throw new UserFacingException("Application not found.");
        return AppRow.From(a, a.Enterprise.Code ?? "");
    }

    /// <summary>Register an application (register-application.js rules; age 0-50 like the database).</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<AppRow> Register(ApplicationRequest body) => await Get((await emdt.SaveApplicationAsync(body.ToEntity(0), this.MeId())).ApplicationId);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<AppRow> Update(int id, ApplicationRequest body) => await Get((await emdt.SaveApplicationAsync(body.ToEntity(id), this.MeId())).ApplicationId);

    /// <summary>Deletes the application, its components and every link that uses them. Refused when it has assessments / simulations.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<object> Delete(int id) => new { linksRemoved = await emdt.DeleteApplicationAsync(id, this.MeId()) };
}

/// <summary>Components (Service / Database / API) of the applications (dependencies.js "Add Component").</summary>
[ApiController]
[Route("api/components")]
[Authorize(Policy = Policies.Modernization)]
public sealed class ComponentsController(ModernizationService emdt) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<ComponentRow>> List(int? enterpriseId)
    {
        var rows = new List<ComponentRow>();
        foreach (var e in (await emdt.EnterprisesAsync()).Where(e => enterpriseId is null || e.EnterpriseId == enterpriseId))
            rows.AddRange((await emdt.ComponentsAsync(e.EnterpriseId)).Select(c => ComponentRow.From(c, e.Code ?? "")));
        return rows;
    }

    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<ComponentRow> Add(ComponentRequest b)
    {
        var c = await emdt.AddComponentAsync(b.EnterpriseId, b.Type ?? "", b.ApplicationId, b.Name ?? "", this.MeId());
        return (await List(b.EnterpriseId)).First(x => x.ComponentId == c.ComponentId);
    }

    /// <summary>Refused while a link still uses the component.</summary>
    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id)
    {
        await emdt.DeleteComponentAsync(id, this.MeId());
        return NoContent();
    }
}

/// <summary>Dependency links between applications and components (dependencies.js); also the data of the digital twin.</summary>
[ApiController]
[Route("api/dependencies")]
[Authorize(Policy = Policies.Modernization)]
public sealed class DependenciesController(ModernizationService emdt) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<LinkRow>> List(int? enterpriseId)
    {
        var rows = new List<LinkRow>();
        foreach (var e in (await emdt.EnterprisesAsync()).Where(e => enterpriseId is null || e.EnterpriseId == enterpriseId))
            rows.AddRange((await emdt.LinksAsync(e.EnterpriseId)).Select(d => LinkRow.From(d, e.Code ?? "")));
        return rows;
    }

    /// <summary>"Save Dependency": required, not the same node, a component not on its own parent application, no duplicates.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Admin)]
    public async Task<LinkRow> Add(LinkRequest b) => await SaveAsync(null, b);

    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<LinkRow> Update(int id, LinkRequest b) => await SaveAsync(id, b);

    [HttpDelete("{id:int}")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> Delete(int id)
    {
        await emdt.DeleteLinkAsync(id, this.MeId());
        return NoContent();
    }

    private async Task<LinkRow> SaveAsync(int? id, LinkRequest b)
    {
        var nodes = await NodesByCodeAsync(b.EnterpriseId);
        nodes.TryGetValue((b.Source ?? "").Trim().ToUpperInvariant(), out var source);
        nodes.TryGetValue((b.Target ?? "").Trim().ToUpperInvariant(), out var target);
        var errors = ModernizationService.CheckLink(source, target, b.Criticality, b.Desc, await emdt.LinksAsync(b.EnterpriseId), id);
        if (errors.Count > 0) throw new UserFacingException(string.Join(Environment.NewLine, errors.Select(x => $"{x.Field}: {x.Error}")));
        var d = await emdt.SaveLinkAsync(b.EnterpriseId, id, source!, target!, b.Criticality!, b.Desc, this.MeId());
        return (await List(b.EnterpriseId)).First(x => x.DependencyId == d.DependencyId);
    }

    /// <summary>APP-001 / N-05 -> the link end (application or component) of this enterprise.</summary>
    private async Task<Dictionary<string, ModernizationService.Node>> NodesByCodeAsync(int enterpriseId)
    {
        var apps = await emdt.ApplicationsAsync(enterpriseId);
        var comps = await emdt.ComponentsAsync(enterpriseId);
        var map = new Dictionary<string, ModernizationService.Node>();
        foreach (var n in await emdt.NodesAsync(enterpriseId))
        {
            var code = n.ApplicationId is int a ? apps.First(x => x.ApplicationId == a).Code : comps.First(x => x.ComponentId == n.ComponentId).Code;
            if (code is not null) map[code.ToUpperInvariant()] = n;
        }
        return map;
    }
}

/// <summary>Architect > Assessments (assessments.js): Technical Debt + Governance Risk + Dependency Impact, stored with the factors.</summary>
[ApiController]
[Route("api/assessments")]
[Authorize(Policy = Policies.Modernization)]
public sealed class AssessmentsController(PlanningService planning) : ControllerBase
{
    /// <summary>Newest first; ?applicationId= for one application.</summary>
    [HttpGet]
    public async Task<IReadOnlyList<AssessmentRow>> List(int? applicationId) => (await planning.AssessmentsAsync(applicationId)).Select(AssessmentRow.From).ToList();

    /// <summary>"Run Assessment" / "Recalculate Assessment" of one application.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Architect)]
    public async Task<AssessmentRow> Run(AssessmentRequest b)
    {
        var a = await planning.RunAssessmentAsync(b.ApplicationId, this.MeId());
        return (await List(b.ApplicationId)).First(x => x.AssessmentId == a.AssessmentId);
    }
}

/// <summary>Architect > Simulations (simulation.js): what-if modernization for a strategy, from the latest assessment.</summary>
[ApiController]
[Route("api/simulations")]
[Authorize(Policy = Policies.Architect)]
public sealed class SimulationsController(PlanningService planning) : ControllerBase
{
    [HttpGet]
    public async Task<IReadOnlyList<SimulationRow>> List() => (await planning.SimulationsAsync()).Select(SimulationRow.From).ToList();

    [HttpGet("{id:int}")]
    public async Task<SimulationRow> Get(int id) => SimulationRow.From(await planning.SimulationAsync(id) ?? throw new UserFacingException("Simulation not found."));

    /// <summary>"Run Simulation": strategy Rehost / Replatform / Refactor / Rebuild. The application must be assessed first.</summary>
    [HttpPost]
    public async Task<SimulationRow> Run(SimulationRequest b) => SimulationRow.From(await planning.RunSimulationAsync(b.ApplicationId, b.Strategy ?? "", this.MeId()));

    /// <summary>"Discard / Modify": only while the simulation has no plan.</summary>
    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Discard(int id)
    {
        await planning.DiscardSimulationAsync(id, this.MeId());
        return NoContent();
    }
}

/// <summary>
/// Plans: the Architect creates them from a simulation (phases 15/20/45/rest %), keeps a Draft or submits it (then locked);
/// the Executive approves or rejects a Submitted plan (reason required to reject, final, row-locked).
/// </summary>
[ApiController]
[Route("api/plans")]
[Authorize(Policy = Policies.Planning)]
public sealed class PlansController(PlanningService planning) : ControllerBase
{
    /// <summary>Architect: every plan. Executive: every plan except the Drafts.</summary>
    [HttpGet]
    public async Task<IReadOnlyList<PlanRow>> List()
    {
        var executive = this.Me().Role.RoleCode == RoleCodes.Executive;
        return (await planning.PlansAsync()).Where(p => !executive || p.Status != "Draft").Select(PlanRow.From).ToList();
    }

    [HttpGet("{id:int}")]
    public async Task<PlanRow> Get(int id)
    {
        var p = await planning.PlanAsync(id);
        if (p is null || (this.Me().Role.RoleCode == RoleCodes.Executive && p.Status == "Draft")) throw new UserFacingException("Plan not found.");
        return PlanRow.From(p);
    }

    /// <summary>New plan from a simulation: name 5-80 characters (unique), notes max 500; Submit = true sends it to the Executive.</summary>
    [HttpPost]
    [Authorize(Policy = Policies.Architect)]
    public async Task<PlanRow> Create(PlanRequest b) => PlanRow.From(await planning.CreatePlanAsync(b.SimulationId, b.Name ?? "", b.Notes, b.Submit, this.MeId()));

    /// <summary>Edit a Draft (only the Architect who created it) and keep it as Draft or submit it.</summary>
    [HttpPut("{id:int}")]
    [Authorize(Policy = Policies.Architect)]
    public async Task<PlanRow> Update(int id, PlanUpdateRequest b) => PlanRow.From(await planning.UpdateDraftAsync(id, b.Name ?? "", b.Notes, b.Submit, this.MeId()));

    /// <summary>Executive: "Approve" or "Reject" (reason of at least 5 characters). Final; SELECT ... FOR UPDATE.</summary>
    [HttpPost("{id:int}/decision")]
    [Authorize(Policy = Policies.Executive)]
    public async Task<PlanRow> Decide(int id, PlanDecisionRequest b)
    {
        var approve = (b.Decision ?? "").Trim().ToLowerInvariant() switch
        {
            "approve" or "approved" => true,
            "reject" or "rejected" => false,
            _ => throw new UserFacingException("Decision: choose Approve or Reject"),
        };
        return PlanRow.From(await planning.DecideAsync(id, approve, b.Comment, this.MeId()));
    }
}
