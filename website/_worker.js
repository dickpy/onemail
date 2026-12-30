// Cloudflare Pages advanced mode. Optional D1 binding: DOWNLOADS.
// This is an aggregate click counter, not a record of completed transfers.
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/api/downloads') return env.ASSETS.fetch(request)
    const headers = {'Cache-Control':'no-store'}
    if (!['GET','POST'].includes(request.method)) return new Response(null,{status:405,headers:{Allow:'GET, POST'}})
    const write = request.method === 'POST'
    if (write && request.headers.get('Origin') !== url.origin) return new Response(null,{status:403})
    if (!env.DOWNLOADS) return new Response(null,{status:503,headers})
    const query = write
      ? 'INSERT INTO site_clicks (id, clicks) VALUES (1, 1) ON CONFLICT(id) DO UPDATE SET clicks = clicks + 1 RETURNING clicks'
      : 'SELECT clicks FROM site_clicks WHERE id = 1'
    const run = () => env.DOWNLOADS.prepare(query).first()
    let result
    try {
      result = await run()
    } catch (error) {
      if (!String(error).includes('no such table: site_clicks')) throw error
      await env.DOWNLOADS.prepare('CREATE TABLE IF NOT EXISTS site_clicks (id INTEGER PRIMARY KEY, clicks INTEGER NOT NULL)').run()
      result = await run()
    }
    return Response.json({clicks:result?.clicks ?? 0},{headers})
  }
}
