// Google displays the app password in four groups, sometimes with non-breaking spaces.
export function compactGooglePassword(value: string): string {
  return value.replace(/[\s\u200b]/gu, '')
}
