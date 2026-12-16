function removeLegacyBrandKeys(storage: Storage): void {
  try {
    const keys: string[] = []
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index)
      if (key && /^(?:onemail|onemail)(?:[.:-]|$)/i.test(key)) keys.push(key)
    }
    for (const key of keys) storage.removeItem(key)
  } catch {
    // Storage can be unavailable in restricted contexts.
  }
}

removeLegacyBrandKeys(window.localStorage)
removeLegacyBrandKeys(window.sessionStorage)
