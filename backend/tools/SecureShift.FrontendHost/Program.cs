// SecureShift.FrontendHost: serves a folder of HTML / CSS / JS (the SecureShift frontend) on http://localhost:5500.
//   dotnet SecureShift.FrontendHost.dll <folder> [port]        default folder: ..\frontend (next to run\), port 5500
// It knows nothing about the API: the pages call it themselves (frontend/js/config.js API_BASE).
using Microsoft.Extensions.FileProviders;

var folder = Path.GetFullPath(args.Length > 0 ? args[0] : Path.Combine(AppContext.BaseDirectory, "..", "..", "frontend"));
var port = args.Length > 1 && int.TryParse(args[1], out var p) ? p : 5500;
if (!File.Exists(Path.Combine(folder, "index.html")))
{
    Console.Error.WriteLine($"[ERROR] No index.html in {folder}. Give the frontend folder: SecureShift.FrontendHost <frontend folder> [port]");
    return 1;
}

var builder = WebApplication.CreateBuilder(new WebApplicationOptions { ContentRootPath = folder, WebRootPath = folder });
builder.WebHost.UseUrls($"http://localhost:{port}");
builder.Logging.SetMinimumLevel(LogLevel.Warning);
var app = builder.Build();

var files = new PhysicalFileProvider(folder);
app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files });   // "/" and "/governance/" -> index.html
app.UseStaticFiles(new StaticFileOptions
{
    FileProvider = files,
    OnPrepareResponse = ctx => ctx.Context.Response.Headers.CacheControl = "no-cache",   // a changed page shows at once
});

Console.WriteLine($"SecureShift frontend: {folder}");
Console.WriteLine($"Now listening on: http://localhost:{port}   (Ctrl+C stops it)");
app.Run();
return 0;
