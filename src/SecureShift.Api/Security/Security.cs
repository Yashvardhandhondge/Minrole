using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using SecureShift.Application.Services;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Api.Security;

/// <summary>
/// The role policies. Every controller says which one it needs ([Authorize(Policy = Policies.CloudAdmin)]).
/// EVERY policy also contains <see cref="ActiveUserRequirement"/>: the user is read again from the database on every
/// request, exactly like the console's session check before every menu action.
/// </summary>
public static class Policies
{
    public const string AnyUser = "AnyUser";                 // any logged-in, active user (profile, logout ...)
    public const string SuperAdmin = "SuperAdmin";
    public const string CloudAdmin = "CloudAdmin";
    public const string CompanyReviewer = "CompanyReviewer";
    public const string Governance = "Governance";           // Cloud Admin or Company Reviewer (notifications)
    public const string Admin = "Admin";
    public const string Architect = "Architect";
    public const string Executive = "Executive";
    public const string Modernization = "Modernization";     // Admin or Architect (enterprises, applications, twin)
    public const string ModernizationRead = "ModernizationRead"; // + Executive: read the enterprise list (names on the approval pages)
    public const string Planning = "Planning";               // Architect or Executive (plans)

    public static readonly IReadOnlyDictionary<string, string[]> Roles = new Dictionary<string, string[]>
    {
        [AnyUser] = [],
        [SuperAdmin] = [RoleCodes.SuperAdmin],
        [CloudAdmin] = [RoleCodes.CloudAdmin],
        [CompanyReviewer] = [RoleCodes.CompanyReviewer],
        [Governance] = [RoleCodes.CloudAdmin, RoleCodes.CompanyReviewer],
        [Admin] = [RoleCodes.Admin],
        [Architect] = [RoleCodes.Architect],
        [Executive] = [RoleCodes.Executive],
        [Modernization] = [RoleCodes.Admin, RoleCodes.Architect],
        [ModernizationRead] = [RoleCodes.Admin, RoleCodes.Architect, RoleCodes.Executive],
        [Planning] = [RoleCodes.Architect, RoleCodes.Executive],
    };
}

/// <summary>Put on an action that a user with a temporary password may still call (change password, me, logout).</summary>
[AttributeUsage(AttributeTargets.Method | AttributeTargets.Class)]
public sealed class AllowTemporaryPasswordAttribute : Attribute;

/// <summary>The user of this request must exist, be Active, still have the role of the token, (and have changed a temporary password).</summary>
public sealed class ActiveUserRequirement(IReadOnlyList<string> roles) : IAuthorizationRequirement
{
    public IReadOnlyList<string> Roles { get; } = roles;
}

/// <summary>Why a request was refused (shown to the user as the ProblemDetails "detail").</summary>
public static class DenyReasons
{
    public const string Inactive = AuthService.DeactivatedMidSession;   // "Your account is no longer active. You have been logged out."
    public const string RoleChanged = AuthService.RoleChangedMidSession; // "Your role was changed. Please log in again."
    public const string MustChangePassword = "You are using a temporary password. Change your password first.";
    public const string WrongRole = "You do not have access to this page.";
}

/// <summary>Fresh database read of the logged-in user on EVERY request (no cached session data).</summary>
public sealed class ActiveUserHandler(AuthService auth, IHttpContextAccessor http) : AuthorizationHandler<ActiveUserRequirement>
{
    public const string UserItem = "SecureShift.User";

    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, ActiveUserRequirement requirement)
    {
        if (!int.TryParse(context.User.FindFirstValue(JwtRegisteredClaimNames.Sub), out var userId))
            return;   // not logged in -> 401 from the JWT handler
        var roleInToken = context.User.FindFirstValue(TokenService.RoleClaim);
        var user = await auth.GetUserAsync(userId);
        if (user is null || user.Status != "Active") { context.Fail(new AuthorizationFailureReason(this, DenyReasons.Inactive)); return; }
        if (user.Role.RoleCode != roleInToken) { context.Fail(new AuthorizationFailureReason(this, DenyReasons.RoleChanged)); return; }

        var endpoint = http.HttpContext?.GetEndpoint();
        if (user.MustChangePassword && endpoint?.Metadata.GetMetadata<AllowTemporaryPasswordAttribute>() is null)
        {
            context.Fail(new AuthorizationFailureReason(this, DenyReasons.MustChangePassword));
            return;
        }
        if (requirement.Roles.Count > 0 && !requirement.Roles.Contains(user.Role.RoleCode))
        {
            context.Fail(new AuthorizationFailureReason(this, DenyReasons.WrongRole));
            return;
        }
        if (http.HttpContext is not null) http.HttpContext.Items[UserItem] = user;
        context.Succeed(requirement);
    }
}

/// <summary>Turns a refused request into a ProblemDetails JSON: 401 = log in again, 403 = not allowed.</summary>
public sealed class ProblemAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler fallback = new();

    public async Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult result)
    {
        if (result.Succeeded)
        {
            await next(context);
            return;
        }
        var reason = result.AuthorizationFailure?.FailureReasons.FirstOrDefault()?.Message;
        int status;
        string detail;
        if (result.Challenged || reason is DenyReasons.Inactive or DenyReasons.RoleChanged)
        {
            status = StatusCodes.Status401Unauthorized;
            detail = reason ?? "Please log in to continue.";
        }
        else if (result.Forbidden)
        {
            status = StatusCodes.Status403Forbidden;
            detail = reason ?? DenyReasons.WrongRole;
        }
        else
        {
            await fallback.HandleAsync(next, context, policy, result);
            return;
        }
        context.Response.StatusCode = status;
        await context.Response.WriteAsJsonAsync(new ProblemDetails
        {
            Status = status, Title = status == 401 ? "Not logged in" : "Not allowed", Detail = detail, Type = $"https://httpstatuses.io/{status}",
        }, options: null, contentType: "application/problem+json");
    }
}

/// <summary>Makes the login token (JWT). The secret key comes from Jwt:Key (env var Jwt__Key or appsettings.Local.json).</summary>
public sealed class TokenService(JwtSettings settings, TimeProvider clock)
{
    /// <summary>Short claim names in the token: sub = user id, role = role code (e.g. cloudadmin), name = full name.</summary>
    public const string RoleClaim = "role", NameClaim = "name";

    public (string Token, DateTime ExpiresUtc) Create(User user)
    {
        var expires = clock.GetUtcNow().UtcDateTime.AddHours(settings.Hours);
        var claims = new[]
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.UserId.ToString()),
            new Claim(RoleClaim, user.Role.RoleCode),
            new Claim(NameClaim, user.FullName),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
        };
        var token = new JwtSecurityToken(settings.Issuer, settings.Audience, claims, notBefore: clock.GetUtcNow().UtcDateTime, expires: expires,
            signingCredentials: new SigningCredentials(settings.SigningKey, SecurityAlgorithms.HmacSha256));
        return (new JwtSecurityTokenHandler().WriteToken(token), expires);
    }
}

/// <summary>Jwt section of appsettings. No key configured: a random key for this run (users log in again after a restart).</summary>
public sealed class JwtSettings
{
    public required string Issuer { get; init; }
    public required string Audience { get; init; }
    public required int Hours { get; init; }
    public required SymmetricSecurityKey SigningKey { get; init; }
    public required bool KeyIsTemporary { get; init; }
}

public static class SecurityRegistration
{
    public static IServiceCollection AddSecureShiftSecurity(this IServiceCollection services, IConfiguration config, IHostEnvironment env)
    {
        var keyText = config["Jwt:Key"];
        var temporary = string.IsNullOrWhiteSpace(keyText);
        var keyBytes = temporary ? RandomNumberGenerator.GetBytes(64) : Encoding.UTF8.GetBytes(keyText!);
        if (keyBytes.Length < 32) throw new InvalidOperationException("Jwt:Key must be at least 32 characters (set the env var Jwt__Key or appsettings.Local.json).");
        var jwt = new JwtSettings
        {
            Issuer = config["Jwt:Issuer"] ?? "SecureShift",
            Audience = config["Jwt:Audience"] ?? "SecureShift.Web",
            Hours = int.TryParse(config["Jwt:Hours"], out var h) && h > 0 ? h : 8,
            SigningKey = new SymmetricSecurityKey(keyBytes),
            KeyIsTemporary = temporary,
        };
        services.AddSingleton(jwt);
        services.AddSingleton<TokenService>();
        services.AddHttpContextAccessor();

        services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
            .AddJwtBearer(o =>
            {
                o.MapInboundClaims = false;   // keep "sub" as "sub"
                o.TokenValidationParameters = new TokenValidationParameters
                {
                    ValidIssuer = jwt.Issuer, ValidAudience = jwt.Audience, IssuerSigningKey = jwt.SigningKey,
                    ValidateIssuer = true, ValidateAudience = true, ValidateIssuerSigningKey = true, ValidateLifetime = true,
                    ClockSkew = TimeSpan.FromMinutes(1), RoleClaimType = TokenService.RoleClaim, NameClaimType = TokenService.NameClaim,
                };
            });

        services.AddSingleton<IAuthorizationHandler, ActiveUserHandler>();
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, ProblemAuthorizationResultHandler>();
        services.AddAuthorization(o =>
        {
            foreach (var (name, roles) in Policies.Roles)
                o.AddPolicy(name, p => p.RequireAuthenticatedUser().AddRequirements(new ActiveUserRequirement(roles)));
            o.DefaultPolicy = o.GetPolicy(Policies.AnyUser)!;   // [Authorize] alone = any active user
        });
        return services;
    }
}

/// <summary>The logged-in user of this request (read fresh from the database by <see cref="ActiveUserHandler"/>).</summary>
public static class CurrentUser
{
    public static User Me(this ControllerBase c) =>
        c.HttpContext.Items[ActiveUserHandler.UserItem] as User ?? throw new UnauthorizedAccessException("Not logged in.");

    public static int MeId(this ControllerBase c) => c.Me().UserId;
}
