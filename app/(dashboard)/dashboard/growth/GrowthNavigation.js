import { commerceTabKey } from '@/lib/commerce-review';
import { useGrowth } from './shared';
import { ChartIcon } from './GrowthCharts';
import s from './growth.module.css';

export function GrowthNavigation({ width, active, select, customDates, ideas, appReturn }) {
  const { t, n } = useGrowth();
  const reports = {
    overview: t('Overview', 'Vue d’ensemble'),
    retention: t('Retention', 'Fidélisation'),
    products: t('Products & markets', 'Produits et marchés'),
    weekly: customDates ? t('Period review', 'Bilan de la période') : t('Weekly review', 'Bilan hebdomadaire'),
    journeys: t('Journeys', 'Parcours'),
    experiment: t('Experiments', 'Tests')
  };
  const outreach = {
    campaigns: t('Campaigns', 'Campagnes'),
    ideas: t('Campaign ideas', 'Idées de campagne'),
    audience: t('Audience', 'Audience'),
    ...(appReturn && { appReturn: t('App return', 'Retour dans l’appli') }),
    followUps: t('Follow-ups', 'Relances'),
    automation: t('Automation', 'Automatisation')
  };
  const labels = { ...reports, ...outreach };
  const primary = ['overview', 'retention', 'products', 'campaigns', 'audience',
    'appReturn', 'followUps', 'automation', 'ideas'].filter(key => labels[key]);
  const slots = [285, 378, 525, 655, 775, 875, 985, 1095, 1190].filter((min) => width >= min).length + 1;
  // Keep the selected view in the keyboard tab order, even when opened from a deep link.
  const pinned = primary.slice(0, slots);
  const visible = pinned.includes(active) ? pinned : [...primary.slice(0, slots - 1), active];
  const groups = [
    [t('Reports', 'Rapports'), reports],
    [t('Campaign tools', 'Outils de campagne'), outreach]
  ];
  const more = t('See more', 'Voir plus');
  return (
    <div className={s.navigation}>
      <nav className={s.tabs} aria-label={t('Growth views', 'Vues de croissance')} role="tablist">
        {visible.map((key) => (
          <button
            type="button"
            role="tab"
            id={'growth-' + key}
            key={key}
            aria-selected={active === key}
            tabIndex={active === key ? 0 : -1}
            aria-controls="growth-panel"
            onClick={() => select(key)}
            onKeyDown={(e) => commerceTabKey(e, visible, key, select)}
          >
            {key === 'overview' && width < 410 ? t('Overview', 'Synthèse') : labels[key]}
          </button>
        ))}
      </nav>
      <div className={s.viewMenu}>
        {more}
        <ChartIcon kind="down" />
        <select aria-label={more} value="" onChange={(e) => select(e.target.value)}>
          <option value="" disabled>
            {more}
          </option>
          {groups.filter(([, entries]) => Object.keys(entries).some(key => !visible.includes(key))).map(([group, entries]) => (
            <optgroup key={group} label={group}>
              {Object.entries(entries)
                .filter(([key]) => !visible.includes(key))
                .map(([key, title]) => (
                  <option key={key} value={key}>
                    {title}
                    {key === 'ideas' && ideas > 0 ? ' (' + n(ideas) + ')' : ''}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
      </div>
    </div>
  );
}
