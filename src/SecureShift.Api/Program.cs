// SecureShift Web API + web pages.
//   dotnet run --project src/SecureShift.Api        -> http://localhost:5080  (pages)  and  /swagger  (API, Development)
// Flow of one request: browser page -> js/api.js fetch (JWT) -> controller -> SecureShift.Application service -> EF Core -> PostgreSQL
using System.Reflection;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi.Models;
using SecureShift.Api.Security;
using SecureShift.Application;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions
{
    Args = args,
    // the pages: wwwroot in the current folder, next to the .exe (published / offline package) or in src/SecureShift.Api
    WebRootPath = WebRoot.Find(),
});

// Settings, later ones win: appsettings.json (placeholders) -> appsettings.Local.json (gitignored) -> environment variables.
// They are read next to the .exe too, so the app works from any current folder (CI, offline package, a shortcut).
builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.json"), optional: true, reloadOnChange: false);
builder.Configuration.AddJsonFile(Path.Combine(AppContext.BaseDirectory, "appsettings.Local.json"), optional: true, reloadOnChange: false);
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true, reloadOnChange: false);
builder.Configuration.AddEnvironmentVariables();

// ALL the business logic: the same services the console uses
builder.Services.AddSecureShiftApplication(builder.Configuration);

builder.Services.AddControllers(o => o.Filters.Add<ApiExceptionFilter>())
    .AddJsonOptions(o =>
    {
        o.JsonSerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.Never;
        o.JsonSerializerOptions.Converters.Add(new LenientStringConverter());
    });
builder.Services.AddProblemDetails();
builder.Services.AddExceptionHandler<ApiExceptionHandler>();

// Login: JWT bearer tokens; every policy also re-reads the user from the database (ActiveUserRequirement)
builder.Services.AddSecureShiftSecurity(builder.Configuration, builder.Environment);

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(o =>
{
    o.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "SecureShift API",
        Version = "v1",
        Description = "Cloud Governance (Cloud Admin, Company Reviewer) and Application Modernization (Super Admin, Admin, Architect, Executive). " +
                      "1. POST /api/auth/login  2. copy the token  3. click Authorize and paste it.",
    });
    o.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http, Scheme = "bearer", BearerFormat = "JWT", In = ParameterLocation.Header,
        Description = "The token from POST /api/auth/login",
    });
    o.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        [new OpenApiSecurityScheme { Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" } }] = [],
    });
    var xml = Path.Combine(AppContext.BaseDirectory, Assembly.GetExecutingAssembly().GetName().Name + ".xml");
    if (File.Exists(xml)) o.IncludeXmlComments(xml);
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("App:Swagger"))
{
    app.UseSwagger();
    app.UseSwaggerUI(o => o.DocumentTitle = "SecureShift API");
}

// The web pages (the prototype, now talking to the API through js/api.js). Never cached, so a new version shows at once.
app.UseDefaultFiles();
app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache, no-store",
});

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

// /api/... that does not exist: a clear 404 (not the HTML page)
app.Map("/api/{**rest}", (HttpContext ctx) => Results.Problem(statusCode: 404, title: "Not found", detail: $"There is no API endpoint {ctx.Request.Method} {ctx.Request.Path}."));

app.Run();

/// <summary>Finds the wwwroot folder for every way of starting the app (dotnet run, published .exe, tests).</summary>
static class WebRoot
{
    public static string? Find()
    {
        var here = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
        if (Directory.Exists(here)) return null;   // the default (content root/wwwroot) is right
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; dir is not null && i < 8; i++, dir = dir.Parent)
        {
            foreach (var candidate in new[] { Path.Combine(dir.FullName, "wwwroot"), Path.Combine(dir.FullName, "src", "SecureShift.Api", "wwwroot") })
                if (Directory.Exists(candidate) && File.Exists(Path.Combine(candidate, "login.html"))) return candidate;
        }
        return null;
    }
}

/// <summary>Marker for the tests (WebApplicationFactory&lt;ApiEntryPoint&gt;): any public type of this assembly works.</summary>
public sealed class ApiEntryPoint;
