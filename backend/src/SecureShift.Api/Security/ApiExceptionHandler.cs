using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using SecureShift.Application.Services;
using SecureShift.Application.Services.Governance;

namespace SecureShift.Api.Security;

/// <summary>
/// Every error becomes a ProblemDetails JSON with the SAME friendly message the console shows ([ERROR] ...).
///   UserFacingException ("... not found.")   -> 404      other business rule  -> 400 (+ "errors": one line per field)
///   bad input files of the Analysis Wizard   -> 400 (+ "steps": the 4 checks)
///   someone else changed the row             -> 409      database refused / unreachable -> 400 / 503
///   a table of a newer migration is missing  -> 503 "run db migrate" (e.g. Appointments before V003 on the faculty DB)
///   anything else                             -> 500 "Unexpected problem" (never a stack trace)
/// </summary>
public sealed class ApiExceptionHandler(ILogger<ApiExceptionHandler> log) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext http, Exception ex, CancellationToken ct)
    {
        var problem = Map(ex);
        if (problem is null)
        {
            log.LogError(ex, "Unexpected problem on {Method} {Path}", http.Request.Method, http.Request.Path);
            problem = Problem(500, "Unexpected problem", $"Unexpected problem ({ex.GetType().Name}). Nothing was saved.");
        }
        http.Response.StatusCode = problem.Status!.Value;
        await http.Response.WriteAsJsonAsync(problem, options: null, contentType: "application/problem+json", cancellationToken: ct);
        return true;
    }

    /// <summary>The expected problems (business rules, bad files, database refused ...) as ProblemDetails; null = a real bug.</summary>
    public static ProblemDetails? Map(Exception ex) => ex switch
    {
        UserFacingException u when u.Message.EndsWith("not found.", StringComparison.Ordinal) => Problem(404, "Not found", u.Message),
        UserFacingException u => Problem(400, "Request refused", u.Message),
        GovernanceInputException g => WithSteps(Problem(400, "The files did not pass validation", g.Message), g),
        DbConfigurationException c => Problem(503, "Database not configured", c.Message),
        DbUpdateConcurrencyException => Problem(409, "Changed by someone else",
            "Someone else changed or deleted this record in the meantime. Nothing was saved. Open it again to see the latest data."),
        DbUpdateException { InnerException: PostgresException { SqlState: PostgresErrorCodes.UndefinedTable } pg } => MissingTable(pg),
        PostgresException { SqlState: PostgresErrorCodes.UndefinedTable } pg => MissingTable(pg),
        DbUpdateException { InnerException: PostgresException pg } => Problem(400, "The database refused the change",
            "The database refused the change: " + pg.MessageText + (pg.ConstraintName is { } c ? $" (rule {c})" : "") + ". Nothing was saved."),
        PostgresException pg => Problem(400, "The database refused the request", $"The database refused the request: {pg.MessageText} (SQLSTATE {pg.SqlState}). Nothing was saved."),
        NpgsqlException or TimeoutException => Problem(503, "Database not reachable", $"Could not reach the database: {ex.Message}. Check the connection and try again."),
        InvalidOperationException { InnerException: NpgsqlException or TimeoutException } => Problem(503, "Database not reachable",
            $"Could not reach the database: {ex.InnerException!.Message}. Check the connection and try again."),
        UnauthorizedAccessException => Problem(401, "Not logged in", "Please log in to continue."),
        _ => null,
    };

    private static ProblemDetails MissingTable(PostgresException pg) => Problem(503, "Database not up to date",
        $"The database is not up to date ({pg.MessageText}). Run 'db migrate' once (run\\db-migrate.bat). Nothing was saved.");

    private static ProblemDetails Problem(int status, string title, string detail)
    {
        // the console joins field errors with a new line + 8 spaces: here one line per field (and the list in "errors")
        var lines = detail.Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).ToList();
        var p = new ProblemDetails { Status = status, Title = title, Detail = string.Join("\n", lines), Type = $"https://httpstatuses.io/{status}" };
        if (lines.Count > 1 || detail.Contains(": ")) p.Extensions["errors"] = lines;
        return p;
    }

    private static ProblemDetails WithSteps(ProblemDetails p, GovernanceInputException g)
    {
        p.Extensions["steps"] = g.Steps.Select(s => new { s.Name, s.Ok, s.Message });
        return p;
    }
}

/// <summary>
/// The same mapping inside MVC: a business rule saying no (UserFacingException ...) is a normal answer, not a crash,
/// so it is turned into ProblemDetails here and never logged as an "unhandled exception".
/// </summary>
public sealed class ApiExceptionFilter : IExceptionFilter
{
    public void OnException(ExceptionContext context)
    {
        var problem = ApiExceptionHandler.Map(context.Exception);
        if (problem is null) return;   // a real bug: ApiExceptionHandler logs it and answers 500
        context.Result = new ObjectResult(problem) { StatusCode = problem.Status, ContentTypes = { "application/problem+json" } };
        context.ExceptionHandled = true;
    }
}
