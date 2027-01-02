function dimensions(bytes,type){
  if(type==='png'){
    if(bytes.length<45||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR'||bytes.toString('ascii',bytes.length-8,bytes.length-4)!=='IEND')return null;
    return [bytes.readUInt32BE(16),bytes.readUInt32BE(20)];
  }
  if(type==='jpeg'){
    if(bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
    for(let at=2;at+4<=bytes.length;){
      if(bytes[at++]!==255)return null;
      while(bytes[at]===255)at++;
      const marker=bytes[at++];
      if(marker===218||marker===217)return null;
      if(marker===1||(marker>=208&&marker<=215))continue;
      if(at+2>bytes.length)return null;
      const length=bytes.readUInt16BE(at);if(length<2||at+length>bytes.length)return null;
      if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker))return length>=8?[bytes.readUInt16BE(at+5),bytes.readUInt16BE(at+3)]:null;
      at+=length;
    }
    return null;
  }
  if(bytes.readUInt32LE(4)+8!==bytes.length)return null;
  for(let at=12;at+8<=bytes.length;){
    const kind=bytes.toString('ascii',at,at+4),length=bytes.readUInt32LE(at+4),data=at+8;
    if(data+length>bytes.length)return null;
    if(kind==='VP8X'&&length>=10)return [bytes.readUIntLE(data+4,3)+1,bytes.readUIntLE(data+7,3)+1];
    if(kind==='VP8L'&&length>=5&&bytes[data]===47){const bits=bytes.readUInt32LE(data+1);return [(bits&16383)+1,((bits>>>14)&16383)+1];}
    if(kind==='VP8 '&&length>=10&&bytes.toString('hex',data+3,data+6)==='9d012a')return [bytes.readUInt16LE(data+6)&16383,bytes.readUInt16LE(data+8)&16383];
    at=data+length+(length%2);
  }
  return null;
}
export function validatedAvatar(value){
  if(value===null)return null;
  if(typeof value!=='string'||value.length>70000)throw new Error('Выбери небольшое изображение PNG, JPEG или WebP');
  const match=/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if(!match)throw new Error('Неподдерживаемое изображение');
  const bytes=Buffer.from(match[2],'base64');
  if(bytes.length<12||bytes.length>50000||bytes.toString('base64')!==match[2])throw new Error('Неподдерживаемое изображение');
  const valid=match[1]==='png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):match[1]==='jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
  if(!valid)throw new Error('Неподдерживаемое изображение');
  const size=dimensions(bytes,match[1]);
  if(!size||size.some(side=>side<1||side>1024)||size[0]*size[1]>1048576)throw new Error('Неподдерживаемое изображение или слишком большой размер');
  return value;
}
