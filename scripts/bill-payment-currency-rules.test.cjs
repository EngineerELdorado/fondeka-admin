const {test}=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const path=require('node:path');
const {mountComponent,compileComponent}=require('./helpers/component-harness.cjs');const root=path.join(__dirname,'..');
const uri=text=>`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
const load=file=>import(uri(readFileSync(path.join(root,file),'utf8')));
const row=(values={})=>({id:1,version:0,billProductCode:'CANAL_PLUS_RWANDA',billProductId:1,productName:'Canal+ Rwanda',currency:'RWF',audience:'RESELLERS',enabled:true,notes:'Default rule',updatedAt:'2026-12-17T10:00:00Z',updatedBy:'operator',...values});
const options={products:[{value:'CANAL_PLUS_RWANDA',label:'Canal+ Rwanda'},{value:'CANAL_PLUS_DRC',label:'Canal+ Congo'}],currencies:[{value:'RWF',label:'Rwandan franc'},{value:'USD',label:'US dollar'}]};
test('rules use an explicit customer audience, canonical currency and optimistic version',async()=>{
 const h=await load('lib/bill-payment-currency-rules.js');assert.equal(h.currencyRuleDraft().audience,'RESELLERS');
 assert.deepEqual(h.currencyRulePayload({}, {...h.currencyRuleDraft(),billProductCode:'CANAL_PLUS_RWANDA',currency:' frw '}),{billProductCode:'CANAL_PLUS_RWANDA',currency:'RWF',audience:'RESELLERS',enabled:true,notes:''});
 const payload=h.currencyRulePayload(row(),{...h.currencyRuleDraft(row()),enabled:false});assert.equal(payload.version,0);
 assert(h.currencyRuleConfirmed(row(),row({enabled:false,version:1}),payload));assert(!h.currencyRuleConfirmed(row(),row({enabled:false,version:0}),payload));
 assert.throws(()=>h.currencyRulePayload(row(),{...h.currencyRuleDraft(row()),audience:'EVERYONE'}),/Create another/);
 for(const bad of [null,row({enabled:'true'}),row({audience:'UNKNOWN'}),row({currency:'FRW'}),row({version:-1})])assert.throws(()=>h.currencyRule(bad));
});
async function panel(t,{canWrite=true,list,get,save}={}) {
 const h=await load('lib/bill-payment-currency-rules.js'),commonFactory=await compileComponent(path.join(root,'components/resellers/Common.js'));
 const state={writes:[],reads:[],lists:0};let records=[row()];const refreshSession=async()=>{};
 const api={billPaymentCurrencyRules:{
  list:async query=>{state.lists++;return list?list(query):{content:records,totalElements:records.length,totalPages:records.length?1:0};},options:async()=>options,
  get:async id=>{state.reads.push(id);return get?get(id):records.find(r=>r.id===id);},
  create:async payload=>{state.writes.push({id:null,payload});if(save)return save(null,payload);const result=row({...payload,id:2,version:0});records.push(result);return result;},
  update:async(id,payload)=>{state.writes.push({id,payload});if(save)return save(id,payload);const result=row({...payload,id,version:payload.version+1});records=records.map(r=>r.id===id?result:r);return result;}
 }};
 const view=await mountComponent(path.join(root,'components/resellers/PaymentCurrencyRulesPanel.js'),{props:{canWrite},modules:hooks=>({
  '@/lib/api':{api},'@/lib/bill-payment-currency-rules':h,'@/components/DataTable':{DataTable:'table-stub'},'@/components/ContentModal':{ContentModal:'modal-stub'},
  './Common':commonFactory(hooks,{'@/contexts/AuthContext':{useAuth:()=>({refreshSession})},'@/lib/api':{api},'@/components/CountrySelect':{},'@/components/CatalogSelect':{},'@/lib/resellers':{},'@/lib/regulator-presentation':{}})
 })});t.after(()=>view.unmount());await view.flush();
 const change=async(label,value)=>{const control=view.nodes().find(n=>['input','select','textarea'].includes(n.type)&&n.props['aria-label']===label);control.props.onChange({target:{value,checked:value}});await view.flush();};
 const edit=async()=>{const table=view.nodes().find(n=>n.type==='table-stub'),button=table.props.columns.find(c=>c.key==='actions').render(table.props.rows[0]);button.props.onClick();await view.flush();};
 return {view,state,change,edit};
}
test('admin can disable the reseller-only seed without changing normal customers or other program settings',async t=>{
 const f=await panel(t);await f.edit();await f.change('Restriction enabled',false);await f.view.click('Save currency rule');
 assert.deepEqual(f.state.writes,[{id:1,payload:{billProductCode:'CANAL_PLUS_RWANDA',currency:'RWF',audience:'RESELLERS',enabled:false,notes:'Default rule',version:0}}]);assert.match(f.view.text(),/rule saved/);
});
test('admin can create an independent RWF block for normal customers',async t=>{
 const f=await panel(t);await f.view.click('New currency rule');await f.change('Bill product','CANAL_PLUS_RWANDA');await f.change('Customers affected','NON_RESELLERS');await f.change('Admin notes','Temporary restriction');await f.view.click('Save currency rule');
 assert.equal(f.state.writes[0].payload.audience,'NON_RESELLERS');assert.equal(f.state.writes[0].payload.enabled,true);assert(!Object.hasOwn(f.state.writes[0].payload,'version'));
});
test('read-only admins can view the rule but cannot save',async t=>{
 const f=await panel(t,{canWrite:false});assert(!f.view.nodes().some(n=>n.type==='button'&&n.props.children==='New currency rule'));await f.edit();assert(!f.view.nodes().some(n=>n.type==='button'&&n.props.children==='Save currency rule'));assert(f.view.nodes().filter(n=>n.type==='input'||n.type==='select'||n.type==='textarea').every(n=>n.props.disabled));
});
test('failed reads do not show editable defaults',async t=>{
 const f=await panel(t,{list:()=>{throw Object.assign(new Error('Missing backend'),{status:404});}});assert.equal(f.view.button('New currency rule').disabled,true);
});
test('conflicts and uncertain writes preserve the draft and require reloading before retrying',async t=>{
 for(const save of [()=>{throw Object.assign(new Error('Conflict'),{status:409});},()=>{throw new Error('Connection lost');},()=>row({version:0,enabled:false})]) {
  const f=await panel(t,{save});await f.edit();await f.change('Restriction enabled',false);await f.view.click('Save currency rule');assert.match(f.view.text(),/draft is retained/);assert.equal(f.view.button('Save currency rule').disabled,true);await f.view.click('Save currency rule');assert.equal(f.state.writes.length,1);
  await f.view.click('Reload saved rule');assert.equal(f.state.reads.length,2);assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Restriction enabled').props.checked,true);
 }
});
test('a pending save cannot be submitted twice',async t=>{
 let finish;const f=await panel(t,{save:()=>new Promise(resolve=>{finish=resolve;})});await f.edit();await f.change('Restriction enabled',false);
 const action=f.view.nodes().find(n=>n.type==='button'&&n.props.children==='Save currency rule').props.onClick;action();action();await f.view.flush();assert.equal(f.state.writes.length,1);
 finish(row({enabled:false,version:1}));await f.view.flush();assert.match(f.view.text(),/rule saved/);
});
test('API client uses dedicated uncached reads and versioned writes',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});const calls=[];global.fetch=async(url,init)=>{calls.push({url,init});return Response.json(row());};
 const {api}=await load('lib/api.js');await api.billPaymentCurrencyRules.list({page:0,size:20});await api.billPaymentCurrencyRules.options();await api.billPaymentCurrencyRules.get(1);
 await api.billPaymentCurrencyRules.create({billProductCode:'CANAL_PLUS_RWANDA',currency:'RWF',audience:'NON_RESELLERS',enabled:true});await api.billPaymentCurrencyRules.update(1,{enabled:false,version:3});
 assert.match(calls[0].url,/bill-payment-currency-rules\?page=0&size=20$/);assert.match(calls[1].url,/rules\/options$/);assert.equal(calls[3].init.method,'POST');assert.equal(calls[4].init.method,'PUT');assert.equal(JSON.parse(calls[4].init.body).version,3);assert(calls.every(call=>call.init.cache==='no-store'));
});
