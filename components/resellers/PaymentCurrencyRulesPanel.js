'use client';

import { useCallback, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { DataTable } from '@/components/DataTable';
import { ContentModal } from '@/components/ContentModal';
import { currencyRuleAudiences, currencyRule, currencyRulePage, currencyRuleOptions, currencyRuleDraft, currencyRulePayload, currencyRuleConfirmed } from '@/lib/bill-payment-currency-rules';
import { Card, Alert, Badge, Field, ResourceStatus, actionStyle, gridStyle, useResellerResource, useResellerError, useMounted } from './Common';

export default function PaymentCurrencyRulesPanel({ canWrite }) {
  const [page,setPage] = useState(0), [editing,setEditing] = useState(null), [draft,setDraft] = useState(null), [busy,setBusy] = useState(false), [opening,setOpening] = useState(false);
  const [error,setError] = useState(''), [notice,setNotice] = useState(''), [stale,setStale] = useState(false), [denied,setDenied] = useState(false);
  const lock=useRef(false),read=useRef(0),mounted=useMounted(),fail=useResellerError();
  const load=useCallback(async()=>{
    try { return currencyRulePage(await api.billPaymentCurrencyRules.list({page,size:20})); }
    catch(failure) { if(failure.status===404) throw new Error('Payment currency rules require backend migration 20270186. Deploy the matching backend before editing.'); throw failure; }
  },[page]);
  const resource=useResellerResource(load);
  const options=useResellerResource(useCallback(async()=>currencyRuleOptions(await api.billPaymentCurrencyRules.options()),[]));
  const ready=resource.ready && options.ready;
  const open=async(row)=>{
    if(lock.current || opening || !ready)return;
    setError('');setNotice('');setStale(false);
    if(!row) {setEditing({});setDraft(currencyRuleDraft());return;}
    const request=++read.current;setOpening(true);
    try {
      const saved=currencyRule(await api.billPaymentCurrencyRules.get(row.id),row.id);
      if(mounted.current && request===read.current) {setEditing(saved);setDraft(currencyRuleDraft(saved));}
    } catch(failure) {if(mounted.current && request===read.current)setError(await fail(failure));}
    finally {if(mounted.current && request===read.current)setOpening(false);}
  };
  const close=()=>{if(!lock.current) {read.current++;setEditing(null);setDraft(null);setError('');setStale(false);}};
  const save=async()=>{
    if(!canWrite || denied || lock.current || stale || !ready || !draft || !editing)return;
    let payload;try {payload=currencyRulePayload(editing,draft);}catch(failure) {setError(failure.message);return;}
    lock.current=true;setBusy(true);setError('');const request=++read.current;
    try {
      const result=await (editing.id==null?api.billPaymentCurrencyRules.create(payload):api.billPaymentCurrencyRules.update(editing.id,payload));
      const confirmed=currencyRule(result,editing.id);
      if(!currencyRuleConfirmed(editing,confirmed,payload))throw new Error('The saved rule did not match the requested change.');
      if(mounted.current && request===read.current) {setEditing(null);setDraft(null);setNotice('Payment currency rule saved. It applies to new purchases; accepted transactions keep processing.');resource.reload();}
    } catch(failure) {
      if(mounted.current && request===read.current) {
        const unknown=!Number.isInteger(failure.status) || failure.status>=500 || failure.status===408;
        if(failure.status===409 || unknown) {setStale(true);setError('The save could not be confirmed or this rule changed. Your draft is retained. Reload before submitting again.');}
        else setError(await fail(failure));
        if(failure.status===401 || failure.status===403)setDenied(true);
      }
    } finally {if(mounted.current && request===read.current) {lock.current=false;setBusy(false);}}
  };
  const reload=async()=>{
    if(lock.current)return;
    if(editing?.id!=null)await open(editing);
    else {close();resource.reload();}
  };
  const locked=busy || stale || denied || !canWrite,scopeLocked=locked || editing?.id!=null;
  const change=(name,value)=>{if(!locked && !lock.current) {setDraft(row=>({...row,[name]:value}));setError('');}};
  const columns=[
    {key:'product',label:'Product',priority:0,render:row=><><strong>{row.productName || row.billProductCode}</strong><small style={{display:'block'}}>{row.billProductCode}</small></>},
    {key:'currency',label:'Blocked currency',render:row=>row.currency},
    {key:'audience',label:'Applies to',render:row=>currencyRuleAudiences[row.audience]},
    {key:'enabled',label:'Restriction',render:row=><Badge enabled={row.enabled} yes="Blocking" no="Disabled" />},
    {key:'notes',label:'Admin notes',priority:1,render:row=>row.notes || '—'},
    {key:'actions',label:'Actions',render:row=><button type="button" className="btn-neutral btn-sm" disabled={opening || busy || !ready} onClick={()=>open(row)}>{canWrite && !denied?'Edit rule':'View rule'}</button>}
  ];
  return <Card title="Payment currency restrictions">
    <p>Block selected funding currencies for specific products. The default blocks RWF (FRW) for Canal+ Rwanda purchases by resellers. Normal customers can still pay in RWF unless a separate rule blocks them.</p>
    <p>Rules cover internal wallets and external payment methods, across all providers and customer/Business API payment paths. Any enabled rule matching the product, funding currency and audience blocks the new payment. Product billing currency alone does not block a payment funded in another currency.</p>
    <small>Resellers include active and suspended enrollments. Removed enrollments and customers who have never enrolled follow the normal-customer rules. Super Admin access is required to save changes.</small>
    <div style={{...actionStyle,marginTop:'1rem'}}>{canWrite && !denied?<button type="button" className="btn-primary" disabled={!ready || busy || opening} onClick={()=>open()}>New currency rule</button>:null}<button type="button" className="btn-neutral" disabled={resource.loading || busy} onClick={resource.reload}>Refresh currency rules</button></div>
    {!editing?<Alert>{error}</Alert>:null}{notice?<div role="status">{notice}</div>:null}<ResourceStatus resource={resource}/><ResourceStatus resource={options}/>
    {resource.data?<DataTable columns={columns} rows={resource.data.content} page={page} pageSize={20} totalElements={resource.data.totalElements} totalPages={resource.data.totalPages} onPageChange={next=>{if(!busy)setPage(next);}} canNext={page+1<resource.data.totalPages} showAccountQuickNav={false} showIndex={false} emptyLabel="No payment currency restrictions. Selected currencies remain available under existing product and payment rules."/>:null}
    {editing && draft?<ContentModal title={editing.id==null?'New payment currency restriction':'Payment currency restriction'} onClose={close}>
      <div style={gridStyle}>
        <Field label="Bill product"><select aria-label="Bill product" value={draft.billProductCode} disabled={scopeLocked} onChange={event=>change('billProductCode',event.target.value)}><option value="">Choose a product</option>{options.data.products.map(row=><option key={row.value} value={row.value}>{row.label} · {row.value}</option>)}{editing.billProductCode && !options.data.products.some(row=>row.value===editing.billProductCode)?<option value={editing.billProductCode}>{editing.productName || editing.billProductCode}</option>:null}</select></Field>
        <Field label="Blocked funding currency"><select aria-label="Blocked funding currency" value={draft.currency} disabled={scopeLocked} onChange={event=>change('currency',event.target.value)}>{options.data.currencies.map(row=><option key={row.value} value={row.value}>{row.value} · {row.label}</option>)}</select></Field>
        <Field label="Customers affected"><select aria-label="Customers affected" value={draft.audience} disabled={scopeLocked} onChange={event=>change('audience',event.target.value)}>{Object.entries(currencyRuleAudiences).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></Field>
        <Field label="Restriction enabled"><label><input aria-label="Restriction enabled" type="checkbox" checked={draft.enabled} disabled={locked} onChange={event=>change('enabled',event.target.checked)}/> Block this currency for the selected customers</label></Field>
      </div>
      <Field label="Admin notes"><textarea aria-label="Admin notes" maxLength={1000} value={draft.notes} disabled={locked} onChange={event=>change('notes',event.target.value)}/></Field>
      <p>To change the product, currency or audience, create another rule and disable this one. Disabling a rule permits payments only if no other matching restriction remains enabled. Existing feature flags and account permissions still apply.</p>
      {editing.updatedBy?<small>Last changed by {editing.updatedBy} · version {editing.version}</small>:null}
      <Alert>{error}</Alert><div style={actionStyle}>{canWrite && !denied?<button type="button" className="btn-primary" disabled={locked || !ready} onClick={save}>{busy?'Saving…':'Save currency rule'}</button>:<span>Read only</span>}{stale?<button type="button" className="btn-neutral" disabled={busy || opening} onClick={reload}>{editing.id==null?'Refresh rules and close draft':'Reload saved rule'}</button>:null}</div>
    </ContentModal>:null}
  </Card>;
}
