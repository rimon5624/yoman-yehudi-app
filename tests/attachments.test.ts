import { describe, it, expect } from 'vitest';
import { referencedFileIds, guessType, fmtSize, isImage } from '../src/services/attachments';
import { mergeData } from '../src/services/merge';

describe('attachments', () => {
  it('files referenced by events and by events in the trash are kept', () => {
    const ev = (id: string, files: string[]) => ({ id, attachments: files.map(f => ({ id: f, name: f, type: 'application/pdf', size: 1 })) }) as any;
    const ids = referencedFileIds([ev('e1', ['a', 'b']), ev('e2', [])], [{ id: 'e3', type: 'event', item: ev('e3', ['c']), deletedAt: 1 }]);
    expect([...ids].sort()).toEqual(['a', 'b', 'c']);
  });
  it('types and sizes', () => {
    expect(guessType('הזמנה.PDF')).toBe('application/pdf');
    expect(guessType('x.docx')).toContain('wordprocessingml');
    expect(guessType('noext')).toBe('application/octet-stream');
    expect(fmtSize(512)).toBe('512 B');
    expect(fmtSize(2048)).toBe('2 KB');
    expect(fmtSize(3.4 * 1024 * 1024)).toBe('3.4 MB');
    expect(isImage({ id: '', name: '', size: 0, type: 'image/jpeg' })).toBe(true);
    expect(isImage({ id: '', name: '', size: 0, type: 'image/heic' })).toBe(false); // not shown as a thumbnail (WebView can't decode)
  });
  it('merging a backup brings its files along (by id, newer wins)', () => {
    const local = { events: [], files: [{ id: 'f1', createdAt: 1, data: 'old' }] };
    const incoming = { events: [], files: [{ id: 'f2', createdAt: 5, data: 'x' }] };
    const { data } = mergeData(local as any, incoming as any, new Set());
    expect(data.files.map((f: any) => f.id).sort()).toEqual(['f1', 'f2']);
  });
});
