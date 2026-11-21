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
      const result=await transport.sendMail({from:{name:'CodePath',address:from},to,subject:'CodePath - ваш код входа',text:`CodePath\n\nВаш код входа: ${code}\n\nКод действует 10 минут и подходит только для этой попытки входа\nЕсли вы не запрашивали код, просто проигнорируйте письмо`,disableFileAccess:true,disableUrlAccess:true});
      if(!result.accepted?.length||result.rejected?.length)throw new Error('Mail was not accepted');
    },
    async verify(){await transport.verify();},
    close(){transport.close();},
  };
}
