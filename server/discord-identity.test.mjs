import {expect,it,vi,afterEach} from 'vitest';
import {randomBytes} from 'node:crypto';
import {relayedDiscordSubject} from './discord-identity.mjs';
import worker from '../scripts/cloudflare/pages-worker.js';
afterEach(()=>vi.unstubAllGlobals());
it('completes Discord exchange at the edge only after session validation and signs a challenge-bound identity',async()=>{
 const relaySecret=randomBytes(32).toString('hex'),access=randomBytes(24).toString('hex'),challenge=randomBytes(32).toString('base64url'),state=randomBytes(32).toString('base64url'),code='fixture-code';
 const config={relaySecret},env={CODEPATH_DISCORD_RELAY_SECRET:relaySecret,CODEPATH_DISCORD_CLIENT_ID:'123456789012345678',CODEPATH_DISCORD_CLIENT_SECRET:randomBytes(24).toString('hex')};
 const upstream=vi.fn(async(url,options)=>{
  expect(options.redirect).toBe('manual');
  if(url.includes('/prepare?'))return Response.json({ready:true});
  if(url.endsWith('/token'))return Response.json({access_token:access,token_type:'Bearer'});
  if(url.endsWith('/@me')){expect(options.headers.Authorization).toBe('Bearer '+access);return Response.json({id:'123456789012345678'});}
  expect(relayedDiscordSubject(config,Object.fromEntries(options.headers),state,code,challenge)).toBe('discord:123456789012345678');
  expect(()=>relayedDiscordSubject(config,Object.fromEntries(options.headers),state,'other-code',challenge)).toThrow();
  expect(()=>relayedDiscordSubject(config,Object.fromEntries(options.headers),state,code,'other-cookie')).toThrow();
  expect(options.headers.get('Authorization')).toBeNull();return new Response(null,{status:303,headers:{Location:'https://cpdth.pages.dev/#/settings?profile=open'}});
 });vi.stubGlobal('fetch',upstream);
 const result=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/discord/callback?code='+code+'&state='+state,{headers:{Cookie:'cp_discord='+challenge}}),env);
 expect(result.status).toBe(303);expect(result.headers.get('Location')).toContain('profile=open');expect(upstream).toHaveBeenCalledTimes(4);
 vi.stubGlobal('fetch',vi.fn(async()=>new Response(null,{status:403})));
 const denied=await worker.fetch(new Request('https://cpdth.pages.dev/api/accounts/discord/callback?code='+code+'&state='+state,{headers:{Cookie:'cp_discord='+challenge}}),env);
 expect(denied.headers.get('Location')).toContain('discord-error');expect(fetch).toHaveBeenCalledTimes(1);
});
