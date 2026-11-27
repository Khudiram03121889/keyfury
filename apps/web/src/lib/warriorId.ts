/**
 * Formats a warrior profile ID into the official KeyFury 10-character ID format:
 * "KF" followed by exactly 8 digits (e.g. "KF83920194").
 * Completely deterministic so a player always keeps the same ID.
 */
export function formatWarriorId(rawId: string | null | undefined): string {
  if (!rawId) return 'KF00000000';

  // If already in KF######## format, return uppercase
  if (/^KF\d{8}$/i.test(rawId)) {
    return rawId.toUpperCase();
  }

  // FNV-1a inspired deterministic 32-bit hash
  let hash = 2166136261;
  for (let i = 0; i < rawId.length; i++) {
    hash ^= rawId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  // Positive integer modulo 100,000,000 padded to 8 digits
  const num = Math.abs(hash >>> 0) % 100000000;
  return `KF${String(num).padStart(8, '0')}`;
}
