const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Strips HTML tags from short free-text fields. React already escapes
 * output, so this is defense-in-depth for any downstream consumer that
 * doesn't (emails, generated PDFs, a future export/report feature). */
export function stripHtml(input: string): string {
  return input.replace(/<[^>]*>/g, '').trim();
}

/** Rejects path traversal / null-byte tricks in a user-supplied filename
 * before it's used to build a storage key. */
export function assertSafeFilename(filename: string): string {
  if (!filename || filename.includes('\0') || filename.includes('/') || filename.includes('\\') || filename.includes('..')) {
    throw new Error('Unsafe filename');
  }
  return filename.slice(0, 255);
}

export function assertUuid(value: string): string {
  if (!UUID_RE.test(value)) {
    throw new Error('Invalid identifier format');
  }
  return value;
}

/** Escapes ILIKE wildcard characters so a search term like "50%_off" can't
 * be (ab)used to build an unexpectedly broad/expensive pattern. */
export function escapeLikePattern(input: string): string {
  return input.replace(/[%_\\]/g, (m) => `\\${m}`);
}
