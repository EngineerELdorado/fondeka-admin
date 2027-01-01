export function canEditCardMessages(profile) {
  return ['ADMIN', 'SUPER_ADMIN'].includes(profile?.role) && profile?.reportAccess?.restricted === false;
}

export const sections = {
  status: ['Card status', 'Statut de la carte'],
  closure: ['Permanent closure', 'Fermeture définitive'],
  payment: ['Fees and repayments', 'Frais et remboursements'],
  notification: ['Notifications', 'Notifications']
};

const reasons = {
  insufficient_funds: ['Insufficient funds', 'Solde insuffisant'],
  inactivity: ['Inactivity', 'Inactivité'],
  maintenance_fees: ['Unpaid maintenance', 'Maintenance impayée'],
  negative_balance: ['Negative balance', 'Solde négatif'],
  security: ['Unusual activity', 'Activité inhabituelle']
};

const labels = {
  'card.recovery.state.active': ['Active', 'Active'],
  'card.recovery.state.provider_inactivity_6_months': ['Six months of inactivity', 'Six mois d’inactivité'],
  'card.recovery.state.provider_inactivity': ['Provider block for inactivity', 'Blocage pour inactivité'],
  'card.recovery.state.provider_insufficient_funds': ['Provider block for insufficient funds', 'Blocage pour solde insuffisant'],
  'card.recovery.state.provider_security': ['Provider security block', 'Blocage de sécurité'],
  'card.recovery.state.provider_blocked': ['Provider block · unspecified reason', 'Blocage par le prestataire · motif inconnu'],
  'card.recovery.state.admin_blocked': ['Support restriction', 'Restriction par le support'],
  'card.recovery.state.migration_restricted': ['Bank migration with other restrictions', 'Migration bancaire avec d’autres restrictions'],
  'card.recovery.state.loan_provider_check': ['Overdue loan · reactivation subject to provider confirmation', 'Prêt en retard · réactivation sous réserve de confirmation du prestataire'],
  'card.recovery.state.payment_provider_blocked': ['Payment due and provider block', 'Paiement requis et blocage par le prestataire'],
  'card.recovery.state.payment_user_blocked': ['Payment due on a customer-frozen card', 'Paiement requis sur une carte gelée par le client'],
  'card.recovery.state.activation_review': ['Reactivation needs review', 'Réactivation à vérifier'],
  'card.recovery.state.user_blocked': ['Frozen by customer', 'Gelée par le client'],
  'card.recovery.state.contact_support': ['Contact support', 'Contacter le support'],
  'card.recovery.state.migration_in_progress': ['Bank migration in progress', 'Migration bancaire en cours'],
  'card.recovery.state.payment_required': ['Payment required', 'Paiement requis'],
  'card.recovery.state.fee_payment_required': ['Only card fees due', 'Frais de carte uniquement'],
  'card.recovery.state.verifying_payment': ['Verifying payment', 'Vérification du paiement'],
  'card.recovery.state.reactivation_pending': ['Reactivation pending', 'Réactivation en attente'],
  'card.recovery.state.provider_deleted': ['Closed by provider · unspecified reason', 'Fermée par le prestataire · motif inconnu'],
  'card.recovery.fees': ['Total due to recover the card', 'Total à payer pour réactiver la carte'],
  'card.recovery.verifying': ['Checking fee payment', 'Vérification du paiement des frais'],
  'card.recovery.loan': ['Overdue loan', 'Prêt en retard'],
  'card.recovery.loan_first': ['Loan repayment order', 'Ordre de remboursement des prêts'],
  'card.recovery.loan_pending': ['Checking loan payment', 'Vérification du remboursement'],
  'card.recovery.item.decline': ['Declined payment penalty', 'Pénalité pour paiement refusé'],
  'card.recovery.item.purchase': ['Online payment fee', 'Frais de paiement en ligne'],
  'card.recovery.item.maintenance': ['Monthly maintenance', 'Maintenance mensuelle'],
  'card.recovery.item.maintenance.period': ['Maintenance for a specific month', 'Maintenance pour un mois précis'],
  'card.recovery.item.service': ['Other service fee', 'Autres frais de service'],
  'card.recovery.item.service.advice': ['Service fee advice', 'Conseil sur les frais'],
  'card.recovery.context.collection_failed': ['Fee collection failed', 'Échec du prélèvement'],
  'card.recovery.context.collection_verifying': ['Fee collection pending', 'Prélèvement en cours'],
  'card.recovery.context.collection_unpaid': ['Fee still unpaid', 'Frais impayés'],
  'loan.overdue_restriction.notify.body.cards_blocked': ['Overdue loan · suspended cards', 'Prêt en retard · cartes suspendues']
};

const events = {
  'card.notify.admin_block': ['Support blocked the card', 'Blocage par le support'],
  'card.notify.admin_unblock': ['Support unblocked the card', 'Déblocage par le support'],
  'card.notify.user_block': ['Customer froze the card', 'Gel par le client'],
  'card.notify.user_unblock': ['Customer unfroze the card', 'Dégel par le client'],
  'card.notify.decline_penalty': ['Penalty charged', 'Pénalité prélevée'],
  'card.recovery.admin': ['Fee reminder', 'Rappel de paiement des frais'],
  'card.notify.fee_arrears': ['Unpaid card fees', 'Frais de carte impayés'],
  'bridgecard.block': ['Provider block', 'Blocage par le prestataire'],
  'bridgecard.deletion_warning': ['Low balance warning', 'Alerte de solde faible'],
  'bridgecard.notify.deletion': ['Permanent closure', 'Fermeture définitive']
};
const parts = {
  subject: ['Title', 'Titre'],
  body: ['Message', 'Message'],
  pending: ['Confirmation pending', 'Confirmation en attente'],
  inactive: reasons.inactivity,
  insufficient: reasons.insufficient_funds,
  fraud: reasons.security,
  body_with_reason: ['With reason', 'Avec motif'],
  body_insufficient_funds: reasons.insufficient_funds
};

export function messageLabel(key, locale) {
  const i = locale === 'fr' ? 1 : 0;
  if (labels[key]) return labels[key][i];
  const last = key.slice(key.lastIndexOf('.') + 1);
  if (key.startsWith('card.recovery.closed.')) return reasons[last]?.[i] || key;
  if (key.startsWith('bridgecard.notify.deletion.reason.')) return ['Closure reason', 'Motif de fermeture'][i] + ' · ' + (reasons[last]?.[i] || last);
  const event = events[key.slice(0, key.lastIndexOf('.'))];
  return event && parts[last] ? event[i] + ' · ' + parts[last][i] : key;
}

export const slots = text => (text.match(/\{[0-9]+\}/g) || []).sort();
export function isValid(input, original, limit, section) {
  const plain = input.replace(/\{[0-9]+\}/g, '');
  return !!plain.trim() && input.length <= limit &&
    !/[{}<>\p{Cc}\p{Cf}]/u.test(section === 'notification' ? plain : plain.replace(/\r?\n/g, '')) &&
    slots(input).join() === slots(original).join();
}

export function pendingEdits(items, drafts) {
  return items.filter(item => drafts[item.key]).flatMap(({ key, text }) => {
    const next = { en: drafts[key].en.trim(), fr: drafts[key].fr.trim() };
    return next.en === text.en && next.fr === text.fr ? [] : [{ key, text: next }];
  });
}

export function whatsappMode(key) {
  if (key.startsWith('bridgecard.block.') || key.startsWith('bridgecard.notify.deletion.')) return 'message';
  if (/^(card\.notify\.(admin_block|admin_unblock|user_block|fee_arrears)|card\.recovery\.admin|loan\.overdue_restriction)\./.test(key)) return 'label';
  return 'policy';
}

// Synthetic data only. Resolve related drafts so the preview shows the composed message.
export function previewFor(item, all, drafts, lang) {
  const read = key => (drafts[key] || all[key]?.text)?.[lang]?.trim() || '';
  const fr = lang === 'fr';
  const suffix = fr ? 'se terminant par 5311' : 'ending in 5311';
  const amount = fr ? '2,00 USD' : '2.00 USD';
  const payment = fr ? 'Votre paiement de 20 USD' : 'Your payment of 20 USD';
  const notice = read('card.recovery.context.collection_failed');
  const deletion = 'bridgecard.notify.deletion.';
  const reason = item.key.startsWith(deletion + 'reason.') ? item.key.slice((deletion + 'reason.').length) : null;
  let key = item.key;
  if (reason) key = deletion + (reason === 'insufficient_funds' ? 'body_insufficient_funds' : 'body_with_reason');
  const event = key.slice(0, key.lastIndexOf('.'));
  if (key.endsWith('.subject')) key = event + (event === 'bridgecard.block' ? '.inactive' : '.body');
  const samples = {
    'card.recovery.fees': [amount],
    'card.recovery.loan': [amount],
    'card.recovery.loan_first': [amount],
    'card.recovery.item.decline': [payment, amount],
    'card.recovery.item.purchase': [payment, amount, notice + ' '],
    'card.recovery.item.maintenance': [amount, notice + ' '],
    'card.recovery.item.maintenance.period': [fr ? 'janvier 2027' : 'January 2027', amount, notice + ' '],
    'card.recovery.item.service': [amount, fr ? ' le 12 janvier' : ' on January 12', notice],
    'card.notify.fee_arrears.body': ['5311', '2.00'],
    'card.notify.fee_arrears.pending': ['5311', '2.00'],
    'card.notify.decline_penalty.body': [amount, (fr ? 'votre carte ' : 'your card ') + suffix, payment],
    'loan.overdue_restriction.notify.body.cards_blocked': ['•••• 5311, •••• 2419'],
    'bridgecard.deletion_warning.body': ['5311', '31/01/2027'],
    'bridgecard.notify.deletion.body_with_reason': ['5311', read(deletion + 'reason.' + (reason || 'inactivity'))],
    'bridgecard.notify.deletion.body_insufficient_funds': ['5311', read(deletion + 'reason.insufficient_funds')]
  };
  const args = samples[key] || (/^card\.notify\.(admin|user)_/.test(key) ? [suffix] : ['5311']);
  const body = read(key).replace(/\{(\d+)\}/g, (token, index) => args[index] ?? token).trim();
  const subject = item.section === 'notification' ? read(event + '.subject') : '';
  return { body, subject, args: reason || item.key.endsWith('.subject') ? [] : args };
}

// Shortcuts connect the in-app explanation, the notification fragment and its shared body.
export function relatedMessages(key, all) {
  const close = 'card.recovery.closed.';
  const notification = 'bridgecard.notify.deletion.';
  const reason = key.startsWith(close) ? key.slice(close.length) :
    key.startsWith(notification + 'reason.') ? key.slice((notification + 'reason.').length) : null;
  let keys;
  if (reason) {
    keys = [close + reason, notification + 'reason.' + reason,
      notification + (reason === 'insufficient_funds' ? 'body_insufficient_funds' : 'body_with_reason'),
      notification + 'subject'];
  } else {
    const prefix = key.slice(0, key.lastIndexOf('.'));
    keys = events[prefix] ? Object.keys(all).filter(id => id.slice(0, id.lastIndexOf('.')) === prefix) : [];
  }
  return keys.filter(id => id !== key && all[id]);
}
