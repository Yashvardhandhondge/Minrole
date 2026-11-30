using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using SecureShift.Application;
using SecureShift.ConsoleApp.Menus;

namespace SecureShift.ConsoleApp.Hosting;

/// <summary>
/// Builds the .NET Generic Host: configuration + dependency injection.
/// Settings are read in this order (later ones win):
///   1. appsettings.json         (placeholders only, committed)
///   2. appsettings.Local.json   (your real values, gitignored, optional)
///   3. environment variables    (e.g. ConnectionStrings__SecureShiftDb)
/// </summary>
public static class AppHost
{
    public static IHost Build(string[] args)
    {
        var builder = Host.CreateApplicationBuilder(new HostApplicationBuilderSettings
        {
            Args = args,
            ContentRootPath = AppContext.BaseDirectory,
            // We add the configuration sources ourselves (below) and keep the console free of log noise.
            DisableDefaults = true,
        });

        builder.Configuration
            .SetBasePath(AppContext.BaseDirectory)
            .AddJsonFile("appsettings.json", optional: false, reloadOnChange: false)
            .AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false)
            .AddEnvironmentVariables();

        AddSecureShift(builder.Services, builder.Configuration);
        return builder.Build();
    }

    public static IServiceCollection AddSecureShift(IServiceCollection services, IConfiguration configuration)
    {
        // All the business logic (SecureShift.Application): settings, DbContext factory, services.
        services.AddSecureShiftApplication(configuration);

        // All terminal input/output goes through IConsoleIO (tests replace it with scripted input).
        services.TryAddSingleton<IConsoleIO, SystemConsoleIO>();
        services.AddSingleton<ConsoleUi>();

        // Menus
        services.AddSingleton<MenuRunner>();
        services.AddSingleton<ProfileMenu>();
        services.AddSingleton<ModernizationScreens>();
        services.AddSingleton<PlanScreens>();
        services.AddSingleton<SuperAdminMenu>();
        services.AddSingleton<CloudAdminMenu>();
        services.AddSingleton<AdminMenu>();
        services.AddSingleton<ArchitectMenu>();
        services.AddSingleton<ExecutiveMenu>();
        services.AddSingleton<CompanyReviewerMenu>();
        services.AddSingleton<AppRunner>();

        services.AddSingleton<DbCommands>();
        services.AddSingleton<CommandRouter>();
        return services;
    }
}
