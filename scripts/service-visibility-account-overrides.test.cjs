const {test}=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const path=require('node:path');
const {mountComponent}=require('./helpers/component-harness.cjs');const root=path.join(__dirname,'..');
const source=file=>readFileSync(path.join(root,file),'utf8');const uri=text=>`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
const helpers=()=>import(uri(source('lib/service-visibility-policies.js')));
const record=(values={})=>({service:'CRYPTO',accountId:1,name:'Customer One',email:'one@example.test',visibility:'INHERIT',mode:'INHERIT',unmatchedPresentation:'HIDE',version:0,updatedAt:null,...values});
async function panel(t,{service='CRYPTO',canWrite=true,locale='en',list,get,save,remove}={}) {
 const h=await helpers(),state={reads:[],lists:[],writes:[],removals:[],editing:[]};let saved=record({service});
 const props={service,owner:'admin-1',canWrite,locale,onEditingChange:value=>state.editing.push(value)};
 const api={serviceVisibilityPolicies:{
  listOverrides:async(key,query)=>{state.lists.push({key,query});return list?list(key,query):{content:h.accountOverrideConfigured(saved)?[saved]:[],totalElements:h.accountOverrideConfigured(saved)?1:0};},
  getOverride:async(key,id)=>{state.reads.push({key,id});return get?get(key,id):{...saved,accountId:id};},
  getOverrideByEmail:async(key,email)=>{state.reads.push({key,email});return get?get(key,email):saved;},
  saveOverride:async(key,id,payload)=>{state.writes.push({key,id,payload});if(save)return save(key,id,payload);saved={...saved,...payload,version:payload.version+1};return saved;},
  removeOverride:async(key,id,version)=>{state.removals.push({key,id,version});if(remove)return remove(key,id,version);saved={...saved,visibility:'INHERIT',mode:'INHERIT',unmatchedPresentation:'HIDE',version:version+1};return saved;}
 }};
 const view=await mountComponent(path.join(root,'components/ServiceVisibilityAccountOverrides.js'),{props,modules:{'@/lib/api':{api},'@/lib/service-visibility-policies':h,'./service-visibility-policies.module.css':{default:{}}}});
 t.after(()=>view.unmount());await view.flush();
 const input=async(value,label=locale==='fr'?'Identifiant du compte ou e-mail':'Account ID or email')=>{view.nodes().find(n=>n.type==='input'&&n.props['aria-label']===label).props.onChange({target:{value}});await view.flush();};
 const change=async(label,value)=>{view.nodes().find(n=>n.type==='select'&&n.props['aria-label']===label).props.onChange({target:{value}});await view.flush();};
 const find=async(value='1')=>{await input(value);await view.click(locale==='fr'?'Trouver le compte':'Find account');};
 return {view,state,props,input,change,find};
}
test('account override parsing rejects another account or service and unsupported modes',async()=>{
 const h=await helpers();assert.equal(h.readServiceAccountOverride(record(),'CRYPTO',1).accountId,1);
 for(const [row,key,id] of [[null,'CRYPTO',1],[record(),'SAVINGS',1],[record(),'CRYPTO',2],[record({mode:'UNKNOWN'}),'CRYPTO',1],[record({service:'CARDS',mode:'EXIT_ONLY'}),'CARDS',1],[record({unmatchedPresentation:'SHOW'}),'CRYPTO',1],[record({version:-1}),'CRYPTO',1]]) assert.throws(()=>h.readServiceAccountOverride(row,key,id));
});
test('admin reviews a resolved identity then saves visibility and operation mode only for that account and service',async t=>{
 const f=await panel(t);await f.find(' One@Example.test ');assert.deepEqual(f.state.reads,[{key:'CRYPTO',email:'One@Example.test'}]);assert.match(f.view.text(),/Customer One.*#1.*one@example.test/);
 await f.change('Account visibility','INCLUDE');await f.change('Account operations','NORMAL');await f.view.click('Save account override');
 assert.deepEqual(f.state.writes,[{key:'CRYPTO',id:1,payload:{visibility:'INCLUDE',mode:'NORMAL',unmatchedPresentation:'HIDE',version:0}}]);assert.match(f.view.text(),/Account override saved/);assert.equal(f.state.editing.at(-1),false);
 await f.view.click('Remove override');assert.deepEqual(f.state.removals,[{key:'CRYPTO',id:1,version:1}]);assert.match(f.view.text(),/Override removed/);assert.match(f.view.text(),/No account overrides/);
});
test('assistants can inspect existing overrides but cannot save or remove them',async t=>{
 const f=await panel(t,{canWrite:false,get:()=>record({visibility:'EXCLUDE',version:3})});await f.find();
 assert(f.view.nodes().filter(n=>n.type==='select').every(n=>n.props.disabled));assert(!f.view.nodes().some(n=>n.type==='button'&&['Save account override','Remove override'].includes(n.props.children)));assert.match(f.view.text(),/Read only/);
});
test('invalid IDs, missing accounts and lookup failures never expose editable defaults',async t=>{
 const f=await panel(t,{get:()=>{throw Object.assign(new Error('Account not found'),{status:404});}});
 await f.find('abc');assert.equal(f.state.reads.length,0);await f.find('0');assert.equal(f.state.reads.length,0);await f.find('9007199254740993');assert.equal(f.state.reads.length,0);
 await f.find('99');assert.match(f.view.text(),/Account not found/);assert.equal(f.view.nodes().filter(n=>n.type==='select').length,0);
});
test('conflicts, failed confirmations and uncertain writes preserve drafts and require an account reload',async t=>{
 for(const save of [()=>{throw Object.assign(new Error('Conflict'),{status:409});},()=>{throw new Error('Connection lost');},()=>record({accountId:2,version:1,visibility:'INCLUDE'})]) {
  const f=await panel(t,{save});await f.find();await f.change('Account visibility','INCLUDE');await f.view.click('Save account override');
  assert.match(f.view.text(),/Your draft is retained/);assert.equal(f.view.button('Save account override').disabled,true);await f.view.click('Save account override');assert.equal(f.state.writes.length,1);
  assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Account visibility').props.value,'INCLUDE');await f.view.click('Reload account');assert.equal(f.state.reads.length,2);assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Account visibility').props.value,'INHERIT');
 }
});
test('an uncertain removal is not retried and a read confirms the current saved version',async t=>{
 let current=record({visibility:'INCLUDE',version:5});const f=await panel(t,{get:()=>current,remove:()=>{current=record({version:6});throw new Error('Response lost');}});await f.find();await f.view.click('Remove override');assert.equal(f.state.removals.length,1);assert.equal(f.view.button('Remove override').disabled,true);
 await f.view.click('Reload account');assert.match(f.view.text(),/Following global policy/);assert.equal(f.state.removals.length,1);
});
test('duplicate submissions, account switches and pagination are blocked during a pending mutation',async t=>{
 let finish;const f=await panel(t,{save:()=>new Promise(resolve=>{finish=resolve;})});await f.find();await f.change('Account visibility','EXCLUDE');
 const save=f.view.nodes().find(n=>n.type==='button'&&n.props.children==='Save account override').props.onClick;save();save();await f.view.flush();assert.equal(f.state.writes.length,1);assert.equal(f.state.editing.at(-1),true);
 finish(record({visibility:'EXCLUDE',version:1}));await f.view.flush();assert.match(f.view.text(),/Account override saved/);
});
test('service and identity changes ignore late lookup responses from the previous context',async t=>{
 let finish;const f=await panel(t,{get:()=>new Promise(resolve=>{finish=resolve;})});await f.find();f.props.service='SAVINGS';f.props.owner='admin-2';await f.view.flush();finish(record({visibility:'INCLUDE',version:1}));await f.view.flush();
 assert.equal(f.view.nodes().filter(n=>n.type==='select').length,0);assert.doesNotMatch(f.view.text(),/Customer One/);assert.equal(f.state.writes.length,0);
});
test('pagination, selecting a listed account and canceling a draft retain the correct identity',async t=>{
 const f=await panel(t,{list:(key,{page})=>({content:[record({accountId:page?2:1,visibility:'INCLUDE',version:3})],totalElements:21})});
 await f.view.click('Next overrides');assert.equal(f.state.lists.at(-1).query.page,1);await f.view.click('Edit account 2');assert.equal(f.state.reads[0].id,2);await f.change('Account operations','EXIT_ONLY');assert.equal(f.view.button('Previous overrides').disabled,true);
 await f.view.click('Cancel account changes');assert.equal(f.view.button('Previous overrides').disabled,false);assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Account operations').props.value,'INHERIT');
});
test('French labels are available and cards do not offer withdrawals-only operations',async t=>{
 const f=await panel(t,{service:'CARDS',locale:'fr'});await f.find();assert.match(f.view.text(),/Dérogations par compte/);assert.match(f.view.text(),/Suivre le mode global/);assert.doesNotMatch(f.view.text(),/Retraits et remboursements uniquement/);
});
test('authorization failures disable further writes while retaining the attempted draft',async t=>{
 const f=await panel(t,{save:()=>{throw Object.assign(new Error('Forbidden'),{status:403});}});await f.find();await f.change('Account visibility','INCLUDE');await f.view.click('Save account override');assert.match(f.view.text(),/Forbidden/);assert(!f.view.nodes().some(n=>n.type==='button'&&n.props.children==='Save account override'));assert.equal(f.state.writes.length,1);
});
