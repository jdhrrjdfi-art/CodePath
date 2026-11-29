import {createHmac,timingSafeEqual} from 'node:crypto';

export function discordAppConfig(env=process.env){
  const clientId=env.CODEPATH_DISCORD_CLIENT_ID?.trim(),clientSecret=env.CODEPATH_DISCORD_CLIENT_SECRET?.trim();
  const relaySecret=env.CODEPATH_DISCORD_RELAY_SECRET?.trim();
  return clientId&&clientSecret?{clientId,clientSecret,...(relaySecret?{relaySecret}:{})}:null;
}
export function discordAuthorization({clientId},origin,state){
  const url=new URL('https://discord.com/oauth2/authorize');
  url.search=new URLSearchParams({client_id:clientId,redirect_uri:origin+'/api/accounts/discord/callback',response_type:'code',scope:'identify',state});
  return url.href;
}
export function relayedDiscordSubject(config,headers,state,code,token){
  const subject=headers['x-codepath-discord-subject'],time=headers['x-codepath-discord-time'],signature=headers['x-codepath-discord-signature'];
  if(!config.relaySecret||!/^discord:\d{15,22}$/.test(subject??'')||!/^\d{13}$/.test(time??'')||Math.abs(Date.now()-Number(time))>30000||!/^[a-f0-9]{64}$/.test(signature??''))throw new Error('Invalid Discord handoff');
  const expected=createHmac('sha256',config.relaySecret).update([time,state,code,token,subject].join('\n')).digest();
  if(!timingSafeEqual(expected,Buffer.from(signature,'hex')))throw new Error('Invalid Discord handoff');
  return subject;
}
export async function discordSubject(config,origin,code,fetchImpl=fetch){
  const {clientId,clientSecret}=config;
  const response=await fetchImpl('https://discord.com/api/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,grant_type:'authorization_code',code,redirect_uri:origin+'/api/accounts/discord/callback'}),redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw new Error('Discord token exchange failed');
  const token=await response.json();
  if(typeof token.access_token!=='string'||token.access_token.length>2048||token.token_type?.toLowerCase()!=='bearer')throw new Error('Invalid Discord token');
  const identity=await fetchImpl('https://discord.com/api/v10/users/@me',{headers:{Authorization:'Bearer '+token.access_token},redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!identity.ok)throw new Error('Discord identity unavailable');
  const {id}=await identity.json();
  if(!/^[0-9]{15,22}$/.test(id??''))throw new Error('Invalid Discord identity');
  return 'discord:'+id;
}
