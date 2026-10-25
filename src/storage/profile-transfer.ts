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
