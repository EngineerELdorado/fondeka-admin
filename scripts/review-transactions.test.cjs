const {test} = require('node:test');
const regidesoHelpers = import('data:text/javascript;base64,' + Buffer.from(require('node:fs').readFileSync(require('node:path').join(__dirname, '../lib/regideso.js'), 'utf8')).toString('base64'));
const assert = require('node:assert/strict');
const path = require('node:path');
const {mountComponent} = require('./helpers/date-filter-modules.cjs');
const included = {id: 1, transactionId: 1, reference: 'TX-INCLUDED', service: 'BILL_PAYMENTS', action: 'PAY_TV_SUBSCRIPTION', paymentMethodType: 'MOBILE_MONEY', paymentMethodName: 'MPESA DRC', paymentProviderName: 'PAWAPAY', status: 'COMPLETED', amount: 10, currency: 'USD'};
const excluded = {...included, id: 2, transactionId: 2, reference: 'TX-WALLET', service: 'WALLET', action: 'FUND_WALLET'};
const page = (content = [included]) => ({content, page: {number: 0, size: 20, totalElements: 41, totalPages: 3}, reviewScope: {version: 1, excludedCountryCodes: ['RW'], includedPaymentMethodCountryCodes: ['CD'], includedServices: ['BILL_PAYMENTS', 'CARD'], excludedPaymentMethodTypes: ['BALANCE', 'CRYPTO', 'CREDIT']}});
const walk = n => Array.isArray(n) ? n.flatMap(walk) : n?.props ? [n,...walk(n.props.children)] : [];
async function fixture(t, {mode = true, read, query = ''} = {}) {
  const state = {mode, queries: []};
  const params = new URLSearchParams(query), noop = async () => [];
  const catalogues = {
    paymentMethods: [{id:1,name:'MPESA_DRC',type:'MOBILE_MONEY',countryId:1},{id:2,name:'FONDEKA_BALANCE',type:'BALANCE'},{id:3,name:'MTN_MOMO_RWANDA',type:'MOBILE_MONEY',countryId:2}],
    paymentProviders:[{id:1,name:'PAWAPAY'},{id:2,name:'COINBASE'}],
    pmps:[{id:1,paymentMethodId:1,paymentProviderId:1},{id:2,paymentMethodId:2,paymentProviderId:1}],
    billProducts:[{id:1,name:'CANAL_PLUS',code:'CANAL_PLUS_DRC',type:'TELEVISION'},{id:2,name:'CANAL_PLUS',code:'CANAL_PLUS_RWANDA',type:'TELEVISION'}],
    countries:[{id:1,name:'DR Congo',alpha2Code:'CD'},{id:2,name:'Rwanda',alpha2Code:'RW'}]
  };
  const api = {transactions:{list:async q=>{const parsed=new URLSearchParams(q);state.queries.push(parsed);return read ? read(parsed,state) : parsed.get('reviewMode')==='true' ? page() : {content:[excluded],page:{number:0,size:20,totalElements:80,totalPages:4}};}},
    paymentMethods:{options:async()=>catalogues.paymentMethods},paymentProviders:{list:async()=>catalogues.paymentProviders},paymentMethodPaymentProviders:{options:async()=>catalogues.pmps},billProducts:{options:async()=>catalogues.billProducts},billProviders:{list:noop},countries:{options:async()=>catalogues.countries}};
  const stubs = Object.fromEntries(['ResponsiveTable','TransactionStatusBadge','transactions/ProviderEndpoint','TableCell','resellers/TransactionInspector','osmose/TransactionPanel'].map(name=>['@/components/'+name,{__esModule:true,default:name,TableCellLines:'lines'}]));
  const view = await mountComponent(path.join(__dirname,'../app/(dashboard)/dashboard/transactions/page.js'), {modules:{...stubs,
    '@/components/anchor-fees/CardFeeRecovery': { __esModule: true, default: 'card-fee-recovery', CardRiskLink: 'card-risk-link', CardFeeBalance: 'card-fee-balance' },
    '@/components/cards/CardFundingCheck':{__esModule:true,default:'card-funding-check'},'@/lib/regideso':await regidesoHelpers,'@/components/regideso/PaymentCheck':{__esModule:true,default:'regideso-check'},'@/lib/api':{api},'@/contexts/AuthContext':{useAuth:()=>({enableRegulatorMode:state.mode,session:null})},'@/contexts/ToastContext':{useToast:()=>({pushToast(){}})},
    'next/navigation':{useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>params},'@/components/DataTable':{DataTable:'table'},'@/components/CatalogSelect':{CatalogSelect:'select'},
    '@/components/RegulatorPresentation':{PresentationLink:'a',PresentationSelect:'select',RegulatorRecord:'record',RegulatorField:'field',NonRegulatorContent:'normal'},
    '@/lib/regulator-presentation':{isRegulatorRestrictedRecord:()=>false,regulatorVisibleFields:rows=>rows},'@/lib/payout-failover':{payoutCapabilities:()=>({})},'@/lib/payout-manual-retry':{manualRetryCandidate:()=>false,manualRetryHref:()=>''},'@/lib/manual-tv':{tvCompletionExpiration:()=>null},'@/lib/payment-method-labels':{paymentMethodAdminLabel:r=>r.name,paymentMethodRouteAdminLabel:r=>r.id}
  }});
  t.after(()=>view.unmount()); await view.flush();
  return {view,state,table:()=>view.nodes().find(n=>n.type==='table').props,field:id=>view.nodes().find(n=>n.props.id===id)?.props};
}

test('review list uses scoped backend pagination and only offers included services, actions and routes',async t=>{
  const f=await fixture(t);assert.equal(f.state.queries[0].get('reviewMode'),'true');assert.deepEqual(f.table().rows,[included]);assert.equal(f.table().totalElements,41);assert.equal(f.table().totalPages,3);
  assert.match(f.view.text(),/filtered transaction history/);await f.view.click('Show filters');
  const values=id=>walk(f.field(id).children).filter(n=>n.type==='option').map(n=>n.props.value);
  for(const name of ['WALLET','SAVINGS','LENDING','CRYPTO','BUSINESS_API','BUSINESS_TOOLS','COMMERCE','PAYMENT_REQUEST'])assert.ok(!values('service').includes(name));
  for(const action of ['FUND_WALLET','WITHDRAW_FROM_WALLET','REPAY_LOAN','PAY_REQUEST'])assert.ok(!values('action').includes(action));
  assert.deepEqual(values('paymentMethodId'),['',1]);assert.deepEqual(values('paymentMethodPaymentProviderId'),['',1]);assert.deepEqual(values('billProductId'),['',1]);
  assert.equal(f.field('paymentMethodName'),undefined);assert.doesNotMatch(f.view.text(),/Bank payouts/);
  f.table().onPageChange(1);await f.view.flush();assert.equal(f.state.queries.at(-1).get('page'),'1');assert.equal(f.state.queries.at(-1).get('reviewMode'),'true');
});

test('normal list retains full history and accepts nested server pagination metadata',async t=>{
  const f=await fixture(t,{mode:false});assert.equal(f.state.queries[0].has('reviewMode'),false);assert.deepEqual(f.table().rows,[excluded]);assert.equal(f.table().totalElements,80);assert.equal(f.table().totalPages,4);
});

test('mode changes immediately hide earlier rows and ignore late unscoped responses',async t=>{
  let release;const f=await fixture(t,{mode:false,read:q=>q.has('reviewMode')?page():new Promise(resolve=>{release=resolve;})});
  f.state.mode=true;await f.view.flush();assert.deepEqual(f.table().rows,[included]);release({content:[excluded],totalElements:999,totalPages:50});await f.view.flush();assert.deepEqual(f.table().rows,[included]);assert.equal(f.table().totalElements,41);
});

test('a previous normal-mode result stays hidden while the new review request is pending',async t=>{
  let release;const f=await fixture(t,{mode:false,read:q=>q.has('reviewMode')?new Promise(resolve=>{release=resolve;}):{content:[excluded],totalElements:1,totalPages:1}});
  assert.deepEqual(f.table().rows,[excluded]);f.state.mode=true;await f.view.flush();assert.deepEqual(f.table().rows,[]);assert.equal(f.table().totalElements,null);release(page());await f.view.flush();assert.deepEqual(f.table().rows,[included]);
});

test('unsupported backends and invalid balance-funded rows cannot masquerade as a filtered page',async t=>{
  for(const result of [{content:[excluded],totalElements:500,totalPages:25},page([{...included,paymentMethodType:'BALANCE'}]),page([{...included,paymentMethodName:'FONDEKA BALANCE'}])]){
    const f=await fixture(t,{read:()=>result});assert.deepEqual(f.table().rows,[]);assert.equal(f.table().totalElements,null);assert.match(f.view.text(),/could not confirm/);
  }
});

test('hidden query-string actions are removed while exact reference filters remain scoped',async t=>{
  const f=await fixture(t,{query:'action=WITHDRAW_FROM_WALLET&reference=TX-INCLUDED'});const query=f.state.queries.at(-1);assert.equal(query.has('action'),false);assert.equal(query.get('reference'),'TX-INCLUDED');assert.equal(query.get('reviewMode'),'true');
});

test('review transactions reject older country scopes and any explicitly foreign method row', async t => {
  const old = page(); delete old.reviewScope.includedPaymentMethodCountryCodes;
  for (const result of [old, { ...page(), reviewScope: { ...page().reviewScope, includedPaymentMethodCountryCodes: ['CD', 'CG'] } },
    page([{ ...included, paymentMethodCountryCode: 'CG' }]), page([{ ...included, paymentMethodCountryCode: 'KE' }])]) {
    const f = await fixture(t, { read: () => result });
    assert.deepEqual(f.table().rows, []); assert.equal(f.table().totalElements, null); assert.match(f.view.text(), /could not confirm/);
  }
});
