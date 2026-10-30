import {curriculum, lessons, request} from './python-foundations.mjs';
import {englishCourse} from './python-foundations-en.mjs';
import {validateModelMaterial} from '../dynamic-contract.mjs';
import type {DynamicLearning, DynamicMaterial, DynamicProgram, GeneratedMaterial, LearningRequest} from '../../domain/dynamic';

export const preparedCourseId = 'python-foundations-v1';
export const preparedProgramId = 'prepared-' + preparedCourseId;
export const hasPreparedCourse = (language: string) => language === 'python';
const definitions = (locale: string) => locale === 'en' ? englishCourse() : {curriculum, lessons, request};
const same = (left: any, right: any): boolean => left===right || Boolean(left&&right&&typeof left==='object'&&typeof right==='object'&&Array.isArray(left)===Array.isArray(right)&&Object.keys(left).length===Object.keys(right).length&&Object.keys(left).every(key=>Object.hasOwn(right,key)&&same(left[key],right[key])));
const templates=new Map<string,DynamicLearning>();
function templateFor(locale: string){
 const key=locale==='en'?'en':'ru';
 if(!templates.has(key))createPreparedCourse(preparedCourseId,key,'2026-10-29T00:00:00.000Z');
 return templates.get(key)!;
}

export function createPreparedCourse(courseId: string, locale: string, at: string): DynamicLearning {
 if(courseId !== preparedCourseId) throw new Error('Unknown prepared course');
 const key=locale==='en'?'en':'ru';
 if(templates.has(key)){
  const result=structuredClone(templates.get(key)!);const program=result.programs[preparedProgramId];
  program.createdAt=at;program.accepted!.at=at;Object.values(result.materials).forEach(material=>material.createdAt=at);return result;
 }
 const definition = definitions(locale), materials: Record<string, GeneratedMaterial> = {};
 const program: DynamicProgram = {id:preparedProgramId,providerKind:'prepared',createdAt:at,request:structuredClone(definition.request) as LearningRequest,proposal:structuredClone(definition.curriculum),accepted:{at,curriculum:structuredClone(definition.curriculum)},materials:{},progress:{}};
 for(const lesson of definition.lessons){
  const id=preparedProgramId+'-'+lesson.nodeId;
  const content=validateModelMaterial({lesson:lesson.lesson},definition.request,'activities-v2') as DynamicMaterial;
  materials[id]={id,providerKind:'prepared',createdAt:at,content};program.materials[lesson.nodeId]=id;
  program.progress[lesson.nodeId]={hintLevel:0,attempts:[],activities:{version:1,currentId:content.activitySet!.items[0].id,entries:{}}};
 }
 const result:DynamicLearning={version:1,programs:{[program.id]:program},materials};templates.set(key,structuredClone(result));return result;
}
export function canonicalPreparedProgram(program: DynamicProgram): boolean {
 if(program.providerKind!=='prepared'||program.id!==preparedProgramId||program.guide||program.personalization||program.parentId)return false;
 const expected=templateFor(program.request?.locale).programs[preparedProgramId];
 return same(program.request,expected.request)&&same(program.proposal,expected.proposal)&&same(program.accepted?.curriculum,expected.accepted?.curriculum)&&same(program.materials,expected.materials);
}
export function canonicalPreparedMaterial(material: GeneratedMaterial, locale?: string): boolean {
 if(material.providerKind!=='prepared'||material.validation)return false;
 return (locale?[locale]:['ru','en']).some(language=>{
  const expected=templateFor(language).materials[material.id];
  return Boolean(expected&&same(material.content,expected.content));
 });
}
