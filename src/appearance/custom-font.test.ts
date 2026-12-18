import {beforeEach,afterEach,expect,it,vi} from 'vitest';
import {IDBFactory} from 'fake-indexeddb';
beforeEach(()=>{vi.resetModules();vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('document',{fonts:{add:vi.fn(),delete:vi.fn()}});vi.stubGlobal('FontFace',class {load(){return Promise.resolve(this)}});});
afterEach(()=>vi.unstubAllGlobals());
it('saves a custom font and restores it after reload',async()=>{
 const font=await import('./custom-font');
 await font.installCustomFont({name:'Test.woff2',size:4,arrayBuffer:async()=>new Uint8Array([1,2,3,4]).buffer} as File);
 vi.resetModules();
 const reloaded=await import('./custom-font');
 expect((await reloaded.restoreCustomFont())?.name).toBe('Test.woff2');
 expect(document.fonts.add).toHaveBeenCalledTimes(2);
});
it('rejects unsupported files without installing them',async()=>{
 const font=await import('./custom-font');
 await expect(font.installCustomFont({name:'bad.txt',size:4} as File)).rejects.toThrow();
 expect(document.fonts.add).not.toHaveBeenCalled();
});
