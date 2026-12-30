import { describe, expect, it } from 'vitest';
import {
  buildBackupFileName,
  compareSemver,
  formatBytes,
  isNewerVersion,
  selectPortableAsset,
} from '../src/engine/updater';

describe('앱 업데이트 유틸 검증', () => {
  it('semver 문자열을 정확히 비교한다', () => {
    expect(compareSemver('v0.1.2', '0.1.1')).toBe(1);
    expect(compareSemver('0.1.1', 'v0.1.1')).toBe(0);
    expect(compareSemver('0.1.0', '0.1.1')).toBe(-1);
    expect(compareSemver('v0.2.0', '0.1.9')).toBe(1);
    expect(isNewerVersion('v0.1.2', '0.1.1')).toBe(true);
    expect(isNewerVersion('v0.1.1', '0.1.1')).toBe(false);
  });

  it('릴리스 자산에서 Portable EXE를 최우선 선택한다', () => {
    const picked = selectPortableAsset([
      { name: 'checksums.txt', browser_download_url: 'https://example.com/a' },
      { name: 'WuWa-Setup-0.1.2.exe', browser_download_url: 'https://example.com/setup.exe' },
      {
        name: 'WuWa-Cycle-Guide-0.1.2-Portable.exe',
        browser_download_url: 'https://example.com/portable.exe',
        size: 114_000_000,
      },
    ]);
    expect(picked?.name).toBe('WuWa-Cycle-Guide-0.1.2-Portable.exe');
    expect(selectPortableAsset([{ name: 'notes.md', browser_download_url: 'https://a' }])).toBeNull();
  });

  it('_backup 폴더 내 동명 파일 충돌 시 타임스탬프로 원본을 보존한다', () => {
    expect(
      buildBackupFileName('WuWa-Cycle-Guide-0.1.1-Portable.exe', [], '20261230-174000'),
    ).toBe('WuWa-Cycle-Guide-0.1.1-Portable.exe');

    expect(
      buildBackupFileName(
        'WuWa-Cycle-Guide-0.1.1-Portable.exe',
        ['WuWa-Cycle-Guide-0.1.1-Portable.exe'],
        '20261230-174000',
      ),
    ).toBe('WuWa-Cycle-Guide-0.1.1-Portable_20261230-174000.exe');
  });

  it('바이트 크기를 사람이 읽기 좋은 단위로 포맷한다', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024 * 512)).toBe('512 KB');
    expect(formatBytes(114_348_029)).toBe('109 MB');
  });
});
