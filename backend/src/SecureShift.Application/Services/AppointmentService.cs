using System.Globalization;
using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using SecureShift.Data.Context.Generated;
using SecureShift.Data.Models.Generated;

namespace SecureShift.Application.Services;

/// <summary>Filters of the Appointments page: search text (name, email, product) and status (New / Contacted / Closed).</summary>
public sealed record AppointmentFilter(string? Search = null, string? Status = null);

/// <summary>
/// "Book an Appointment" on the public landing page (index.html, js/pages/landing.js: no login) and the
/// Modernization Admin's Appointments page (modernization/appointments.html). Table dev."Appointments" (migration V003).
/// </summary>
public sealed partial class AppointmentService(IDbContextFactory<SecureShiftDbContext> factory, TimeProvider clock) : ServiceBase(factory, clock)
{
    public const string StatusNew = "New", StatusContacted = "Contacted", StatusClosed = "Closed";

    /// <summary>The 3 options of the Product list on the landing page (same CHECK as the table).</summary>
    public static readonly IReadOnlyList<string> Products = ["Cloud Governance", "Application Modernization - EMDT", "Both"];
    public static readonly IReadOnlyList<string> Statuses = [StatusNew, StatusContacted, StatusClosed];

    public const int NameMin = 3, NameMax = 100, EmailMax = 150, MaxDaysAhead = 365;

    public const string RequiredMessage = "This field is required";
    public const string NameMessage = "Letters, spaces and . ' - only, 3-100 characters";
    public const string EmailTooLongMessage = "At most 150 characters";
    public const string ProductMessage = "Choose Cloud Governance, Application Modernization - EMDT or Both";
    public const string DateFormatMessage = "Enter a valid date";
    public const string DatePastMessage = "The date cannot be in the past";
    public const string DateFarMessage = "Choose a date within the next 12 months";
    public const string StatusMessage = "Choose New, Contacted or Closed";

    // a letter first, then letters / spaces / . ' - , ending with a letter or a dot (D'Souza, Anne-Marie, Dr. A. Rao)
    [GeneratedRegex(@"^\p{L}[\p{L} .'-]*[\p{L}.]$")] private static partial Regex NameRx();
    [GeneratedRegex(@"\s+")] private static partial Regex SpacesRx();

    /// <summary>Saves one request from the landing page (status New). Every field is checked here too, not only in the browser.</summary>
    public async Task<Appointment> CreateAsync(string? fullName, string? workEmail, string? product, string? preferredDate)
    {
        var name = SpacesRx().Replace((fullName ?? "").Trim(), " ");
        var email = (workEmail ?? "").Trim().ToLowerInvariant();
        var prod = (product ?? "").Trim();
        var (date, dateError) = CheckDate(preferredDate, Today);

        Validation.ThrowIfAny(
            ("Full Name", name.Length == 0 ? RequiredMessage
                : name.Length is < NameMin or > NameMax || !NameRx().IsMatch(name) ? NameMessage : ""),
            ("Work Email", email.Length == 0 ? RequiredMessage
                : email.Length > EmailMax ? EmailTooLongMessage
                : Validation.Email(email)),
            ("Product", prod.Length == 0 ? RequiredMessage : Products.Contains(prod) ? "" : ProductMessage),
            ("Preferred Date", dateError));

        await using var db = await NewDbAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var a = new Appointment
        {
            FullName = name, WorkEmail = email, Product = prod, PreferredDate = date, Status = StatusNew, CreatedAt = UtcNow,
        };
        db.Appointments.Add(a);
        await db.SaveChangesAsync();

        // dev."AuditLogs"."UserId" is NOT NULL (FK to Users) and a visitor has no login, so the row is written under the
        // account that receives the requests: the first active Admin (else the first active Super Admin). The detail says
        // that the visitor booked it on the public page.
        var receiverId = await ReceiverIdAsync(db);
        if (receiverId is not null)
        {
            Audit.Add(db, receiverId.Value, "Appointment Booked", $"#{a.AppointmentId} · {name}",
                $"Booked by a visitor on the public landing page (no login) · {prod} · preferred {Fmt.Date(date)} · {email}", UtcNow);
            await db.SaveChangesAsync();
        }
        await tx.CommitAsync();
        return a;
    }

    /// <summary>Newest first (Booked On), with the optional search text and status filter.</summary>
    public async Task<List<Appointment>> ListAsync(AppointmentFilter f)
    {
        await using var db = await NewDbAsync();
        var q = db.Appointments.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(f.Status)) q = q.Where(a => a.Status == f.Status.Trim());
        if (!string.IsNullOrWhiteSpace(f.Search))
        {
            var s = f.Search.Trim().ToLower();
            q = q.Where(a => (a.FullName + " " + a.WorkEmail + " " + a.Product).ToLower().Contains(s));
        }
        return await q.OrderByDescending(a => a.CreatedAt).ThenByDescending(a => a.AppointmentId).ToListAsync();
    }

    /// <summary>Admin: mark a request as Contacted or Closed (or New again). Audited.</summary>
    public async Task<Appointment> SetStatusAsync(int appointmentId, string? status, int actorId)
    {
        var st = Statuses.FirstOrDefault(x => string.Equals(x, (status ?? "").Trim(), StringComparison.OrdinalIgnoreCase));
        if (st is null) throw new UserFacingException($"Status: {StatusMessage}");

        await using var db = await NewDbAsync();
        await using var tx = await db.Database.BeginTransactionAsync();
        var a = await db.Appointments.SingleOrDefaultAsync(x => x.AppointmentId == appointmentId)
                ?? throw new UserFacingException("Appointment not found.");
        if (a.Status == st) return a;   // nothing changed, nothing to audit

        var old = a.Status;
        a.Status = st;
        Audit.Add(db, actorId, "Appointment Updated", $"#{a.AppointmentId} · {a.FullName}", $"Status {old} → {st}", UtcNow);
        await db.SaveChangesAsync();
        await tx.CommitAsync();
        return a;
    }

    /// <summary>yyyy-MM-dd (the value of an input type=date), from today (app time zone) up to 12 months ahead.</summary>
    public static (DateOnly Date, string Error) CheckDate(string? value, DateOnly today)
    {
        var v = (value ?? "").Trim();
        if (v.Length == 0) return (default, RequiredMessage);
        if (!DateOnly.TryParseExact(v, "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d)) return (default, DateFormatMessage);
        if (d < today) return (d, DatePastMessage);
        if (d > today.AddDays(MaxDaysAhead)) return (d, DateFarMessage);
        return (d, "");
    }

    private static Task<int?> ReceiverIdAsync(SecureShiftDbContext db) =>
        db.Users.AsNoTracking()
            .Where(u => u.Status == "Active" && (u.Role.RoleCode == RoleCodes.Admin || u.Role.RoleCode == RoleCodes.SuperAdmin))
            .OrderBy(u => u.Role.RoleCode == RoleCodes.Admin ? 0 : 1).ThenBy(u => u.UserId)
            .Select(u => (int?)u.UserId)
            .FirstOrDefaultAsync();
}
