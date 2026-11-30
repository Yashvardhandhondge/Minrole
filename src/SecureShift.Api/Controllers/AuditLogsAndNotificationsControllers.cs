using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;

namespace SecureShift.Api.Controllers;

/// <summary>Super Admin > Audit Logs (modernization/js/audit-logs.js): newest first, filters, 10 per page.</summary>
[ApiController]
[Route("api/audit-logs")]
[Authorize(Policy = Policies.SuperAdmin)]
public sealed class AuditLogsController(AuditLogService logs) : ControllerBase
{
    /// <param name="action">Exact action, e.g. "User Created".</param>
    /// <param name="userId">Performed by (user id).</param>
    /// <param name="from">yyyy-MM-dd (India date, included).</param>
    /// <param name="to">yyyy-MM-dd (India date, included).</param>
    /// <param name="search">Text in user, action, target or detail.</param>
    /// <param name="page">1, 2, ...</param>
    /// <param name="pageSize">10 by default (up to 500).</param>
    [HttpGet]
    public async Task<PagedResponse<AuditRow>> List(string? action, int? userId, DateOnly? from, DateOnly? to, string? search, int page = 1, int pageSize = 10) =>
        PagedResponse<AuditRow>.From(await logs.QueryAsync(new AuditFilter(action, userId, from, to, search), page, Math.Clamp(pageSize, 1, 500)), AuditRow.From);

    /// <summary>The values of the Action and Performed By filters.</summary>
    [HttpGet("filters")]
    public async Task<AuditFiltersResponse> Filters() =>
        new(await logs.ActionsAsync(), (await logs.UsersAsync()).Select(u => new AuditUserOption(u.UserId, u.FullName)).ToList());
}

/// <summary>The bell of Cloud Governance (Cloud Admin and Company Reviewer): my notifications, mark all read.</summary>
[ApiController]
[Route("api/notifications")]
[Authorize(Policy = Policies.Governance)]
public sealed class NotificationsController(GovernanceService gov) : ControllerBase
{
    [HttpGet]
    public async Task<NotificationsResponse> List()
    {
        var list = await gov.NotificationsAsync(this.MeId());
        return new NotificationsResponse(list.Count(n => !n.IsRead), list.Select(NotificationRow.From).ToList());
    }

    /// <summary>"Mark all read" (shell.js). Returns how many were unread.</summary>
    [HttpPost("read-all")]
    public async Task<object> ReadAll() => new { marked = await gov.MarkAllReadAsync(this.MeId()) };
}
