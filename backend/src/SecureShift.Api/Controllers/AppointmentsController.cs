using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using SecureShift.Api.Contracts;
using SecureShift.Api.Security;
using SecureShift.Application.Services;

namespace SecureShift.Api.Controllers;

/// <summary>
/// "Book an Appointment" (public landing page, no login) and the Modernization Admin's Appointments page
/// (modernization/js/appointments.js). Only the Admin can read or update the requests; every other role gets 403.
/// </summary>
[ApiController]
[Route("api/appointments")]
[Authorize(Policy = Policies.Admin)]
public sealed class AppointmentsController(AppointmentService appointments) : ControllerBase
{
    /// <summary>Public (index.html is public): saves the request as New. 201 = saved; 400 = one line per wrong field.</summary>
    [HttpPost]
    [AllowAnonymous]
    [ProducesResponseType<AppointmentBookedResponse>(StatusCodes.Status201Created)]
    public async Task<ActionResult<AppointmentBookedResponse>> Book(AppointmentRequest body)
    {
        var a = await appointments.CreateAsync(body.FullName, body.WorkEmail, body.Product, body.PreferredDate);
        return StatusCode(StatusCodes.Status201Created, AppointmentBookedResponse.From(a));
    }

    /// <summary>Admin: every request, newest first. Optional search (name, email, product) and status (New / Contacted / Closed).</summary>
    [HttpGet]
    public async Task<IReadOnlyList<AppointmentRow>> List(string? search, string? status) =>
        (await appointments.ListAsync(new AppointmentFilter(search, status))).Select(AppointmentRow.From).ToList();

    /// <summary>Admin: mark a request as Contacted or Closed (or New again).</summary>
    [HttpPut("{id:int}/status")]
    public async Task<AppointmentRow> SetStatus(int id, AppointmentStatusRequest body) =>
        AppointmentRow.From(await appointments.SetStatusAsync(id, body.Status, this.MeId()));
}
