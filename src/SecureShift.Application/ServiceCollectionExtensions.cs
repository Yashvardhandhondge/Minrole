using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;
using SecureShift.Application.Services.Modernization;
using SecureShift.Data.Context.Generated;

namespace SecureShift.Application;

/// <summary>
/// One call that registers all the business logic. The console (Hosting/AppHost.cs) and the Web API (Program.cs)
/// both call it, so they share exactly the same services, formulas and rules.
/// </summary>
public static class ServiceCollectionExtensions
{
    public static IServiceCollection AddSecureShiftApplication(this IServiceCollection services, IConfiguration configuration)
    {
        // all times on screen and every date-only column use this zone (India by default)
        AppTime.Configure(configuration["App:TimeZone"]);
        services.AddSingleton(new DbSettings(configuration.GetConnectionString(DbSettings.ConnectionStringName)));
        services.AddSingleton(SqlScriptFiles.Default());
        services.AddSingleton<SqlScriptRunner>();
        services.AddSingleton<DatabaseInspector>();
        services.AddSingleton<MigrationService>();

        // EF Core: every screen/action asks the factory for a NEW DbContext (fresh data, no stale cache).
        // The options (and so the connection string check) are only built when something needs the database.
        services.AddDbContextFactory<SecureShiftDbContext>((sp, options) =>
            options.UseNpgsql(sp.GetRequiredService<DbSettings>().GetConnectionString()));
        services.AddSingleton<SmokeService>();
        services.AddSingleton(TimeProvider.System);

        services.AddSingleton<PasswordService>();
        services.AddSingleton<AuthService>();
        services.AddSingleton<UserAdminService>();
        services.AddSingleton<AuditLogService>();
        services.AddSingleton<GovernanceService>();
        services.AddSingleton<AnalysisService>();
        services.AddSingleton<CompanyPortalService>();
        services.AddSingleton<ModernizationService>();
        services.AddSingleton<PlanningService>();
        return services;
    }
}
