using System.Globalization;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Modernization;

namespace SecureShift.Api.Contracts;

using SecureShift.Data.Models.Generated;   // inside the namespace: "Application" = the entity

// The EMDT records use the SAME field names as the prototype's objects (js/data/emdt-data.js: ent, tech, framework,
// support, age, loc ... and ids like "APP-001", "N-05", "DEP-001"), so the prototype pages can show database data
// with their own code. "Id" is always the code (ENT-001); the number is in EnterpriseId / ApplicationId / ...

/* ------------------------------------------------------------------ enterprises + EMSI */

public sealed record CritValues(int Low, int Medium, int High, int Critical);

/// <summary>The 12 classification answers (classification.js), cloud with the prototype spelling (Multi-Cloud).</summary>
public sealed record ClassificationValues(int TotalApps, int Deps, int Apis, int Dbs, int StorageGB, int Envs, int Units, IReadOnlyList<string> Techs,
    int Users, CritValues Crit, IReadOnlyList<string> Policies, string Cloud, long Loc)
{
    public static ClassificationValues? From(Classification? c) => c is null ? null : new(c.TotalApps, c.Dependencies, c.Apis, c.DatabaseCount, c.StorageGb,
        c.Environments, c.BusinessUnits, EmdtCalc.Technologies.Where(t => c.ClassificationTechnologies.Any(x => x.Technology == t)).ToList(),
        c.UserCount, new CritValues(c.CritLow, c.CritMedium, c.CritHigh, c.CritCritical),
        EmdtCalc.Policies.Where(p => c.ClassificationPolicies.Any(x => x.PolicyName == p)).ToList(), EmdtCalc.CloudFromDb(c.CloudType), c.LinesOfCode);
}

public sealed record PlanPrice(string Name, long Monthly, long Annual);

public sealed record EmsiRowResponse(string Label, string Input, double Score, double Weight, double Weighted);

/// <summary>C.emsi(): score (2 decimals), category, its effort multiplier and the subscription plan price.</summary>
public sealed record EmsiResponse(double Score, string Category, double Multiplier, PlanPrice Plan, IReadOnlyList<EmsiRowResponse> Rows)
{
    public static EmsiResponse? From(EmsiResult? r) => r is null ? null : new(r.Score, r.Category.Name, r.Category.Multiplier,
        new PlanPrice(r.Category.Name, r.Category.Monthly, r.Category.Annual), r.Rows.Select(x => new EmsiRowResponse(x.Label, x.Input, x.Score, x.Weight, x.Weighted)).ToList());
}

public sealed record EnterpriseRow(int EnterpriseId, string Id, string Name, string Industry, string? City, string Contact, string Email, string? Phone,
    string Registered, string ClassifiedOn, ClassificationValues? Classification, EmsiResponse? Emsi, int Apps, int Components, int Links)
{
    public static EnterpriseRow From(Enterprise e) => new(e.EnterpriseId, e.Code ?? $"ENT-{e.EnterpriseId:000}", e.Name, e.Industry, e.City, e.ContactName,
        e.ContactEmail, e.ContactPhone, Fmt.Date(e.RegisteredAt), e.Classification is null ? "" : Fmt.Date(e.Classification.ClassifiedAt),
        ClassificationValues.From(e.Classification), EmsiResponse.From(ModernizationService.EmsiOf(e)), e.Applications.Count, e.Components.Count, e.Dependencies.Count);
}

public sealed record EnterpriseRequest(string? Name, string? Industry, string? City, string? Contact, string? Email, string? Phone);

/// <summary>The form values as typed (text), like classification.js; the server checks them with the prototype rules.</summary>
public sealed record ClassificationRequest(string? TotalApps, string? Deps, string? Apis, string? Loc, string? Dbs, string? StorageGB, string? Envs,
    string? Cloud, string? Units, string? Users, IReadOnlyList<string>? Techs, IReadOnlyList<string>? Policies,
    string? CritLow, string? CritMedium, string? CritHigh, string? CritCritical)
{
    public ClassificationForm ToForm() => new(TotalApps ?? "", Deps ?? "", Apis ?? "", Loc ?? "", Dbs ?? "", StorageGB ?? "", Envs ?? "", Cloud ?? "",
        Units ?? "", Users ?? "", Techs ?? [], Policies ?? [], CritLow ?? "", CritMedium ?? "", CritHigh ?? "", CritCritical ?? "");
}

/* ------------------------------------------------------------------ applications, components, links */

/// <param name="Sensitive">"Yes" / "No" (prototype values).</param>
/// <param name="Downtime">Downtime tolerance Low / Medium / High.</param>
/// <param name="Compliance">Number of compliance policies (0-10).</param>
public sealed record AppRow(int ApplicationId, string Id, int EnterpriseId, string Ent, string Name, string Tech, string Framework, string Support,
    int Age, string Criticality, string Sensitive, int SecurityIssues, string Downtime, int Compliance, string Deployment, string DocQuality,
    string Complexity, long Loc, string Status, string? Unit, string Owner, int Components, bool Assessed)
{
    public static AppRow From(Application a, string entCode) => new(a.ApplicationId, a.Code ?? $"APP-{a.ApplicationId:000}", a.EnterpriseId, entCode, a.Name,
        a.Technology, a.Framework, a.SupportStatus, a.AgeYears, a.Criticality, a.HasSensitiveData ? "Yes" : "No", a.SecurityIssues, a.DowntimeTolerance,
        a.CompliancePolicies, a.Deployment, a.DocQuality, a.Complexity, a.LinesOfCode, a.Status, a.BusinessUnit, a.OwnerTeam, a.Components.Count, a.Assessments.Count > 0);
}

/// <summary>register-application.js fields; numbers as text or numbers (the server checks them with the prototype messages).</summary>
public sealed record ApplicationRequest(int EnterpriseId, string? Name, string? Unit, string? Owner, string? Status, string? Deployment, string? Tech,
    string? Framework, string? Support, string? Age, string? DocQuality, string? Complexity, string? Loc, string? Criticality, string? Sensitive,
    string? SecurityIssues, string? Downtime, string? Compliance)
{
    private static int Int(string? v, int max) => Validation.IsInt(v, 0, max) ? int.Parse(v!.Trim(), CultureInfo.InvariantCulture) : -1;
    private static long Long(string? v) => Validation.IsLong(v, 0, 1_000_000_000_000) ? long.Parse(v!.Trim(), CultureInfo.InvariantCulture) : -1;

    public Application ToEntity(int applicationId) => new()
    {
        ApplicationId = applicationId, EnterpriseId = EnterpriseId, Name = (Name ?? "").Trim(), BusinessUnit = string.IsNullOrWhiteSpace(Unit) ? null : Unit.Trim(),
        OwnerTeam = (Owner ?? "").Trim(), Status = Status ?? "", Deployment = Deployment ?? "", Technology = Tech ?? "", Framework = (Framework ?? "").Trim(),
        SupportStatus = Support ?? "", AgeYears = Int(Age, 1000), DocQuality = DocQuality ?? "", Complexity = Complexity ?? "", LinesOfCode = Long(Loc),
        Criticality = Criticality ?? "", HasSensitiveData = Sensitive == "Yes", SecurityIssues = Int(SecurityIssues, 100000), DowntimeTolerance = Downtime ?? "",
        CompliancePolicies = Int(Compliance, 1000),
    };
}

/// <summary>A component (prototype "node"): Service / Database / API of one application.</summary>
public sealed record ComponentRow(int ComponentId, string Id, string Ent, string Type, string Name, string? App, int? ApplicationId)
{
    public static ComponentRow From(Component c, string entCode) => new(c.ComponentId, c.Code ?? $"N-{c.ComponentId:00}", entCode, c.ComponentType, c.Name,
        c.Application?.Code, c.ApplicationId);
}

public sealed record ComponentRequest(int EnterpriseId, string? Type, int? ApplicationId, string? Name);

/// <summary>A dependency link: source depends on target; both are an application ("APP-001") or a component ("N-05").</summary>
public sealed record LinkRow(int DependencyId, string Id, string Ent, string Source, string Target, string Criticality, string Desc, string Type, int Points)
{
    public static LinkRow From(Dependency d, string entCode) => new(d.DependencyId, d.Code ?? $"DEP-{d.DependencyId:000}", entCode,
        d.SourceComponent?.Code ?? d.SourceApplication?.Code ?? "?", d.TargetComponent?.Code ?? d.TargetApplication?.Code ?? "?",
        d.Criticality, d.Description ?? "", EmdtCalc.LinkType(d), EmdtCalc.LinkPoints(d));
}

/// <param name="Source">Code of an application (APP-001) or component (N-05).</param>
public sealed record LinkRequest(int EnterpriseId, string? Source, string? Target, string? Criticality, string? Desc);

/* ------------------------------------------------------------------ assessments, simulations, plans */

public sealed record FactorRow(string Name, string Value, int Points);

/// <summary>An assessment (assessments.js): Technical Debt and Governance Risk with their factors, Dependency Impact.</summary>
public sealed record AssessmentRow(int AssessmentId, string Id, int ApplicationId, string App, string AppName, string Date, string By,
    int Td, string TdLevel, IReadOnlyList<FactorRow> TdFactors, int Gr, string GrLevel, IReadOnlyList<FactorRow> GrFactors, int Di, string DiLevel)
{
    public static AssessmentRow From(Assessment a)
    {
        FactorRow F(AssessmentFactor f) => new(f.FactorName, f.FactorValue ?? "", f.Points);
        return new AssessmentRow(a.AssessmentId, a.Code ?? $"ASM-{a.AssessmentId:000}", a.ApplicationId, a.Application?.Code ?? "", a.Application?.Name ?? "",
            Fmt.Date(a.AssessedAt), a.AssessedByNavigation?.FullName ?? "", a.TechnicalDebt, EmdtCalc.Level(a.TechnicalDebt),
            a.AssessmentFactors.Where(f => f.ScoreType == "TechnicalDebt").OrderBy(f => f.AssessmentFactorId).Select(F).ToList(), a.GovernanceRisk,
            EmdtCalc.Level(a.GovernanceRisk), a.AssessmentFactors.Where(f => f.ScoreType == "GovernanceRisk").OrderBy(f => f.AssessmentFactorId).Select(F).ToList(),
            a.DependencyImpact, EmdtCalc.Level(a.DependencyImpact));
    }
}

public sealed record AssessmentRequest(int ApplicationId);

public sealed record AffectedRow(string Name, string Type, string Criticality, string Owner);

public sealed record PhaseRow(int No, string Name, string Pct, int Weeks);

/// <summary>A simulation with the full number breakdown (C.simulate), in the prototype's names: td, gr, di, sr, mr, effort, cost ...</summary>
public sealed record SimulationRow(int SimulationId, string Id, int ApplicationId, string App, string AppName, int EnterpriseId, string Ent, string EntName,
    string Strategy, string Date, string By, string Assessment, int Td, string TdLevel, int Gr, string GrLevel, int Di, string DiLevel, int Sr, int Mr,
    string MrLevel, double? Emsi, string Category, double Multiplier, double BaseWeeks, int AdjWeeks, int Effort, int Team, double PersonMonths,
    double PerPersonMonth, double Labour, double Testing, double Tools, double OtherFixed, double ContingencyPct, double Cost, string Recommendation,
    IReadOnlyList<string> Sequence, IReadOnlyList<AffectedRow> Affected, string Criticality, string? Plan, int? PlanId, IReadOnlyList<PhaseRow> Phases)
{
    public static SimulationRow From(Simulation s)
    {
        var c = PlanningService.Breakdown(s);
        var affected = s.SimulationImpacts.OrderBy(x => x.SequenceNo).Select(x => new AffectedRow(x.AffectedName, x.AffectedType, x.Criticality, x.OwnerName ?? "")).ToList();
        var a = s.Application;
        return new SimulationRow(s.SimulationId, s.Code ?? $"SIM-{s.SimulationId:000}", s.ApplicationId, a.Code ?? "", a.Name, a.EnterpriseId,
            a.Enterprise?.Code ?? "", a.Enterprise?.Name ?? "", s.Strategy, Fmt.Date(s.CreatedAt), s.CreatedByNavigation?.FullName ?? "",
            s.Assessment.Code ?? "", s.Assessment.TechnicalDebt, EmdtCalc.Level(s.Assessment.TechnicalDebt), s.Assessment.GovernanceRisk,
            EmdtCalc.Level(s.Assessment.GovernanceRisk), s.Assessment.DependencyImpact, EmdtCalc.Level(s.Assessment.DependencyImpact), s.StrategyRisk,
            s.ModernizationRisk, s.RiskLevel ?? c.Level, s.EmsiScore is null ? null : (double)s.EmsiScore.Value, EmdtCalc.CategoryNameOf(s.EmsiScore),
            EmdtCalc.MultiplierOf(s.EmsiScore), c.BaseWeeks, c.AdjWeeks, s.EffortWeeks, s.TeamSize, c.PersonMonths, c.PerPersonMonth, c.Labour, c.Testing,
            c.Tools, c.OtherFixed, c.ContingencyPct, (double)s.CostLakh, s.Recommendation ?? c.Recommendation, affected.Select(x => x.Name).ToList(), affected,
            a.Criticality, s.Plan?.Code, s.Plan?.PlanId, EmdtCalc.Phases(s.EffortWeeks).Select(p => new PhaseRow(p.No, p.Name, p.Pct, p.Weeks)).ToList());
    }
}

public sealed record SimulationRequest(int ApplicationId, string? Strategy);

/// <summary>A plan (create-plan.js / plans.js / review-plan.js). Snapshot = the simulation it was made from (its numbers never change).</summary>
public sealed record PlanRow(int PlanId, string Id, string Sim, int SimulationId, string Name, string Status, string Created, string Submitted, string By,
    int CreatedById, string Notes, string ExecComment, string? DecidedBy, string? DecidedOn, string App, string AppName, string Ent, string EntName,
    string Strategy, SimulationRow Snapshot, IReadOnlyList<AffectedRow> Affected, IReadOnlyList<PhaseRow> Phases)
{
    public static PlanRow From(Plan p)
    {
        var s = SimulationRow.From(p.Simulation);
        var phases = p.PlanPhases.Count > 0
            ? p.PlanPhases.OrderBy(x => x.PhaseNo).Select(x => new PhaseRow(x.PhaseNo, x.PhaseName, x.PhaseNo == 4 ? "Remaining" : new[] { "15%", "20%", "45%" }[x.PhaseNo - 1], x.Weeks)).ToList()
            : s.Phases;
        return new PlanRow(p.PlanId, p.Code ?? $"PLAN-{p.PlanId:000}", s.Id, p.SimulationId, p.PlanName, p.Status, Fmt.Date(p.CreatedAt), Fmt.Date(p.SubmittedAt) is "-" ? "" : Fmt.Date(p.SubmittedAt),
            p.CreatedByNavigation?.FullName ?? "", p.CreatedBy, p.Notes ?? "", p.ExecutiveComment ?? "", p.DecidedByNavigation?.FullName,
            p.DecidedAt is null ? null : Fmt.Date(p.DecidedAt), s.App, s.AppName, s.Ent, s.EntName, s.Strategy, s, s.Affected, phases);
    }
}

public sealed record PlanRequest(int SimulationId, string? Name, string? Notes, bool Submit);

public sealed record PlanUpdateRequest(string? Name, string? Notes, bool Submit);

/// <param name="Decision">"Approve" or "Reject".</param>
/// <param name="Comment">Optional to approve (stored "Approved."), a reason of at least 5 characters to reject.</param>
public sealed record PlanDecisionRequest(string? Decision, string? Comment);
