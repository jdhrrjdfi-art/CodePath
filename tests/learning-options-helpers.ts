import type {Page} from '@playwright/test';
export async function openLearningOptions(page:Page){
 const options=page.locator('.dynamic-form > .learning-extra-options');
 if(await options.count()&&!await options.evaluate(element=>(element as HTMLDetailsElement).open))await options.locator(':scope > summary').click();
}
