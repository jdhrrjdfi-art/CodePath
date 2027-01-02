const highlights=new WeakMap<HTMLElement,()=>void>();

export function revealNavigationTarget(target:HTMLElement|null|undefined,options:{pageTop?:boolean;block?:ScrollLogicalPosition;scroll?:boolean}={}){
  if(!target)return ()=>{};
  highlights.get(target)?.();
  target.classList.remove('navigation-target-highlight');
  void target.offsetWidth;
  target.classList.add('navigation-target-highlight');
  if(options.pageTop)(target.closest<HTMLElement>('html[data-platform=android-preview] main') ?? window).scrollTo({top:0,left:0,behavior:'instant'});
  else if(options.scroll!==false)target.scrollIntoView({block:options.block??'start',inline:'nearest',behavior:'instant'});
  const finish=()=>{clearTimeout(timer);target.classList.remove('navigation-target-highlight');highlights.delete(target);};
  const timer=setTimeout(finish,1250);
  highlights.set(target,finish);
  return finish;
}
