import { writeFileSync } from 'node:fs';
import { DockerExecution } from '../../server/docker-execution.mjs';
import { executionLanguages } from '../../src/content/execution-contract.mjs';
import { executionExamples } from '../../src/content/execution-examples.mjs';
const selected=process.argv.slice(2);if(!selected.length||selected.some(id=>!executionLanguages.some(x=>x.id===id)))throw new Error('Pass explicit runtime IDs');
const stdinExamples={
 python:'print(input())',javascript:'let s=""; process.stdin.on("data", d=>s+=d); process.stdin.on("end",()=>console.log(s.trim()));',typescript:'let s=""; process.stdin.on("data", d=>s+=d); process.stdin.on("end",()=>console.log(s.trim()));',
 c:'#include <stdio.h>\nint main(void){char s[128];fgets(s,sizeof s,stdin);printf("%s",s);}',cpp:'#include <iostream>\n#include <string>\nint main(){std::string s;std::getline(std::cin,s);std::cout<<s<<"\\n";}',
 csharp:'System.Console.WriteLine(System.Console.ReadLine());',java:'public class Main { public static void main(String[] args) throws Exception { System.out.println(new java.io.BufferedReader(new java.io.InputStreamReader(System.in)).readLine()); }}',
 kotlin:'fun main(){println(readln())}',swift:'print(readLine() ?? "")',dart:'import "dart:io"; void main(){print(stdin.readLineSync());}',
 go:'package main\nimport "fmt"\nfunc main(){var s string;fmt.Scanln(&s);fmt.Println(s)}',rust:'fn main(){let mut s=String::new();std::io::stdin().read_line(&mut s).unwrap();print!("{}",s);}',
 php:'<?php echo fgets(STDIN);',ruby:'puts STDIN.gets',r:'cat(readLines(file("stdin"),n=1),"\\n",sep="")',julia:'println(readline())',lua:'print(io.read())',bash:'IFS= read -r s; printf "%s\\n" "$s"',haskell:'main = getLine >>= putStrLn',elixir:'IO.gets("") |> String.trim() |> IO.puts()',
};
const loops={python:'while True: pass',javascript:'while(true){}',typescript:'while(true){}',c:'int main(void){for(;;){}}',cpp:'int main(){for(;;){}}',csharp:'while(true){}',java:'public class Main {public static void main(String[] args){for(;;){}}}',kotlin:'fun main(){while(true){}}',swift:'while true {}',dart:'void main(){while(true){}}',go:'package main\nfunc main(){for{}}',rust:'fn main(){loop{}}',php:'<?php while(true){}',ruby:'loop {}',r:'repeat {}',julia:'while true\nend',lua:'while true do end',bash:'while :; do :; done',haskell:'import Control.Concurrent (threadDelay)\nmain = let wait = threadDelay 100000 >> wait in wait',elixir:'Process.sleep(:infinity)'};
const flood={python:'print("x"*100000)',javascript:'console.log("x".repeat(100000))',typescript:'console.log("x".repeat(100000))',c:'#include <stdio.h>\nint main(void){for(int i=0;i<100000;i++)putchar(120);}',cpp:'#include <iostream>\n#include <string>\nint main(){std::cout<<std::string(100000,120);}',csharp:'System.Console.Write(new string(\'x\',100000));',java:'public class Main {public static void main(String[] args){System.out.print("x".repeat(100000));}}',kotlin:'fun main(){print("x".repeat(100000))}',swift:'print(String(repeating:"x",count:100000))',dart:'void main(){print("x"*100000);}',go:'package main\nimport("fmt";"strings")\nfunc main(){fmt.Print(strings.Repeat("x",100000))}',rust:'fn main(){print!("{}","x".repeat(100000));}',php:'<?php echo str_repeat("x",100000);',ruby:'print "x"*100000',r:'cat(rep("x",100000),sep="")',julia:'print(repeat("x",100000))',lua:'io.write(string.rep("x",100000))',bash:'printf "%100000s" x',haskell:'main = putStr (replicate 100000 \'x\')',elixir:'IO.write(String.duplicate("x",100000))'};
const adapter=new DockerExecution();const catalog=await adapter.catalog(),results=[];
const run=(language,source,stdin='',signal=new AbortController().signal)=>adapter.run({language:language.id,entry:language.entry,files:{[language.entry]:source},stdin},signal);
for(const id of selected){
 const language=executionLanguages.find(x=>x.id===id);
 if(!catalog.find(x=>x.id===id)?.available){results.push({language:id,installed:false,passed:false});continue;}
 const row={language:id,installed:true,cases:{}};
 for(const [name,source,stdin,expected]of [['correct',executionExamples[id],'','2\n'],['wrong',executionExamples[id].replaceAll('2','3'),'','3\n'],['stdin',stdinExamples[id],'hello\n','hello\n'],['syntax',id==='php'?'<?php function {':'@@@ broken syntax @@@','',null],['outputLimit',flood[id],'',undefined]]){
  const result=await run(language,source,stdin);
  const passed=name==='syntax'?result.status==='error':name==='outputLimit'?result.status==='output-limit':result.status==='success'&&result.stdout===expected;
  row.cases[name]={passed,status:result.status,stdout:result.stdout.slice(0,80),stderr:result.stderr.slice(0,600)};
 }
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),1000);
 const canceled=await run(language,loops[id],'',controller.signal);clearTimeout(timer);row.cases.cancel={passed:canceled.status==='canceled',status:canceled.status};
 const limit=new DockerExecution({timeoutMs:4000});limit.images=adapter.images;
 const limited=await limit.run({language:id,entry:language.entry,files:{[language.entry]:loops[id]},stdin:''},new AbortController().signal);row.cases.timeout={passed:limited.status==='timeout',status:limited.status};
 row.passed=Object.values(row.cases).every(x=>x.passed);results.push(row);
 writeFileSync('execution-verification.json',JSON.stringify({at:new Date().toISOString(),results},null,2)+'\n',{mode:0o600});
 console.log(JSON.stringify({language:id,passed:row.passed,failed:Object.entries(row.cases).filter(([,x])=>!x.passed).map(([name,x])=>({name,...x}))}));
}
if(results.some(x=>!x.passed))process.exitCode=1;
