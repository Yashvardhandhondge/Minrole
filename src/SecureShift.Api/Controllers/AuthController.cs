using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;

namespace SecureShift.Api.Controllers;

/// <summary>Login (JWT), logout, who am I, change password, profile, my activity (login.js, logout.js, profile.js).</summary>
[ApiController]
[Route("api/auth")]
[Authorize]
public sealed class AuthController(AuthService auth, TokenService tokens) : ControllerBase
{
    /// <summary>Email + password -> a JWT token. Same rules and messages as the console (login.js).</summary>
    /// <response code="200">Logged in. Send the token as "Authorization: Bearer &lt;token&gt;" from now on.</response>
    /// <response code="401">Invalid email or password.</response>
    /// <response code="403">The account is inactive.</response>
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login(LoginRequest body)
    {
        var result = await auth.LoginAsync(body.Email, body.Password, channel: "Web");
        if (result.Status != LoginStatus.Success)
        {
            var status = result.Status switch
            {
                LoginStatus.Inactive => StatusCodes.Status403Forbidden,
                LoginStatus.InvalidCredentials => StatusCodes.Status401Unauthorized,
                _ => StatusCodes.Status400BadRequest,
            };
            return Problem(statusCode: status, title: "Login failed", detail: result.Message);
        }
        var user = (await auth.GetUserAsync(result.UserId!.Value))!;
        var (token, expires) = tokens.Create(user);
        return new LoginResponse(token, expires, MeResponse.From(user), result.HashUpgraded);
    }

    /// <summary>Writes the "Logged Out" audit row. The page then forgets the token.</summary>
    [HttpPost("logout")]
    [AllowTemporaryPassword]
    public async Task<IActionResult> Logout()
    {
        await auth.LogoutAsync(this.MeId(), "Web");
        return NoContent();
    }

    /// <summary>The logged-in user, read fresh from the database.</summary>
    [HttpGet("me")]
    [AllowTemporaryPassword]
    public MeResponse WhoAmI() => MeResponse.From(this.Me());

    /// <summary>profile.js password rules. A temporary password (MustChangePassword) must be changed before anything else works.</summary>
    [HttpPost("change-password")]
    [AllowTemporaryPassword]
    public async Task<ActionResult<MeResponse>> ChangePassword(ChangePasswordRequest body)
    {
        var me = this.Me();
        await auth.ChangePasswordAsync(me.UserId, body.CurrentPassword ?? "", body.NewPassword ?? "", body.ConfirmPassword ?? "", forced: me.MustChangePassword);
        return MeResponse.From((await auth.GetUserAsync(me.UserId))!);
    }

    /// <summary>Profile > Account Details: name, phone, department.</summary>
    [HttpPut("profile")]
    public async Task<ActionResult<MeResponse>> Profile(ProfileRequest body)
    {
        await auth.UpdateProfileAsync(this.MeId(), body.FullName ?? "", body.Phone ?? "", body.Department ?? "");
        return MeResponse.From((await auth.GetUserAsync(this.MeId()))!);
    }

    /// <summary>My last 20 audit rows (Profile > Activity).</summary>
    [HttpGet("activity")]
    public async Task<IReadOnlyList<AuditRow>> Activity()
    {
        var me = this.Me();
        return (await auth.MyActivityAsync(me.UserId, 20)).Select(a => new AuditRow(a.AuditLogId, Fmt.DateTime(a.CreatedAt), me.FullName, me.UserId, a.Action, a.Target, a.Detail)).ToList();
    }
}
