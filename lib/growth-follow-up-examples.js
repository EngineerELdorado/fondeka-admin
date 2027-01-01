import { offers, templateSteps } from './growth-follow-ups';

// An offline, self-contained December example. Never embed a saved plan, links or account data.
export function exampleHtml() {
  const examples = ['API_ACCESS', 'BUSINESS_API', 'BUY_CARD', 'RESELLER', 'BILL_PAYMENT', 'BILL_PRODUCT'].map(
    (goal) => {
      const billCode = goal === 'BILL_PRODUCT' ? 'CANAL_PLUS_RWANDA' : null;
      const steps = templateSteps({ enabled: ['PUSH', 'ANNOUNCEMENT'] }, goal, billCode);
      return {
        names: offers[goal] ?? ['Canal+ Rwanda', 'Canal+ Rwanda'],
        steps: steps.map(({ day, channel, messages }) => ({
          day,
          channel,
          messages: Object.fromEntries(
            Object.entries(messages).map(([lang, { subject, body }]) => [lang, { subject, body }])
          )
        }))
      };
    }
  );

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fondeka · Follow-up messages</title>
<style>
*{box-sizing:border-box}body{color:#122e2b;margin:0;font:16px/1.53 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:#f3f6f3}main{max-width:980px;margin:auto;padding:28px 5% 60px}header,.controls{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.brand{font-size:21px;letter-spacing:-.8px;font-weight:780}small,.quiet{color:#526a64}button,select{font:inherit;cursor:pointer;background:#fff;color:inherit;border:1px solid #c7d7d0;border-radius:10px;padding:.54em .85em}button[aria-pressed=true]{background:#104c40;color:#fff;border-color:#104c40}h1{font-size:clamp(28px,5vw,43px);line-height:1.13;letter-spacing:-1.6px;margin:32px 0 15px}p{margin:0 0 16px}.controls{position:sticky;top:0;padding:16px 0;background:#f3f6f3;border-bottom:1px solid #ceded8;margin-bottom:20px}select{font-weight:620;max-width:100%}article{display:grid;grid-template-columns:144px minmax(0,1fr);gap:18px;margin:13px 0;background:white;border-radius:14px;padding:24px;border:1px solid #dfe8e4;break-inside:avoid}h2{font-size:1.16em;line-height:1.34;margin:0 0 9px;letter-spacing:-.25px}
article p{margin:0;color:#2b423e;white-space:pre-wrap}aside strong{display:block;color:#115043;font-size:1.05em}.kind{font-weight:600;display:inline-block;font-size:13px;background:#d5eee3;border-radius:7px;padding:3px 9px;color:#0b5743;margin-top:8px}.kind.push{background:#e8eaff;color:#41448a}.note{font-size:14px;line-height:1.5;border-left:3px solid #279176;padding-left:14px;margin:18px 0}
@media(max-width:610px){article{display:block;padding:18px}aside{display:flex;align-items:center;gap:12px;margin-bottom:12px}.kind{margin:0}.controls{position:static}select{width:100%}}@media print{body{background:white}main{padding:0}.controls{position:static}button{display:none}article{border-color:#ccc}}
</style>
</head>
<body>
<main><header><span class="brand">Fondeka</span><div><button id="en" lang="en">English</button> <button id="fr" lang="fr">Français</button></div></header>
<h1 id="heading"></h1><p class="quiet" id="intro"></p>
<div class="controls"><select id="offer"></select><small id="count"></small></div>
<p class="note" id="guard"></p><section id="items"></section><small id="end"></small></main>
<noscript>Enable JavaScript to view the examples. Activez JavaScript pour consulter les exemples.</noscript>
<script>
const data = ${JSON.stringify(examples).replaceAll('<', '\\u003c')};
const get=id=>document.getElementById(id);
let language='en', selected=0;
function show(){
  const fr=language==='fr',t=(en,translated)=>fr?translated:en;
  document.documentElement.lang=language;
  get('en').setAttribute('aria-pressed',String(!fr));
  get('fr').setAttribute('aria-pressed',String(fr));
  get('heading').textContent=t('Six months of follow-ups','Six mois de relances');
  get('intro').textContent=t('December 2026 signup example. Your saved plan may use different wording. Choose an offer to review the subject and message for each step.','Exemple pour les inscriptions de décembre 2026. Le texte de votre plan peut varier. Choisissez une offre pour consulter les titres et les messages.');
  get('offer').setAttribute('aria-label',t('Offer','Offre'));
  get('offer').replaceChildren(...data.map((item,i)=>new Option(item.names[fr?1:0],i)));
  get('offer').value=String(selected);
  get('count').textContent=t('9 opportunities · January to June 2027','9 occasions · janvier à juin 2027');
  get('guard').textContent=t('Eligibility is checked before each step. Stop on activation or opt-out. Allow at least 72 hours between contacts and up to four contacts in 30 days. Three unanswered pushes trigger a pause of at least 30 days and require fresh interest.','Éligibilité vérifiée à chaque étape. Arrêt après activation ou désabonnement. Au moins 72 h entre les contacts et quatre maximum sur 30 jours. Après trois push sans réponse, pause de 30 jours minimum et nouvel intérêt requis.');
  const node=(tag,text,cl='')=>{let el=document.createElement(tag);el.className=cl;el.textContent=text;return el;};
  get('items').replaceChildren(...data[selected].steps.map(step=>{
    const article=node('article',''),when=node('aside',''),copy=node('div',''),m=step.messages[language];
    const date=new Date(Date.UTC(2027,0,1+step.day)).toLocaleDateString(language,{day:'numeric',month:'long',timeZone:'UTC'});
    when.append(node('strong',date),node('small',t('Day ','Jour ')+step.day),node('br',''),node('span',step.channel==='PUSH'?t('Push + announcement','Push + annonce'):t('Private announcement','Annonce privée'),'kind '+step.channel.toLowerCase()));
    copy.append(node('h2',m.subject),node('p',m.body));article.append(when,copy);return article;
  }));
  get('end').textContent=t('Each push includes a private copy in the app. This preview sends nothing.','Chaque push inclut une copie privée dans l’application. Cet aperçu ne déclenche aucun envoi.');
}
get('offer').onchange=e=>{selected=Number(e.target.value);show();};
for(const lang of ['en','fr'])get(lang).onclick=()=>{language=lang;show();};
show();
</script>
</body>
</html>
`;
}
