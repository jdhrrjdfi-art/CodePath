const tokens=/(#[^\n]*|\/\/[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:def|return|if|else|elif|for|while|in|range|print|function|const|let|var|class|public|static|void|fn|pub|true|false|True|False|null|None)\b|\b\d+(?:\.\d+)?\b)/g;

export function HighlightedCode({code}:{code:string}) {
  const parts: {text:string;kind?:string}[]=[];
  let start=0;
  for(const match of code.matchAll(tokens)){
    if(match.index>start)parts.push({text:code.slice(start,match.index)});
    const text=match[0];
    parts.push({text,kind:text.startsWith('#')||text.startsWith('//')?'comment':text.startsWith('"')||text.startsWith("'")?'string':/^\d/u.test(text)?'number':'keyword'});
    start=match.index+text.length;
  }
  if(start<code.length)parts.push({text:code.slice(start)});
  return <pre className="highlighted-code"><code>{parts.map((part,index)=><span key={index} className={part.kind?'code-token-'+part.kind:undefined}>{part.text}</span>)}</code></pre>;
}
