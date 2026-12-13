using System.Text.Json;
using Windows.Foundation;
using Windows.Security.Credentials.UI;

var check = args.Length > 0 && args[0].Equals("check", StringComparison.OrdinalIgnoreCase);
try
{
    var result = check
        ? await AwaitResult(UserConsentVerifier.CheckAvailabilityAsync())
        : await AwaitResult(UserConsentVerifier.RequestVerificationAsync("解锁 onemail"));
    Console.WriteLine(JsonSerializer.Serialize(new { ok = true, result }));
}
catch (Exception error)
{
    Console.WriteLine(JsonSerializer.Serialize(new { ok = false, result = error.Message }));
}

static async Task<string> AwaitResult<T>(IAsyncOperation<T> operation)
{
    var started = DateTime.UtcNow;
    while (operation.Status == AsyncStatus.Started && DateTime.UtcNow - started < TimeSpan.FromMinutes(2))
    {
        await Task.Delay(80);
    }
    if (operation.Status == AsyncStatus.Completed) return operation.GetResults()?.ToString() ?? "";
    throw new InvalidOperationException(operation.ErrorCode.ToString());
}
