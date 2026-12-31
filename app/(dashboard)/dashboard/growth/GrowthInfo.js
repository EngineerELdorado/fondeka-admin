import { useEffect, useId, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import s from './growth.module.css';

// Signal definitions follow GrowthFacts. Weekly diagnostics use different cohorts.
const definitions = {
  retention: [
    'We count accounts with at least one successful product transaction. Opening the app alone does not count. An account can qualify in any period, even if it missed an earlier one.',
    'Un compte est actif dès qu’il réussit une transaction. Ouvrir l’appli ne suffit pas. Un compte peut être actif pendant une période même s’il ne l’était pas pendant la précédente.'
  ],
  activated_7: [
    'Of the accounts created at least 7 days ago, how many completed their first transaction within 7 days of signup? Each account counts once.',
    'Parmi les comptes créés il y a au moins 7 jours, combien ont réussi leur première transaction dans les 7 jours suivant l’inscription ? Chaque compte est compté une seule fois.'
  ],
  active_days_30_59: [
    'Of the accounts created at least 60 days ago, how many completed a transaction from day 30 through day 59 after signup? Day 0 starts at signup.',
    'Parmi les comptes créés il y a au moins 60 jours, combien ont réussi une transaction entre le 30ᵉ et le 59ᵉ jour inclus ? Le jour 0 commence à l’inscription.'
  ],
  active_days_60_89: [
    'Of the accounts created at least 90 days ago, how many completed a transaction from day 60 through day 89 after signup? Day 0 starts at signup.',
    'Parmi les comptes créés il y a au moins 90 jours, combien ont réussi une transaction entre le 60ᵉ et le 89ᵉ jour inclus ? Le jour 0 commence à l’inscription.'
  ],
  signupMonth: [
    'Each row groups accounts by the month they signed up. Dates and filters select those accounts. We follow their transactions even after the selected end date. A partial month includes only the selected signup days.',
    'Chaque ligne regroupe les comptes par mois d’inscription. Les dates et les filtres sélectionnent ces comptes. Le suivi des transactions continue après la date de fin. Un mois partiel couvre uniquement les jours d’inscription sélectionnés.'
  ],
  retentionMap: [
    'Read across to follow the same signup month. Read down to compare different signup months at the same age. Darker cells mean a higher percentage. A blank cell has no result yet. A measured 0% means no qualifying transactions.',
    'Suivez une ligne pour voir l’activité des inscrits du même mois. Comparez les lignes d’une colonne à âge égal. Plus la case est foncée, plus le taux est élevé. Une case vide indique un résultat indisponible. Un taux de 0 % indique qu’aucune transaction n’a réussi.'
  ],
  retentionBase: [
    'Only accounts old enough to finish the entire period enter the calculation. The totals above combine the counts across all shown months before dividing. Newer accounts may count in the first week but still need more time for later periods.',
    'Seuls les comptes assez anciens pour avoir terminé la période entrent dans le calcul. Les taux en haut de page utilisent les effectifs cumulés de tous les mois affichés. Les comptes récents peuvent compter pour la première semaine et rester en observation pour les périodes suivantes.'
  ],
  missingPush: [
    'Accounts in the selected markets and product filter. None of their owner’s accounts has a current or recovered push registration.',
    'Comptes correspondant aux pays et au produit choisis. Aucun compte de leur titulaire ne possède de jeton push actuel ou récupéré.'
  ],
  returnEligible: [
    'Each person counts once, before the cap and control group. They need Tips permission in the message language and must pass safety checks. Delivery readiness is separate.',
    'Chaque personne compte une fois, avant plafond et groupe témoin. Il faut un consentement aux conseils dans la langue choisie et satisfaire aux contrôles de sécurité. La disponibilité des envois est distincte.'
  ],
  AUTOMATION_OPTED_IN: [
    'People with permission for tips or reminders on at least one channel. Each person counts once. A dry run checks who can be reached.',
    'Personnes ayant accepté les conseils ou les rappels sur au moins un canal. Chaque personne compte une fois. La simulation vérifie qui peut être contacté.'
  ],
  AUTOMATION_ELIGIBLE: [
    'These people passed permission, safety and contact checks. Capacity and destination checks can still reduce the selection.',
    'Ces personnes passent les contrôles de consentement, de sécurité et de fréquence. La capacité et les coordonnées peuvent encore réduire la sélection.'
  ],
  AUTOMATION_HOLDOUT: [
    'Push and announcements have no automatic holdout. For SMS and WhatsApp, roughly half the selected people receive no message and count toward the pilot limit.',
    'Les push et annonces n’ont pas de groupe témoin automatique. Pour les SMS et WhatsApp, environ la moitié des personnes sélectionnées ne reçoivent aucun message et comptent dans la limite du test.'
  ],
  UNRESOLVED: [
    'Each account counts once if it has a transaction awaiting a final result, such as a payment pending confirmation. An open support case alone doesn’t count.',
    'Chaque compte est compté une seule fois si une transaction attend un résultat, par exemple un paiement à confirmer. Un dossier d’assistance ouvert ne suffit pas.'
  ],
  OPEN_SUPPORT: [
    'The account has an open conversation with support. The issue can be unrelated to a transaction.',
    'Le compte a une conversation en cours avec l’assistance. Le problème peut être sans lien avec une transaction.'
  ],
  FAILED_FUNDING: [
    'The account has no completed transaction. Its most recent failed product transaction was a wallet deposit.',
    'Le compte n’a aucune transaction réussie. Son dernier échec concernait une recharge du portefeuille.'
  ],
  SECOND_DAY_DUE: [
    'The first successful transaction was 3 to 7 days ago. All successes so far fall on that same UTC date.',
    'La première transaction réussie remonte à 3 à 7 jours. Toutes les réussites ont eu lieu le même jour UTC.'
  ],
  DECLINING: [
    'The account completed at least four transactions in the previous 30 days. In the last 30 days it completed at least one, but no more than half as many.',
    'Le compte a réussi au moins quatre transactions au cours des 30 jours précédents. Sur les 30 derniers jours, il en a réussi au moins une, mais au maximum la moitié.'
  ],
  SANDBOX_ONLY: [
    'The business owner completed a test API payment and has yet to complete a live API payment.',
    'Le propriétaire a réussi un paiement API de test et n’a encore réussi aucun paiement API en production.'
  ],
  QUIET: [
    'The account has successful transactions on multiple days. Its last success was more than 14 days ago, within the last 30 days.',
    'Le compte a réussi des transactions à plusieurs dates. La dernière réussite remonte à plus de 14 jours, dans les 30 derniers jours.'
  ],
  FORMER_REGULAR: [
    'The account completed at least four product transactions in the previous 30 days and none in the latest 30 days.',
    'Le compte a réussi au moins quatre transactions au cours des 30 jours précédents et aucune sur les 30 derniers jours.'
  ],
  NEVER_USED: [
    'The account has never completed a qualifying product transaction. It may have tried to use a service.',
    'Le compte n’a jamais réussi de transaction sur les services suivis. Il a pu faire des tentatives.'
  ],
  ONE_DAY: [
    'All successful product transactions fall on a single UTC date, even if there were several transactions.',
    'Toutes les transactions réussies ont eu lieu le même jour UTC, quel que soit leur nombre.'
  ],
  FIRST_SUCCESS: [
    'The first successful product transaction on this account occurred in the last 30 days.',
    'La première transaction réussie du compte a eu lieu au cours des 30 derniers jours.'
  ],
  RETURNED: [
    'The account was active in the last 30 days, skipped the previous 30 days and had at least one success before that gap.',
    'Le compte est actif sur les 30 derniers jours après 30 jours sans réussite. Il avait déjà réussi une transaction avant cette pause.'
  ],
  RECENT_FAILURE: [
    'A product transaction failed within the last seven days and the account has had no successful transaction since.',
    'Une transaction a échoué au cours des sept derniers jours et le compte n’a enregistré aucune réussite depuis.'
  ],
  UNRESPONSIVE: [
    'The account has had no successes in 30 days and at least two campaign contact attempts in 90 days. Delivery and reading are unknown.',
    'Aucune réussite depuis 30 jours et au moins deux tentatives de contact par campagne en 90 jours. La réception et la lecture restent inconnues.'
  ],
  REGULAR: [
    'The account completed product transactions on at least four distinct UTC dates in the last 30 days.',
    'Le compte a réussi des transactions sur au moins quatre jours UTC distincts au cours des 30 derniers jours.'
  ],
  SIGNUP: ['The account was created in the last 30 days.', 'Le compte a été créé au cours des 30 derniers jours.'],
  REFERRED: ['Someone referred this account.', 'Ce compte a été parrainé.'],
  INVITER: ['This account referred another account.', 'Ce compte a parrainé un autre compte.'],
  SANDBOX_ACTIVE: ['The owner completed a test API payment.', 'Le propriétaire a réussi un paiement API de test.'],
  LIVE_MERCHANT: ['The owner completed a live API payment.', 'Le propriétaire a réussi un paiement API en production.'],
  ACTIVE: [
    'The account completed a product transaction in the last 30 days. Signing in alone does not count.',
    'Le compte a réussi une transaction sur les 30 derniers jours. Une connexion seule ne suffit pas.'
  ],
  REPEAT: [
    'The account completed transactions on at least two UTC dates in the last 30 days. Ten transactions on one date still count as one day.',
    'Le compte a réussi des transactions sur au moins deux jours UTC au cours des 30 derniers jours. Dix transactions le même jour comptent pour un seul jour.'
  ],
  RETAINED: [
    'The account completed at least one product transaction in each of two periods, the last 30 days and the 30 days before them.',
    'Le compte a réussi au moins une transaction sur chacune des deux périodes de 30 jours consécutives.'
  ],
  ACTIVATION_7D: [
    'Of accounts created 7 to 37 days ago, this share completed a first product transaction within seven days of signup.',
    'Parmi les comptes créés il y a 7 à 37 jours, cette part a réussi une première transaction dans les sept jours suivant l’inscription.'
  ],
  NO_RECORD: ['The account has no recorded transactions.', 'Le compte n’a aucune transaction enregistrée.'],
  NO_COMPLETION: [
    'The account has at least one recorded transaction, but none has completed successfully.',
    'Le compte a au moins une transaction enregistrée, mais aucune n’a abouti.'
  ],
  OTHER_ONLY: [
    'The account has completed transactions, but none counts toward product activity. For example, an administrator may have made the transaction.',
    'Le compte a des transactions réussies, mais aucune ne compte dans l’activité suivie. Un administrateur peut par exemple avoir effectué la transaction.'
  ],
  pending: [
    'These first attempts still await a final result. They may yet succeed or fail. Each account can have a first attempt for each product.',
    'Ces premiers essais attendent encore un résultat. Ils peuvent réussir ou échouer. Un compte peut avoir un premier essai par produit.'
  ],
  recovery: [
    'Of the previous period’s failed first attempts, these were followed by a success on the same product within seven days, through any route.',
    'Parmi les premiers essais échoués de la période précédente, ceux-ci ont été suivis d’une réussite sur le même produit dans les sept jours, quel que soit le circuit.'
  ],
  unresolved_before_success: [
    'The account has an open product transaction and no successful one yet. An account with both pending and failed attempts appears here.',
    'Le compte a une transaction en cours et aucune réussite. S’il a aussi des échecs, il figure ici.'
  ],
  repeat_timing_unknown: [
    'The account has several successes, but missing payment dates make it unclear whether it returned on a different day.',
    'Le compte a plusieurs réussites, mais les dates manquantes empêchent de savoir si les paiements ont eu lieu sur plusieurs jours.'
  ],
  signupActivation: [
    'The rate counts accounts with a first successful transaction within seven days of signup. A signup week enters the calculation once everyone in it has had seven full days. Each account counts once per step.',
    'Le taux mesure la part des comptes ayant réussi une première transaction dans les sept jours après inscription. Une semaine est incluse dès que tous ses inscrits ont eu sept jours complets. Chaque compte est compté une fois par étape.'
  ],
  observingSignups: [
    'Refresh to see new accounts. These signup groups are still outside the rate, even if some accounts have already succeeded. Each group joins seven days after its signup week closes at midnight UTC. A custom end date can shorten the last week.',
    'Actualisez la page pour voir les nouveaux comptes. Ces inscriptions restent hors du taux, même si certains comptes ont déjà réussi. Chaque groupe est inclus sept jours après la fin de sa semaine à minuit UTC. Une date de fin personnalisée peut raccourcir la dernière semaine.'
  ],
  failureReasons: [
    'These categories come from provider responses and transaction errors. A balance signal cannot tell us whose balance was low. Unclassified responses have no reliable match.',
    'Ces catégories viennent des réponses des prestataires et des erreurs de transaction. Un manque de fonds ne précise pas de quel solde il s’agit. Les réponses non classées n’ont pas de correspondance fiable.'
  ],
  firstFunding: [
    'These accounts start with their first wallet funding attempt, regardless of signup date. Check timeouts and approvals by route.',
    'Le suivi commence à la première tentative de recharge, quelle que soit la date d’inscription. Vérifiez les délais et autorisations par circuit.'
  ],
  fundingRecovery: [
    'Among accounts whose first funding failed, how many funded their wallet within seven days by any route? Pending and undated payments remain separate.',
    'Parmi les comptes dont le premier essai a échoué, combien ont rechargé sous sept jours, tous circuits confondus ? Les paiements en attente et sans date sont séparés.'
  ],
  coverage: [
    'The app reported it was ready before the first transaction for this share of signups. Missing reports can come from older app versions or late events.',
    'Pour cette part des inscrits, l’application a signalé son démarrage avant la première transaction. Une ancienne version ou un événement tardif peut expliquer une absence de données.'
  ]
};

const periodDefinitions = {
  ACTIVE: [
    'Accounts with a completed product transaction in the selected period.',
    'Comptes ayant réussi une transaction pendant la période choisie.'
  ],
  REPEAT: [
    'Accounts active on at least two UTC dates in this period.',
    'Comptes actifs sur au moins deux dates UTC pendant la période.'
  ],
  RETAINED: [
    'Accounts active in both the selected period and the preceding period of equal length.',
    'Comptes actifs pendant la période choisie et la période précédente de même durée.'
  ],
  ACTIVATION_7D: [
    'Share of signups in this period with a first success within seven days. Only complete windows count.',
    'Part des inscrits de cette période ayant réussi une première transaction en sept jours. Seules les fenêtres complètes comptent.'
  ]
};
export function GrowthInfo({ term, label, period }) {
  const { locale } = useLocale();
  const id = useId();
  const trigger = useRef(null);
  const tip = useRef(null);
  const [open, setOpen] = useState(false);
  const text = ((period && periodDefinitions[term]) || definitions[term])?.[locale === 'fr' ? 1 : 0];

  useEffect(() => {
    const button = trigger.current;
    const panel = tip.current;
    if (!open || !button || !panel) return;
    // Keep help above scrollable cards and native filter dialogs.
    if (panel.showPopover && !panel.matches(':popover-open')) panel.showPopover();
    const rect = button.getBoundingClientRect();
    const { width, height } = panel.getBoundingClientRect();
    const left = rect.left + (rect.width - width) / 2;
    const below = rect.bottom + 6;
    const top = below + height > window.innerHeight - 10 ? rect.top - height - 6 : below;
    panel.style.left = Math.max(10, Math.min(left, window.innerWidth - width - 10)) + 'px';
    panel.style.top = Math.max(10, top) + 'px';
    panel.style.visibility = 'visible';
    const close = () => setOpen(false);
    const outside = (event) => {
      if (!button.contains(event.target) && !panel.contains(event.target)) close();
    };
    const escape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      event.preventDefault();
      close();
      button.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    document.addEventListener('scroll', outside, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      document.removeEventListener('scroll', outside, true);
      window.removeEventListener('resize', close);
    };
  }, [open, text]);

  if (!text) return null;
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={s.info}
        aria-label={(locale === 'fr' ? 'En savoir plus sur ' : 'About ') + label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((current) => !current)}
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 20 20" fill="none">
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
          <circle cx="10" cy="6.4" r="1.1" fill="currentColor" />
          <path d="M10 9.5V14" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <span ref={tip} id={id} role="tooltip" className={s.definition} popover="manual">
          {text}
        </span>
      )}
    </>
  );
}
