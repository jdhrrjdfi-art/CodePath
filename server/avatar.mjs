export function validatedAvatar(value){
  if(value===null)return null;
  if(typeof value!=='string'||value.length>70000)throw new Error('Выбери небольшое изображение PNG, JPEG или WebP');
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)throw new Error('Неподдерживаемое изображение');
  const bytes=Buffer.from(match[2],'base64');
  if(bytes.length<12||bytes.length>50000||bytes.toString('base64')!==match[2])throw new Error('Неподдерживаемое изображение');
  const valid=match[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):match[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!valid)throw new Error('Неподдерживаемое изображение');
  return value;
}
