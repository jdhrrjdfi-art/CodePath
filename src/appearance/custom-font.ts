const family = 'CodePath Custom Font';
const database = 'codepath-custom-font';
type SavedFont = { name: string; data: ArrayBuffer };
let currentFace: FontFace | undefined;
let startup: Promise<SavedFont | null> | undefined;
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(database,1);
    request.onupgradeneeded=()=>request.result.createObjectStore('fonts');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function readFont():Promise<SavedFont|null>{
  const db=await openDatabase();
  try{return await new Promise((resolve,reject)=>{const request=db.transaction('fonts').objectStore('fonts').get('interface');request.onsuccess=()=>resolve(request.result??null);request.onerror=()=>reject(request.error);});}finally{db.close();}
}
async function activate(data:ArrayBuffer){
  const face=new FontFace(family,data);
  await face.load();
  document.fonts.add(face);
  if(currentFace)document.fonts.delete(currentFace);
  currentFace=face;
}
export function restoreCustomFont(){
  return startup??=(async()=>{try{const saved=await readFont();if(saved)await activate(saved.data);return saved;}catch{return null;}})();
}
export async function installCustomFont(file:File){
  if(!/\.(woff2?|ttf|otf)$/i.test(file.name)||file.size===0||file.size>5_000_000)throw new Error('Выбери файл WOFF, WOFF2, TTF или OTF размером до 5 МБ');
  await restoreCustomFont();
  const data=await file.arrayBuffer();
  const face=new FontFace(family,data);
  try{await face.load();}catch{throw new Error('Не удалось открыть шрифт. Проверь файл.');}
  const db=await openDatabase();
  try{await new Promise<void>((resolve,reject)=>{const tx=db.transaction('fonts','readwrite');tx.objectStore('fonts').put({name:file.name.slice(0,120),data},'interface');tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}catch{throw new Error('Не удалось сохранить шрифт в браузере');}finally{db.close();}
  document.fonts.add(face);if(currentFace)document.fonts.delete(currentFace);currentFace=face;
  startup=Promise.resolve({name:file.name.slice(0,120),data});
  return file.name.slice(0,120);
}
