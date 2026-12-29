export const languages = ['en', 'fr'];
export const textFields = ['paragraphs', 'steps', 'afterSteps'];

export function canEditTerms(profile, session) {
  const token = session?.tokens?.accessToken?.payload;
  const raw = token?.['cognito:groups'] ?? token?.groups;
  const groups = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(',') : [];
  return (
    Number.isSafeInteger(profile?.id) &&
    profile.id > 0 &&
    profile.role === 'SUPER_ADMIN' &&
    profile.reportAccess?.restricted === false &&
    groups.some((role) => String(role).trim().toUpperCase() === 'SUPER_ADMIN')
  );
}

const heading = (value) => typeof value === 'string' && value.trim() && value.length <= 300;

// Validate the pair as a unit. The article position is used to take the editor to the first issue.
export function termsIssue(edition, t = (en) => en) {
  for (const lang of languages) {
    const doc = edition?.[lang];
    if (!heading(doc?.title) || !heading(doc.company))
      return {
        lang,
        message: t(
          'Enter a title and company of up to 300 characters each.',
          'Indiquez le titre et la société (300 caractères maximum chacun).'
        )
      };
    if (!Array.isArray(doc.articles) || !doc.articles.length || doc.articles.length > 150)
      return { lang, message: t('Keep 1 to 150 articles.', 'Conservez entre 1 et 150 articles.') };
    for (const [index, article] of doc.articles.entries()) {
      if (!heading(article?.title) || !article.paragraphs?.length)
        return {
          lang,
          index,
          message: t(
            'Enter an article title and at least one paragraph.',
            'Indiquez un titre et au moins un paragraphe.'
          )
        };
      for (const field of textFields) {
        const rows = article[field];
        if (field !== 'paragraphs' && rows == null) continue;
        if (
          !Array.isArray(rows) ||
          rows.length > 150 ||
          rows.some((line) => typeof line !== 'string' || !line.trim() || line.length > 12000)
        )
          return {
            lang,
            index,
            message: t(
              'Use up to 150 lines per field and 12,000 characters per line.',
              'Limitez chaque champ à 150 lignes de 12 000 caractères maximum.'
            )
          };
      }
    }
  }
  if (JSON.stringify(edition).length > 350000)
    return {
      message: t(
        'The combined publication exceeds 350,000 characters.',
        'Les deux documents dépassent ensemble 350 000 caractères.'
      )
    };
  return null;
}

export function checkedEdition(edition) {
  if (!Number.isSafeInteger(edition?.version) || edition.version < 1 || termsIssue(edition))
    throw new Error('Invalid terms edition');
  return edition;
}

// Clean only changed fields. A preview must never rewrite the untouched translation.
export function prepareTerms(draft, original) {
  const edition = { version: draft.version };
  for (const lang of languages) {
    const doc = draft[lang];
    const before = original[lang];
    if (doc === before) {
      edition[lang] = doc;
      continue;
    }
    const articles = doc.articles.map((item, index) => {
      const previous = before.articles[index];
      if (before.articles.includes(item)) return item;
      const article = { ...item };
      for (const key of textFields) {
        if (item[key] === previous?.[key]) continue;
        const lines = (item[key] || []).map((line) => line.trim()).filter(Boolean);
        if (key === 'paragraphs' || lines.length) article[key] = lines;
        else delete article[key];
      }
      return article;
    });
    edition[lang] = { ...doc, articles };
  }
  return edition;
}

export function sameTerms(left, right) {
  return languages.every((lang) => {
    const a = left[lang],
      b = right[lang];
    return (
      a.title === b.title &&
      a.company === b.company &&
      a.articles.length === b.articles.length &&
      a.articles.every((article, index) => {
        const other = b.articles[index];
        return (
          article.title === other.title &&
          textFields.every((key) => JSON.stringify(article[key] || []) === JSON.stringify(other[key] || []))
        );
      })
    );
  });
}
