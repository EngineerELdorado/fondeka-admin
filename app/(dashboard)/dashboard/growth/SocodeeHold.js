import { useGrowth } from './shared';
import d from './diagnostics.module.css';

export function SocodeeHold({ country, biller }) {
  const { t } = useGrowth();
  if (country !== 'CD' || biller !== 'SOCODEE') return null;
  return (
    <details className={d.hold}>
      <summary>{t('Why the reminder pilot is on hold', 'Pourquoi le test de rappels est en attente')}</summary>
      <p>
        {t(
          'The initial preview found no eligible recipients and too little evidence to pick a reminder date. Bill payments are unaffected.',
          'La première simulation n’a trouvé aucun destinataire éligible et trop peu de données pour choisir une date de rappel. Les paiements de factures restent inchangés.'
        )}
      </p>
      <ol>
        <li>
          {t(
            'Set targets for useful and late reminders before testing. Compare both rules on the same fresh, fully observed histories against a fixed 30-day interval. Report uncertainty.',
            'Fixez les seuils de rappels utiles et tardifs avant le test. Comparez les mêmes nouveaux historiques complets à la règle des 30 jours et indiquez l’incertitude.'
          )}
        </li>
        <li>
          {t(
            'Reach the planned sample in both groups with distinct eligible accounts opted in for this channel, topic and language. Count each account once across days.',
            'Atteignez la taille prévue dans les deux groupes avec des comptes éligibles ayant consenti pour ce canal, ce sujet et cette langue. Comptez chacun une seule fois sur toute la période.'
          )}
        </li>
        <li>
          {t(
            'Verify completed, unrefunded payments for the same biller and meter by cycle end. Isolate both groups from existing reminders.',
            'Vérifiez les paiements réussis et non remboursés du même facturier et compteur en fin de cycle. Isolez les deux groupes des rappels existants.'
          )}
        </li>
      </ol>
      <small>
        {t(
          'The pilot stays in preview. Launch requires independent approval.',
          'Le test reste en simulation. Le lancement exige une approbation indépendante.'
        )}
      </small>
    </details>
  );
}
