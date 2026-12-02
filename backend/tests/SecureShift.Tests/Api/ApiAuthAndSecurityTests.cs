using System.Net;
using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace SecureShift.Tests.Api;

/// <summary>Login, logout, me, password change, profile; and the security rules of EVERY endpoint.</summary>
public class ApiAuthAndSecurityTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    [Theory]
    [InlineData("cloudadmin", "cloudadmin", "governance", "governance/dashboard.html")]
    [InlineData("superadmin", "superadmin", "emdt", "modernization/superadmin-dashboard.html")]
    [InlineData("admin", "admin", "emdt", "modernization/admin-dashboard.html")]
    [InlineData("architect", "architect", "emdt", "modernization/architect-dashboard.html")]
    [InlineData("executive", "executive", "emdt", "modernization/executive-dashboard.html")]
    public async Task Every_role_logs_in_and_gets_its_home_page(string who, string role, string product, string home)
    {
        var (email, password) = Users.All[who];
        var r = (await api.Anonymous().PostAsync("/api/auth/login", new { email = email.ToUpperInvariant(), password })).Ok();
        var user = r.Json.GetProperty("user");
        Assert.Equal((role, product, home), (user.GetProperty("role").GetString(), user.GetProperty("product").GetString(), user.GetProperty("home").GetString()));
        Assert.False(string.IsNullOrEmpty(r.Json.GetProperty("token").GetString()));
        Assert.DoesNotContain("passwordHash", r.Text, StringComparison.OrdinalIgnoreCase);   // never sent to the browser
    }

    [Theory]
    [InlineData("", "", HttpStatusCode.BadRequest, "Please enter your email and password.")]
    [InlineData("not-an-email", "x", HttpStatusCode.BadRequest, "Please enter a valid email address.")]
    [InlineData("nobody@secureshift.io", "Whatever@1", HttpStatusCode.Unauthorized, "Invalid email or password.")]
    [InlineData("aarav.mehta@secureshift.io", "Wrong@2026", HttpStatusCode.Unauthorized, "Invalid email or password.")]
    [InlineData("sakshi.patil@company.com", "Welcome@2026", HttpStatusCode.Forbidden, "Your account is inactive. Please contact your Super Admin.")]
    public async Task Login_errors_have_the_console_messages(string email, string password, HttpStatusCode status, string message)
    {
        var r = (await api.Anonymous().PostAsync("/api/auth/login", new { email, password })).Expect(status);
        Assert.Equal(message, r.Detail);
        Assert.Equal("application/problem+json", r.ContentType);
    }

    [Fact]
    public async Task Me_logout_profile_activity_and_an_audit_row_for_the_web_session()
    {
        var c = await api.LoginAsync("cloudadmin");
        var me = (await c.GetAsync("/api/auth/me")).Ok().Json;
        Assert.Equal(("USR-025", "Aarav Mehta"), (me.GetProperty("code").GetString(), me.GetProperty("fullName").GetString()));

        var bad = (await c.PutAsync("/api/auth/profile", new { fullName = "A1", phone = "123", department = "x" })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Name: Only letters and single spaces, 3-50 characters", "Phone: Exactly 10 digits, starting with 6, 7, 8 or 9",
                      "Department: Letters, numbers and spaces only, 3-150 characters"], bad.Errors);
        (await c.PutAsync("/api/auth/profile", new { fullName = "Aarav Mehta", phone = "9811122233", department = "Cloud Security Team" })).Ok();
        Assert.Contains((await c.GetAsync("/api/auth/activity")).Ok().Json.EnumerateArray(), a => a.GetProperty("action").GetString() == "Profile Updated");

        (await c.PostAsync("/api/auth/logout")).Expect(HttpStatusCode.NoContent);
        await using var ctx = api.Db.CreateContext();
        Assert.True(await ctx.AuditLogs.AnyAsync(a => a.UserId == 25 && a.Action == "Logged In" && a.Detail == "Web session"));
        Assert.True(await ctx.AuditLogs.AnyAsync(a => a.UserId == 25 && a.Action == "Logged Out" && a.Detail == "Web session"));
    }

    [Fact]
    public async Task Temporary_password_must_be_changed_before_anything_else()
    {
        var sa = await api.LoginAsync("superadmin");
        var created = (await sa.PostAsync("/api/users", new { fullName = "Tara Gokhale", email = "tara.gokhale@company.com", phone = "9811000011", roleId = 4 })).Ok().Json;
        var temp = created.GetProperty("temporaryPassword").GetString()!;
        Assert.Matches("^Temp@[1-9][0-9]{3}x$", temp);

        var tara = await api.LoginAsync("tara.gokhale@company.com", temp);
        Assert.True((await tara.GetAsync("/api/auth/me")).Ok().Json.GetProperty("mustChangePassword").GetBoolean());
        var blocked = (await tara.GetAsync("/api/applications")).Expect(HttpStatusCode.Forbidden);
        Assert.Equal("You are using a temporary password. Change your password first.", blocked.Detail);

        var wrong = (await tara.PostAsync("/api/auth/change-password", new { currentPassword = "Nope@1234", newPassword = "short", confirmPassword = "other" }))
            .Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Current password: Current password is wrong", "New password: Min 8 characters with uppercase, lowercase, number and special character",
                      "Confirm: Passwords do not match"], wrong.Errors);
        (await tara.PostAsync("/api/auth/change-password", new { currentPassword = temp, newPassword = "Tara@2026x", confirmPassword = "Tara@2026x" })).Ok();
        (await tara.GetAsync("/api/applications")).Ok();
    }

    [Fact]
    public async Task A_user_deactivated_or_re_roled_mid_session_is_logged_out_on_the_next_request()
    {
        var exec = await api.LoginAsync("executive");
        (await exec.GetAsync("/api/plans")).Ok();
        await api.Db.SqlAsync("UPDATE dev.\"Users\" SET \"Status\" = 'Inactive' WHERE \"UserId\" = 14");   // like a teammate in SQLTools
        var r = (await exec.GetAsync("/api/plans")).Expect(HttpStatusCode.Unauthorized);
        Assert.Equal("Your account is no longer active. You have been logged out.", r.Detail);
        await api.Db.SqlAsync("UPDATE dev.\"Users\" SET \"Status\" = 'Active' WHERE \"UserId\" = 14");

        var arch = await api.LoginAsync("architect");
        await api.Db.SqlAsync("UPDATE dev.\"Users\" SET \"RoleId\" = 5 WHERE \"UserId\" = 13");
        Assert.Equal("Your role was changed. Please log in again.", (await arch.GetAsync("/api/plans")).Expect(HttpStatusCode.Unauthorized).Detail);
        await api.Db.SqlAsync("UPDATE dev.\"Users\" SET \"RoleId\" = 4 WHERE \"UserId\" = 13");
    }

    [Fact]
    public async Task A_bad_or_missing_token_is_refused()
    {
        var c = api.Anonymous();
        (await c.GetAsync("/api/auth/me")).Expect(HttpStatusCode.Unauthorized);
        c.Token = "not-a-jwt";
        (await c.GetAsync("/api/auth/me")).Expect(HttpStatusCode.Unauthorized);
    }

    /// <summary>Every action of every controller must say who may call it; only login and Book an Appointment (public home page) are anonymous.</summary>
    [Fact]
    public void Every_endpoint_requires_a_login_except_login_and_booking()
    {
        var controllers = typeof(ApiEntryPoint).Assembly.GetTypes().Where(t => typeof(ControllerBase).IsAssignableFrom(t) && !t.IsAbstract).ToList();
        Assert.Equal(21, controllers.Count);
        var anonymous = new List<string>();
        foreach (var c in controllers)
            foreach (var m in c.GetMethods(BindingFlags.Public | BindingFlags.Instance | BindingFlags.DeclaredOnly))
            {
                if (m.GetCustomAttribute<AllowAnonymousAttribute>() is not null) { anonymous.Add($"{c.Name}.{m.Name}"); continue; }
                Assert.True(m.GetCustomAttributes<AuthorizeAttribute>().Any() || c.GetCustomAttributes<AuthorizeAttribute>().Any(), $"{c.Name}.{m.Name} has no [Authorize]");
            }
        Assert.Equal(["AppointmentsController.Book", "AuthController.Login"], anonymous.Order());
    }

    /// <summary>Each role only reaches its own area (the server checks; the pages only hide links).</summary>
    [Theory]
    [InlineData("superadmin", "/api/users", "/api/companies")]
    [InlineData("cloudadmin", "/api/companies", "/api/users")]
    [InlineData("cloudadmin", "/api/reports", "/api/plans")]
    [InlineData("cloudadmin", "/api/notifications", "/api/applications")]
    [InlineData("admin", "/api/applications", "/api/plans")]
    [InlineData("architect", "/api/simulations", "/api/audit-logs")]
    [InlineData("executive", "/api/plans", "/api/simulations")]
    [InlineData("executive", "/api/enterprises", "/api/applications")]
    public async Task Role_policies(string who, string allowed, string forbidden)
    {
        var c = await api.LoginAsync(who);
        (await c.GetAsync(allowed)).Ok();
        Assert.Equal("You do not have access to this page.", (await c.GetAsync(forbidden)).Expect(HttpStatusCode.Forbidden).Detail);
    }

    /// <summary>Reports are only generated and viewed: there is no send / decision endpoint and no company portal.</summary>
    [Fact]
    public async Task Reports_have_no_send_or_decision_endpoints()
    {
        var ca = await api.LoginAsync("cloudadmin");
        (await ca.PostAsync("/api/reports/1/send", new { })).Expect(HttpStatusCode.NotFound);
        (await ca.PostAsync("/api/reports/1/decision", new { decision = "Accept" })).Expect(HttpStatusCode.NotFound);
        (await ca.GetAsync("/api/company-portal/reports")).Expect(HttpStatusCode.NotFound);
        (await ca.GetAsync("/api/companies/1/logins")).Expect(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Unknown_endpoint_is_a_404_problem_and_the_API_serves_no_pages()
    {
        var c = await api.LoginAsync("admin");
        Assert.Equal("There is no API endpoint GET /api/does-not-exist.", (await c.GetAsync("/api/does-not-exist")).Expect(HttpStatusCode.NotFound).Detail);
        // the pages are the separate frontend app (frontend/ on :5500); the API only answers /api/* and /swagger
        (await api.Anonymous().GetAsync("/login.html")).Expect(HttpStatusCode.NotFound);
        (await api.Anonymous().GetAsync("/js/api.js")).Expect(HttpStatusCode.NotFound);
        var root = (await api.Anonymous().GetAsync("/")).Ok().Json;
        Assert.Equal(("SecureShift API", "/swagger"), (root.GetProperty("name").GetString(), root.GetProperty("swagger").GetString()));
        (await api.Anonymous().GetAsync("/swagger/v1/swagger.json")).Ok();
    }
}
