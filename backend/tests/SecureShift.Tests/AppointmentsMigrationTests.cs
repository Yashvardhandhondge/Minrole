using Microsoft.Extensions.DependencyInjection;
using Npgsql;
using SecureShift.Application.Services;
using SecureShift.ConsoleApp.Menus;

namespace SecureShift.Tests;

/// <summary>
/// "db migrate" (run\db-migrate.bat) brings a database that was set up by hand up to date with ONE command:
///   - like the faculty DB: the 28 baseline tables and NO dev."__SchemaMigrations"  -> baseline recorded, then V003
///   - a DB that recorded the old, removed V002                                   -> V003 applied after it
/// Each test makes such a database from its own fresh copy (DROP the Appointments table / change the history).
/// </summary>
public class AppointmentsMigrationTests : IAsyncLifetime
{
    private readonly FreshDatabase db = new();

    public Task InitializeAsync() => db.InitializeAsync();
    public Task DisposeAsync() => db.DisposeAsync();

    private async Task<(int Code, string Output)> RunAsync(Func<DbCommands, Task<int>> command)
    {
        var io = new ScriptedConsoleIO();
        await using var sp = db.BuildServices(io);
        var code = await command(sp.GetRequiredService<DbCommands>());
        return (code, io.Output);
    }

    private async Task<List<int>> AppliedVersionsAsync()
    {
        var list = new List<int>();
        await using var conn = new NpgsqlConnection(db.ConnectionString);
        await conn.OpenAsync();
        await using var cmd = new NpgsqlCommand("""SELECT "Version" FROM dev."__SchemaMigrations" ORDER BY "Version" """, conn);
        await using var r = await cmd.ExecuteReaderAsync();
        while (await r.ReadAsync()) list.Add(r.GetInt32(0));
        return list;
    }

    private async Task<bool> AppointmentsTableExistsAsync() =>
        (bool)(await db.ScalarAsync("""SELECT to_regclass('dev."Appointments"') IS NOT NULL"""))!;

    [Fact]
    public async Task Faculty_like_db_without_history_gets_the_baseline_and_V003_in_one_command()
    {
        await db.SqlAsync("""DROP TABLE dev."Appointments"; DROP TABLE dev."__SchemaMigrations";""");

        var (statusCode, status) = await RunAsync(c => c.StatusAsync());
        Assert.Equal(1, statusCode);
        Assert.Contains("MISSING (added by V003__appointments.sql)", status);
        Assert.Contains("run: db migrate", status);

        var (code, output) = await RunAsync(c => c.MigrateAsync(yes: true));
        Assert.True(code == 0, output);
        Assert.Contains("Baseline (version 1) recorded.", output);
        Assert.Contains("V003__appointments.sql applied and recorded.", output);
        Assert.True(await AppointmentsTableExistsAsync());
        Assert.Equal([1, 3], await AppliedVersionsAsync());
        Assert.Equal(25L, await db.ScalarAsync("""SELECT COUNT(*) FROM dev."Users" """));   // no baseline row changed

        var (again, output2) = await RunAsync(c => c.MigrateAsync(yes: true));
        Assert.True(again == 0, output2);
        Assert.Contains("up to date", output2);
        Assert.Equal(0, (await RunAsync(c => c.StatusAsync())).Code);
    }

    [Fact]
    public async Task Db_that_recorded_the_old_V002_gets_V003()
    {
        await db.SqlAsync("""
            DROP TABLE dev."Appointments";
            DELETE FROM dev."__SchemaMigrations" WHERE "Version" > 1;
            INSERT INTO dev."__SchemaMigrations" ("Version", "Name", "ScriptName") VALUES (2, 'company_reviewer', 'V002__company_reviewer.sql');
            """);

        var (code, output) = await RunAsync(c => c.MigrateAsync(yes: true));
        Assert.True(code == 0, output);
        Assert.DoesNotContain("Baseline (version 1) recorded.", output);
        Assert.Contains("V003__appointments.sql applied and recorded.", output);
        Assert.Equal([1, 2, 3], await AppliedVersionsAsync());
        Assert.True(await AppointmentsTableExistsAsync());
    }

    [Fact]
    public async Task Migrate_does_nothing_on_a_schema_without_the_SecureShift_baseline()
    {
        await db.SqlAsync("DROP SCHEMA dev CASCADE; CREATE SCHEMA dev;");
        var (code, output) = await RunAsync(c => c.MigrateAsync(yes: true));
        Assert.Equal(1, code);
        Assert.Contains("baseline is not complete", output);
        Assert.Contains("db setup", output);
        Assert.False(await AppointmentsTableExistsAsync());
    }

    [Fact]
    public async Task V003_is_safe_to_run_on_a_database_that_already_has_the_table()
    {
        // a fresh "db setup" database: 01 made the table, V003 ran too (IF NOT EXISTS) and was recorded
        Assert.Equal([1, 3], await AppliedVersionsAsync());
        var sql = await File.ReadAllTextAsync(Path.Combine(SqlScriptFiles.Default().MigrationsFolder, "V003__appointments.sql"));
        await db.SqlAsync(sql);   // once more: no error, nothing changed
        Assert.True(await AppointmentsTableExistsAsync());
    }
}
