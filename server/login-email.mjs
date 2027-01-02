// One contiguous code per alternative. The HTML's first visible lines also
// serve as its inbox preview, without a second copy of the heading or code.
export function loginEmail({ code, language, siteOrigin = '', inlineLogo = false }) {
  if (!/^[0-9]{6}$/u.test(code)) throw new Error('Invalid email code');
  const lang = language === 'en' ? 'en' : 'ru';
  const { subject, heading, expiry, notice } = lang === 'en'
    ? {
        subject: 'CodePath verification code',
        heading: 'Verification code',
        expiry: 'This code expires in 10 minutes.',
        notice: 'If you didn’t request this code, you can ignore this email.',
      }
    : {
        subject: 'Код подтверждения CodePath',
        heading: 'Код подтверждения',
        expiry: 'Код действует 10 минут.',
        notice: 'Если ты не запрашивал код, проигнорируй письмо.',
      };

  let logo = '';
  if (inlineLogo) {
    logo = '<img src="cid:mark@codepath" width="72" height="72" alt="CodePath" style="display:block;margin:0 auto 20px;border:0;border-radius:22%">';
  } else if (siteOrigin) {
    try {
      const url = new URL(siteOrigin);
      if (url.origin === siteOrigin && url.protocol === 'https:') {
        logo = `<img src="${url.origin}/brand/codepath-mail.png" width="88" height="88" alt="" style="display:block;margin:0 auto 24px;border:0;border-radius:22%">`;
      }
    } catch { /* The message is usable without an external image. */ }
  }

  const text = `${code} — ${subject}\n\n${expiry} ${notice}`;
  // Use RGB for all-numeric hex colors so even raw HTML has only one six-digit number.
  const html = `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="x-apple-disable-message-reformatting"></head>
<body style="margin:0;background:#f1f0f8;color:rgb(37,36,56);font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f1f0f8;padding:32px 12px"><tr><td align="center">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#fff;border:1px solid #e2e0ed;border-radius:20px"><tr><td style="padding:30px 20px;text-align:center">
    ${logo}
    <div dir="ltr" style="padding:18px 8px;background:#f4f3fa;border:1px solid #e6e4f0;border-radius:14px;font-size:32px;line-height:1.2;font-weight:700;letter-spacing:8px;text-indent:8px;user-select:all;font-variant-numeric:tabular-nums;color:#28243d">${code}</div>
    <p style="margin:22px 0 8px;font-size:20px;font-weight:700">${heading}</p>
    <p style="margin:0;color:rgb(102,101,121);font-size:14px">CodePath</p>
    <p style="margin:22px 0 5px;color:rgb(85,84,105);font-size:14px">${expiry}</p>
    <p style="margin:0;color:rgb(102,101,121);font-size:13px">${notice}</p>
  </td></tr></table>
</td></tr></table>
</body></html>`;
  return { subject, text, html };
}
