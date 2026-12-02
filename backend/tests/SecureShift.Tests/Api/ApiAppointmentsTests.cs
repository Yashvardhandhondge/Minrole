using System.Globalization;
using System.Net;
using SecureShift.Application.Services;

namespace SecureShift.Tests.Api;

/// <summary>
/// Book an Appointment (public landing page) -> POST /api/appointments (anonymous) -> dev."Appointments";
/// GET / PUT only for the Modernization ADMIN. Every field is checked on the server too.
/// </summary>
public class ApiAppointmentsTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    private static readonly DateOnly Today = AppTime.DateOf(DateTime.UtcNow);
    private static string Day(int offset) => Today.AddDays(offset).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);

    private static object Booking(string name = "Neha Joshi", string email = "neha.joshi@carewell.example", string product = "Cloud Governance", int days = 10) =>
        new { fullName = name, workEmail = email, product, preferredDate = Day(days) };

    private async Task<long> CountAsync() => (long)(await api.Db.ScalarAsync("""SELECT COUNT(*) FROM dev."Appointments" """))!;

    [Fact]
    public async Task A_visitor_books_without_a_login_201_and_the_row_is_saved_as_New_with_an_audit_row()
    {
        var r = (await api.Anonymous().PostAsync("/api/appointments", Booking(name: "  Ravi   D'Souza ", email: "Ravi.DSouza@Fabrikam.example", product: "Both", days: 0)))
            .Expect(HttpStatusCode.Created).Json;
        var id = r.GetProperty("appointmentId").GetInt32();
        Assert.Equal("Ravi D'Souza", r.GetProperty("fullName").GetString());
        Assert.Contains("has been saved", r.GetProperty("message").GetString());

        Assert.Equal("Ravi D'Souza|ravi.dsouza@fabrikam.example|Both|New|" + Today.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture), await api.Db.ScalarAsync(
            $"""SELECT "FullName" || '|' || "WorkEmail" || '|' || "Product" || '|' || "Status" || '|' || "PreferredDate"::text FROM dev."Appointments" WHERE "AppointmentId" = {id}"""));
        // the audit row is under the Admin who receives the requests (a visitor has no user); the detail says who booked it
        Assert.Equal("admin|Booked by a visitor on the public landing page", await api.Db.ScalarAsync(
            """SELECT r."RoleCode" || '|' || split_part(a."Detail", ' (no login)', 1) FROM dev."AuditLogs" a JOIN dev."Users" u ON u."UserId" = a."UserId" JOIN dev."Roles" r ON r."RoleId" = u."RoleId" WHERE a."Action" = 'Appointment Booked' ORDER BY a."AuditLogId" DESC LIMIT 1"""));
    }

    [Fact]
    public async Task The_server_checks_every_field_and_saves_nothing_when_one_is_wrong()
    {
        var before = await CountAsync();
        var anon = api.Anonymous();

        var bad = (await anon.PostAsync("/api/appointments", new { fullName = "X1", workEmail = "bad", product = "Other", preferredDate = Day(-1) })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal([
            "Full Name: " + AppointmentService.NameMessage,
            "Work Email: " + Validation.EmailMessage,
            "Product: " + AppointmentService.ProductMessage,
            "Preferred Date: " + AppointmentService.DatePastMessage], bad.Errors);

        var empty = (await anon.PostAsync("/api/appointments", new { })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(new[] { "Full Name", "Work Email", "Product", "Preferred Date" }.Select(f => $"{f}: {AppointmentService.RequiredMessage}"), empty.Errors);

        var limits = (await anon.PostAsync("/api/appointments",
            new { fullName = new string('a', 101), workEmail = new string('b', 140) + "@example.com", product = "Both", preferredDate = Day(366) })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Full Name: " + AppointmentService.NameMessage, "Work Email: " + AppointmentService.EmailTooLongMessage,
                      "Preferred Date: " + AppointmentService.DateFarMessage], limits.Errors);

        var format = (await anon.PostAsync("/api/appointments", new { fullName = "Neha Joshi", workEmail = "neha@x.example", product = "Both", preferredDate = "31/12/2026" })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Preferred Date: " + AppointmentService.DateFormatMessage], format.Errors);

        Assert.Equal(before, await CountAsync());
    }

    [Theory]
    [InlineData("superadmin")]
    [InlineData("architect")]
    [InlineData("executive")]
    [InlineData("cloudadmin")]
    public async Task Only_the_Admin_can_read_or_update_appointments(string role)
    {
        (await api.Anonymous().GetAsync("/api/appointments")).Expect(HttpStatusCode.Unauthorized);
        var other = await api.LoginAsync(role);
        (await other.GetAsync("/api/appointments")).Expect(HttpStatusCode.Forbidden);
        (await other.PutAsync("/api/appointments/1/status", new { status = "Closed" })).Expect(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task Admin_sees_every_request_newest_first_with_search_and_status_filters_and_marks_one_Contacted()
    {
        var anon = api.Anonymous();
        var older = (await anon.PostAsync("/api/appointments", Booking(name: "First Visitor", email: "first@older.example"))).Expect(HttpStatusCode.Created).Json.GetProperty("appointmentId").GetInt32();
        var newer = (await anon.PostAsync("/api/appointments", Booking(name: "Second Visitor", email: "second@newer.example", product: "Application Modernization - EMDT"))).Expect(HttpStatusCode.Created).Json.GetProperty("appointmentId").GetInt32();

        var admin = await api.LoginAsync("admin");
        var all = (await admin.GetAsync("/api/appointments")).Ok().Json.EnumerateArray().ToList();
        var ids = all.Select(a => a.GetProperty("appointmentId").GetInt32()).ToList();
        Assert.True(ids.IndexOf(newer) < ids.IndexOf(older), "newest first");
        var row = all.Single(a => a.GetProperty("appointmentId").GetInt32() == newer);
        Assert.Equal(("Second Visitor", "second@newer.example", "Application Modernization - EMDT", "New", Today.AddDays(10).ToString("MM/dd/yyyy", CultureInfo.InvariantCulture)),
            (row.GetProperty("fullName").GetString(), row.GetProperty("workEmail").GetString(), row.GetProperty("product").GetString(),
             row.GetProperty("status").GetString(), row.GetProperty("preferredDate").GetString()));
        Assert.False(string.IsNullOrEmpty(row.GetProperty("bookedOn").GetString()));

        Assert.Equal([newer], (await admin.GetAsync("/api/appointments?search=NEWER.example")).Ok().Json.EnumerateArray().Select(a => a.GetProperty("appointmentId").GetInt32()));

        var updated = (await admin.PutAsync($"/api/appointments/{newer}/status", new { status = "contacted" })).Ok().Json;
        Assert.Equal("Contacted", updated.GetProperty("status").GetString());
        Assert.Equal([newer], (await admin.GetAsync("/api/appointments?status=Contacted")).Ok().Json.EnumerateArray().Select(a => a.GetProperty("appointmentId").GetInt32()));
        Assert.Equal(1L, await api.Db.ScalarAsync($"""SELECT COUNT(*) FROM dev."AuditLogs" WHERE "Action" = 'Appointment Updated' AND "Target" LIKE '#{newer} %'"""));

        Assert.Equal("Status: " + AppointmentService.StatusMessage,
            (await admin.PutAsync($"/api/appointments/{newer}/status", new { status = "Done" })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("Appointment not found.", (await admin.PutAsync("/api/appointments/999999/status", new { status = "Closed" })).Expect(HttpStatusCode.NotFound).Detail);
    }
}

/// <summary>A database that did not get V003 yet (like the faculty DB before db-migrate.bat): a clear 503, the rest of the app works.</summary>
public class ApiAppointmentsWithoutV003Tests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    [Fact]
    public async Task Booking_says_run_db_migrate_and_login_still_works()
    {
        await api.Db.SqlAsync("""DROP TABLE dev."Appointments";""");
        var visitor = api.Anonymous();
        visitor.Origin = "http://localhost:5500";   // the page can read the 503 message (CORS header on errors too)
        var r = (await visitor.PostAsync("/api/appointments",
            new { fullName = "Neha Joshi", workEmail = "neha@x.example", product = "Both", preferredDate = AppTime.DateOf(DateTime.UtcNow).AddDays(3).ToString("yyyy-MM-dd", CultureInfo.InvariantCulture) }))
            .Expect(HttpStatusCode.ServiceUnavailable);
        Assert.Contains("db migrate", r.Detail);
        Assert.Equal("http://localhost:5500", r.Headers["Access-Control-Allow-Origin"]);
        var admin = await api.LoginAsync("admin");
        Assert.Contains("db migrate", (await admin.GetAsync("/api/appointments")).Expect(HttpStatusCode.ServiceUnavailable).Detail);
        (await admin.GetAsync("/api/enterprises")).Ok();
    }
}
