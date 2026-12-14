import nodemailer from 'nodemailer';

export function mailSender(environment=process.env){
  const host=environment.SMTP_HOST, user=environment.SMTP_USER, from=environment.SMTP_FROM||user;
  const password=host==='smtp.gmail.com'?(environment.SMTP_PASSWORD??'').replace(/\s/g,''):environment.SMTP_PASSWORD;
  if(!host||!user||!password||!from)return null;
  const port=Number(environment.SMTP_PORT||465);
  if(![465,587].includes(port)||/[\r\n]/.test(from))throw new Error('Invalid mail sender configuration');
  const transport=nodemailer.createTransport({host,port,secure:port===465,requireTLS:true,auth:{user,pass:password},tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,logger:false,debug:false,disableFileAccess:true,disableUrlAccess:true});
  return {
    async sendCode({to,code}){
      const result=await transport.sendMail({from:{name:'CodePath',address:from},to,subject:'Код подтверждения CodePath',text:`${code} — Код подтверждения CodePath\n\nКод действует 10 минут. Если вы не запрашивали его, просто проигнорируйте письмо.`,html:`<!doctype html><html lang="ru"><body style="margin:0;padding:32px;background:#f2f4f1;color:#202c27;font-family:Arial,sans-serif"><main style="max-width:420px;margin:auto;padding:28px;background:#fff;border:1px solid #dce6de;border-radius:20px"><strong style="font-size:20px">CodePath</strong><p>Код для входа</p><p style="font-size:34px;user-select:all;letter-spacing:8px;font-weight:700" aria-label="Код входа">${code}</p><p style="color:#52645b">Код действует 10 минут. Если вы не запрашивали его, просто проигнорируйте письмо.</p></main></body></html>`,disableFileAccess:true,disableUrlAccess:true});
      if(!result.accepted?.length||result.rejected?.length)throw new Error('Mail was not accepted');
    },
    async verify(){await transport.verify();},
    close(){transport.close();},
  };
}
