const {test} = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {readFileSync} = require('node:fs');
const {mountComponent} = require('./helpers/component-harness.cjs');
const helpers = import('data:text/javascript;base64,'+Buffer.from(readFileSync(path.join(__dirname,'../lib/mobile-maintenance.js'),'utf8')).toString('base64'));
const rule = {name:'General maintenance',enabled:true,priority:0,titleEn:'Maintenance',messageEn:'Please check again later.',titleFr:'Maintenance',messageFr:'Merci de patienter.'};
async function fixture(t,{policy={enabled:false,rules:[rule],excludedAccountIds:[]},role='ADMIN',lookup,write}={}){
 const state={policy:structuredClone(policy),writes:[],lookups:[],accountReads:[]};
 const refreshSession=async()=>{};
 const api={mobileMaintenance:{get:async()=>{if(state.failRead)throw Error('Policy read failed');return structuredClone(state.policy);},update:async payload=>{state.writes.push(structuredClone(payload));if(write)return write(payload,state);state.policy=structuredClone(payload);return structuredClone(payload);},
 lookupAccount:async query=>{state.lookups.push(query);return lookup?lookup(query):{accountId:7,name:'Example Person',email:'person+qa@example.test'};},accounts:async ids=>{state.accountReads.push(ids);return ids.map(accountId=>({accountId,name:'Example Person',email:'person+qa@example.test'}));}}};
 const view=await mountComponent(path.join(__dirname,'../app/(dashboard)/dashboard/mobile-maintenance/page.js'),{modules:{
  '@/lib/api':{api},'@/lib/mobile-maintenance':await helpers,'@/contexts/AuthContext':{useAuth:()=>({session:{tokens:{accessToken:{payload:{'cognito:groups':[role]}}}},refreshSession,enableRegulatorMode:false})},
  '@/components/CountrySelect':{CountryListField:'countries'},'@/components/RegulatorPresentation':{PresentationSelect:'select',NonRegulatorContent:'normal'},'@/lib/regulator-presentation':{isRegulatorRestrictedService:()=>false},'./maintenance.module.css':{__esModule:true,default:new Proxy({},{get:(_,key)=>String(key)})}
 }});t.after(()=>view.unmount());await view.flush();
 const field=label=>view.nodes().find(n=>n.props.label===label)?.props.children.props;
 const change=async(label,value)=>{field(label).onChange({target:{value}});await view.flush();};
 const add=async value=>{await change('Account email',value);await view.nodes().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});await view.flush();};
 return{view,state,field,change,add};
}

test('email exceptions resolve the exact account, remain unsaved until Save, and persist beside a disabled global policy',async t=>{
 const f=await fixture(t);assert.match(f.view.text(),/Maintenance off/);assert.equal(f.view.nodes().find(n=>n.type==='details').props.open,undefined);
 await f.add(' person+qa@example.test ');assert.deepEqual(f.state.lookups,[{email:'person+qa@example.test'}]);assert.equal(f.state.writes.length,0);assert.match(f.view.text(),/Unsaved changes/);
 await f.view.click('Save changes');assert.deepEqual(f.state.writes[0].excludedAccountIds,[7]);assert.equal(f.state.writes[0].enabled,false);assert.equal(f.state.writes[0].rules.length,1);assert.match(f.view.text(),/All changes saved/);
 await f.view.click('Refresh');assert.match(f.view.text(),/Example Person/);assert.deepEqual(f.state.policy.excludedAccountIds,[7]);
});

test('turning off a saved global policy retains its rules and every account exception',async t=>{
 const f=await fixture(t,{policy:{enabled:true,rules:[rule],excludedAccountIds:[7]}});await f.view.click('Turn off for everyone');assert.equal(f.state.writes.length,1);assert.deepEqual(f.state.writes[0],{enabled:false,rules:[rule],excludedAccountIds:[7]});assert.match(f.view.text(),/Maintenance off/);
});

test('removing an exception restores inheritance without deleting a maintenance rule',async t=>{
 const f=await fixture(t,{policy:{enabled:true,rules:[rule],excludedAccountIds:[7]}});f.view.nodes().find(n=>n.props['aria-label']==='Remove exception for account 7').props.onClick();await f.view.flush();await f.view.click('Save changes');assert.deepEqual(f.state.policy.excludedAccountIds,[]);assert.equal(f.state.policy.enabled,true);assert.equal(f.state.policy.rules.length,1);
});

test('invalid lookups cannot add an exception and duplicate accounts are not represented as a new save',async t=>{
 const missing=await fixture(t,{lookup:()=>{throw Object.assign(new Error('Account not found'),{status:404});}});await missing.add('person+qa@example.test');assert.match(missing.view.text(),/Account not found/);assert.equal(missing.state.writes.length,0);assert.match(missing.view.text(),/No account exceptions/);
 const duplicate=await fixture(t,{policy:{enabled:false,rules:[rule],excludedAccountIds:[7]}});await duplicate.add('person+qa@example.test');assert.match(duplicate.view.text(),/already has an exception/);assert.equal(duplicate.view.button('Save changes').disabled,true);
});

test('lost save responses are reconciled through a read rather than shown as definite failure',async t=>{
 const f=await fixture(t,{write:(payload,state)=>{state.policy=structuredClone(payload);throw new TypeError('Network response lost');}});await f.add('person+qa@example.test');await f.view.click('Save changes');assert.equal(f.state.writes.length,1);assert.match(f.view.text(),/saved settings were confirmed/);assert.match(f.view.text(),/All changes saved/);
});

test('an older backend keeps existing settings usable while account exception controls remain unavailable',async t=>{
 const f=await fixture(t,{policy:{enabled:true,rules:[rule]}});assert.match(f.view.text(),/need the updated backend/);assert.equal(f.view.nodes().filter(n=>n.type==='form').length,0);await f.view.click('Turn off for everyone');assert.deepEqual(f.state.writes[0],{enabled:false,rules:[rule]});
});

test('assistants can inspect saved exceptions but cannot toggle, add or save',async t=>{
 const f=await fixture(t,{role:'ASSISTANT',policy:{enabled:false,rules:[rule],excludedAccountIds:[7]}});assert.equal(f.view.nodes().find(n=>n.props.role==='switch').props.disabled,true);assert.equal(f.view.nodes().filter(n=>n.type==='form').length,0);assert.doesNotMatch(f.view.text(),/Save changes/);assert.equal(f.state.writes.length,0);
});

test('a changed server policy is not overwritten by an older draft',async t=>{
 const f=await fixture(t);await f.add('person+qa@example.test');f.state.policy.enabled=true;await f.view.click('Save changes');assert.equal(f.state.writes.length,0);assert.match(f.view.text(),/saved policy changed/);assert.match(f.view.text(),/Unsaved changes/);
});


test('a failed refresh never presents an unverified disabled state as saved',async t=>{
 const f=await fixture(t);f.state.failRead=true;await f.view.click('Refresh');assert.match(f.view.text(),/Status unavailable/);assert.match(f.view.text(),/Saved state unavailable/);assert.doesNotMatch(f.view.text(),/All changes saved/);assert.equal(f.view.button('Save changes').disabled,true);
});


test('an unsaved off switch does not claim that the saved on policy is already disabled',async t=>{
 const f=await fixture(t,{policy:{enabled:true,rules:[rule],excludedAccountIds:[]}});f.view.nodes().find(n=>n.props.role==='switch').props.onChange({target:{checked:false}});await f.view.flush();assert.match(f.view.text(),/Global policy on/);assert.match(f.view.text(),/After saving, maintenance will be off/);assert.equal(f.state.writes.length,0);
});
