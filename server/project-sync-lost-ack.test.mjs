import { expect, it } from 'vitest';
import * as sync from '../src/content/project-sync.mjs';

const project = (id, contents = 'base', name = id) => ({
  id, name, entry: 'main.py', files: {'main.py': contents}, folders: [], stdin: '',
});
const library = projects => ({version: 1, revision: 0, projects});
function sides(count, id = 'original') {
  const base = library([project(id), ...Array.from({length: count-1}, (_,i) => project('other-'+i))]);
  const local = structuredClone(base), remote = structuredClone(base);
  local.projects[0].files['main.py'] = 'offline';
  remote.projects[0].files['main.py'] = 'other device';
  return {base, local, remote};
}

it('reconnects after losing acknowledgement of the twentieth, already accepted conflict copy', async () => {
  const {base, local, remote} = sides(19);
  const accepted = await sync.mergeProjectLibrariesForSync(base, local, remote);
  expect(accepted.conflicts).toBe(1);
  expect(accepted.library.projects).toHaveLength(20);
  const retried = await sync.mergeProjectLibrariesForSync(base, local, accepted.library);
  expect(retried.library.projects).toEqual(accepted.library.projects);
  expect(retried.library.projects.slice(0,2).map(x=>x.files['main.py'])).toEqual(['other device','offline']);
});

it('never replaces an occupied or independently modified conflict copy, and reuses the resulting copy on retry', async () => {
  const {base, local, remote} = sides(1, 'a'.repeat(80));
  const accepted = await sync.mergeProjectLibrariesForSync(base, local, remote);
  accepted.library.projects[1].files['main.py']='separately edited';
  const next = await sync.mergeProjectLibrariesForSync(base, local, accepted.library);
  expect(new Set(next.library.projects.map(x=>x.files['main.py']))).toEqual(new Set(['offline','separately edited','other device']));
  expect(new Set(next.library.projects.map(x=>x.id)).size).toBe(3);
  expect((await sync.mergeProjectLibrariesForSync(base, local, next.library)).library.projects).toEqual(next.library.projects);
});

it('does not absorb a lookalike user project or revive a copy knowingly deleted locally', async () => {
  const {base, local, remote}=sides(1);
  const first=await sync.mergeProjectLibrariesForSync(base,local,remote);
  const replica=first.library.projects[1];
  base.projects.push(replica); remote.projects.push(replica);
  remote.projects.push({...replica,id:'unrelated'});
  const {library: result}=await sync.mergeProjectLibrariesForSync(base,local,remote);
  expect(result.projects.some(x=>x.id===replica.id)).toBe(false);
  expect(result.projects.some(x=>x.id==='unrelated')).toBe(true);
  expect(result.projects.filter(x=>x.files['main.py']==='offline')).toHaveLength(2);
});
