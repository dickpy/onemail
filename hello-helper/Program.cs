using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text;
using Windows.Foundation;
using Windows.Security.Credentials.UI;

Console.OutputEncoding = new UTF8Encoding(false);

if (args.Length > 0 && args[0].Equals("ews", StringComparison.OrdinalIgnoreCase))
{
    await RunEwsRequest();
    return;
}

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

static async Task RunEwsRequest()
{
    var jsonOptions = new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
        PropertyNameCaseInsensitive = true
    };

    try
    {
        using var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false));
        var raw = await reader.ReadToEndAsync();
        var input = JsonSerializer.Deserialize<EwsProxyRequest>(raw, jsonOptions)
            ?? throw new InvalidOperationException("Missing EWS request payload");
        if (!Uri.TryCreate(input.Url, UriKind.Absolute, out var uri) ||
            (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            throw new InvalidOperationException("EWS URL must be an absolute HTTP or HTTPS URL");
        }

        var body = Convert.FromBase64String(input.Body);
        using var handler = new HttpClientHandler
        {
            UseDefaultCredentials = true,
            PreAuthenticate = true,
            AllowAutoRedirect = false,
            UseProxy = true,
            AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate | DecompressionMethods.Brotli
        };
        if (input.InsecureTls)
        {
            handler.ServerCertificateCustomValidationCallback = HttpClientHandler.DangerousAcceptAnyServerCertificateValidator;
        }

        using var client = new HttpClient(handler)
        {
            Timeout = TimeSpan.FromMilliseconds(Math.Clamp(input.TimeoutMs ?? 60_000, 5_000, 130_000))
        };
        using var request = new HttpRequestMessage(HttpMethod.Post, uri)
        {
            Content = new ByteArrayContent(body)
        };
        request.Content.Headers.ContentType = new MediaTypeHeaderValue("text/xml") { CharSet = "utf-8" };
        request.Headers.Accept.ParseAdd("text/xml");
        request.Headers.UserAgent.ParseAdd("onemail-ews/1.0");

        using var response = await client.SendAsync(request);
        var responseBody = await response.Content.ReadAsByteArrayAsync();
        var headers = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase);
        foreach (var header in response.Headers)
        {
            headers[header.Key.ToLowerInvariant()] = header.Value.ToArray();
        }
        foreach (var header in response.Content.Headers)
        {
            headers[header.Key.ToLowerInvariant()] = header.Value.ToArray();
        }

        Console.WriteLine(JsonSerializer.Serialize(new
        {
            ok = true,
            status = (int)response.StatusCode,
            headers,
            body = Convert.ToBase64String(responseBody)
        }, jsonOptions));
    }
    catch (Exception error)
    {
        var baseError = error.GetBaseException();
        Console.WriteLine(JsonSerializer.Serialize(new
        {
            ok = false,
            errorType = baseError.GetType().Name,
            error = baseError.Message
        }, jsonOptions));
    }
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

sealed class EwsProxyRequest
{
    public string Url { get; set; } = "";
    public string Body { get; set; } = "";
    public bool InsecureTls { get; set; }
    public int? TimeoutMs { get; set; }
}
