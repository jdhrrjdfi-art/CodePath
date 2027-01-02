import {useEffect,useState} from 'react';
export function AccountAvatar({name,src,large=false}:{name:string;src?:string|null;large?:boolean}){
  const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[src]);
  return <span className={'user-avatar account-avatar'+(large?' account-avatar-large':'')} aria-hidden="true">{src&&!failed?<img src={src} alt="" onError={()=>setFailed(true)}/>:name.slice(0,1).toUpperCase()}</span>;
}
export async function avatarFromFile(file:File){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>3000000)throw new Error('Выбери PNG, JPEG или WebP до 3 МБ');
  const bitmap=await createImageBitmap(file).catch(()=>{throw new Error('Не удалось подготовить фотографию');});
  try{
    if(bitmap.width*bitmap.height>16000000||!bitmap.width||!bitmap.height)throw new Error('Изображение слишком большое');
    const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
    const context=canvas.getContext('2d');if(!context)throw new Error('Не удалось подготовить фотографию');
    const side=Math.min(bitmap.width,bitmap.height);
    context.drawImage(bitmap,(bitmap.width-side)/2,(bitmap.height-side)/2,side,side,0,0,128,128);
    const result=canvas.toDataURL('image/webp',.86);
    if(result.length>67000)throw new Error('Выбери менее сложное изображение');
    return result;
  }finally{bitmap.close();}
}
