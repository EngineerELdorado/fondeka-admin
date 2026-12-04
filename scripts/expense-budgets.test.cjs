const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { mountComponent } = require('./helpers/component-harness.cjs');
const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const data = value => 'data:text/javascript;base64,' + Buffer.from(value).toString('base64');
const budgets = import(data(read('lib/expense-budgets.js'))), reports = import(data(read('lib/expense-reports.js')));
const registers = import(data(read('lib/finance-registers.js').replace("'./expense-budgets'", JSON.stringify(data(read('lib/expense-budgets.js'))))));
const id = '9265b38b-922e-4711-a084-d89b5ba67405';
const memory = () => { const m = new Map(); return { get length() { return m.size; }, key: i => [...m.keys()][i], getItem: k => m.get(k) ?? null, setItem: (k,v) => m.set(k,String(v)), removeItem: k => m.delete(k) }; };
const resource = (extra = {}) => ({ id, month: new Date().toISOString().slice(0,7), currency: 'USD', version: 0, updatedAt: new Date().toISOString(), note: null, lines: [{ expenseItemId: 1, nameEn: 'Hosting', nameFr: 'Hébergement', itemActive: true, planned: '10.00', actual: null, note: null }], totals: { planned: '10.00', actual: null }, ...extra });
test('expense decimals preserve missing/zero, credits, precision and exact totals without binary rounding', async () => {
 const h = await budgets;
 assert.equal(h.decimalAmount('', 'USD'), null); assert.equal(h.decimalAmount('0', 'USD'), '0.00'); assert.equal(h.decimalAmount('-0.10','USD'), '-0.10'); assert.equal(h.decimalAmount('0001.2','USD'), '1.20');
 assert.throws(() => h.decimalAmount('-1','USD',true)); assert.throws(() => h.decimalAmount('.001','USD')); assert.throws(() => h.decimalAmount('1.1','JPY'));
 assert.equal(h.decimalAmount('1.001','KWD'), '1.001');
 assert.deepEqual(h.draftTotals([{actual:'.10'},{actual:'.20'}].map(v=>({...v, actual:'0'+v.actual})), 'USD').actual, { amount:'0.30',entered:2 });
 assert.equal(h.draftTotals([{actual:'-1.00'},{actual:'0.10'}],'USD').actual.amount,'-0.90'); assert.equal(h.draftTotals([{actual:''}],'USD').actual.amount,null);
 assert.equal(h.draftTotals([{actual:'9999999999999999.99'},{actual:'0.01'}],'USD').actual.amount,'10000000000000000.00');
 assert.equal(h.draftTotals([{planned:'10',actual:'7.25'}], 'USD').variance, '2.75');
 assert.equal(h.draftTotals([{planned:'10',actual:''}], 'USD').variance, null);
 assert.equal(h.draftTotals([], 'USD').variance, '0.00');
});
test('budget recovery is scoped to actor and operation and only matching versioned resources confirm a write', async () => {
 const h=await budgets, original={actor:'1',key:id,operation:'updateBudget',id,request:{expectedVersion:0,lines:[]},downloadUrl:'https://do-not-store'};
 const saved=h.readBudgetIntent(JSON.stringify(original),1);assert.equal(saved.downloadUrl,undefined);assert.equal(h.readBudgetIntent(JSON.stringify(original),2),null);assert.equal(h.readBudgetIntent('{bad',1),null);
 assert.equal(h.checkedBudgetResult(resource(),saved).id,id);assert.throws(()=>h.checkedBudgetResult(resource({version:null}),saved));assert.throws(()=>h.checkedBudgetResult(resource({id:'wrong'}),saved));
 const storage=memory();storage.setItem(h.budgetRecoveryKey(1),'one');storage.setItem(h.budgetRecoveryKey(2),'two');h.clearBudgetRecovery(storage,2);assert.equal(storage.getItem(h.budgetRecoveryKey(1)),null);
});
test('monthly reports support backfill, future plans, full-month ranges, currencies and comparison independently', async () => {
 const h=await reports, form={mode:'month',month:'2027-01',currency:' cdf ',language:'fr',timeZone:'UTC',reportMode:'BUDGET_VS_ACTUAL',includeDetails:true};
 const r=h.reportRequest(form);assert.equal(r.currency,'CDF');assert.equal(r.mode,'BUDGET_VS_ACTUAL');assert.equal(r.month,'2027-01');assert.equal(r.includeDetails,true);
 assert.equal(h.reportRequest({...form,mode:'range',from:'2025-01-01',to:'2026-12-31'}).from,'2025-01-01');
 for(const change of [{mode:'range',from:'2025-01-02',to:'2025-01-31'},{mode:'range',from:'2025-01-01',to:'2025-02-27'},{mode:'range',from:'2024-12-01',to:'2026-12-31'},{currency:'BTCX'}])assert.throws(()=>h.reportRequest({...form,...change}));
 const saved=h.readReportIntent(JSON.stringify({actor:'1',key:id,request:r,jobId:id,downloadUrl:'https://do-not-store'}),1);assert.deepEqual(saved.request,r);assert.equal(saved.downloadUrl,undefined);
 const job={id,reportType:'EXPENSES',status:'COMPLETED',fromDate:'2027-01-01',toDate:'2027-01-31',...r,expiresAt:'2027-02-01T00:00:00Z'};assert.equal(h.checkedReport(job,id,r),job);
 assert.throws(()=>h.checkedReport({...job,currency:'USD'},id,r));assert.throws(()=>h.checkedReport({...job,mode:'ACTUALS'},id,r));assert.throws(()=>h.checkedReport({...job,status:'SUCCESS'},id,r));
});
test('expense API sends authentication, exact saved keys and no-store reads without initiating any payment', {concurrency:false}, async()=>{
 const original=global.fetch,calls=[];global.fetch=async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify(resource()),{headers:{'content-type':'application/json'}});};
 try {const {api}=await import(data(read('lib/api.js'))+'#expense-test');api.setAuthToken('test-token');await api.expenses.update(id,{expectedVersion:0,lines:[]},id);await api.expenses.byMonth('2025-01','USD');await api.expenses.createReport({month:'2025-01',currency:'USD'},id);
  assert.equal(calls[0].init.headers['Idempotency-Key'],id);assert.equal(calls[0].init.method,'PUT');assert.match(calls[1].url,/expense-budgets\/by-month\?month=2025-01&currency=USD/);assert.equal(calls[1].init.method,'GET');assert.match(calls[2].url,/expense-reports\/exports$/);
  for(const call of calls){assert.equal(call.init.headers.Authorization,'Bearer test-token');assert.equal(call.init.cache,'no-store');assert.doesNotMatch(call.url,/payments|wallets|transactions/);}
 } finally {global.fetch=original;}
});
