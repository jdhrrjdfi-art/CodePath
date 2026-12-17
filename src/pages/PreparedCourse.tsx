import {useEffect,useMemo} from 'react';
import {useLearning} from '../state/learning-context';
import {createPreparedCourse,preparedCourseId,preparedProgramId} from '../content/prepared/catalog';
import {dynamicMaterial,dynamicReady,emptyDynamic} from '../learning/dynamic';
import {MaterialStudy} from './DynamicStudy';
import {currentInterfaceLanguage,t} from '../i18n/locale';
import {Loading} from '../components/ui';

export function PreparedCourse({courseId,nodeId,mode}:{courseId?:string;nodeId?:string;mode?:string}){
 const {profile,dispatchDynamic}=useLearning();
 const state=profile.dynamicLearning??emptyDynamic(),program=state.programs[preparedProgramId];
 const locale=currentInterfaceLanguage(),en=locale==='en';
 const display=useMemo(()=>createPreparedCourse(preparedCourseId,locale,program?.createdAt??'2026-10-29T00:00:00.000Z'),[locale,program?.createdAt]);
 useEffect(()=>{if(courseId===preparedCourseId&&!program)dispatchDynamic({kind:'prepared-start',courseId,locale});},[courseId,program?.id,locale]);
 if(courseId!==preparedCourseId)return <p role="alert">{en?'Prepared course not found':'Готовый курс не найден'}</p>;
 if(!program)return <Loading/>;
 const curriculum=display.programs[preparedProgramId].accepted!.curriculum;
 const node=curriculum.nodes.find(item=>item.id===nodeId),stored=nodeId?dynamicMaterial(state,program,nodeId):undefined;
 const material=stored?{...stored,content:display.materials[stored.id].content}:undefined;
 if(nodeId&&(!node||!dynamicReady(program,nodeId)))return <div className="course-page"><a href={'#/prepared/'+courseId}>{en?'Back to the course':'К программе'}</a><p>{en?'Finish the previous lesson first':'Сначала заверши предыдущее занятие'}</p></div>;
 const index=curriculum.nodes.findIndex(item=>item.id===nodeId);
 const done=nodeId?Boolean(program.progress[nodeId]?.activities?.completedAt):false;
 return <div className="course-page dynamic-page animate-in">
  <header className="page-intro"><p className="eyebrow">{en?'PREPARED COURSE':'ГОТОВЫЙ КУРС'}</p><h1>{node?.title??curriculum.title}</h1><p>{en?'Ten lessons, five exercise forms, no AI generation':'Десять занятий, пять форм упражнений, без генерации ИИ'}</p></header>
  {material&&nodeId?<><a className="subtle-link" href={'#/prepared/'+courseId}>{en?'Back to the course':'К программе'}</a><MaterialStudy key={material.id} material={material} program={program} nodeId={nodeId} mode={mode}/>{done&&index+1<curriculum.nodes.length&&<a className="button button-primary" href={'#/prepared/'+courseId+'/'+curriculum.nodes[index+1].id}>{en?'Next lesson':'Следующее занятие'}</a>}</>:<section className="prepared-course-overview panel"><h2>{en?'Your lessons':'Твои занятия'}</h2><ol>{curriculum.nodes.map(item=><li key={item.id}>{dynamicReady(program,item.id)?<a href={'#/prepared/'+courseId+'/'+item.id}>{item.title}</a>:<span>{item.title}</span>}{program.progress[item.id]?.activities?.completedAt&&' ✓'}</li>)}</ol><p>{en?'Your earlier courses and results remain in your history':'Прежние курсы и результаты сохранены в истории'}</p><a href="#/learn">{t('Мой путь')}</a></section>}
 </div>;
}
