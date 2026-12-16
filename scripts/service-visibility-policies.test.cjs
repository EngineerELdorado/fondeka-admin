const {test}=require('node:test');const assert=require('node:assert/strict');const {readFileSync}=require('node:fs');const path=require('node:path');
const {mountComponent}=require('./helpers/component-harness.cjs');const root=path.join(__dirname,'..');
const source=file=>readFileSync(path.join(root,file),'utf8');const uri=text=>`data:text/javascript;base64,${Buffer.from(text).toString('base64')}`;
const load=()=>import(uri(source('lib/service-visibility-policies.js')));
const rows=()=>['SAVINGS','LOANS','CRYPTO','CARDS','BILL_PAYMENTS','BANK_ACCOUNTS'].map(service=>({service,audience:'EVERYONE',mode:'NORMAL',unmatchedPresentation:'HIDE',version:0,updatedAt:null}));
test('policy parsing rejects missing, duplicate and unsupported settings instead of showing an unrestricted fallback',async()=>{
 const h=await load();assert.equal(h.readServicePolicies(rows()).length,6);
 for(const value of [null,rows().slice(1),[rows()[0],...rows().slice(0,5)],rows().map(r=>r.service==='CARDS'?{...r,mode:'EXIT_ONLY'}:r),rows().map(r=>({...r,unmatchedPresentation:'SHOW'}))])assert.throws(()=>h.readServicePolicies(value));
 assert.deepEqual(h.servicePolicyPayload(rows()[0],{audience:'ACTIVE_CUSTOMERS',mode:'EXIT_ONLY',unmatchedPresentation:'HIDE'}),{audience:'ACTIVE_CUSTOMERS',mode:'EXIT_ONLY',unmatchedPresentation:'HIDE',version:0});
});
async function panel(t,{role='ADMIN',read,write,locale='en',reviewMode=false,profileRole=role,restricted=false}={}) {
 const h=await load(),state={reads:0,writes:[],reviewMode,profile:{id:1,role:profileRole,reportAccess:{restricted}}};let saved=rows();
 const api={serviceVisibilityPolicies:{list:async()=>{state.reads++;return read?read(state.reads):structuredClone(saved);},update:async(key,payload)=>{state.writes.push({key,payload});if(write)return write(key,payload);const result={service:key,...payload,version:payload.version+1,updatedAt:'2026-12-13T00:00:00Z'};saved=saved.map(row=>row.service===key?result:row);return result;}}};
 state.session={tokens:{accessToken:{payload:{sub:'service-admin','cognito:groups':[role]}}}};
 const view=await mountComponent(path.join(root,'components/ServiceVisibilityPolicies.js'),{modules:{
  '@/contexts/AuthContext':{useAuth:()=>({session:state.session,adminProfile:state.profile,enableRegulatorMode:state.reviewMode})},'@/contexts/LocaleContext':{useLocale:()=>({locale})},'@/lib/api':{api},
  '@/lib/regulator-presentation':await import(uri(source('lib/regulator-presentation.js'))),
  '@/components/RegulatorPresentation':{PresentationLink:'a'},'@/components/ServiceVisibilityAccountOverrides':'account-overrides','@/lib/service-visibility-policies':h,
  '@/lib/customer-service-visibility':{visibilityPermissions:()=>({canRead:['ADMIN','SUPER_ADMIN','ASSISTANT'].includes(role),canWrite:['ADMIN','SUPER_ADMIN'].includes(role)})},
  './service-visibility-policies.module.css':{default:{}}
 }});t.after(()=>view.unmount());await view.flush();
 const change=async(label,value)=>{const node=view.nodes().find(n=>['select','input'].includes(n.type)&&n.props['aria-label']===label);node.props.onChange({target:{value}});await view.flush();};
 return {view,state,change};
}
test('admin saves only the selected service, including optimistic version, and can reset explicitly',async t=>{
 const {view,state,change}=await panel(t);await change('Who can see this service?','ACTIVE_CUSTOMERS');await change('Operations allowed','EXIT_ONLY');await view.click('Save settings');
 assert.deepEqual(state.writes,[{key:'SAVINGS',payload:{audience:'ACTIVE_CUSTOMERS',mode:'EXIT_ONLY',unmatchedPresentation:'HIDE',version:0}}]);assert.match(view.text(),/Settings saved/);
 await change('Who can see this service?','EVERYONE');await change('Operations allowed','NORMAL');await view.click('Save settings');assert.equal(state.writes[1].payload.version,1);
});
test('read failure never gives editable default settings',async t=>{const {view,state}=await panel(t,{read:async()=>{throw new Error('Backend unavailable');}});assert.match(view.text(),/Backend unavailable/);assert.equal(view.nodes().filter(n=>n.type==='select').length,0);assert.equal(state.writes.length,0);});
test('assistants cannot save and customers cannot read',async t=>{const assistant=await panel(t,{role:'ASSISTANT'});assert(assistant.view.nodes().filter(n=>n.type==='select').every(n=>n.props.disabled));assert(!assistant.view.nodes().some(n=>n.type==='button' && n.props.children==='Save settings'));assert.match(assistant.view.text(),/Read only/);const denied=await panel(t,{role:'CUSTOMER'});assert.equal(denied.state.reads,0);assert.match(denied.view.text(),/access is required/);});
test('conflicts and uncertain replies preserve the draft and block resubmission until reload',async t=>{
 for(const write of [async()=>{throw Object.assign(new Error('Reload settings'),{status:409});},async()=>{throw new Error('Connection lost');},async()=>({...rows()[0],version:0})]) {
  const {view,state,change}=await panel(t,{write});await change('Operations allowed','EXIT_ONLY');await view.click('Save settings');assert.equal(view.button('Save settings').disabled,true);await view.click('Save settings');assert.equal(state.writes.length,1);await view.click('Reload settings');assert.equal(view.nodes().find(n=>n.props['aria-label']==='Operations allowed').props.value,'NORMAL');
 }
});
test('a pending save cannot be submitted twice',async t=>{let resolve;const promise=new Promise(done=>{resolve=done;});const {view,state,change}=await panel(t,{write:async()=>promise});await change('Operations allowed','EXIT_ONLY');await view.click('Save settings');await view.click('Saving…');assert.equal(state.writes.length,1);resolve({service:'SAVINGS',...state.writes[0].payload,version:1});await view.flush();});
test('French labels explain the mode and preserving existing balances',async t=>{const {view,change}=await panel(t,{locale:'fr'});await change('Opérations autorisées','EXIT_ONLY');assert.match(view.text(),/Retraits et remboursements uniquement/);assert.match(view.text(),/restent accessibles/);});
test('API client sends the dedicated versioned resource with no logout on authorization errors',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});const calls=[];global.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>rows()};};
 const {api}=await import(uri(source('lib/api.js')));await api.serviceVisibilityPolicies.list();await api.serviceVisibilityPolicies.update('SAVINGS',{audience:'ACTIVE_CUSTOMERS',mode:'EXIT_ONLY',unmatchedPresentation:'HIDE',version:7});
 assert.match(calls[0].url,/\/service-visibility-policies$/);assert.match(calls[1].url,/\/service-visibility-policies\/SAVINGS$/);assert.equal(calls[1].init.method,'PUT');assert.equal(JSON.parse(calls[1].init.body).version,7);
 assert(calls.every(call=>call.init.cache==='no-store'));
});
test('account override API encodes email lookups and sends the version on save and removal',async t=>{
 const original=global.fetch;t.after(()=>{global.fetch=original;});const calls=[];global.fetch=async(url,init)=>{calls.push({url,init});return {ok:true,status:200,headers:{get:()=> 'application/json'},json:async()=>({})};};
 const {api}=await import(uri(source('lib/api.js'))),client=api.serviceVisibilityPolicies;
 await client.listOverrides('CRYPTO',{page:1,size:20});await client.getOverride('CRYPTO',42);await client.getOverrideByEmail('CRYPTO','a+b@example.test');
 await client.saveOverride('CRYPTO',42,{visibility:'INCLUDE',mode:'NORMAL',unmatchedPresentation:'HIDE',version:7});await client.removeOverride('CRYPTO',42,8);
 assert.match(calls[0].url,/CRYPTO\/overrides\?page=1&size=20$/);assert.match(calls[1].url,/CRYPTO\/overrides\/42$/);assert.equal(new URL(calls[2].url,'https://test.invalid').searchParams.get('email'),'a+b@example.test');
 assert.equal(calls[3].init.method,'PUT');assert.equal(JSON.parse(calls[3].init.body).version,7);assert.equal(calls[4].init.method,'DELETE');assert.match(calls[4].url,/\/42\?version=8$/);assert(calls.every(call=>call.init.cache==='no-store'));
});
test('unsaved account overrides prevent a service switch or a global policy edit',async t=>{
 const f=await panel(t);const editor=f.view.nodes().find(n=>n.type==='account-overrides');editor.props.onEditingChange(true);await f.view.flush();
 assert.equal(f.view.button('Loans').disabled,true);await f.view.click('Loans');assert.equal(f.view.nodes().find(n=>n.type==='h2').props.children,'Savings');assert.equal(f.view.button('Reload settings').disabled,true);
 assert(f.view.nodes().filter(n=>n.type==='select').every(n=>n.props.disabled));editor.props.onEditingChange(false);await f.view.flush();assert.equal(f.view.button('Loans').disabled,false);
});

test('opening the editor never writes, and non-exit services only expose normal operations',async t=>{
 const f=await panel(t);assert.equal(f.state.reads,1);assert.deepEqual(f.state.writes,[]);assert.match(f.view.text(),/Default policy/);
 assert.equal(f.view.nodes().find(n=>n.type==='select'&&n.props['aria-label']==='For everyone else').props.disabled,true);
 for(const name of ['Cards','Bill payments','Bank accounts']) {
  await f.view.click(name);const mode=f.view.nodes().find(n=>n.type==='select'&&n.props['aria-label']==='Operations allowed');
  assert.equal(mode.props.value,'NORMAL');assert.equal(mode.props.disabled,true);assert.equal(mode.props.children.length,1);
 }
 assert(f.view.nodes().filter(n=>n.type==='details').every(n=>!n.props.open));assert.deepEqual(f.state.writes,[]);
});

test('review mode hides restricted service names and discards a pending edit when mode changes',async t=>{
 let finish;const f=await panel(t,{write:()=>new Promise(resolve=>{finish=resolve;})});
 await f.change('Operations allowed','EXIT_ONLY');await f.view.click('Save settings');
 f.state.reviewMode=true;await f.view.flush();
 const headings=f.view.nodes().filter(n=>n.type==='h2').map(n=>n.props.children);assert.deepEqual(headings,['Cards']);
 const names=f.view.nodes().filter(n=>n.type==='button').map(n=>n.props.children);
 for(const name of ['Savings','Loans','Crypto'])assert(!names.includes(name));
 assert.doesNotMatch(f.view.text(),/Fondeka crypto|Pay Later|group loans/);
 finish({service:'SAVINGS',...f.state.writes[0].payload,version:1});await f.view.flush();assert.doesNotMatch(f.view.text(),/Settings saved/);
 assert.deepEqual(f.view.nodes().filter(n=>n.type==='h2').map(n=>n.props.children),['Cards']);
});

test('restricted report profiles cannot read and an assistant database role cannot write using stale admin groups',async t=>{
 const restricted=await panel(t,{restricted:true});assert.equal(restricted.state.reads,0);assert.equal(restricted.state.writes.length,0);
 const assistant=await panel(t,{role:'ADMIN',profileRole:'ASSISTANT'});assert.equal(assistant.state.reads,1);assert.match(assistant.view.text(),/Read only/);
 assert(!assistant.view.nodes().some(n=>n.type==='button'&&n.props.children==='Save settings'));
});

test('a different returned policy, wrong service or missing confirmation cannot be shown as a successful save',async t=>{
 for(const response of [{...rows()[0],version:1},{...rows()[1],mode:'EXIT_ONLY',version:1},null]) {
  const f=await panel(t,{write:async()=>response});await f.change('Operations allowed','EXIT_ONLY');await f.view.click('Save settings');
  assert.match(f.view.text(),/save could not be confirmed/);assert.doesNotMatch(f.view.text(),/Settings saved/);assert.equal(f.view.button('Save settings').disabled,true);
  assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Operations allowed').props.value,'EXIT_ONLY');
 }
});

test('each service keeps its own version and saving or changing services never writes another service',async t=>{
 const f=await panel(t,{role:'SUPER_ADMIN'});await f.change('Operations allowed','EXIT_ONLY');assert.equal(f.view.button('Loans').disabled,true);await f.view.click('Loans');assert.equal(f.view.nodes().find(n=>n.type==='h2').props.children,'Savings');
 await f.view.click('Save settings');await f.view.click('Loans');await f.change('Operations allowed','EXIT_ONLY');await f.view.click('Save settings');
 await f.view.click('Savings');await f.change('Who can see this service?','COMPLETED_TRANSACTION_CUSTOMERS');await f.change('For everyone else','SHOW_COMING_SOON');await f.view.click('Save settings');
 assert.deepEqual(f.state.writes.map(row=>[row.key,row.payload.version]),[['SAVINGS',0],['LOANS',0],['SAVINGS',1]]);
 assert.equal(f.state.writes[2].payload.unmatchedPresentation,'SHOW_COMING_SOON');assert.equal(f.state.reads,1);
});

test('session changes ignore a late read from the previous identity',async t=>{
 let finish;const f=await panel(t,{read:n=>n===1?new Promise(resolve=>{finish=resolve;}):rows().map(row=>({...row,version:7}))});
 f.state.session={tokens:{accessToken:{payload:{sub:'new-admin','cognito:groups':['ADMIN']}}}};f.state.profile={...f.state.profile,id:2};await f.view.flush();assert.equal(f.state.reads,2);
 finish(rows().map(row=>({...row,version:99})));await f.view.flush();await f.change('Operations allowed','EXIT_ONLY');await f.view.click('Save settings');assert.equal(f.state.writes[0].payload.version,7);
});

test('reload after a lost response uses the actual saved policy and does not replay the write',async t=>{
 const f=await panel(t,{read:n=>rows().map(row=>row.service==='SAVINGS'&&n>1?{...row,audience:'ACTIVE_CUSTOMERS',mode:'EXIT_ONLY',version:5}:row),write:async()=>{throw new Error('Lost response');}});
 await f.change('Operations allowed','EXIT_ONLY');await f.view.click('Save settings');assert.equal(f.state.writes.length,1);await f.view.click('Reload settings');assert.equal(f.state.writes.length,1);
 assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='Who can see this service?').props.value,'ACTIVE_CUSTOMERS');await f.change('Who can see this service?','EVERYONE');await f.view.click('Save settings');assert.equal(f.state.writes[1].payload.version,5);
});

test('unavailable or malformed backends show a reload state without editable defaults',async t=>{
 for(const read of [async()=>{throw Object.assign(new Error('Missing'),{status:404});},async()=>rows().slice(1)]) {
  const f=await panel(t,{read});assert.equal(f.view.nodes().filter(n=>n.type==='select').length,0);assert.equal(f.state.writes.length,0);assert.equal(f.view.button('Reload settings').disabled,false);
 }
});


test('all services support independent localized names and trimmed, versioned saves',async t=>{
 const configured=()=>rows().map(row=>({...row,displayNameEn:'',displayNameFr:''}));
 const f=await panel(t,{read:configured});
 for(const name of ['Savings','Loans','Crypto','Cards','Bill payments','Bank accounts']) {
  await f.view.click(name);
  await f.change('English name','  Customer '+name+'  ');await f.change('French name','  Service '+name+'  ');
  assert.equal(f.view.button('Save settings').disabled,false);
  await f.view.click('Save settings');
  const request=f.state.writes.at(-1);
  assert.equal(request.payload.displayNameEn,'Customer '+name);assert.equal(request.payload.displayNameFr,'Service '+name);
  assert.equal(request.payload.version,0);assert.match(f.view.text(),/Settings saved/);
 }
 assert.deepEqual(f.state.writes.map(row=>row.key),Object.keys((await load()).serviceNames));
 await f.change('French name','');await f.view.click('Save settings');
 assert.equal(f.state.writes.at(-1).payload.displayNameFr,'');assert.equal(f.state.writes.at(-1).payload.displayNameEn,'Customer Bank accounts');
 assert.equal(f.state.writes.at(-1).payload.version,1);
});
test('legacy backends receive no name fields and assistants can only read names',async t=>{
 const old=await panel(t);assert.equal(old.view.nodes().filter(n=>n.type==='input').length,0);
 await old.change('Operations allowed','EXIT_ONLY');await old.view.click('Save settings');
 assert(!Object.hasOwn(old.state.writes[0].payload,'displayNameEn'));
 const assistant=await panel(t,{role:'ASSISTANT',read:()=>rows().map(row=>({...row,displayNameEn:'Example',displayNameFr:'Exemple'}))});
 assert(assistant.view.nodes().filter(n=>n.type==='input').every(n=>n.props.disabled));assert.equal(assistant.state.writes.length,0);
});
test('name normalization rejects malformed and excessive values and requires name confirmation',async()=>{
 const h=await load(),saved={...rows()[2],displayNameEn:'',displayNameFr:''};
 for(const value of [null,2,[],{},'x'.repeat(121)])assert.throws(()=>h.readServicePolicies(rows().map(row=>row.service==='CRYPTO'?{...row,displayNameEn:value,displayNameFr:''}:row)));
 const payload=h.servicePolicyPayload(saved,{...h.policyDraft(saved),displayNameEn:' Stablecoins ',displayNameFr:'Monnaies stables'});
 assert.equal(payload.displayNameEn,'Stablecoins');
 assert(h.servicePolicyConfirmed(saved,{...saved,...payload,version:1},payload));
 assert(!h.servicePolicyConfirmed(saved,{...saved,...payload,displayNameEn:'Cryptos',version:1},payload));
 assert.throws(()=>h.servicePolicyPayload(saved,{...h.policyDraft(saved),displayNameFr:'x'.repeat(121)}));
});
test('a lost name update preserves the draft and refresh never replays it',async t=>{
 const f=await panel(t,{read:()=>rows().map(row=>({...row,displayNameEn:'',displayNameFr:''})),write:async()=>{throw new Error('Lost reply');}});
 await f.view.click('Crypto');await f.change('English name','Stablecoins');await f.view.click('Save settings');
 assert.equal(f.view.button('Save settings').disabled,true);
 assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='English name').props.value,'Stablecoins');
 await f.view.click('Reload settings');assert.equal(f.state.writes.length,1);
 assert.equal(f.view.nodes().find(n=>n.props['aria-label']==='English name').props.value,'');
});
