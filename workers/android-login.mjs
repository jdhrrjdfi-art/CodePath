// The browser authenticates the provider. Only the initiating installation
// can redeem the short-lived code. No session cookies are sent to this page.
export const mobileProof = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{43}$/.test(value);

export function mobilePage(content, nonce, script = '', language = 'ru') {
  const csp = "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; " +
    "script-src 'nonce-" + nonce + "' https://accounts.google.com/gsi/client; " +
    "style-src 'nonce-" + nonce + "' https://accounts.google.com/gsi/style; " +
    "connect-src 'self' https://accounts.google.com; frame-src https://accounts.google.com; img-src https://accounts.google.com data:";
  return new Response(`<!doctype html><html lang="${language==='en'?'en':'ru'}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${language==='en'?'Sign in to CodePath':'Вход в CodePath'}</title>
<style nonce="${nonce}">
:root{color-scheme:light dark;font:17px/1.5 system-ui,sans-serif}
body{display:grid;min-height:100svh;margin:0;place-items:center}
main{max-width:24rem;padding:24px;text-align:center}h1{letter-spacing:-.04em;line-height:1.15}
a{display:inline-block;padding:13px 24px;border-radius:32px;background:#c1ec87;color:#17220c;text-decoration:none;font-weight:600}
#google{display:flex;justify-content:center;min-height:44px}
</style><main><strong>CodePath</strong>${content}</main>${script}</html>`,{headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':csp,
    'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin','Cross-Origin-Opener-Policy':'same-origin-allow-popups'
  }});
}

export function returnToApp(code, nonce, language='ru') {
  if (!mobileProof(code)) throw new Error('Invalid app code');
  if (language==='en') return mobilePage(`<h1>Sign-in confirmed</h1><p>Return to the app to finish signing in.</p>
    <a href="dev.codepath.ai.preview://auth/finish?code=${code}">Return to CodePath</a>`,nonce,'','en');
  return mobilePage(`<h1>Вход подтверждён</h1><p>Вернись в приложение, чтобы завершить вход.</p>
    <a href="dev.codepath.ai.preview://auth/finish?code=${code}">Вернуться в CodePath</a>`,nonce);
}

export function mobileGoogle(clientId, nonce, csrf, scriptNonce, language='ru') {
  if (!/^[a-zA-Z0-9_.-]+$/.test(clientId)) throw new Error('Missing Google client');
  const en=language==='en';
  const script = `<script nonce="${scriptNonce}">
const statusLine = document.getElementById('message');
const fail = () => {statusLine.textContent='${en?'Sign-in failed. Return to the app and try again.':'Не удалось войти. Вернись в приложение и повтори вход.'}'};
function start(){
  google.accounts.id.initialize({client_id:'${clientId}',nonce:'${nonce}',auto_select:false,callback:async result=>{
    try {
      const response=await fetch('/api/accounts/android/google',{method:'POST',
        headers:{'Content-Type':'application/json','X-CodePath-Csrf':'${csrf}'},body:JSON.stringify({credential:result.credential})});
      if(!response.ok)throw Error();
      const {code}=await response.json();
      if(!/^[a-zA-Z0-9_-]{43}$/.test(code))throw Error();
      const link=document.createElement('a');
      link.href='dev.codepath.ai.preview://auth/finish?code='+code;
      link.textContent='${en?'Return to CodePath':'Вернуться в CodePath'}';
      document.getElementById('google').replaceChildren(link);
      statusLine.textContent='${en?'Sign-in confirmed. Return to the app.':'Вход подтверждён. Вернись в приложение.'}';
    }catch{fail()}
  }});
  google.accounts.id.renderButton(document.getElementById('google'),{theme:'outline',size:'large',shape:'pill'});
}
const loader=document.createElement('script');
loader.src='https://accounts.google.com/gsi/client';
loader.onload=start;loader.onerror=fail;document.head.append(loader);
</script>`;
  if (en) return mobilePage('<h1>Sign in with Google</h1><p id="message">Choose an account for CodePath.</p><div id="google"></div>',scriptNonce,script,'en');
  return mobilePage('<h1>Войти через Google</h1><p id="message">Выбери аккаунт для приложения CodePath.</p><div id="google"></div>',scriptNonce,script);
}
