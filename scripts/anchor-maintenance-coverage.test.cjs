const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');
const root = path.join(__dirname, '..');
const source = readFileSync(path.join(root, 'lib/anchor-maintenance-coverage.js'));
const helpers = import('data:text/javascript;base64,' + source.toString('base64'));
const month = '2024-12';
const line = 'id-anc_card,24,100,2024-10-19T00:00:00Z,false';
const statement = { reference:'invoice', billingType:'ITEMIZED', total:'100', confirmed:true };
test('maintenance CSV requires exact integer costs, UTC evidence and distinct card IDs', async () => {
  const { parseAllocation, coverageHeader } = await helpers;
  const parse = row => parseAllocation(coverageHeader + '\n' + row, month);
  assert.deepEqual(parse(line)[0], {nativeCardId:'id-anc_card',cardId:24,costMinor:100,originalIssueAt:'2024-10-19T00:00:00Z',absorbed:false});
  assert.equal(parse('missing,,100,,true')[0].cardId, null);
  for (const bad of [line+'\n'+line, line+'\nother,24,100,,true',line.replace('100','1.1'),line.replace('10-19','02-31'),line.replace('Z',''),line.replace('2024','2025'),line.replace('false','yes'),line.replace('24,','9007199254740993,')]) assert.throws(() => parse(bad));
  assert.throws(() => parseAllocation(line,month));
});
test('a consolidated total can wait for allocation and a partial or unconfirmed allocation cannot be saved',async () => {
  const { statementBody, coverageHeader } = await helpers;
  const body = overrides => statementBody({...statement,csv:coverageHeader+'\n'+line,...overrides}, month);
  assert.equal(body({}).lines.length,1);
  assert.deepEqual(body({billingType:'CONSOLIDATED',csv:''}).lines,[]);
  assert.equal(body({previous:{reference:'invoice',version:3,totalMinor:100}}).version,3);
  for (const bad of [{csv:''},{confirmed:false},{total:'101'},{billingType:'CONSOLIDATED',total:'200'},{previous:{reference:'invoice',totalMinor:100,locked:true}}]) assert.throws(() => body(bad));
});
const report = { month, lines:[],inventory:[],products:[],statements:[{reference:'invoice',billingType:'CONSOLIDATED',locked:false,totalMinor:100,lines:0,version:1}],
  totals:{confirmedCostMinor:100,unallocatedMinor:100,reviewMinor:0,absorbedMinor:0,assessedMinor:0,collectedMinor:0,outstandingMinor:0,realizedRevenueMinor:0,recoveredCostMinor:0} };
test('coverage requests are authenticated with the selected period and exact policy and invoice versions', async t => {
  const prior = global.fetch;
  t.after(() => {global.fetch = prior;});
  const apiSource = readFileSync(path.join(root,'lib/api.js'));
  const { api } = await import('data:text/javascript;base64,' + apiSource.toString('base64'));
  api.setAuthToken('coverage-test');
  const calls = [];
  global.fetch = async (url, init) => {calls.push({url,init});return new Response('{}',{headers:{'content-type':'application/json'}});};
  const policy={ageMode:'DAYS',minimumDays:28,version:4};
  const debit={reference:'test',totalMinor:100,version:2,confirmedOrganizationDebit:true};
  await api.anchorMaintenanceCoverage.report(month);
  await api.anchorMaintenanceCoverage.save(3,policy);
  await api.anchorMaintenanceCoverage.record(month,debit);
  assert.match(calls[0].url,/\/anchor\/maintenance-coverage\?month=2024-12$/);
  assert.match(calls[1].url,/\/products\/3$/);assert.equal(calls[1].init.method,'PUT');
  assert.match(calls[2].url,/\/statements\?month=2024-12$/);assert.equal(calls[2].init.method,'POST');
  assert.deepEqual(JSON.parse(calls[1].init.body),policy);assert.deepEqual(JSON.parse(calls[2].init.body),debit);
  assert.ok(calls.every(({init})=>init.cache==='no-store' && init.headers.Authorization==='Bearer coverage-test'));
});
test('rejects stale periods and inconsistent ledger totals', async () => {
  const { validateCoverage } = await helpers;
  assert.equal(validateCoverage(report,month),report);
  assert.throws(() => validateCoverage(report,'2024-11'));
  for (const key of Object.keys(report.totals))
    assert.throws(() => validateCoverage({...report,totals:{...report.totals,[key]:1}},month));
});
test('coverage reads only the displayed month in each locale, including when collection is disabled', async t => {
  const coverage = await helpers;
  for (const locale of ['en','fr']) {
    const reads = [];
    const panel = await mountComponent(path.join(root,'components/anchor-fees/MaintenanceCoverage.js'), {
      props:{month,settings:{enabled:false},readOnly:false},
      modules:{'@/lib/api':{api:{anchorMaintenanceCoverage:{report:async m=>{reads.push(m);return report;}}}},
        '@/components/RegulatorPresentation':{PresentationLink:'a'}, '@/lib/anchor-maintenance-coverage':coverage,'@/lib/anchor-fee-collection':{formatFeeAmount:n=>String(n)},
        './Common':{useFeeText:()=>({locale,text:x=>x}),Notice:'notice',Field:'field'}, './anchor-fees.module.css':{__esModule:true,default:{}}}
    });
    t.after(()=>panel.unmount());await panel.flush();
    assert.deepEqual(reads,[month]);assert.match(panel.text(),locale==='en'?/Unallocated/:/Non ventilé/);
    assert.match(panel.text(),locale==='en'?/Record an Anchor statement/:/Enregistrer un relevé Anchor/);
  }
});

const policy = { ageMode: 'ONE_MONTH', minimumDays: 0, active: true, userFrozen: false, feeArrears: false, overdueLoan: false, version: 3 };
const allocated = {
  ...report,
  products: [{ id: 8, name: 'Test card', costMinor: 100, feeMinor: 0, policy }],
  statements: [{ ...report.statements[0], lines: 1 }],
  lines: [{ statement: 'invoice', nativeCardId: 'id-anc_card', cardId: 24, originalIssueAt: '2024-10-19T00:00:00Z',
    costMinor: 100, absorbed: false, assessedMinor: 0, collectedMinor: 0, revenueMinor: 0, group: 'USER_FROZEN', outcome: 'STATUS_EXCLUDED' }],
  totals: { ...report.totals, unallocatedMinor: 0, reviewMinor: 100 }
};

test('policies require exact supported groups, days and version without copying server-only fields', async () => {
  const { coveragePolicy, validCoverageMonth } = await helpers;
  assert.deepEqual(coveragePolicy({ ...policy, extra: true }), policy);
  assert.equal(coveragePolicy({ ...policy, ageMode: 'DAYS', minimumDays: 3650 }).minimumDays, 3650);
  for (const bad of [{ ageMode: 'DAYS' }, { minimumDays: 1 }, { ageMode: 'DAYS', minimumDays: 3651 },
    { version: null }, { active: 'true' }, { ageMode: 'LEGACY' }]) assert.throws(() => coveragePolicy({ ...policy, ...bad }));
  assert.equal(validCoverageMonth(month, new Date('2024-11-30T23:59:59Z')), false);
});

test('one issuer or local card per month, with exact replacement only for an unlocked matching version', async () => {
  const { allocationCsv, coverageHeader, statementBody, validateCoverage } = await helpers;
  const csv = allocationCsv(allocated, 'invoice');
  assert.equal(csv, coverageHeader + '\n' + line);
  assert.equal(validateCoverage(allocated, month), allocated);
  const previous = allocated.statements[0];
  const submit = (updates, data = allocated) => statementBody({ ...statement, csv, ...updates }, month, data);
  assert.equal(submit({ previous }).version, 1);
  assert.throws(() => submit({}), { code: 'changed' });
  assert.throws(() => submit({ previous: { ...previous, version: 0 } }), { code: 'changed' });
  assert.throws(() => submit({ previous }, { ...allocated, statements: [{ ...previous, locked: true }] }), { code: 'changed' });
  for (const replacement of [csv.replace('24,', '25,'), csv.replace('id-anc_card', 'another')]) {
    assert.throws(() => submit({ reference: 'another', csv: replacement }), { code: 'duplicate', row: 2 });
  }
  assert.throws(() => validateCoverage({ ...allocated, statements: [{ ...previous, lines: 2 }] }, month));
  assert.throws(() => validateCoverage({ ...allocated, totals: { ...allocated.totals, reviewMinor: 0 } }, month));
  assert.throws(() => validateCoverage({ ...allocated, products: [{ ...allocated.products[0], feeMinor: 1.5 }] }, month));
});

async function mountCoverage(t, props, api = {}, exportName = 'default') {
  const panel = await mountComponent(path.join(root, 'components/anchor-fees/MaintenanceCoverage.js'), {
    props, exportName,
    modules: {
      '@/lib/api': { api: { anchorMaintenanceCoverage: api } },
      '@/components/RegulatorPresentation': { PresentationLink: 'a' },
      '@/lib/anchor-maintenance-coverage': await helpers,
      '@/lib/anchor-fee-collection': { formatFeeAmount: String },
      './Common': { useFeeText: () => ({ locale: 'en', text: x => x }), Notice: 'notice', Field: 'field' },
      './anchor-fees.module.css': { __esModule: true, default: {} }
    }
  });
  t.after(() => panel.unmount());
  await panel.flush();
  return panel;
}

test('statement review shows the actual saved allocation and any edit clears approval', async t => {
  const writes = [];
  const panel = await mountCoverage(t, { month, report: allocated, save: body => writes.push(body), money: String, t: en => en }, {}, 'StatementEditor');
  const submit = async () => { panel.nodes()[0].props.onSubmit({ preventDefault() {} }); await panel.flush(); };
  panel.change('Statement', 'invoice');
  const allocation = 'Allocation CSV · UTC · USD cents';
  assert.match(panel.field(allocation).props.value, /id-anc_card/);
  assert.equal(panel.field('Total in USD cents').props.readOnly, true);
  await submit();
  assert.equal(panel.button('Replace full allocation').disabled, true);
  assert.deepEqual(writes, []);
  panel.check(true);
  panel.change(allocation, panel.field(allocation).props.value.replace('false', 'true'));
  await submit();
  assert.match(panel.text(), /Absorbed by Fondeka100/);
  assert.equal(panel.button('Replace full allocation').disabled, true);
  assert.deepEqual(writes, []);
  panel.check(true);
  await submit();
  assert.equal(writes.length, 1);
  assert.equal(writes[0].version, 1);
  assert.equal(writes[0].lines[0].absorbed, true);
  assert.equal(writes[0].confirmedOrganizationDebit, true);
});

test('uncertain or conflicting statement writes reload the report and settings without a second write', async t => {
  for (const status of [409, 503]) {
    let reads = 0, writes = 0, reloads = 0;
    const panel = await mountCoverage(t, { month, settings: { enabled: true }, onWriting() {}, onSaved() { reloads++; } }, {
      report: async () => { reads++; return allocated; },
      record: async () => { writes++; throw Object.assign(new Error(), { status }); }
    });
    const editor = panel.nodes().find(node => node.type.name === 'StatementEditor');
    await Promise.all([editor.props.save({}), editor.props.save({})]);
    await panel.flush();
    assert.equal(writes, 1);
    assert.equal(reloads, 1);
    assert.equal(reads, 2);
    assert.match(panel.text(), status === 409 ? /Save rejected/ : /Save unconfirmed/);
    assert.doesNotMatch(panel.text(), /Saved\./);
  }
});

test('hidden monthly reports do not load, and saved batches have read-only coverage', async t => {
  let reads = 0;
  const props = { month, visible: false, readOnly: true, settings: { enabled: false } };
  const panel = await mountCoverage(t, props, { report: async () => { reads++; return report; } });
  assert.equal(reads, 0);
  props.visible = true;
  await panel.flush();
  assert.equal(reads, 1);
  assert.match(panel.text(), /Unallocated/);
  assert.doesNotMatch(panel.text(), /Record an Anchor statement/);
});
