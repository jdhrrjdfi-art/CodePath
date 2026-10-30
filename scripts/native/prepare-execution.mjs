import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { executionLanguages } from '../../src/content/execution-contract.mjs';
import { runtimeDefinitions } from '../../server/execution-runtimes.mjs';
if(process.platform!=='linux')throw new Error('Prepare the isolated worker on Linux, not on the desktop');
const selected=process.argv.slice(2);
if(!selected.length||selected.some(id=>!executionLanguages.some(item=>item.id===id)))throw new Error('Pass explicit language IDs to install');
const custom={
 go:'FROM golang:1.24\nRUN mkdir -p /opt/codepath/go-cache && printf \'package main\\nimport("fmt";"bufio";"strings";"os";"encoding/json";"strconv";"sort";"math";"time";"bytes";"io")\\nfunc main(){fmt.Println(bufio.NewReader(os.Stdin),strings.TrimSpace(""),json.Valid(nil),strconv.Itoa(0),sort.IntsAreSorted(nil),math.Abs(0),time.Second,bytes.NewBuffer(nil),io.EOF)}\\n\' > /tmp/warm.go && GOCACHE=/opt/codepath/go-cache go build -o /tmp/warm /tmp/warm.go && rm /tmp/warm /tmp/warm.go\n',
 typescript:'FROM node:22-slim\nRUN npm install --global --ignore-scripts --no-audit --no-fund typescript@5.8.3 @types/node@22\n',
 lua:'FROM debian:bookworm-slim\nRUN apt-get update && apt-get install -y --no-install-recommends lua5.4 && rm -rf /var/lib/apt/lists/*\n',
 kotlin:'FROM eclipse-temurin:21-jdk\nRUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates && rm -rf /var/lib/apt/lists/*\nRUN curl --fail --location --proto =https --tlsv1.2 -o /tmp/kotlin.zip https://github.com/JetBrains/kotlin/releases/download/v2.1.20/kotlin-compiler-2.1.20.zip && echo "a118197b0de55ffab2bc8d5cd03a5e39033cfb53383d6931bc761dec0784891a  /tmp/kotlin.zip" | sha256sum -c - && unzip /tmp/kotlin.zip -d /opt && rm /tmp/kotlin.zip\nENV PATH="/opt/kotlinc/bin:${PATH}"\n',
};
const run=(args,input)=>{const result=spawnSync('docker',args,{input,stdio:input?['pipe','inherit','inherit']:'inherit',timeout:900000});if(result.status!==0)throw new Error('Runtime preparation failed');};
for(const id of selected){const {image}=runtimeDefinitions[id];if(custom[id])run(['build','--tag',image,'-'],custom[id]);else run(['pull',image]);}
const installed=[];
for(const language of executionLanguages){const result=spawnSync('docker',['image','inspect','--format','{{.Id}}',runtimeDefinitions[language.id].image],{encoding:'utf8'});if(result.status===0)installed.push({language:language.id,image:runtimeDefinitions[language.id].image,id:result.stdout.trim()});}
writeFileSync('execution-images.json',JSON.stringify({preparedAt:new Date().toISOString(),images:installed},null,2)+'\n',{mode:0o600});
console.log(JSON.stringify({installed:installed.map(item=>item.language)}));
