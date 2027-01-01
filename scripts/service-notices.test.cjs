const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { mountComponent } = require('./helpers/component-harness.cjs');
const dir = path.join(__dirname, '../app/(dashboard)/dashboard/service-notices');
const model = import('data:text/javascript;base64,' + readFileSync(path.join(__dirname, '../lib/service-notices.js')).toString('base64'));
const t = en => en;

test('a super admin checks a mailbox, confirms a block, and can only lift the checked block', async (ctx) => {
  const calls = [];
  const serviceNotices = {
    checkEmail: async email => { calls.push(['check',email]); return { blocked:false }; },
    blockEmail: async (email,reason) => { calls.push(['block',email,reason]); return { blocked:true,blockId:'id1',reason }; },
    unblockEmail: async (email,id) => { calls.push(['unblock',email,id]); return { blocked:false }; }
  };
  const page = await mountComponent(path.join(dir,'EmailBlocks.js'), {
    props:{ t,date:()=> 'Today' }, modules:{ '@/lib/api':{api:{serviceNotices}},'./notices.module.css':{} }
  });
  const control = type => page.nodes().find(n=>n.type===type).props;
  const change = async (type,value) => { control(type).onChange({target:{value}}); await page.flush(); };
  await change('input','one@example.org');
  await control('form').onSubmit({preventDefault(){}});
  await page.flush();
  assert.ok(page.button('Block all email').disabled);
  await change('select','DISPUTED_ACCOUNT');
  const previous = global.window;
  ctx.after(()=>{global.window=previous;});
  global.window={confirm:()=>false};
  await page.click('Block all email');
  assert.equal(calls.length,1);
  global.window.confirm=()=>true;
  await page.click('Block all email');
  assert.match(page.text(), /Email blocked/);
  await page.click('Unblock email');
  assert.deepEqual(calls,[['check','one@example.org'],['block','one@example.org','DISPUTED_ACCOUNT'],['unblock','one@example.org','id1']]);
  await change('input','two@example.org');
  assert.doesNotMatch(page.text(),/Block all email|Unblock email|No email block/);
});
const composeModules = lib => ({
  '@/lib/service-notices':lib, './Targeting':'targeting', '@/components/CountrySelect':{}, '@/data/countries':[], './notices.module.css':{}
});
const workspaceModules = lib => ({
  './EmailBlocks':'email-blocks',
  './Targeting':{ useReviewCatalogs:()=>({}) },
  '@/lib/service-notices':lib, '@/lib/use-admin-resource':{}, '@/lib/growth':{}, '@/contexts/AuthContext':{},
  '@/contexts/LocaleContext':{ useLocale:()=>({ locale:'en' }) }, '@/lib/api':{api:{}},
  './Compose':{Messages:'messages', PushPreview:'push', Compose:'compose'},
  './Delivery':{DeliveryResults:'results', DeliveryHealth:'health'}, './notices.module.css':{}
});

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

test('pricing and operational templates support all customers or the same precise audience', async () => {
  const lib = await model;
  const { en, fr } = lib.initialForm('SECURITY');
  const price = lib.initialForm('PRICE_CHANGE');
  assert.equal(price.expiresAt,'');
  assert.throws(()=>lib.toDraft({...price,en,fr,everyone:true},t),/expiry/);
  assert.match(price.en.body,/old price and currency/);
  assert.match(price.fr.body,/nouveau prix et devise/);
  const card = { ...lib.productRule('CARD'), statuses:['ACTIVE',...lib.blocked], cardProviderIds:[4], cardProductIds:[7] };
  const criteria = { kycStatuses:['APPROVED','PENDING'], transactionServices:['BILL_PAYMENTS'], billProductIds:['12'],
    paymentMethodIds:['8'], paymentProviderIds:['23'], transactionStatuses:['COMPLETED','FAILED'],
    minCompletedTransactionTotalUsd:'1.345678901234567891', maxTransactionsThisMonth:'8', deviceLanguages:'fr, en' };
  for (const kind of ['PRICE_CHANGE','TERMS_CHANGE','PRIVACY_CHANGE','LIMIT_CHANGE','VERIFICATION','PAYMENT_DELAY',
      'CARD_REPLACEMENT','SERVICE_CHANGE','CORRECTION','OUTAGE','SECURITY','REGULATORY','RESTORED']) {
    const form = {...lib.initialForm(kind), expiresAt:lib.initialForm('SECURITY').expiresAt, en, fr, products:[card,lib.productRule('API')], criteria};
    const draft = lib.toDraft(form,t);
    assert.deepEqual(draft.filter.products[0],card);
    assert.deepEqual(draft.filter.criteria.deviceLanguages,['fr','en']);
    assert.deepEqual(draft.filter.criteria.billProductIds,[12]);
    assert.equal(draft.filter.criteria.maxTransactionsThisMonth,8);
    assert.equal(draft.filter.criteria.minCompletedTransactionTotalUsd,criteria.minCompletedTransactionTotalUsd);
    assert.equal(draft.filter.everyone,false);
    assert.deepEqual(lib.toDraft({...form,everyone:true},t).filter,{everyone:true});
    const summary = lib.targetingSummary(draft.filter,t).join(' ');
    assert.match(summary,/Blocked by provider/);
    assert.match(summary,/Card providers — #4/);
    assert.match(summary,/KYC status — Approved, Pending/);
    assert.match(summary,/Bill products — #12/);
    assert.match(summary,/Completed, Failed/);
  }
  assert.deepEqual(lib.savedRules({product:'CARD'}),[lib.productRule('CARD')]);
  assert.deepEqual(lib.toDraft({...lib.initialForm('CORRECTION','original'),en,fr},t).filter,{previous:'original'});
  assert.throws(()=>lib.toDraft({...price,en,fr,products:[{product:'CARD',statuses:[]}]},t),/status/);
  assert.throws(()=>lib.toDraft({...price,en,fr,criteria:{minCompletedTransactions:'4',maxCompletedTransactions:'2'}},t),/Minimum/);
  assert.throws(()=>lib.toDraft({...price,en,fr,criteria:{kycStatuses:[]}},t),/filter/);
});

test('review names saved products without losing IDs, exclusions or default transaction status', async () => {
  const lib = await model;
  const filter = {
    products: [{ ...lib.productRule('CARD'), exclude:true, cardProviderIds:[4,8] },lib.productRule('BILL_PAYMENT')],
    criteria:{ billProductIds:[10], paymentMethodIds:[23] }
  };
  const options = {
    cardProviderIds:[{id:4,name:'Provider A'}], billProductIds:[{id:10,displayName:'Canal+ Rwanda'}],
    paymentMethodIds:[{id:23,code:'MM'}]
  };
  const definition = { ...lib.initialForm('SECURITY'), channels:['EMAIL'], filter };
  const row = { id:'source', state:'DRAFT', version:0, definition, reach:{accounts:3,email:3,uncovered:0} };
  const view = await mountComponent(path.join(dir,'Workspace.js'), {
    exportName:'Review', modules:{ ...workspaceModules(lib), './Targeting':{ useReviewCatalogs:()=>options } },
    props:{ row, health:[], perform:assert.fail }
  });
  assert.match(view.text(), /No matching record for Virtual cards \(Active\)/);
  assert.match(view.text(), /Provider A \(#4\), #8/);
  assert.match(view.text(), /Canal\+ Rwanda \(#10\)/);
  assert.match(view.text(), /MM \(#23\)/);
  assert.match(view.text(), /Transaction status — Completed/);
  assert.match(lib.targetingSummary({ activity:'INACTIVE_CARD' },t).join(' '), /Active only by default/);
  assert.doesNotMatch(lib.targetingSummary({ activity:'INACTIVE_CARD',products:[lib.productRule('CARD')] },t).join(' '), /by default/);
  view.unmount();
});

test('filter validation preserves precise USD bounds and prevents unintended all-account previews', async () => {
  const lib = await model;
  const draft = criteria => lib.toDraft({...lib.initialForm('SECURITY'),criteria},t);
  assert.throws(()=>draft({minCompletedTransactions:0,minTransactionsThisMonth:'0'}),/filter/);
  assert.throws(()=>draft({deviceLanguages:'English, fr'}),/device language/);
  assert.throws(()=>draft({lastTransactionOlderThanDays:'36501'}),/number/);
  assert.throws(()=>draft({
    minCompletedTransactionTotalUsd:'1.000000000000000002',maxCompletedTransactionTotalUsd:'1.000000000000000001'
  }),/Minimum/);
  assert.deepEqual(draft({deviceLanguages:'FR, en-US, fr'}).filter.criteria.deviceLanguages,['fr','en-us']);
  assert.equal(draft({maxTransactionsThisMonth:'0'}).filter.criteria.maxTransactionsThisMonth,0);
});

test('compose offers each product once, displays the active filters and keeps the selected transaction values', async () => {
  const lib = await model;
  const form={ ...lib.initialForm('SECURITY'),products:[lib.productRule('CARD')],criteria:{
    transactionServices:['BILL_PAYMENTS'],billProductIds:[71],kycStatuses:['APPROVED']
  }};
  const data={products:{CARD:['ACTIVE'],ESIM:['EXPIRED']},kycStatuses:['APPROVED'],
    transactionServices:['BILL_PAYMENTS'],transactionActions:['PAY_TV_SUBSCRIPTION'],transactionStatuses:['COMPLETED']};
  const changes=[];
  const view=await mountComponent(path.join(dir,'Targeting.js'), {
    modules:{ '@/lib/service-notices':lib, '@/components/CatalogSelect':{}, '@/lib/transaction-actions':{},
      '@/lib/api':{api:{serviceNotices:{}}}, '@/lib/use-admin-resource':{useAdminResource:()=>({data})}, './notices.module.css':{} },
    props:{ t, form, busy:false, update:patch=>changes.push(patch) }
  });
  assert.match(view.text(),/Virtual cards \(Active\)/);
  assert.match(view.text(),/Transaction status — Completed/);
  assert.match(view.text(),/Bill products — #71/);
  const choices=view.nodes().filter(node=>node.type==='option').map(node=>node.props.value);
  assert.deepEqual(choices,['','ESIM']);
  view.nodes().find(node=>node.type==='select').props.onChange({target:{value:'ESIM'}});
  assert.deepEqual(changes.pop().products,[lib.productRule('CARD'),lib.productRule('ESIM')]);
  view.unmount();
});

test('blocked shortcuts select the three real states and allow narrowing to just one', async () => {
  const lib = await model;
  const changes = [];
  const view = await mountComponent(path.join(dir,'Targeting.js'), {
    exportName:'ProductRule',
    modules:{ '@/lib/service-notices':lib, '@/components/CatalogSelect':{}, '@/lib/transaction-actions':{}, '@/lib/api':{},
      '@/lib/use-admin-resource':{}, './notices.module.css':{} },
    props:{ t, rule:lib.productRule('CARD'), options:{ products:{CARD:['ACTIVE',...lib.blocked,'TERMINATED']} },
      change:patch=>changes.push(patch),remove:assert.fail }
  });
  assert.equal(view.button('Active only')['aria-pressed'],true);
  await view.click('Blocked');
  assert.deepEqual(changes.pop().statuses,['BLOCKED_BY_USER','BLOCKED_BY_ADMIN','BLOCKED_BY_PROVIDER']);
  await view.click('Active and blocked');
  assert.deepEqual(changes.pop().statuses,['ACTIVE',...lib.blocked]);
  await view.click('Any status');
  assert.deepEqual(changes.pop().statuses,['ANY']);
  view.nodes().filter(n=>n.type==='input')[3].props.onChange();
  assert.deepEqual(changes.pop().statuses,['ACTIVE','BLOCKED_BY_PROVIDER']);
  view.unmount();
});

test('a started price notice can be corrected for its saved audience', async () => {
  const lib = await model;
  const definition={ ...lib.initialForm('PRICE_CHANGE'), channels:['EMAIL'], filter:{products:[lib.productRule('CARD')]} };
  const row={ id:'source', approvedAt:new Date().toISOString(), state:'PROCESSED',
    startsAt:new Date(Date.now()-3600000).toISOString(), definition, reach:{accounts:3,email:3,uncovered:0} };
  const calls=[];
  const view=await mountComponent(path.join(dir,'Workspace.js'), {
    exportName:'Review', modules:workspaceModules(lib),
    props:{ row, health:[], perform:assert.fail, restore:(...args)=>calls.push(args) }
  });
  assert.match(view.text(),/Virtual cards \(Active\)/);
  await view.click('Draft correction for this audience');
  assert.deepEqual(calls,[['source','CORRECTION']]);
  view.unmount();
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

test('every notice preview shows the direct, localized app link', async () => {
  const lib = await model;
  for (const kind of Object.keys(lib.kinds)) {
    const view = await mountComponent(path.join(dir,'Compose.js'), {
      exportName:'Messages', props:{ t, value:lib.initialForm(kind) },
      modules:composeModules(lib)
    });
    const links = view.nodes().filter(node => node.type === 'a');
    assert.match(view.text(), /Fondeka <noreply@fondekamail\.com>/);
    assert.match(view.text(), /Reply-To · noreply@fondekamail\.com/);
    assert.match(view.text(), /Nobody monitors this inbox/);
    assert.doesNotMatch(view.text(), /@fondeka\.com/);
    assert.match(view.text(), /do not reply/);
    assert.match(view.text(), /ne pas répondre/);
    assert.ok(view.text().includes(lib.homeLink));
    assert.equal(links.length, 2);
    assert.match(view.text(),/Open Fondeka/);
    assert.match(view.text(),/Ouvrir Fondeka/);
    for (const link of links) assert.equal(link.props.href, 'https://www.fondeka.com/HomeScreen?source=email');
    view.unmount();
  }
});

test('sender and reply settings are independent and rendered in both languages', async () => {
  const lib = await model;
  const form = {...lib.initialForm('SECURITY'),everyone:true};
  assert.equal(form.senderDomain, 'fondekamail.com');
  assert.equal(form.noReply, true);
  assert.throws(() => lib.toDraft({...form,senderDomain:'example.org'},t), /sender domain/);
  for (const translate of [t,(_en,fr)=>fr]) {
    const changes = [];
    const select = await mountComponent(path.join(dir,'Compose.js'), {
      exportName:'Messages', props:{ t:translate, value:form, primaryReady:true, edit:x=>changes.push(x) }, modules:composeModules(lib)
    });
    const [domain,replies] = select.nodes().filter(n=>n.type==='select');
    domain.props.onChange({target:{value:'fondeka.com'}});
    replies.props.onChange({target:{value:'support'}});
    assert.deepEqual(changes,[{senderDomain:'fondeka.com'},{noReply:false}]);
    select.unmount();
    for(const senderDomain of ['fondeka.com','fondekamail.com']) for(const noReply of [true,false]) {
      const value=lib.toDraft({...form,senderDomain,noReply},t);
      assert.equal(value.senderDomain,senderDomain);
      assert.equal(value.noReply,noReply);
      const view=await mountComponent(path.join(dir,'Compose.js'), {
        exportName:'Messages', props:{ t:translate,value }, modules:composeModules(lib)
      });
      assert.ok(view.text().includes(senderDomain==='fondeka.com'?'Fondeka <service@fondeka.com>':'Fondeka <noreply@fondekamail.com>'));
      assert.ok(view.text().includes('· '+(noReply?'noreply@fondekamail.com':'info@fondeka.com')));
      assert.equal(view.text().includes('do not reply'),noReply);
      assert.equal(view.text().includes('répondez à cet e-mail'),!noReply);
      view.unmount();
    }
  }
});

test('primary domain requires a ready worker and approval confirms both settings', async ctx => {
  const lib = await model;
  const definition=lib.toDraft({...lib.initialForm('SECURITY'),everyone:true,senderDomain:'fondeka.com',noReply:false},t);
  const original=global.window;
  ctx.after(()=>{global.window=original;});
  let confirmed='';
  global.window={confirm:x=>{confirmed=x;return true;}};
  for(const primarySenderReady of [undefined,false,true]) {
    const row={version:1,state:'DRAFT',id:'notice',author:42,definition,reach:{accounts:19,email:18,push:1,uncovered:0}};
    const results=[];
    const view=await mountComponent(path.join(dir,'Workspace.js'), {
      exportName:'Review', modules:workspaceModules(lib), props:{row,busy:false,
        health:definition.channels.map(channel=>({channel,ready:true,primarySenderReady})),perform:(...args)=>results.push(args)}
    });
    view.check(true);
    assert.equal(view.button('Approve and send · 19').disabled,!primarySenderReady);
    await view.click('Approve and send · 19');
    if(primarySenderReady) {
      assert.ok(confirmed.includes('service@fondeka.com'));
      assert.ok(confirmed.includes('info@fondeka.com'));
      assert.deepEqual(results,[['send','notice',{version:1,recipients:19,serviceOnly:true,senderDomain:'fondeka.com',noReply:false}]]);
    } else assert.equal(results.length,0);
    view.unmount();
  }
});

test('historical notices do not claim today’s sender or footer', async () => {
  const lib = await model;
  const view = await mountComponent(path.join(dir,'Compose.js'), {
    exportName:'Messages', props:{ t, value:lib.initialForm('SECURITY'), preview:false }, modules:composeModules(lib)
  });
  assert.doesNotMatch(view.text(), /noreply@|do not reply|ne pas répondre/);
  assert.match(view.text(), /PIN/);
  assert.equal(view.nodes().filter(node => node.type === 'a').length, 0);
  view.unmount();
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
        modules:workspaceModules(lib)
      });
      const label = 'Approve and send · 19';
      assert.match(view.text(),/remaining SES quota/);
      assert.equal(view.button(label).disabled,true);
      view.check(true);
      assert.equal(view.button(label).disabled,!ready);
      await view.click(label);
      assert.equal(calls.length,0);
      if (ready) {
        global.window.confirm = prompt => {
          assert.match(prompt, /19 accounts\?/);
          assert.match(prompt, /Security alert · All customers/);
          assert.match(prompt, /Email \+ Push \+ Private announcement/);
          assert.ok(prompt.includes(Intl.DateTimeFormat().resolvedOptions().timeZone));
          return true;
        };
        await view.click(label);
        assert.deepEqual(calls, [['send','notice',{ version:7,recipients:19,serviceOnly:true,senderDomain:'fondekamail.com',noReply:true }]]);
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
      '@/components/RegulatorPresentation':{ PresentationSelect:'select', PresentationLink:'a', RegulatorField:'div', NonRegulatorContent:'div' },
      '@/lib/api':{ api:{ notificationDeliveryPolicy:{ get:async()=>policy, update:async body => { writes.push(body); return body; } } } }
    }
  });
  await view.flush();
  const control = () => view.nodes().find(node => node.props.id === 'emailFallbackEvents').props;
  assert.equal(control().disabled,false);
  assert.deepEqual(control().value,['CARD_FUND_COMPLETED','WALLET_DEPOSIT']);
  assert.ok(!control().options.includes('TRANSACTION_REFUND'));
  assert.equal(control().options.length,15);
  for (const events of [['CARD_FUND_COMPLETED'],[],control().options]) {
    if (!events.length) await view.click('Clear selection');
    else if (events.length === 15) await view.click('Use routine defaults');
    else control().onChange(events);
    await view.flush();
    await view.click('Save policy');
    const rules = writes.at(-1).channelRules;
    assert.deepEqual(rules.find(rule => rule.channel === 'EMAIL').emailFallbackEvents,events);
    assert.deepEqual(rules.find(rule => rule.channel === 'WHATSAPP').excludedEvents,['WALLET_DEPOSIT']);
  }
  view.nodes().find(node => node.props.id === 'secondaryDeliveryMode').props.onChange({ target:{value:'EMAIL_ONLY'} });
  await view.flush();
  assert.equal(control().disabled,true);
  assert.equal(view.button('Clear selection').disabled,true);
  assert.equal(view.button('Use routine defaults').disabled,true);
  policy.channelRules[0].emailFallbackEvents = null;
  await view.click('Refresh');
  assert.deepEqual(control().value,control().options);
  policy.channelRules[0].emailFallbackEvents = [];
  await view.click('Refresh');
  assert.deepEqual(control().value,[]);
  view.unmount();
});

test('the service notice route requires a verified Super Admin profile', async () => {
  const lib = await model;
  for (const role of ['ADMIN','SUPER_ADMIN']) {
    const view = await mountComponent(path.join(dir,'Workspace.js'), {
      modules:{ ...workspaceModules(lib),
        '@/contexts/AuthContext':{ useAuth:()=>({session:{tokens:{accessToken:{payload:{groups:[role]}}}},
          adminProfile:{role,id:12,reportAccess:{restricted:false}}}) },
        '@/contexts/LocaleContext':{ useLocale:()=>({locale:'fr'}) } }
    });
    assert.equal(view.nodes().some(node => node.type.name === 'Workspace'), role === 'SUPER_ADMIN');
    view.unmount();
  }
});

test('lock screen preview matches the worker in both languages and keeps closure subjects private', async () => {
  const lib = await model;
  for (const kind of ['OUTAGE','CARD_CLOSURE','ACCOUNT_CLOSURE','VERIFICATION','PAYMENT_DELAY','CARD_REPLACEMENT','CORRECTION']) {
    for (const announcement of [true,false]) {
      const form = { ...lib.initialForm(kind), announcement };
      const saved = { ...form, channels: announcement ? ['EMAIL','ANNOUNCEMENT','PUSH'] : ['PUSH','EMAIL'] };
      delete saved.announcement;
      for (const value of [form,saved]) {
        const view = await mountComponent(path.join(dir,'Compose.js'), {
          exportName:'PushPreview', props:{ t, value }, modules:composeModules(lib)
        });
        const generic = announcement || kind !== 'OUTAGE';
        assert.ok(view.text().includes(generic ? 'Fondeka · Important notice' : form.en.subject));
        assert.ok(view.text().includes(generic ? 'Fondeka · Avis important' : form.fr.subject));
        assert.equal(view.text().includes(form.en.subject), !generic);
        assert.equal(view.text().includes(form.fr.subject), !generic);
        assert.equal(view.text().includes(form.en.body), false);
        assert.match(view.text(), announcement ? /Check the service notice/ : /Check your email/);
        assert.match(view.text(), announcement ? /Consultez l’avis de service/ : /Consultez votre e-mail/);
        view.unmount();
      }
    }
  }
});

test('review blocks past schedules, expired drafts and unreachable audiences even when checked', async () => {
  const lib = await model;
  const definition = lib.toDraft({ ...lib.initialForm('SECURITY'),everyone:true },t);
  const old = '2001-01-01T10:00:00Z';
  for (const patch of [{ startsAt:old }, { expiresAt:old }, { reach:{accounts:2,uncovered:2,email:0,push:0} }]) {
    const row = { definition, state:'DRAFT', reach:{accounts:2,uncovered:0,email:2,push:2}, ...patch };
    const view = await mountComponent(path.join(dir,'Workspace.js'), {
      exportName:'Review', modules:workspaceModules(lib),
      props:{ row, health:definition.channels.map(channel => ({ channel, ready:true })), perform:assert.fail }
    });
    view.check(true);
    assert.match(view.text(), patch.reach ? /No accounts are reachable/ : /schedule has passed/);
    assert.equal(view.button('Approve and send · 2').disabled,true);
    await view.click('Approve and send · 2');
    view.unmount();
  }
});

test('only previously started incidents offer the frozen audience for a restoration', async () => {
  const lib = await model;
  for (const [kind,started,expected] of [['OUTAGE',true,true],['MAINTENANCE',true,true],['OUTAGE',false,false],['SECURITY',true,false]]) {
    const definition = { ...lib.initialForm(kind), channels:['EMAIL'], filter:{everyone:true} };
    const row = { id:'source', approvedAt:new Date().toISOString(), state:started?'PROCESSED':'SCHEDULED',
      startsAt:new Date(Date.now()+(started?-1:1)*3600000).toISOString(), definition, reach:{accounts:3,email:3,uncovered:0} };
    const restored = [];
    const view = await mountComponent(path.join(dir,'Workspace.js'), {
      exportName:'Review', modules:workspaceModules(lib),
      props:{ row, health:[], perform:assert.fail, restore:id=>restored.push(id) }
    });
    const button = 'Draft restoration for this audience';
    assert.equal(view.text().includes(button),expected);
    assert.equal(view.text().includes('Draft correction for this audience'),started);
    if (expected) {
      await view.click(button);
      assert.deepEqual(restored,['source']);
    }
    view.unmount();
  }
});

test('email feedback problems do not mislabel push and announcement readiness', async () => {
  const view = await mountComponent(path.join(dir,'Delivery.js'), {
    exportName:'DeliveryHealth', modules:{ './notices.module.css':{} },
    props:{ labels:{ t, label:t, n:String, date:t }, health:{ data:[
      {channel:'EMAIL',ready:false,reason:'CHECK_FEEDBACK',remaining:0,perSecond:8},
      {channel:'PUSH',ready:true},{channel:'ANNOUNCEMENT',ready:true}
    ] } }
  });
  assert.match(view.text(), /Check the SES feedback queue/);
  assert.match(view.text(), /0 remaining/);
  assert.match(view.text(), /EMAIL · Unavailable.*PUSH · Ready.*ANNOUNCEMENT · Ready/);
  view.unmount();
});

test('delivery separates acceptance, server delivery, publishing and uncertain submissions', async () => {
  const row = { definition:{ channels:['EMAIL','PUSH','ANNOUNCEMENT'] },
    delivery:{ EMAIL:{ ACCEPTED:4, DELIVERED:6, UNKNOWN:1 }, ANNOUNCEMENT:{ DELIVERED:11 } } };
  let downloads = 0;
  const view = await mountComponent(path.join(dir,'Delivery.js'), {
    exportName:'DeliveryResults', modules:{ './notices.module.css':{} },
    props:{ row, labels:{t,label:t,n:String}, download:()=>downloads++ }
  });
  assert.match(view.text(),/ACCEPTED 4.*DELIVERED 6.*UNKNOWN 1/);
  assert.match(view.text(),/No results reported yet/);
  assert.match(view.text(),/Published 11/);
  assert.match(view.text(),/uncertain/);
  await view.click('Download CSV');
  assert.equal(downloads,1);
  view.unmount();
});

test('draft retries reuse the key, prevent concurrent writes and never send on save', async () => {
  const lib = await model;
  const calls = [];
  const previous = global.window;
  const notices = {
    async draft(body,key) {
      calls.push({body,key});
      if (calls.length < 3) throw Error('Connection interrupted');
      return {id:'draft'};
    },
    send:assert.fail
  };
  const reload = () => {};
  const view = await mountComponent(path.join(dir,'Workspace.js'), {
    exportName:'Workspace', modules:{
      ...workspaceModules(lib), '@/lib/api':{api:{serviceNotices:notices}},
      '@/lib/use-admin-resource':{useAdminResource:()=>({data:[],reload})}
    }
  });
  try {
    global.window = {scrollTo:()=>{}};
    await view.click('New notice');
    const review = () => view.nodes().find(node => node.type === 'compose').props.review;
    const draft = lib.toDraft({ ...lib.initialForm('SECURITY'),everyone:true },t);
    await Promise.all([review()(draft), review()(draft)]);
    await view.flush();
    assert.equal(calls.length,1);
    assert.match(view.text(),/Connection interrupted/);
    await review()(draft);
    await view.flush();
    await review()({...draft,channels:['EMAIL']});
    await view.flush();
    assert.equal(calls.length,3);
    assert.ok(calls[0].key);
    assert.equal(calls[1].key,calls[0].key);
    assert.notEqual(calls[2].key,calls[0].key);
    assert.equal(view.nodes().some(node=>node.type === 'compose'),false);
  } finally {
    view.unmount();
    global.window = previous;
  }
});

test('scheduled edits approve the latest text only and never recreate deliveries', async () => {
  const lib = await model;
  const definition = lib.toDraft({ ...lib.initialForm('SECURITY'),everyone:true },t);
  const row = { id:'notice',version:4,state:'SCHEDULED',approvedAt:new Date().toISOString(),
    startsAt:new Date(Date.now()+3600000).toISOString(),definition,reach:{accounts:3,email:3,uncovered:0} };
  const calls=[];
  const view=await mountComponent(path.join(dir,'Workspace.js'), {
    exportName:'Review',modules:workspaceModules(lib),props:{row,health:[],perform:(...args)=>calls.push(args)}
  });
  try {
    await view.click('Edit scheduled text');
    const save='Save and keep schedule';
    const editor=()=>view.nodes().find(n=>n.type==='messages').props;
    assert.equal(editor().textOnly,true);
    assert.equal(view.button(save).disabled,true);
    const en={subject:'New subject',body:'New message'};
    const fr={subject:'Nouvel objet',body:'Nouveau message'};
    editor().edit({en}); await view.flush();
    view.check(true);
    assert.equal(view.button(save).disabled,false);
    editor().edit({fr}); await view.flush();
    assert.equal(view.button(save).disabled,true);
    view.check(true);
    await view.click(save);
    assert.deepEqual(calls,[['scheduledCopy','notice',{approval:{version:4,recipients:3,serviceOnly:true,
      senderDomain:'fondekamail.com',noReply:true},en,fr}]]);
    await view.click('Discard edits');
    assert.equal(editor().value.en.body,definition.en.body);
  } finally { view.unmount(); }
});

test('the text-only editor cannot change the approved sender or channels',async()=>{
  const lib=await model;
  const view=await mountComponent(path.join(dir,'Compose.js'),{
    exportName:'Messages',modules:composeModules(lib),
    props:{t,value:lib.initialForm('SECURITY'),edit:()=>{},textOnly:true,preview:false}
  });
  assert.equal(view.nodes().filter(n=>n.type==='select').length,0);
  assert.equal(view.nodes().filter(n=>n.type==='textarea').length,2);
  assert.equal(view.nodes().filter(n=>n.type==='input').length,2);
  view.unmount();
});

test('scheduled editing locks at the start even if the page was left open',async()=>{
  const lib=await model;
  const definition=lib.toDraft({...lib.initialForm('SECURITY'),everyone:true},t);
  const now=Date.now();
  const original=Date.now;
  const row={id:'locked',version:1,state:'SCHEDULED',startsAt:new Date(now+3600000).toISOString(),
    approvedAt:new Date(now).toISOString(),definition,reach:{accounts:3,email:3,uncovered:0}};
  const view=await mountComponent(path.join(dir,'Workspace.js'),{
    exportName:'Review',modules:workspaceModules(lib),props:{row,health:[],perform:assert.fail}
  });
  try {
    await view.click('Edit scheduled text');
    view.nodes().find(n=>n.type==='messages').props.edit({fr:{...definition.fr,body:'Revised'}});
    await view.flush();
    view.check(true);
    Date.now=()=>now+3600000;
    await view.click('Save and keep schedule');
    assert.match(view.text(),/Edits are locked/);
    assert.equal(view.button('Save and keep schedule').disabled,true);
  } finally { Date.now=original; view.unmount(); }
});
