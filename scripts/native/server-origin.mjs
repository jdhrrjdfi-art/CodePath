export function sharedServerOrigin(value=''){
 if(value==='')return '';
 if(typeof value!=='string'||value!==value.trim())throw new Error('Use an explicit HTTPS server origin');
 const url=new URL(value);
 if(url.protocol!=='https:'||url.port==='0'||url.username||url.password||url.search||url.hash||url.pathname!=='/'||!url.hostname||url.hostname==='appassets.androidplatform.net')throw new Error('Use an HTTPS origin without credentials, path or query');
 return url.origin;
}
