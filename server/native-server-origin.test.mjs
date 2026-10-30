import {expect,it} from 'vitest';
import {sharedServerOrigin} from '../scripts/native/server-origin.mjs';
it('accepts a canonical HTTPS origin and rejects embedded credentials or routes',()=>{
 const credentialUrl=new URL('https://codepath.example');credentialUrl.username='user';credentialUrl.password='placeholder';expect(()=>sharedServerOrigin(credentialUrl.href)).toThrow();
 expect(sharedServerOrigin()).toBe('');expect(sharedServerOrigin('https://CODEPATH.example:443/')).toBe('https://codepath.example');
 for(const input of ['http://localhost:8787','https://codepath.example/path','https://codepath.example?key=placeholder','https://codepath.example/#x',' https://codepath.example','https://appassets.androidplatform.net'])expect(()=>sharedServerOrigin(input)).toThrow();
});
