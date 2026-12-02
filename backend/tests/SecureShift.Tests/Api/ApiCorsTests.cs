using System.Net;

namespace SecureShift.Tests.Api;

/// <summary>
/// The frontend is a separate app on another origin (http://localhost:5500), so the API must answer with CORS headers:
/// the preflight before a call with "Authorization: Bearer", and EVERY answer (also 401 / 403 / 404 / 400) so the page can
/// read the message and send the user to its own login page. Other origins get no CORS headers (the browser blocks them).
/// </summary>
public class ApiCorsTests(ApiDatabase api) : IClassFixture<ApiDatabase>
{
    private const string Frontend = "http://localhost:5500";
    private const string Allow = "Access-Control-Allow-Origin";

    [Theory]
    [InlineData("http://localhost:5500")]
    [InlineData("http://127.0.0.1:5500")]
    public async Task Preflight_allows_the_frontend_origins_with_the_Authorization_header(string origin)
    {
        var c = api.Anonymous();
        c.Origin = origin;
        var r = await c.PreflightAsync("/api/companies", "GET", "authorization");
        Assert.Equal(HttpStatusCode.NoContent, r.Status);
        Assert.Equal(origin, r.Headers[Allow]);
        Assert.Contains("authorization", r.Headers["Access-Control-Allow-Headers"], StringComparison.OrdinalIgnoreCase);
        Assert.Contains("GET", r.Headers["Access-Control-Allow-Methods"]);
        Assert.False(r.Headers.ContainsKey("Access-Control-Allow-Credentials"));   // the token is a header, not a cookie

        var put = await c.PreflightAsync("/api/appointments/1/status", "PUT", "authorization,content-type");
        Assert.Contains("PUT", put.Headers["Access-Control-Allow-Methods"]);
    }

    [Fact]
    public async Task Every_answer_to_the_frontend_has_the_CORS_header_even_401_403_and_400()
    {
        var anon = api.Anonymous();
        anon.Origin = Frontend;
        Assert.Equal(Frontend, (await anon.GetAsync("/api/auth/me")).Expect(HttpStatusCode.Unauthorized).Headers[Allow]);
        Assert.Equal(Frontend, (await anon.PostAsync("/api/auth/login", new { email = "x@y.io", password = "wrong" })).Headers[Allow]);
        Assert.Equal(Frontend, (await anon.PostAsync("/api/appointments", new { })).Expect(HttpStatusCode.BadRequest).Headers[Allow]);

        var architect = await api.LoginAsync("architect");
        architect.Origin = Frontend;
        Assert.Equal(Frontend, (await architect.GetAsync("/api/companies")).Expect(HttpStatusCode.Forbidden).Headers[Allow]);
        Assert.Equal(Frontend, (await architect.GetAsync("/api/does-not-exist")).Expect(HttpStatusCode.NotFound).Headers[Allow]);
        Assert.Equal(Frontend, (await architect.GetAsync("/api/auth/me")).Ok().Headers[Allow]);
    }

    [Fact]
    public async Task Another_origin_gets_no_CORS_header()
    {
        var c = api.Anonymous();
        c.Origin = "http://evil.example";
        Assert.False((await c.GetAsync("/api/auth/me")).Headers.ContainsKey(Allow));
        Assert.False((await c.PreflightAsync("/api/companies", "GET", "authorization")).Headers.ContainsKey(Allow));
    }
}
