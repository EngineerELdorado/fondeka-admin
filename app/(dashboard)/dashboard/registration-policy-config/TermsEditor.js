'use client';

import { useEffect, useRef, useState } from 'react';
import { useLocale } from '@/contexts/LocaleContext';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/lib/api';
import {
  canEditTerms,
  checkedEdition,
  languages,
  prepareTerms,
  sameTerms,
  termsIssue,
  textFields
} from '@/lib/terms-of-use';
import s from './policy.module.css';

const names = { en: 'English', fr: 'Français' };
const website = 'https://www.fondeka.com/end-user-agreement?lang=';

function download(edition, draft) {
  const blob = new Blob([JSON.stringify(edition, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = 'terms-of-use-' + (draft ? 'draft-from-' : '') + 'v' + edition.version + '.json';
  try {
    link.click();
  } finally {
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }
}

export default function TermsEditor() {
  const { adminProfile, session } = useAuth();
  const { locale } = useLocale();
  const t = (en, fr) => (locale === 'fr' ? fr : en);
  const [lang, setLang] = useState(locale === 'fr' ? 'fr' : 'en');
  const [draft, setDraft] = useState(null);
  const [original, setOriginal] = useState(null);
  const [index, setIndex] = useState(0);
  const [preview, setPreview] = useState(null);
  const [operation, setOperation] = useState(null);
  const busy = operation !== null;
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const pending = useRef(false);
  const top = useRef(null);
  const reader = useRef(null);
  const dirty = draft && !sameTerms(draft, original);
  const allowed = canEditTerms(adminProfile, session);

  useEffect(() => {
    if (!dirty || !allowed || typeof window === 'undefined') return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, allowed]);

  if (!allowed) return null;
  const doc = (preview || draft)?.[lang];
  const article = doc?.articles[index];
  const showTop = () => top.current?.scrollIntoView({ block: 'start' });
  const discard = () =>
    !dirty ||
    window.confirm(
      t(
        'Discard your unpublished edits in both languages?',
        'Abandonner les modifications non publiées dans les deux langues ?'
      )
    );

  function change(patch) {
    setNotice('');
    setError('');
    setDraft({ ...draft, [lang]: { ...doc, ...patch } });
  }
  function changeArticle(patch) {
    change({ articles: doc.articles.map((item, i) => (i === index ? { ...item, ...patch } : item)) });
  }
  function prepareReview() {
    const next = prepareTerms(draft, original);
    const issue = termsIssue(next, t);
    if (issue) {
      if (issue.lang) {
        setLang(issue.lang);
        setIndex(issue.index ?? 0);
      }
      setError(
        [names[issue.lang], issue.index != null && 'Article ' + (issue.index + 1), issue.message]
          .filter(Boolean)
          .join(' · ')
      );
    } else if (sameTerms(next, original)) {
      setError(
        t(
          'The text is unchanged after removing empty lines.',
          'Le texte reste identique après suppression des lignes vides.'
        )
      );
    } else {
      setError('');
      setPreview(next);
    }
    showTop();
  }

  async function request(publish = false) {
    if (pending.current || (publish ? !preview || conflict || !dirty : !discard())) return;
    pending.current = true;
    setOperation(publish ? 'publish' : 'load');
    setError('');
    setNotice('');
    try {
      const result = checkedEdition(
        await (publish ? api.registrationPolicyConfig.publishTerms(preview) : api.registrationPolicyConfig.terms())
      );
      if (publish && (result.version !== preview.version + 1 || !sameTerms(result, preview))) {
        throw new Error('Unconfirmed edition');
      }
      if (!draft) setLang(locale === 'fr' ? 'fr' : 'en');
      setOriginal(result);
      setDraft(result);
      setConflict(false);
      setPreview(null);
      setIndex(0);
      if (publish)
        setNotice(
          t(
            'Published in both languages. Compare the website version with Read in the app.',
            'Les deux langues sont publiées. Comparez la version du site avec celle de la vue Lire dans l’application.'
          )
        );
    } catch (e) {
      if (publish && e?.status === 409) {
        setConflict(true);
      } else if (e?.status === 403) {
        setError(t('You need unrestricted Super Admin access.', 'L’accès Super Admin sans restriction est requis.'));
      } else if (publish && e?.status === 400) {
        setError(
          t(
            'The server rejected the text. Check both documents before publishing.',
            'Le serveur a refusé le texte. Vérifiez les deux documents avant publication.'
          )
        );
      } else {
        setError(
          publish
            ? t(
                'Publication unconfirmed. Download the draft and reload to check the latest edition.',
                'Publication non confirmée. Téléchargez le brouillon puis rechargez pour vérifier la version publiée.'
              )
            : t(
                'Could not load the current terms. Try again.',
                'Impossible de charger les conditions actuelles. Réessayez.'
              )
        );
      }
    } finally {
      pending.current = false;
      setOperation(null);
      if (publish) showTop();
    }
  }

  return (
    <section ref={top} className={'card ' + s.panel}>
      <div className={s.line}>
        <div className={s.heading}>
          <div className={s.icon} aria-hidden="true">
            <svg
              width="21"
              height="21"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5M8 9h2" />
            </svg>
          </div>
          <div>
            <h2>
              {t('Terms of Use', 'Conditions générales d’utilisation')}
              {draft && <span className={s.badge}>v{draft.version}</span>}
            </h2>
            <p>
              {t('One publication for the website and app.', 'Une publication commune au site et à l’application.')}
            </p>
          </div>
        </div>
        <div className={s.actions}>
          <button
            type="button"
            className={draft ? 'btn-neutral btn-sm' : 'btn-primary'}
            disabled={busy}
            onClick={() => request()}
          >
            {operation === 'load'
              ? t('Loading…', 'Chargement…')
              : draft
                ? t('Reload', 'Recharger')
                : t('Edit terms', 'Modifier les conditions')}
          </button>
          {draft && (
            <button
              type="button"
              className="btn-neutral btn-sm"
              disabled={busy}
              onClick={() => {
                if (!discard()) return;
                setDraft(null);
                setOriginal(null);
                setPreview(null);
                setNotice('');
                setConflict(false);
                setError('');
              }}
            >
              {t('Close', 'Fermer')}
            </button>
          )}
        </div>
      </div>
      {notice && (
        <div role="status" className={s.success}>
          {notice}
        </div>
      )}
      {conflict && (
        <div className={s.warning} role="alert">
          <strong>{t('A newer edition exists.', 'Une version plus récente existe.')}</strong>{' '}
          {t(
            'Copy your changes or download the draft before reloading. Reapply them to the new edition and preview again.',
            'Copiez vos modifications ou téléchargez le brouillon avant de recharger. Reportez-les sur la nouvelle version, puis vérifiez l’aperçu.'
          )}
        </div>
      )}
      {error && (
        <div role="alert" className={s.error}>
          {error}
        </div>
      )}
      {doc && (
        <fieldset className={s.editor} disabled={busy}>
          <div className={s.line}>
            <div className={s.languages} role="group" aria-label={t('Document language', 'Langue du document')}>
              {languages.map((code) => (
                <button
                  type="button"
                  lang={code}
                  key={code}
                  aria-pressed={lang === code}
                  onClick={() => {
                    setLang(code);
                    setIndex(Math.min(index, draft[code].articles.length - 1));
                  }}
                >
                  {names[code]}
                </button>
              ))}
            </div>
            <div className={s.actions}>
              <span>{t('Website', 'Site web')}</span>
              {languages.map((code) => (
                <a key={code} lang={code} href={website + code} rel="noopener noreferrer" target="_blank">
                  {names[code]} <span aria-hidden="true">↗</span>
                </a>
              ))}
              <button type="button" className="btn-neutral btn-sm" onClick={() => download(preview || draft, dirty)}>
                {dirty
                  ? t('Download draft', 'Télécharger le brouillon')
                  : t('Download edition', 'Télécharger la version')}
              </button>
            </div>
          </div>
          {preview ? (
            <>
              <div className={s.line}>
                <h3>{t('Preview changes', 'Aperçu des modifications')}</h3>
                <select
                  className={s.jump}
                  key={lang}
                  aria-label={t('Jump to article', 'Aller à l’article')}
                  defaultValue=""
                  onChange={(event) => {
                    const container = reader.current;
                    const target = container.querySelectorAll('section')[Number(event.target.value)];
                    if (event.target.value === '') container.scrollTop = 0;
                    else
                      container.scrollTop +=
                        target.getBoundingClientRect().top - container.getBoundingClientRect().top - 16;
                  }}
                >
                  <option value="">{t('Beginning of document', 'Début du document')}</option>
                  {doc.articles.map((item, i) => (
                    <option key={i} value={i}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
              {(preview.en.articles.length !== preview.fr.articles.length ||
                preview.en.company !== preview.fr.company) && (
                <div className={s.warning} role="status">
                  {t(
                    'Check the company and article counts before publishing.',
                    'Vérifiez la société et le nombre d’articles avant publication.'
                  )}
                  {languages.map((code) => (
                    <div key={code}>
                      {names[code]} · {preview[code].company} · {preview[code].articles.length} articles
                    </div>
                  ))}
                </div>
              )}
              <article ref={reader} className={s.reader} lang={lang} key={lang} tabIndex={0} aria-label={doc.title}>
                <h2>{doc.title}</h2>
                <p>{doc.company}</p>
                {doc.articles.map((item, i) => (
                  <section key={i}>
                    <h3>{item.title}</h3>
                    {item.paragraphs.map((text, j) => (
                      <p key={j}>{text}</p>
                    ))}
                    {!!item.steps?.length && (
                      <ol>
                        {item.steps.map((text, j) => (
                          <li key={j}>{text}</li>
                        ))}
                      </ol>
                    )}
                    {item.afterSteps?.map((text, j) => (
                      <p key={j}>{text}</p>
                    ))}
                  </section>
                ))}
              </article>
              <div className={s.line}>
                <button
                  type="button"
                  className="btn-neutral"
                  onClick={() => {
                    setPreview(null);
                    showTop();
                  }}
                >
                  {t('Back to editing', 'Revenir à la modification')}
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy || conflict || !dirty}
                  onClick={() => request(true)}
                >
                  {operation === 'publish'
                    ? t('Publishing…', 'Publication…')
                    : t('Publish both languages', 'Publier les deux langues')}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className={s.columns}>
                <label>
                  {t('Document title', 'Titre du document')}
                  <input
                    lang={lang}
                    maxLength={300}
                    value={doc.title}
                    onChange={(e) => change({ title: e.target.value })}
                  />
                </label>
                <label>
                  {t('Company', 'Société')}
                  <input
                    lang={lang}
                    maxLength={300}
                    value={doc.company}
                    onChange={(e) => change({ company: e.target.value })}
                  />
                </label>
              </div>
              <div className={s.navigator}>
                <label>
                  Article · {index + 1} / {doc.articles.length}
                  <select lang={lang} value={index} onChange={(e) => setIndex(Number(e.target.value))}>
                    {doc.articles.map((item, i) => (
                      <option key={i} value={i}>
                        {item.title || '#' + (i + 1)}
                      </option>
                    ))}
                  </select>
                </label>
                <div className={s.actions}>
                  <button
                    type="button"
                    className="btn-neutral"
                    disabled={doc.articles.length >= 150}
                    onClick={() => {
                      change({ articles: [...doc.articles, { title: '', paragraphs: [''] }] });
                      setIndex(doc.articles.length);
                    }}
                  >
                    {t('Add article', 'Ajouter un article')}
                  </button>
                  <button
                    type="button"
                    className="btn-neutral"
                    disabled={doc.articles.length === 1}
                    onClick={() => {
                      if (
                        !window.confirm(
                          names[lang] +
                            ' · ' +
                            (article.title || '#' + (index + 1)) +
                            '\n' +
                            t(
                              'Remove this article from this language only?',
                              'Retirer cet article dans cette langue uniquement ?'
                            )
                        )
                      )
                        return;
                      change({ articles: doc.articles.filter((_, i) => i !== index) });
                      setIndex(Math.max(0, index - 1));
                    }}
                  >
                    {t('Remove article', 'Retirer l’article')}
                  </button>
                </div>
              </div>
              <label>
                {t('Article title', 'Titre de l’article')}
                <input
                  lang={lang}
                  maxLength={300}
                  value={article.title}
                  onChange={(e) => changeArticle({ title: e.target.value })}
                />
              </label>
              <div className={s.textFields}>
                <small>
                  {t(
                    'Use plain text, one paragraph or numbered item per line.',
                    'Texte brut, un paragraphe ou élément numéroté par ligne.'
                  )}
                </small>
                {textFields.map((key, i) => (
                  <label key={lang + index + key}>
                    {
                      [
                        t('Paragraphs', 'Paragraphes'),
                        t('Numbered list', 'Liste numérotée'),
                        t('After the list', 'Après la liste')
                      ][i]
                    }
                    <textarea
                      lang={lang}
                      rows={i === 0 ? 6 : 2}
                      value={(article[key] || []).join('\n')}
                      onChange={(e) => changeArticle({ [key]: e.target.value.split('\n') })}
                    />
                  </label>
                ))}
              </div>
              <div className={s.line}>
                <small>
                  {t(
                    'Unpublished edits are lost when you leave this page.',
                    'Les modifications non publiées seront perdues en quittant cette page.'
                  )}
                </small>
                <button type="button" className="btn-primary" onClick={prepareReview} disabled={!dirty}>
                  {t('Preview changes', 'Aperçu des modifications')}
                </button>
              </div>
            </>
          )}
        </fieldset>
      )}
    </section>
  );
}
