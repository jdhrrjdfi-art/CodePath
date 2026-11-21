import {writeFileSync} from 'node:fs';
import {DockerExecution} from '../../server/docker-execution.mjs';
const fixtures={
 python:{'src/main.py':'from helper import value\nprint(value)','src/helper.py':'value = 2'},
 javascript:{'src/main.js':'console.log(require("./helper").value);','src/helper.js':'exports.value=2;'},
 typescript:{'src/main.ts':'import {value} from "./helper"; console.log(value);','src/helper.ts':'export const value=2;'},
 c:{'src/main.c':'#include <stdio.h>\n#include "helper.h"\nint main(void){printf("%d\\n",value());}','src/helper.h':'int value(void);','src/helper.c':'int value(void){return 2;}'},
 cpp:{'src/main.cpp':'#include <iostream>\n#include "helper.hpp"\nint main(){std::cout<<value()<<"\\n";}','src/helper.hpp':'int value();','src/helper.cpp':'int value(){return 2;}'},
 csharp:{'src/Program.cs':'System.Console.WriteLine(Helper.Value);','lib/Helper.cs':'static class Helper {public static int Value=>2;}'},
 java:{'src/Main.java':'public class Main {public static void main(String[] args){System.out.println(util.Helper.value());}}','src/util/Helper.java':'package util; public class Helper {public static int value(){return 2;}}'},
 kotlin:{'src/Main.kt':'import helper.value\nfun main(){println(value())}','lib/Helper.kt':'package helper\nfun value()=2'},
 swift:{'src/main.swift':'print(value())','lib/helper.swift':'func value()->Int {return 2}'},
 dart:{'src/main.dart':'import "helper.dart"; void main(){print(value());}','src/helper.dart':'int value()=>2;'},
 go:{'src/main.go':'package main\nimport "fmt"\nfunc main(){fmt.Println(value())}','src/helper.go':'package main\nfunc value() int{return 2}'},
 rust:{'src/main.rs':'mod helper; fn main(){println!("{}",helper::value());}','src/helper.rs':'pub fn value()->i32{2}'},
 php:{'src/main.php':'<?php require __DIR__."/helper.php"; echo value()."\\n";','src/helper.php':'<?php function value(){return 2;}'},
 ruby:{'src/main.rb':'require_relative "helper"\nputs value','src/helper.rb':'def value; 2; end'},
 r:{'src/main.r':'source("src/helper.r");cat(value(),"\\n",sep="")','src/helper.r':'value <- function() 2'},
 julia:{'src/main.jl':'include("helper.jl");println(value())','src/helper.jl':'value()=2'},
 lua:{'src/main.lua':'package.path="./src/?.lua;"..package.path;print(require("helper").value)','src/helper.lua':'return {value=2}'},
 bash:{'src/main.sh':'source ./src/helper.sh\nvalue','src/helper.sh':'value(){ printf "2\\n"; }'},
 haskell:{'src/Main.hs':'import Helper\nmain = print value','src/Helper.hs':'module Helper where\nvalue :: Int\nvalue = 2'},
 elixir:{'src/main.exs':'Code.require_file("helper.ex",__DIR__)\nIO.puts(Helper.value())','src/helper.ex':'defmodule Helper do\n def value, do: 2\nend'},
};
const selected=process.argv.slice(2);if(selected.some(id=>!Object.hasOwn(fixtures,id)))throw new Error('Unknown project language');
const adapter=new DockerExecution(),results=[];await adapter.catalog();
for(const language of selected.length?selected:Object.keys(fixtures)){
 const files=fixtures[language],entry=Object.keys(files)[0];
 const result=await adapter.run({language,entry,files,stdin:''},new AbortController().signal);
 const passed=result.status==='success'&&result.stdout==='2\n';
 results.push({language,entry,files:Object.keys(files),passed,status:result.status,stdout:result.stdout,stderr:result.stderr.slice(0,1000)});
 console.log(JSON.stringify({language,passed,...(!passed?{status:result.status,stderr:result.stderr.slice(0,1000)}:{})}));
}
writeFileSync('project-verification.json',JSON.stringify({at:new Date().toISOString(),results},null,2),{mode:0o600});
if(results.some(result=>!result.passed))process.exitCode=1;
