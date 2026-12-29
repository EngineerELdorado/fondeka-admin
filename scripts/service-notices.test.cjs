const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');
const dir = path.join(__dirname, '../app/(dashboard)/dashboard/service-notices');
const model = import('data:text/javascript;base64,' + readFileSync(path.join(__dirname, '../lib/service-notices.js')).toString('base64'));
const t = en => en;

test('all customers must be explicit, both translations must be finished and email is compulsory', async () => {
  const { initialForm, toDraft, kinds } = await model;
  const form = initialForm('SECURITY');
  assert.throws(() => toDraft(form,t), /filter/);
  const draft = toDraft({ ...form, everyone: true },t);
  assert.deepEqual(draft.filter, { everyone:true });
  assert.deepEqual(draft.channels,['EMAIL','PUSH','ANNOUNCEMENT']);
  assert.deepEqual(toDraft({ ...form, everyone:true, push:false, announcement:false },t).channels,['EMAIL']);
  for (const kind of Object.keys(kinds)) {
    const value = initialForm(kind);
    assert.ok(value.en.body && value.fr.subject && value.en.body !== value.fr.body);
    if (kind !== 'SECURITY') assert.throws(() => toDraft({ ...value, countries:'rw', inactiveSince: '2025-01-01' },t));
  }
  assert.throws(() => toDraft({ ...form, everyone:true, fr:{...form.fr,body:'[date]'} },t), /bracketed/);
  assert.throws(() => toDraft({ ...form, everyone:true, expiresAt:'2020-01-01T10:00' },t), /expiry/);
});

test('closures require the correct activity filter and region withdrawals require country codes', async () => {
  const { inactivity, initialForm, toDraft } = await model;
  const { en, fr } = initialForm('SECURITY');
  for (const [kind,activity] of Object.entries(inactivity)) {
    const form = { ...initialForm(kind), en, fr };
    assert.throws(() => toDraft(form,t));
    const valid = { ...form, inactiveSince:'2025-01-01', countries:'cd, RW CD' };
    const draft = toDraft(valid,t);
    assert.equal(draft.filter.activity,activity);
    assert.deepEqual(draft.filter.countries,['CD','RW']);
    assert.throws(() => toDraft({ ...valid, everyone:true },t));
    assert.throws(() => toDraft({ ...valid, activity:'ANY' },t));
  }
  assert.throws(() => toDraft({ ...initialForm('REGION_EXIT'), en, fr, product:'API' },t));
  assert.deepEqual(toDraft({ ...initialForm('RESTORED','prior'), en, fr },t).filter,{ previous:'prior' });
});

test('only account and card inactivity previews show the direct, localized app link', async () => {
  const lib = await model;
  for (const kind of Object.keys(lib.kinds)) {
    const view = await mountComponent(path.join(dir,'Compose.js'), {
      exportName:'Messages', props:{ t, value:lib.initialForm(kind) },
      modules:{ '@/lib/service-notices':lib, './notices.module.css':{} }
    });
    const links = view.nodes().filter(node => node.type === 'a');
    assert.equal(links.length,lib.inactivity[kind] ? 2 : 0);
    if (links.length) {
      assert.match(view.text(),/Open Fondeka/);
      assert.match(view.text(),/Ouvrir Fondeka/);
      for (const link of links) assert.equal(link.props.href, 'https://www.fondeka.com/HomeScreen');
    }
    view.unmount();
  }
});

test('approval requires reviewed count, available transports, a service attestation and explicit confirmation', async () => {
  const lib = await model;
  const definition = lib.toDraft({ ...lib.initialForm('SECURITY'),everyone:true },t);
  const row = { version:7, state:'DRAFT',id:'notice',author:42,definition,reach:{ accounts:19,email:18,push:1,uncovered:0 } };
  const calls = [];
  const previous = global.window;
  try {
    global.window = { confirm: () => false };
    for (const ready of [false,true]) {
      const view = await mountComponent(path.join(dir,'Workspace.js'), {
        exportName:'Review', props:{ row, busy:false, health:definition.channels.map(channel => ({ channel, ready,remaining:12 })),
          perform:(...args) => calls.push(args) },
        modules:{ '@/lib/service-notices':lib, '@/lib/use-admin-resource':{}, '@/lib/growth':{}, '@/contexts/AuthContext':{},
          '@/contexts/LocaleContext':{ useLocale:()=>({ locale:'en' }) }, '@/lib/api':{api:{}}, './Compose':{Messages:'messages'}, './notices.module.css':{} }
      });
      const label = 'Approve and send · 19';
      assert.match(view.text(),/remaining SES quota/);
      assert.equal(view.button(label).disabled,true);
      view.check(true);
      assert.equal(view.button(label).disabled,!ready);
      await view.click(label);
      assert.equal(calls.length,0);
      if (ready) {
        global.window.confirm = () => true;
        await view.click(label);
        assert.deepEqual(calls, [['send','notice',{ version:7,recipients:19,serviceOnly:true }]]);
      }
      view.unmount();
    }
  } finally { global.window = previous; }
});

test('routine fallback can be saved or cleared without changing other channel exclusions', async () => {
  const policy = { secondaryDeliveryMode:'EMAIL_AND_WHATSAPP',channelRules:[
    {channel:'EMAIL',emailFallbackEvents:['WALLET_DEPOSIT','CARD_FUND_COMPLETED']},
    {channel:'WHATSAPP',excludedEvents:['WALLET_DEPOSIT']}
  ] };
  const writes = [];
  const view = await mountComponent(path.join(dir,'../notification-delivery-policy/page.js'), {
    modules:{
      '@/lib/regulator-presentation':{ isRegulatorRestrictedRecord:()=>false },
      '@/contexts/ToastContext':{ useToast:()=>({ pushToast:()=>{} }) },
      '@/components/RegulatorPresentation':{ PresentationSelect:'select', PresentationLink:'a', RegulatorField:'div' },
      '@/lib/api':{ api:{ notificationDeliveryPolicy:{ get:async()=>policy, update:async body => { writes.push(body); return body; } } } }
    }
  });
  await view.flush();
  const control = () => view.nodes().find(node => node.props.id === 'emailFallbackEvents').props;
  assert.equal(control().disabled,false);
  assert.deepEqual(control().value,['CARD_FUND_COMPLETED','WALLET_DEPOSIT']);
  assert.ok(!control().options.includes('TRANSACTION_REFUND'));
  assert.equal(control().options.length,15);
  for (const events of [['CARD_FUND_COMPLETED'],[]]) {
    control().onChange(events);
    await view.flush();
    await view.click('Save policy');
    const rules = writes.at(-1).channelRules;
    assert.deepEqual(rules.find(rule => rule.channel === 'EMAIL').emailFallbackEvents,events);
    assert.deepEqual(rules.find(rule => rule.channel === 'WHATSAPP').excludedEvents,['WALLET_DEPOSIT']);
  }
  view.unmount();
});

test('the service notice route requires a verified Super Admin profile', async () => {
  const lib = await model;
  const access = await import('data:text/javascript;base64,' + readFileSync(path.join(__dirname, '../lib/growth.js')).toString('base64'));
  for (const role of ['ADMIN','SUPER_ADMIN']) {
    const view = await mountComponent(path.join(dir,'Workspace.js'), {
      modules:{ '@/lib/service-notices':lib, '@/lib/use-admin-resource':{}, '@/lib/growth':access,
        '@/contexts/AuthContext':{ useAuth:()=>({session:{tokens:{accessToken:{payload:{groups:[role]}}}},
          adminProfile:{role,id:12,reportAccess:{restricted:false}}}) },
        '@/contexts/LocaleContext':{ useLocale:()=>({locale:'fr'}) },'@/lib/api':{api:{}},'./Compose':{},'./notices.module.css':{} }
    });
    assert.equal(view.nodes().some(node => node.type.name === 'Workspace'), role === 'SUPER_ADMIN');
    view.unmount();
  }
});
