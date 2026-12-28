export function betaPage() {
  const nonce = crypto.randomUUID().replaceAll('-','');
  const html = `<!doctype html><html lang="ru"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="dark"><title>CodePath · Бета</title>
<style nonce="${nonce}">
body{margin:0;background:radial-gradient(ellipse at 50% 0,#232143,transparent 65%),#101116;color:#fafaff;font:17px/1.5 system-ui;min-height:100svh;display:grid;place-items:center}
main{width:min(90%,380px);text-align:center}small{color:#b5adff;font-weight:700}h1{font-size:28px}p{color:#c6c5d4}a{color:#b5adff}
</style></head><body><main><small>CodePath</small><h1>Бета-канал</h1><p role="status" id="info">Подключаем этот браузер…</p>
<a href="/">Открыть CodePath</a></main>
<script nonce="${nonce}">
const key=location.hash.slice(1),msg=text=>document.getElementById('info').textContent=text;
history.replaceState(null,'',location.pathname);
async function connect(){
  if(!/^[0-9a-f]{64}$/.test(key)){msg('Нужна полная ссылка из приглашения.');return}
  if(document.visibilityState==='hidden')await new Promise(resolve=>document.addEventListener('visibilitychange',resolve,{once:true}));
  const r=await fetch('/api/accounts/beta/join',{method:'POST',body:key,headers:{'X-CodePath-Channel':'1'},cache:'no-store'});
  if(r.status===410||r.status===403){msg('Ссылка недействительна, уже использована или срок её действия истёк.');return}
  if(!r.ok)throw Error();
  const check=await fetch('/api/accounts/beta/status',{cache:'no-store'});
  if(check.status===204)location.replace('/');
  else msg('Браузер не сохранил доступ. Проверь разрешение на cookie.');
}
connect().catch(()=>msg('Сайт временно недоступен. Проверь подключение и открой CodePath снова.'));
</script></body></html>`;
  return new Response(html,{headers:{
    'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'private, no-store',
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY',
    'X-Robots-Tag':'noindex, nofollow',
    'Content-Security-Policy':`default-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'`
  }});
}
