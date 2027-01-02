import type {Profile} from '../domain/types';
import {isRestorableProfile} from './profile-format';
import {checkedJson,portableSettings,profileStateKeys} from '../accounts/portable-state.js';
import {appearanceSettings} from '../appearance/settings';
import {editorPreferences} from '../editor/preferences';
import {accountProgress} from '../accounts/progress.js';

export function exportedProfile(profile:Profile){
  const result:Profile={version:1,completed:profile.completed,attempts:profile.attempts,settings:portableSettings(profile.settings)};
  for(const key of [...profileStateKeys,'lessonLearning','lessonPractice'] as const){
    const value=(profile as unknown as Record<string,unknown>)[key];
    if(value!==undefined)(result as unknown as Record<string,unknown>)[key]=value;
  }
  return checkedJson(result);
}
export function importedProfile(input:unknown):Profile{
  const value=checkedJson(input);
  if(!isRestorableProfile(value))throw new Error('Это не файл истории CodePath');
  accountProgress(value);
  for(const key of ['languageLearning','exerciseVariants','lessonLearning','lessonPractice','learningPreferences','onboardingDraft'] as const){
    const item=value[key];if(item!==undefined&&(item===null||typeof item!=='object'||Array.isArray(item)))throw new Error('Некорректный файл истории');
  }
  const result=exportedProfile(value);
  result.settings.appearance=appearanceSettings(result.settings.appearance);
  result.settings.editor=editorPreferences(result.settings.editor);
  return result;
}

// checkedJson caps compact JSON at 1.8M UTF-16 units; UTF-8 takes at most three
// bytes per unit (a supplementary character uses four bytes for two units).
export const PROFILE_BACKUP_MAX_BYTES=3*1_800_000;
export function profileBackupBlob(profile:Profile):Blob{
  const blob=new Blob([JSON.stringify(exportedProfile(profile))],{type:'application/json'});
  if(blob.size>PROFILE_BACKUP_MAX_BYTES)throw new Error('Файл истории слишком большой');
  return blob;
}
export async function readProfileBackup(file:Pick<File,'name'|'size'|'text'>):Promise<Profile>{
  if(!/\.json$/iu.test(file.name)||!file.size)throw new Error('Это не файл истории CodePath');
  if(file.size>PROFILE_BACKUP_MAX_BYTES)throw new Error('Файл истории слишком большой');
  const text=await file.text().catch(()=>{throw new Error('Это не файл истории CodePath');});
  return importedProfile(JSON.parse(text));
}

export function mergeBackupStudyTime(local:Profile['activeLearningSeconds'],backup:Profile['activeLearningSeconds']):Profile['activeLearningSeconds']{
  if(local===undefined && backup===undefined)return undefined;
  const days=new Map<string,number>();
  for(const snapshot of [local,backup]){
    if(snapshot===undefined)continue;
    if(snapshot===null||typeof snapshot!=='object'||Array.isArray(snapshot))throw new Error('Некорректный файл истории');
    for(const [day,seconds] of Object.entries(snapshot)){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(seconds)||seconds<0)throw new Error('Некорректный файл истории');
      // Daily totals are cumulative snapshots, not intervals. Adding them would
      // count a shared session twice, and inflate time on every re-import.
      days.set(day,Math.max(days.get(day)??0,seconds));
    }
  }
  return Object.fromEntries(days);
}
