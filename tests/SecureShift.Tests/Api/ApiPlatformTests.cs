using System.Net;

namespace SecureShift.Tests.Api;

/// <summary>Super Admin through the API: dashboard, users (add / edit / role / status / reset password), audit logs.</summary>
public class ApiPlatformTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    [Fact]
    public async Task Dashboard_and_user_list_have_the_prototype_numbers()
    {
        var sa = await api.LoginAsync("superadmin");
        var d = (await sa.GetAsync("/api/users/dashboard")).Ok().Json;
        Assert.Equal((24, 20, 4), (d.GetProperty("total").GetInt32(), d.GetProperty("active").GetInt32(), d.GetProperty("inactive").GetInt32()));
        Assert.Equal(4, d.GetProperty("byRole").GetArrayLength());

        var page = (await sa.GetAsync("/api/users?page=1&pageSize=10")).Ok().Json;
        Assert.Equal((24, 3, 10), (page.GetProperty("total").GetInt32(), page.GetProperty("pages").GetInt32(), page.GetProperty("items").GetArrayLength()));
        Assert.DoesNotContain("passwordHash", page.ToString(), StringComparison.OrdinalIgnoreCase);
        var admins = (await sa.GetAsync("/api/users?role=Admin&status=Active&search=kumar&pageSize=50")).Ok().Json.GetProperty("items");
        Assert.Equal(["Sachin Kumar"], admins.EnumerateArray().Select(u => u.GetProperty("fullName").GetString()));
        Assert.Equal(4, (await sa.GetAsync("/api/users/roles")).Ok().Json.GetArrayLength());
    }

    [Fact]
    public async Task Add_edit_role_status_and_reset_password_with_the_prototype_rules()
    {
        var sa = await api.LoginAsync("superadmin");
        var bad = (await sa.PostAsync("/api/users", new { fullName = "x", email = "bad", phone = "12", roleId = (int?)null })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal(["Name: Only letters and single spaces, 3-50 characters", "Email: Enter a valid email (name@domain.com)",
                      "Phone: Exactly 10 digits, starting with 6, 7, 8 or 9", "Role: Select a role"], bad.Errors);
        var dup = (await sa.PostAsync("/api/users", new { fullName = "Some Body", email = "SACHIN.kumar@secureshift.io", phone = "9811000012", roleId = 3 })).Expect(HttpStatusCode.BadRequest);
        Assert.Equal("Email: Email already exists", dup.Detail);

        var created = (await sa.PostAsync("/api/users", new { fullName = "Esha Kulkarni", email = "esha.kulkarni@company.com", phone = "9811000013", roleId = 4 })).Ok().Json;
        var user = created.GetProperty("user");
        var id = user.GetProperty("userId").GetInt32();
        Assert.Equal(("Architect", "Active", true), (user.GetProperty("role").GetString(), user.GetProperty("status").GetString(), user.GetProperty("mustChangePassword").GetBoolean()));

        (await sa.PutAsync($"/api/users/{id}", new { fullName = "Esha Kulkarni Rao", email = "esha.kulkarni@company.com", phone = "9811000013", roleId = 4 })).Ok();
        Assert.Equal("Executive", (await sa.PostAsync($"/api/users/{id}/role", new { roleId = 5, reason = "Moved to the board" })).Ok().Json.GetProperty("role").GetString());
        Assert.Equal("Role is unchanged", (await sa.PostAsync($"/api/users/{id}/role", new { roleId = 5 })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("Inactive", (await sa.PostAsync($"/api/users/{id}/status", new { active = false, reason = "Left" })).Ok().Json.GetProperty("status").GetString());
        Assert.Equal("Active", (await sa.PostAsync($"/api/users/{id}/status", new { active = true })).Ok().Json.GetProperty("status").GetString());
        Assert.Matches("^Temp@[1-9][0-9]{3}x$", (await sa.PostAsync($"/api/users/{id}/reset-password")).Ok().Json.GetProperty("temporaryPassword").GetString()!);

        // Super Admin rules
        Assert.Equal("You cannot deactivate your own account", (await sa.PostAsync("/api/users/1/status", new { active = false })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("A Super Admin cannot be deactivated or removed", (await sa.PostAsync("/api/users/2/status", new { active = false })).Expect(HttpStatusCode.BadRequest).Detail);
        Assert.Equal("A Super Admin role cannot be removed or changed", (await sa.PostAsync("/api/users/2/role", new { roleId = 3 })).Expect(HttpStatusCode.BadRequest).Detail);
        // the Cloud Admin and the Company Reviewer are not Modernization users
        Assert.Equal("User not found.", (await sa.GetAsync("/api/users/25")).Expect(HttpStatusCode.NotFound).Detail);
        (await sa.PostAsync("/api/users/26/reset-password")).Expect(HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Audit_logs_with_filters_and_paging()
    {
        var sa = await api.LoginAsync("superadmin");
        var all = (await sa.GetAsync("/api/audit-logs?pageSize=500")).Ok().Json;
        Assert.True(all.GetProperty("total").GetInt32() >= 8);
        var filters = (await sa.GetAsync("/api/audit-logs/filters")).Ok().Json;
        Assert.Contains(filters.GetProperty("actions").EnumerateArray(), a => a.GetString() == "Password Reset");
        var resets = (await sa.GetAsync("/api/audit-logs?action=Password%20Reset&userId=1&from=2026-11-01&to=2026-11-30")).Ok().Json.GetProperty("items");
        Assert.All(resets.EnumerateArray(), r => Assert.Equal("Password Reset", r.GetProperty("action").GetString()));
        Assert.Contains(resets.EnumerateArray(), r => r.GetProperty("target").GetString() == "Aditi Jain");
        var search = (await sa.GetAsync("/api/audit-logs?search=Customer%20API")).Ok().Json;
        Assert.Equal(1, search.GetProperty("total").GetInt32());
        Assert.Equal(400, (int)(await sa.GetAsync("/api/audit-logs?from=not-a-date")).Status);
    }
}
