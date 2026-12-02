using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using SecureShift.Application.Services;

namespace SecureShift.Tests.Api;

/// <summary>
/// The REAL Web API (Program.cs of SecureShift.Api: controllers, JWT, policies, ProblemDetails, static files)
/// in memory, on its own fresh PostgreSQL database (CREATE DATABASE + db setup, like FreshDatabase).
/// One per test class (IClassFixture), so the tests of a class share the database.
/// </summary>
public sealed class ApiDatabase : IAsyncLifetime
{
    public FreshDatabase Db { get; } = new();
    public WebApplicationFactory<ApiEntryPoint> Factory { get; private set; } = null!;

    public async Task InitializeAsync()
    {
        await Db.InitializeAsync();
        Factory = new WebApplicationFactory<ApiEntryPoint>().WithWebHostBuilder(b =>
        {
            b.UseEnvironment("Development");
            // the connection string of THIS test database (DbSettings is read lazily by the DbContext factory)
            b.ConfigureTestServices(s => s.AddSingleton(new DbSettings(Db.ConnectionString)));
        });
    }

    public async Task DisposeAsync()
    {
        await Factory.DisposeAsync();
        await Db.DisposeAsync();
    }

    /// <summary>A new client that is not logged in.</summary>
    public ApiClient Anonymous() => new(Factory.CreateClient());

    /// <summary>A new client logged in as one of the seeded users (or any email / password).</summary>
    public async Task<ApiClient> LoginAsync(string who, string? password = null)
    {
        var (email, pw) = Users.Of(who, password);
        var c = Anonymous();
        var r = await c.PostAsync("/api/auth/login", new { email, password = pw });
        Assert.True(r.Status == HttpStatusCode.OK, $"login {email}: {r.Status} {r.Text}");
        c.Token = r.Json.GetProperty("token").GetString();
        return c;
    }
}

/// <summary>The seeded logins (CLAUDE.md).</summary>
public static class Users
{
    public static readonly Dictionary<string, (string Email, string Password)> All = new()
    {
        ["cloudadmin"] = ("aarav.mehta@secureshift.io", "Cloud@2026"),
        ["superadmin"] = ("arya.mujumdar@secureshift.io", "Super@2026"),
        ["admin"] = ("sachin.kumar@secureshift.io", "Admin@2026"),
        ["architect"] = ("amanjeet.sharma@secureshift.io", "Architect@2026"),
        ["executive"] = ("shivanand.kumatekar@secureshift.io", "Exec@2026"),
    };

    public static (string Email, string Password) Of(string who, string? password) =>
        All.TryGetValue(who, out var u) ? (u.Email, password ?? u.Password) : (who, password ?? "");
}

/// <summary>One HTTP answer: status, raw text and the JSON (when there is any).</summary>
public sealed record ApiResponse(HttpStatusCode Status, string Text, string? ContentType)
{
    /// <summary>The response headers (CORS ...), names as sent.</summary>
    public Dictionary<string, string> Headers { get; init; } = new(StringComparer.OrdinalIgnoreCase);

    public JsonElement Json => JsonDocument.Parse(Text).RootElement;

    /// <summary>ProblemDetails "detail" (the friendly message).</summary>
    public string Detail => Json.TryGetProperty("detail", out var d) ? d.GetString() ?? "" : "";

    /// <summary>ProblemDetails "errors": one line per field.</summary>
    public List<string> Errors => Json.TryGetProperty("errors", out var e) && e.ValueKind == JsonValueKind.Array
        ? e.EnumerateArray().Select(x => x.GetString() ?? "").ToList() : [];

    public ApiResponse Expect(HttpStatusCode status)
    {
        Assert.True(Status == status, $"expected {(int)status} {status}, got {(int)Status} {Status}: {Text}");
        return this;
    }

    public ApiResponse Ok() => Expect(HttpStatusCode.OK);
}

/// <summary>A small HTTP client for the tests: JSON in, ApiResponse out, Bearer token when logged in.</summary>
public sealed class ApiClient(HttpClient http)
{
    public string? Token { get; set; }

    /// <summary>The page's origin, like a browser sends it (the frontend runs on another origin: http://localhost:5500).</summary>
    public string? Origin { get; set; }

    private async Task<ApiResponse> SendAsync(HttpMethod method, string url, HttpContent? content = null)
    {
        using var req = new HttpRequestMessage(method, url) { Content = content };
        if (Token is not null) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", Token);
        if (Origin is not null) req.Headers.Add("Origin", Origin);
        using var res = await http.SendAsync(req);
        return await ReadAsync(res);
    }

    /// <summary>A CORS preflight (what the browser sends before a cross-origin call with an Authorization header).</summary>
    public async Task<ApiResponse> PreflightAsync(string url, string method, string requestHeaders)
    {
        using var req = new HttpRequestMessage(HttpMethod.Options, url);
        req.Headers.Add("Origin", Origin ?? "http://localhost:5500");
        req.Headers.Add("Access-Control-Request-Method", method);
        req.Headers.Add("Access-Control-Request-Headers", requestHeaders);
        using var res = await http.SendAsync(req);
        return await ReadAsync(res);
    }

    private static async Task<ApiResponse> ReadAsync(HttpResponseMessage res)
    {
        var headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var h in res.Headers.Concat(res.Content.Headers)) headers[h.Key] = string.Join(", ", h.Value);
        return new ApiResponse(res.StatusCode, await res.Content.ReadAsStringAsync(), res.Content.Headers.ContentType?.MediaType) { Headers = headers };
    }

    public Task<ApiResponse> GetAsync(string url) => SendAsync(HttpMethod.Get, url);
    public Task<ApiResponse> PostAsync(string url, object? body = null) => SendAsync(HttpMethod.Post, url, JsonContent.Create(body ?? new { }));
    public Task<ApiResponse> PutAsync(string url, object body) => SendAsync(HttpMethod.Put, url, JsonContent.Create(body));
    public Task<ApiResponse> DeleteAsync(string url) => SendAsync(HttpMethod.Delete, url);

    /// <summary>multipart/form-data: text fields + files (name -> (fileName, bytes)).</summary>
    public Task<ApiResponse> UploadAsync(string url, IDictionary<string, string> fields, IDictionary<string, (string FileName, byte[] Bytes)> files)
    {
        var form = new MultipartFormDataContent();
        foreach (var (k, v) in fields) form.Add(new StringContent(v), k);
        foreach (var (k, f) in files)
        {
            var part = new ByteArrayContent(f.Bytes);
            part.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            form.Add(part, k, f.FileName);
        }
        return SendAsync(HttpMethod.Post, url, form);
    }
}
