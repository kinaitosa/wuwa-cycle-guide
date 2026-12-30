export interface ReleaseAssetLike {
  name: string;
  browser_download_url?: string;
  size?: number;
}

export function parseSemver(raw: string): [number, number, number] {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const parts = cleaned.split('.').map((p) => {
    const n = Number.parseInt(p, 10);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

/**
 * Semver 비교: a > b 이면 1, a < b 이면 -1, 같으면 0
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

export function isNewerVersion(latest: string, current: string): boolean {
  return compareSemver(latest, current) > 0;
}

/**
 * GitHub Release 자산 목록에서 Windows 포터블 EXE 자산을 우선 선택한다.
 */
export function selectPortableAsset<T extends ReleaseAssetLike>(assets: T[] | undefined): T | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const exeAssets = assets.filter(
    (a) =>
      typeof a?.name === 'string' &&
      a.name.toLowerCase().endsWith('.exe') &&
      Boolean(a.browser_download_url),
  );
  if (exeAssets.length === 0) return null;
  const portable = exeAssets.find((a) => /portable/i.test(a.name));
  return portable ?? exeAssets[0];
}

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

/**
 * `_backup` 폴더에 이동할 파일명을 충돌 없이 생성한다.
 */
export function buildBackupFileName(
  originalFileName: string,
  existingNames: Iterable<string>,
  timestampTag: string,
): string {
  const existing = new Set(Array.from(existingNames, (n) => n.toLowerCase()));
  if (!existing.has(originalFileName.toLowerCase())) {
    return originalFileName;
  }
  const dotIdx = originalFileName.lastIndexOf('.');
  const stem = dotIdx > 0 ? originalFileName.slice(0, dotIdx) : originalFileName;
  const ext = dotIdx > 0 ? originalFileName.slice(dotIdx) : '';
  const candidate = `${stem}_${timestampTag}${ext}`;
  if (!existing.has(candidate.toLowerCase())) {
    return candidate;
  }
  let counter = 2;
  while (existing.has(`${stem}_${timestampTag}_${counter}${ext}`.toLowerCase())) {
    counter += 1;
  }
  return `${stem}_${timestampTag}_${counter}${ext}`;
}
