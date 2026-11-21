import {boundedJson} from './local-provider.mjs';
import {executionLanguages} from '../src/content/execution-contract.mjs';
import {sharedServerOrigin} from '../scripts/native/server-origin.mjs';
export class PublicRuntimeCatalog{
 constructor(origin){this.origin=sharedServerOrigin(origin);if(!this.origin)throw new Error('Configure a public server origin');}
 async catalog(){const value=await boundedJson(await fetch(this.origin+'/api/tutor/executions',{redirect:'error',signal:AbortSignal.timeout(5000)}),32768);
   if(!Array.isArray(value.languages)||value.languages.length!==20||new Set(value.languages.map(item=>item.id)).size!==20||value.languages.some(item=>!executionLanguages.some(known=>known.id===item.id)||typeof item.available!=='boolean'))throw new Error('Invalid public runtime catalog');
   return value.languages;
 }
}
