import {afterEach,expect,it,vi} from 'vitest';
import {usesNativeCodeInput} from './platform';
afterEach(()=>vi.unstubAllGlobals());
it.each([
  ['Android','Linux',5,true],['iPhone','iPhone',5,true],['iPad','iPad',5,true],
  ['Macintosh','MacIntel',5,true],['Macintosh','MacIntel',0,false],['Windows','Win32',10,false],
])('uses a native keyboard editor on %s without changing desktop editing',(userAgent,platform,maxTouchPoints,expected)=>{
  vi.stubGlobal('navigator',{userAgent,platform,maxTouchPoints});expect(usesNativeCodeInput()).toBe(expected);
});
