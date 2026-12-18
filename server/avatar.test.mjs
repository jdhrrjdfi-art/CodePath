import {readFileSync} from 'node:fs';
import {expect,it} from 'vitest';
import {validatedAvatar} from './avatar.mjs';
const images=JSON.parse(readFileSync(new URL('./avatar-fixtures.json',import.meta.url),'utf8'));
it('accepts ordinary bounded PNG, JPEG and WebP avatars and removal',()=>{
 for(const value of Object.values(images))expect(validatedAvatar(value)).toBe(value);
 expect(validatedAvatar(null)).toBeNull();
});
it('rejects tiny uploads declaring huge decoded dimensions and truncated image headers',()=>{
 const bytes=Buffer.from(images.png.split(',')[1],'base64');bytes.writeUInt32BE(100000,16);
 expect(()=>validatedAvatar('data:image/png;base64,'+bytes.toString('base64'))).toThrow();
 for(const [type,image]of Object.entries(images)){
  const body=Buffer.from(image.split(',')[1],'base64').subarray(0,12);
  expect(()=>validatedAvatar('data:image/'+type+';base64,'+body.toString('base64'))).toThrow();
 }
});
