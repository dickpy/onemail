const imageSourcePattern = /(<img\b[^>]*?(?<![\w-])src\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi

export function normalizeContentId(value: string): string {
  let normalized = value.trim().replace(/^cid:/i, '').trim()
  try {
    normalized = decodeURIComponent(normalized)
  } catch {
    // Keep malformed Content-ID values matchable by their raw form.
  }
  return normalized.replace(/^<|>$/g, '').trim().toLowerCase()
}

export function imageSources(html: string): string[] {
  return [...html.matchAll(imageSourcePattern)].map(match =>
    (match[2] ?? match[3] ?? match[4] ?? '').trim()
  )
}

export function contentIdReferences(html: string): string[] {
  const references = new Set<string>()
  for (const source of imageSources(html)) {
    if (!/^cid:/i.test(source)) continue
    const normalized = normalizeContentId(source)
    if (normalized) references.add(normalized)
  }
  return [...references]
}

export function replaceContentIdImages(html: string, images: ReadonlyMap<string, string>): string {
  return html.replace(imageSourcePattern, (match, prefix: string, doubleQuoted?: string, singleQuoted?: string, unquoted?: string) => {
    const source = (doubleQuoted ?? singleQuoted ?? unquoted ?? '').trim()
    if (!/^cid:/i.test(source)) return match
    const replacement = images.get(normalizeContentId(source))
    return replacement ? `${prefix}"${replacement}"` : match
  })
}
