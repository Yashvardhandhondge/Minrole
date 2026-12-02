using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;

namespace SecureShift.Api.Controllers;

/// <summary>Super Admin > User Management (modernization/js/users.js) and the Super Admin dashboard. Modernization users only.</summary>
[ApiController]
[Route("api/users")]
[Authorize(Policy = Policies.SuperAdmin)]
public sealed class UsersController(UserAdminService users) : ControllerBase
{
    /// <summary>Search (name, email, phone), role name and status filters, 10 per page (pageSize up to 500).</summary>
    [HttpGet]
    public async Task<PagedResponse<UserRow>> List(string? search, string? role, string? status, int page = 1, int pageSize = 10) =>
        PagedResponse<UserRow>.From(await users.ListAsync(new UserFilter(search, role, status), page, Math.Clamp(pageSize, 1, 500)), UserRow.From);

    [HttpGet("{id:int}")]
    public async Task<ActionResult<UserRow>> Get(int id)
    {
        var u = await users.GetAsync(id);
        return u is null || u.Role.Product != RoleCodes.ProductModernization ? NotFound(new ProblemDetails { Status = 404, Title = "Not found", Detail = "User not found." }) : UserRow.From(u);
    }

    /// <summary>The 4 roles a Super Admin can give (Super Admin, Admin, Architect, Executive).</summary>
    [HttpGet("roles")]
    public async Task<IReadOnlyList<RoleOption>> Roles() =>
        (await users.ManagedRolesAsync()).Select(r => new RoleOption(r.RoleId, r.RoleName, r.RoleCode)).ToList();

    [HttpGet("dashboard")]
    public async Task<SuperAdminDashboardResponse> Dashboard()
    {
        var d = await users.DashboardAsync();
        return new SuperAdminDashboardResponse(d.Total, d.Active, d.Inactive, d.ByRole.Select(r => new RoleCount(r.Role, r.Count)).ToList(),
            d.RecentActivity.Select(AuditRow.From).ToList(), d.AccessChanges.Select(AuditRow.From).ToList());
    }

    /// <summary>Add New User: Active, MustChangePassword = true. The temporary password is in the response, shown once (no email).</summary>
    [HttpPost]
    public async Task<UserWithPasswordResponse> Create(UserRequest body)
    {
        var (u, temp) = await users.CreateAsync(body.FullName ?? "", body.Email ?? "", body.Phone ?? "", body.RoleId, this.MeId());
        return new UserWithPasswordResponse(UserRow.From((await users.GetAsync(u.UserId))!), temp);
    }

    /// <summary>Edit User (name, email, phone, role). A Super Admin keeps the Super Admin role.</summary>
    [HttpPut("{id:int}")]
    public async Task<UserRow> Update(int id, UserRequest body)
    {
        await users.UpdateAsync(id, body.FullName ?? "", body.Email ?? "", body.Phone ?? "", body.RoleId ?? 0, this.MeId());
        return UserRow.From((await users.GetAsync(id))!);
    }

    [HttpPost("{id:int}/role")]
    public async Task<UserRow> ChangeRole(int id, RoleChangeRequest body)
    {
        await users.ChangeRoleAsync(id, body.RoleId, body.Reason, this.MeId());
        return UserRow.From((await users.GetAsync(id))!);
    }

    /// <summary>Activate / Deactivate. A Super Admin (and you yourself) cannot be deactivated.</summary>
    [HttpPost("{id:int}/status")]
    public async Task<UserRow> SetStatus(int id, StatusRequest body)
    {
        await users.SetStatusAsync(id, body.Active, body.Reason, this.MeId());
        return UserRow.From((await users.GetAsync(id))!);
    }

    /// <summary>Reset Password: a new temporary password, shown once on screen (no email).</summary>
    [HttpPost("{id:int}/reset-password")]
    public async Task<UserWithPasswordResponse> ResetPassword(int id)
    {
        var (u, temp) = await users.ResetPasswordAsync(id, this.MeId());
        return new UserWithPasswordResponse(UserRow.From((await users.GetAsync(u.UserId))!), temp);
    }
}
