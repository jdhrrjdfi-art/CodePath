import { expect, it } from 'vitest';
import { moveProjectPath, validateProject } from './projects';

const fixture = () => validateProject({
  id: 'example', name: 'Example', entry: 'main.py', files: { 'main.py': 'pass' },
  folders: ['drafts/empty/leaf', 'drafts/second', 'saved/existing'], stdin: ''
});

it('moves a directory implied solely by nested empty folders without losing their hierarchy', () => {
  const before = fixture();
  const after = moveProjectPath(before, 'drafts', 'archive/notes');
  expect(after.folders).toEqual(['archive/notes/empty/leaf', 'archive/notes/second', 'saved/existing']);
  expect(after.files).toEqual(before.files);
  expect(after.entry).toBe('main.py');
  expect(before.folders).toEqual(['drafts/empty/leaf', 'drafts/second', 'saved/existing']);
});

it('refuses to merge a directory into a destination implied solely by nested empty folders', () => {
  const before = fixture();
  expect(() => moveProjectPath(before, 'drafts/second', 'saved')).toThrow();
  expect(before.folders).toEqual(['drafts/empty/leaf', 'drafts/second', 'saved/existing']);
});
