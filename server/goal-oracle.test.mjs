import {test} from 'vitest';
import assert from 'node:assert/strict';
import {validateOracle,oracleTests} from './goal-oracle.mjs';
import {parseFormulaExpression} from '../src/content/formula-expression.mjs';
const scope={inputRequired:true,allowedArithmetic:['add']};
test('the observed five/six-input arithmetic errors cannot become oracle targets',()=>{
 const five=validateOracle({kind:'integer-expression-v1',inputCount:5,expression:'x0+x1+x2+x3+x4'},scope);
 const six=validateOracle({kind:'integer-expression-v1',inputCount:6,expression:'x0+x1+x2+x3+x4+x5'},scope);
 assert.deepEqual(oracleTests(five,[['5','3','2','4','1'],['-2','4','0','1','3']]).map(test=>test.stdout),['15\n','6\n']);
 assert.deepEqual(oracleTests(six,[['5','3','2','4','1','6'],['100','200','300','400','500','600']]).map(test=>test.stdout),['21\n','2100\n']);
});
test('parsing is data-only, bounded, rejects unknown or untaught operations and omitted inputs',()=>{
 for(const expression of ['x0 + process.exit()','__import__(x0)','x0 / x1','x0; x1','x0+x8','x0+x1+1','x0*x1','x0'])assert.throws(()=>validateOracle({kind:'integer-expression-v1',inputCount:2,expression},scope));
 assert.throws(()=>validateOracle({kind:'integer-expression-v1',inputCount:9,expression:'x0'},scope));
 assert.throws(()=>validateOracle({kind:'integer-expression-v1',inputCount:2,expression:'x0+x1',stdout:'fake'},scope));
});
test('legacy parser keeps its three-parameter default while explicit new staging permits eight',()=>{
 const parameters=Array.from({length:8},(_,i)=>'x'+i),expression=parameters.join('+');
 assert.throws(()=>parseFormulaExpression(expression,parameters));
 assert.equal(parseFormulaExpression(expression,parameters,{maxParameters:8}).op,'add');
 assert.throws(()=>parseFormulaExpression('x0',['x0'],{maxParameters:100}));
});
test('test targets are fixed from semantic data, with strict values, bounds and no mutable aliases',()=>{
 const plan=validateOracle({kind:'integer-expression-v1',inputCount:2,expression:'x0+x1'},scope),datasets=[['1','2'],['4','5']],tests=oracleTests(plan,datasets);
 datasets[0][0]='99';assert.equal(tests[0].stdout,'3\n');assert.equal(tests[0].stdin,'1\n2\n');
 for(const bad of [[['1','2'],['1','2']],[['1','2'],['2','1']],[['1e3','2'],['4','5']],[['1001','2'],['4','5']],[['01','2'],['4','5']],[['+1','2'],['4','5']]])assert.throws(()=>oracleTests(plan,bad));
 const big=validateOracle({kind:'integer-expression-v1',inputCount:4,expression:'x0*x1*x2*x3'},{inputRequired:true,allowedArithmetic:['multiply']});
 assert.throws(()=>oracleTests(big,[['1000','1000','1000','1000'],['1','2','3','4']]));
});
