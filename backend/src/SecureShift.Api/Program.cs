// SecureShift Web API (backend only: /api/* and /swagger). The web pages are a separate app in frontend/
// (served by any static server on http://localhost:5500); they call this API by URL (frontend/js/config.js API_BASE).
//   dotnet run --project backend/src/SecureShift.Api      -> http://localhost:5080/api/...  and  /swagger (Development)
// Flow of one request: browser page (:5500) -> js/api.js fetch(API_BASE + "/api/...", JWT) -> CORS -> controller
//   -> SecureShift.Application service -> EF Core -> PostgreSQL
using System.Reflection;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.OpenApi.Models;
using SecureShift.Api.Security;
using SecureShift.Application;

var builder = WebApplication.CreateBuilder(args);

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

// CORS: the pages come from another origin (the frontend on :5500). The login token travels in the
// "Authorization: Bearer" header (no cookies), so no credentials mode is needed. Origins: Cors:AllowedOrigins.
var corsOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() is { Length: > 0 } configured
    ? configured
    : ["http://localhost:5500", "http://127.0.0.1:5500"];
builder.Services.AddCors(o => o.AddDefaultPolicy(p => p
    .WithOrigins(corsOrigins.Select(x => x.Trim().TrimEnd('/')).Where(x => x.Length > 0).ToArray())
    .AllowAnyHeader()
    .WithMethods("GET", "POST", "PUT", "DELETE")
    .WithExposedHeaders("Content-Disposition")));

builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(o =>
{
    o.SwaggerDoc("v1", new OpenApiInfo
    {
        Title = "SecureShift API",
        Version = "v1",
        Description = "Cloud Governance (Cloud Admin) and Application Modernization (Super Admin, Admin, Architect, Executive). " +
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

// first, so every answer (also 401 / 403 / 404 / errors) carries the CORS headers and the page can read it
app.UseCors();
app.UseExceptionHandler();
app.UseStatusCodePages();

if (app.Environment.IsDevelopment() || app.Configuration.GetValue<bool>("App:Swagger"))
{
    app.UseSwagger();
    app.UseSwaggerUI(o => o.DocumentTitle = "SecureShift API");
}

app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();

// /api/... that does not exist: a clear 404 problem
app.Map("/api/{**rest}", (HttpContext ctx) => Results.Problem(statusCode: 404, title: "Not found", detail: $"There is no API endpoint {ctx.Request.Method} {ctx.Request.Path}."));

// http://localhost:5080/ : the API says what it is (the pages are the frontend app on :5500)
app.MapGet("/", () => Results.Json(new { name = "SecureShift API", swagger = "/swagger" })).ExcludeFromDescription();

app.Run();

/// <summary>Marker for the tests (WebApplicationFactory&lt;ApiEntryPoint&gt;): any public type of this assembly works.</summary>
public sealed class ApiEntryPoint;
