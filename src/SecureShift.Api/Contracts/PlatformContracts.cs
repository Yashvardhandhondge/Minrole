using SecureShift.Application.Services;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Api.Contracts;

// Small response / request records of the Web API (the "no DTOs" rule is relaxed for the API only):
// they decide exactly what leaves the server, so a PasswordHash can never be sent to the browser.
// Times are already formatted in the app time zone (India), like the console: dates MM/DD/YYYY, times MM/DD/YYYY hh:mm AM.

/// <summary>One page of a list.</summary>
public sealed record PagedResponse<T>(IReadOnlyList<T> Items, int Page, int PageSize, int Total, int Pages)
{
    public static PagedResponse<T> From<TSource>(Paged<TSource> p, Func<TSource, T> map) =>
        new(p.Items.Select(map).ToList(), p.Page, p.PageSize, p.Total, p.Pages);
}

/* ------------------------------------------------------------------ auth */

public sealed record LoginRequest(string? Email, string? Password);

/// <summary>The logged-in user as the pages need it (sessionStorage "session" in js/api.js).</summary>
/// <param name="Role">Role code: superadmin, admin, architect, executive, cloudadmin, companyreviewer.</param>
/// <param name="Product">"governance" (Cloud Governance) or "emdt" (Application Modernization), like the prototype.</param>
/// <param name="Home">The dashboard page of the role, e.g. governance/dashboard.html.</param>
public sealed record MeResponse(int UserId, string Code, string FullName, string Email, string? Phone, string? Department, string Role,
    string RoleName, string Product, string ProductName, string Home, int? CompanyId, string? CompanyName, bool MustChangePassword,
    string Status, string CreatedOn, string? LastLogin)
{
    public static MeResponse From(User u) => new(u.UserId, u.Code ?? "", u.FullName, u.Email, u.Phone, u.Department, u.Role.RoleCode,
        u.Role.RoleName, u.Role.Product == RoleCodes.ProductGovernance ? "governance" : "emdt", RoleCodes.ProductTitle(u.Role.Product),
        u.Role.HomePage, u.CompanyId, u.Company?.CompanyName, u.MustChangePassword, u.Status, Fmt.DateOf(u.CreatedAt), u.LastLoginAt is null ? null : Fmt.DateTime(u.LastLoginAt.Value));
}

public sealed record LoginResponse(string Token, DateTime ExpiresAtUtc, MeResponse User, bool HashUpgraded);

public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword, string? ConfirmPassword);

public sealed record ProfileRequest(string? FullName, string? Phone, string? Department);

/* ------------------------------------------------------------------ users (Super Admin) */

public sealed record UserRow(int UserId, string Code, string FullName, string Email, string? Phone, int RoleId, string Role, string Status,
    bool MustChangePassword, string CreatedOn, string? CreatedBy, string? LastLogin)
{
    public static UserRow From(User u) => new(u.UserId, u.Code ?? "", u.FullName, u.Email, u.Phone, u.RoleId, u.Role?.RoleName ?? "", u.Status,
        u.MustChangePassword, Fmt.DateOf(u.CreatedAt), u.CreatedByNavigation?.FullName, u.LastLoginAt is null ? null : Fmt.DateTime(u.LastLoginAt.Value));
}

public sealed record RoleOption(int RoleId, string RoleName, string RoleCode);

/// <summary>The temporary password is shown ONCE on screen (no email is sent): Temp@NNNNx.</summary>
public sealed record UserWithPasswordResponse(UserRow User, string TemporaryPassword);

public sealed record UserRequest(string? FullName, string? Email, string? Phone, int? RoleId);

public sealed record RoleChangeRequest(int RoleId, string? Reason);

public sealed record StatusRequest(bool Active, string? Reason);

public sealed record RoleCount(string Role, int Count);

public sealed record SuperAdminDashboardResponse(int Total, int Active, int Inactive, IReadOnlyList<RoleCount> ByRole,
    IReadOnlyList<AuditRow> RecentActivity, IReadOnlyList<AuditRow> AccessChanges);

/* ------------------------------------------------------------------ audit logs */

public sealed record AuditRow(int AuditLogId, string Time, string User, int UserId, string Action, string? Target, string? Detail)
{
    public static AuditRow From(AuditLog a) => new(a.AuditLogId, Fmt.DateTime(a.CreatedAt), a.User?.FullName ?? "", a.UserId, a.Action, a.Target, a.Detail);
}

public sealed record AuditUserOption(int UserId, string FullName);

public sealed record AuditFiltersResponse(IReadOnlyList<string> Actions, IReadOnlyList<AuditUserOption> Users);

/* ------------------------------------------------------------------ notifications */

public sealed record NotificationRow(int NotificationId, string Message, bool IsRead, string Time)
{
    public static NotificationRow From(Notification n) => new(n.NotificationId, n.Message, n.IsRead, Fmt.DateTime(n.CreatedAt));
}

public sealed record NotificationsResponse(int Unread, IReadOnlyList<NotificationRow> Items);
