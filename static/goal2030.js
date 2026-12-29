/* Local-only personal planning; the target and actual savings never leave this browser. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TesignGoal2030 = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const KEY = 'tesign.goal2030.v1';
  const START = '2027-01', END = '2030-07';
  const DEFAULTS = Object.freeze({target:0, saved:0, reserve:0, startRevenue:2000, basket:47,
    is:25, pfu:31.4, m2027:10, m2028:15, m2029:20, m2030:25,
    paidShare:50, conversion:2, roas:3, newShare:80});
  const limits = {target:[0,1e8],saved:[0,1e8],reserve:[0,1e8],startRevenue:[1,1e7],basket:[1,1e5],is:[0,99],pfu:[0,99],
    m2027:[0,100],m2028:[0,100],m2029:[0,100],m2030:[0,100],paidShare:[0,100],conversion:[0.01,100],roas:[0.01,1000],newShare:[0,100]};
  function clean(raw={}) {
    return Object.fromEntries(Object.entries(DEFAULTS).map(([k,v])=>{const n=Number(raw[k]); const [lo,hi]=limits[k];return [k,raw[k]!==undefined&&raw[k]!==''&&Number.isFinite(n)&&n>=lo&&n<=hi?n:v];}));
  }
  const periods = Array.from({length:43},(_,i)=>`${2027+Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}`);
  const sum = (rs,k)=>rs.reduce((s,r)=>s+r[k],0);
  function buildModel(raw) {
    const p=clean(raw), target=Math.max(0,p.target-p.saved), companyGoal=target/(1-p.pfu/100)+p.reserve;
    const calculate=r=>periods.map((month,i)=>{
      const year=Number(month.slice(0,4)), revenue=p.startRevenue*Math.pow(1+r,i), margin=p['m'+year]/100;
      const profit=revenue*margin, net=profit*(1-p.is/100), orders=Math.ceil(revenue/p.basket-1e-10);
      const paidOrders=orders*p.paidShare/100, ads=revenue*p.paidShare/100/p.roas;
      const visits=Math.ceil(orders/(p.conversion/100)), paidNew=paidOrders*p.newShare/100;
      return {month,year,revenue,margin,profit,net,orders,paidOrders,ads,visits,paidNew,
        cpa:paidOrders?ads/paidOrders:null,cac:paidNew?ads/paidNew:null,
        otherCostsMax:revenue-profit-ads};
    });
    if(!p.target)return {p,valid:false,reason:'Renseigne ton objectif personnel pour lancer la simulation.',rows:[]};
    if(companyGoal<=0)return {p,valid:false,reason:'Ton épargne saisie couvre déjà la cible : aucun effort supplémentaire requis.',rows:[]};
    if(sum(calculate(1),'net')<companyGoal)return {p,valid:false,reason:'Objectif hors limite de calcul. Augmente la marge ou le CA de départ.',rows:[]};
    let lo=-0.99, hi=1;
    if(sum(calculate(lo),'net')>=companyGoal)hi=lo;
    else for(let j=0;j<90;j++){const mid=(lo+hi)/2;if(sum(calculate(mid),'net')<companyGoal)lo=mid;else hi=mid;}
    const rows=calculate(hi), netTotal=sum(rows,'net'), reserveShare=Math.min(1,p.reserve/netTotal);
    let cumulative=p.saved;
    rows.forEach(r=>{
      r.reserved=r.net*reserveShare;
      r.personal=(r.net-r.reserved)*(1-p.pfu/100);cumulative+=r.personal;r.cumulative=cumulative;
    });
    const annual=[2027,2028,2029,2030].map(year=>{
      const rr=rows.filter(r=>r.year===year), n=rr.length;
      return {year,n,revenue:sum(rr,'revenue'),orders:sum(rr,'orders'),profit:sum(rr,'profit'),net:sum(rr,'net'),personal:sum(rr,'personal'),cumulative:rr.at(-1).cumulative,ads:sum(rr,'ads'),visits:sum(rr,'visits'),margin:rr[0].margin,avgRevenue:sum(rr,'revenue')/n,avgOrders:sum(rr,'orders')/n,avgNet:sum(rr,'net')/n,lastRevenue:rr.at(-1).revenue};
    });
    return {p,valid:true,rows,annual,growth:hi,annualGrowth:Math.pow(1+hi,12)-1,companyGoal,netTotal,
      totalRevenue:sum(rows,'revenue'),totalProfit:sum(rows,'profit'),totalOrders:sum(rows,'orders'),totalAds:sum(rows,'ads'),personalTotal:cumulative,negativeCostBudget:rows.some(r=>r.otherCostsMax<0)};
  }
  const known=v=>typeof v==='number'&&Number.isFinite(v);
  const money=(v,d=0)=>known(v)?new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:d,minimumFractionDigits:0}).format(v):'—';
  const number=(v,d=0)=>known(v)?new Intl.NumberFormat('fr-FR',{maximumFractionDigits:d}).format(v):'—';
  const pct=(v,d=1)=>known(v)?number(v*100,d)+' %':'—';
  const monthLabel=m=>new Intl.DateTimeFormat('fr-FR',{month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(m+'-01T12:00:00Z'));
  const fields=[['target','Objectif net personnel (€)',1000],['saved','Épargne personnelle déjà dédiée (€)',100],['reserve','Trésorerie à conserver en société (€)',1000],['startRevenue','CA HT de janvier 2027 (€)',100],['basket','Panier moyen HT (€)',0.01],['is','IS effectif (%)',0.1],['pfu','Fiscalité personnelle (%)',0.1],['m2027','Marge avant IS 2027 (%)',1],['m2028','Marge avant IS 2028 (%)',1],['m2029','Marge avant IS 2029 (%)',1],['m2030','Marge avant IS 2030 (%)',1],['paidShare','Part commandes issues du payant (%)',1],['conversion','Taux de conversion site (%)',0.1],['roas','ROAS cible HT',0.1],['newShare','Nouveaux clients parmi le payant (%)',1]];
  let state=clean(), model, actual={}, personalSnapshot=null, pane, overview, yearFilter='all', activeMonth=START;
  function $ (id) {return document.getElementById(id);}
  function metric(label,value,note=''){return `<article class="summary-metric"><span class="label">${label}</span><strong>${value}</strong><small>${note}</small></article>`;}
  function load() {
    let raw={};try{raw=JSON.parse(localStorage.getItem(KEY)||'{}')||{};personalSnapshot=JSON.parse(localStorage.getItem(KEY+'.snapshot')||'null');}catch(_){}
    // URL fragments are not sent to the server. They allow a private, prefilled link.
    if(location.hash.startsWith('#objectif2030?')){
      const q=new URLSearchParams(location.hash.split('?')[1]);for(const k of Object.keys(DEFAULTS))if(q.has(k))raw[k]=q.get(k);
      const revenue=Number(q.get('baselineRevenue')), orders=Number(q.get('baselineOrders')), asOf=q.get('baselineAsOf');
      if(q.has('baselineRevenue')&&q.has('baselineOrders')&&Number.isFinite(revenue)&&revenue>=0&&Number.isInteger(orders)&&orders>=0&&/^2026-\d\d-\d\d$/.test(asOf||'')){
        personalSnapshot={revenue,orders,asOf};try{localStorage.setItem(KEY+'.snapshot',JSON.stringify(personalSnapshot));}catch(_){}
      }
    }
    state=clean(raw);persist();
  }
  function persist(){try{localStorage.setItem(KEY,JSON.stringify(state));}catch(_){}}
  function init(el,overviewEl,open){
    pane=el;overview=overviewEl;load();
    overview.insertAdjacentHTML('afterbegin','<section class="g2030-overview panel"><div><span class="vision-tag">Objectif personnel 2030</span><h2 id="g2030OverviewTarget">Définir ton objectif personnel</h2><p id="g2030OverviewNote">Janvier 2027 à juillet 2030 · 43 mois</p></div><button id="g2030Open" type="button">Consulter la trajectoire</button></section>');
    $('g2030Open').onclick=open;
    el.innerHTML=`<section class="g2030-hero"><div><span class="vision-tag">Cap personnel · fin juillet 2030</span><h2 id="g2030Target">Objectif net personnel</h2><p>43 mois pour transformer la croissance de TESIGN en épargne personnelle, après charges et fiscalité.</p></div><div class="g2030-hero-side"><span>Montant réellement mis de côté</span><strong id="g2030Saved">—</strong><div class="g2030-progress" role="progressbar" aria-label="Épargne personnelle réelle" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i id="g2030Progress"></i></div><small id="g2030ProgressLabel">Saisir l'épargne réellement disponible.</small></div></section>
      <div id="g2030Kpis" class="summary-metrics g2030-kpis" aria-live="polite"></div>
      <div class="g2030-layout"><section class="panel g2030-chartpanel"><div class="g2030-title"><div><h3>Trajectoire de l'épargne personnelle</h3><p>Montant net simulé, après IS et fiscalité personnelle. Ce n'est pas le solde de ton compte.</p></div><label>Indicateur<select id="g2030ChartMetric"><option value="cumulative">Épargne cumulée</option><option value="revenue">CA HT / mois</option><option value="orders">Commandes / mois</option></select></label></div><div id="g2030Chart"></div><p id="g2030ChartReadout" class="chart-readout" aria-live="polite"></p></section>
      <aside class="panel g2030-baseline"><h3>Point de départ constaté</h3><p>Shopify 2026 · dernières données disponibles</p><div id="g2030Baseline">Historique en cours de chargement.</div><p>Les ventes constatées sont affichées séparément des objectifs HT. Une marge réelle inconnue ne vaut pas zéro.</p></aside></div>
      <section class="panel g2030-section"><div class="g2030-title"><div><h3>Objectifs annuels</h3><p>Le bénéfice net société est après IS, avant distribution personnelle.</p></div></div><div class="g2030-scroll"><table id="g2030Annual" class="g2030-table"></table></div></section>
      <section class="panel g2030-section"><div class="g2030-title"><div><h3>Plan mois par mois</h3><p>CA HT, ventes, rentabilité et acquisition · janvier 2027 à juillet 2030</p></div><div class="g2030-actions"><label>Année<select id="g2030Year"><option value="all">Toutes</option>${[2027,2028,2029,2030].map(y=>`<option value="${y}">${y}</option>`).join('')}</select></label><button type="button" id="g2030Export">Exporter CSV</button></div></div>
      <div id="g2030MonthDetail" class="g2030-month-detail"></div><div class="g2030-scroll g2030-month-scroll"><table id="g2030Monthly" class="g2030-table"></table></div><p class="g2030-foot">Sélectionne un mois pour voir son objectif de performance. Les commandes et visites sont arrondies au supérieur. Le CA Shopify réel* inclut le port et les taxes éventuellement collectées ; il n’est pas assimilé au CA HT cible. CPA = coût par commande payante ; CAC = coût par nouveau client payant estimé.</p></section>
      <section class="panel g2030-section"><div class="g2030-title"><div><h3>Hypothèses modifiables</h3><p>Enregistrées uniquement dans ce navigateur. Aucun budget réel, aucune vente ni aucun compte bancaire n'est modifié.</p></div><button type="button" id="g2030Reset">Réinitialiser les hypothèses</button></div><div class="g2030-inputs">${fields.map(([id,label,step])=>`<label>${label}<input type="number" id="g2030-${id}" min="${limits[id][0]}" max="${limits[id][1]}" step="${step}" inputmode="decimal"></label>`).join('')}</div><p id="g2030Warning" role="status" class="g2030-warning"></p></section>
      <section class="g2030-method"><h3>Méthode et limites</h3><ul><li>La progression mensuelle est résolue pour atteindre la cible nette à fin juillet 2030, avec les marges annuelles saisies. Les marges avant IS doivent couvrir tous les coûts : production, expédition, acquisition, frais fixes, rémunération éventuelle et autres charges.</li><li>Scénario de future société à l'IS ; taux de référence 2026 (IS normal 25 %, PFU 31,4 %), à confirmer selon le statut et les lois applicables en 2030. <a href="https://entreprendre.service-public.gouv.fr/vosdroits/F23575" target="_blank" rel="noopener">IS</a> · <a href="https://entreprendre.service-public.gouv.fr/vosdroits/F36215" target="_blank" rel="noopener">Fiscalité SASU</a>.</li><li>Le budget Meta est une hypothèse : part payante du CA HT / ROAS cible HT. Le CPA et le CAC utilisent des commandes et une part de nouveaux clients hypothétiques, pas l'attribution réelle de Meta. Le taux de conversion est un objectif site, pas une mesure constatée.</li><li>L'épargne simulée n'est pas immédiatement distribuable : besoin en fonds de roulement, réserve légale, pertes, délais de clôture et dividendes doivent être validés en amont. L'objectif ne doit pas compromettre TESIGN.</li></ul></section>`;
    function fill(){fields.forEach(([k])=>{$('g2030-'+k).value=k==='basket'?Number(state[k].toFixed(2)):state[k];});}
    fill();
    fields.forEach(([k])=>{$('g2030-'+k).addEventListener('change',()=>{state=clean({...state,[k]:$('g2030-'+k).value});persist();fill();render();});});
    $('g2030Reset').onclick=()=>{state=clean({...DEFAULTS,target:state.target,saved:state.saved});persist();fill();render();};
    $('g2030Year').onchange=e=>{yearFilter=e.target.value;activeMonth=yearFilter==='all'?START:yearFilter+'-01';renderMonthly();renderDetail();};
    $('g2030ChartMetric').onchange=drawChart;
    $('g2030Export').onclick=exportCSV;
    $('g2030Monthly').addEventListener('click',e=>{const b=e.target.closest('[data-g2030-month]');if(!b)return;activeMonth=b.dataset.g2030Month;renderDetail();renderMonthly();});
    render();
  }
  function renderActual(d){actual=d||{};if(pane)renderBaseline();if(pane&&model?.valid)renderMonthly();}
  function actualRows(){return Array.isArray(actual.chart_history?.monthly)?actual.chart_history.monthly:[];}
  function renderBaseline(){
    const rows=actualRows().filter(r=>typeof r.period==='string'&&r.period.startsWith('2026-'));
    const sourceUntil=actual.chart_history?.period?.until;
    // A privately supplied dated Shopify snapshot is preferable to a stale API history.
    if(personalSnapshot&&known(personalSnapshot.revenue)&&known(personalSnapshot.orders)&&/^2026-\d\d-\d\d$/.test(personalSnapshot.asOf||'')&&(!rows.length||!sourceUntil||sourceUntil<personalSnapshot.asOf)){
      const s=personalSnapshot;$('g2030Baseline').innerHTML=`<dl><div><dt>Ventes Shopify (port inclus)</dt><dd>${money(s.revenue,2)}</dd></div><div><dt>Commandes</dt><dd>${number(s.orders)}</dd></div><div><dt>Panier moyen constaté</dt><dd>${money(s.orders?s.revenue/s.orders:null,2)}</dd></div><div><dt>Relevé Shopify au</dt><dd>${s.asOf.split('-').reverse().join('/')}</dd></div></dl><p>Relevé daté conservé localement : les données de l'API sont plus anciennes ou indisponibles.</p>`;return;
    }
    if(!rows.length){$('g2030Baseline').textContent='Historique Shopify indisponible. Le scénario reste calculable indépendamment.';return;}
    const revenue=rows.every(r=>known(r.revenue))?sum(rows,'revenue'):null, orders=rows.every(r=>known(r.orders))?sum(rows,'orders'):null;
    $('g2030Baseline').innerHTML=`<dl><div><dt>Ventes Shopify (port inclus)</dt><dd>${money(revenue,2)}</dd></div><div><dt>Commandes</dt><dd>${number(orders)}</dd></div><div><dt>Panier moyen constaté</dt><dd>${money(known(revenue)&&orders?revenue/orders:null,2)}</dd></div><div><dt>Couverture</dt><dd>${number(rows.length)} mois${/^\d{4}-\d\d-\d\d$/.test(sourceUntil||'')?' · '+sourceUntil.split('-').reverse().join('/'):''}</dd></div></dl>`;
  }
  function render(){
    model=buildModel(state);const p=model.p;
    $('g2030Target').textContent=p.target?money(p.target)+' nets sur mon compte personnel':'Objectif net personnel';
    $('g2030OverviewTarget').textContent=p.target?money(p.target)+' nets sur ton compte personnel':'Définir ton objectif personnel';
    $('g2030OverviewNote').textContent=p.target?'Échéance : fin juillet 2030 · '+money(p.saved)+' déjà mis de côté · objectifs mensuels':'Janvier 2027 à juillet 2030 · 43 mois';
    const progress=p.target?Math.min(100,p.saved/p.target*100):0;
    $('g2030Saved').textContent=money(p.saved);$('g2030Progress').style.width=progress+'%';$('g2030Progress').parentElement.setAttribute('aria-valuenow',String(progress));$('g2030ProgressLabel').textContent=number(progress,1)+' % de l’objectif personnel (saisie manuelle)';
    const warning=$('g2030Warning');warning.textContent=model.valid?(model.negativeCostBudget?'Attention : les dépenses publicitaires et la marge saisies absorbent plus que le CA. Revoir les hypothèses.':'Trajectoire indicative : les objectifs de marge et d’acquisition ne sont pas des résultats réels.') : model.reason;
    $('g2030Export').disabled=!model.valid;
    if(!model.valid){$('g2030Kpis').innerHTML=metric('Simulation','À renseigner',model.reason);['g2030Annual','g2030Monthly','g2030MonthDetail','g2030Chart','g2030ChartReadout'].forEach(id=>$(id).innerHTML='');renderBaseline();return;}
    $('g2030Kpis').innerHTML=[metric('CA HT cumulé',money(model.totalRevenue),'Objectif commercial sur 43 mois'),metric('Bénéfice net société',money(model.netTotal),'Après IS · avant distribution'),metric('Croissance mensuelle',pct(model.growth,2),'CA HT · '+pct(model.annualGrowth,0)+' sur douze mois'),metric('Commandes cumulées',number(model.totalOrders),'Panier moyen HT : '+money(p.basket,2))].join('');
    $('g2030Annual').innerHTML='<thead><tr><th>Année</th><th>CA HT</th><th>CA / mois</th><th>Commandes</th><th>Cmd / mois</th><th>Marge avant IS</th><th>Bénéfice avant IS</th><th>Net société</th><th>Net société / mois</th><th>Épargne nette cumulée</th></tr></thead><tbody>'+model.annual.map(y=>`<tr><th scope="row">${y.year}${y.n<12?' (7 mois)':''}</th><td>${money(y.revenue)}</td><td>${money(y.avgRevenue)}</td><td>${number(y.orders)}</td><td>${number(y.avgOrders)}</td><td>${pct(y.margin)}</td><td>${money(y.profit)}</td><td>${money(y.net)}</td><td>${money(y.avgNet)}</td><td class="g2030-green">${money(y.cumulative)}</td></tr>`).join('')+'</tbody>';
    renderBaseline();drawChart();renderDetail();renderMonthly();
  }
  function renderDetail(){if(!model?.valid)return;const r=model.rows.find(x=>x.month===activeMonth)||model.rows[0];$('g2030MonthDetail').innerHTML=`<div class="g2030-month-heading"><strong>${monthLabel(r.month)}</strong><span>Objectif du mois</span></div><div class="g2030-detail-grid">${metric('CA HT',money(r.revenue),number(r.orders)+' commandes')}${metric('Bénéfice avant IS',money(r.profit),pct(r.margin)+' de marge')}${metric('Net société après IS',money(r.net),money(r.personal)+' net personnel simulé')}${metric('Trafic nécessaire',number(r.visits)+' visites',pct(model.p.conversion/100)+' de conversion cible')}${metric('Budget Meta indicatif',money(r.ads),number(r.paidOrders)+' commandes payantes estimées')}${metric('CPA / CAC cible',money(r.cpa,2)+' / '+money(r.cac,2),'ROAS HT : '+number(model.p.roas,2)+' · '+pct(model.p.newShare/100)+' nouveaux clients parmi le payant')}</div>`;}
  function renderMonthly(){if(!model?.valid)return;const observed=new Map(actualRows().map(r=>[r.period,r]));const rows=model.rows.filter(r=>yearFilter==='all'||String(r.year)===yearFilter);
    $('g2030Monthly').innerHTML='<thead><tr><th>Mois</th><th>CA HT cible</th><th>Cmd cible</th><th>Marge avant IS</th><th>Bénéf. avant IS</th><th>Net société</th><th>Net personnel simulé</th><th>Épargne nette cumulée</th><th>Conversion cible</th><th>Visites nécessaires</th><th>Part payante</th><th>ROAS HT</th><th>Budget pub</th><th>CPA cible</th><th>CAC cible</th><th>CA Shopify réel*</th><th>Cmd réelles</th></tr></thead><tbody>'+rows.map(r=>{const a=observed.get(r.month);return `<tr class="${r.month===activeMonth?'g2030-selected':''}"><th scope="row"><button type="button" data-g2030-month="${r.month}" aria-pressed="${r.month===activeMonth}">${monthLabel(r.month)}</button></th><td>${money(r.revenue)}</td><td>${number(r.orders)}</td><td>${pct(r.margin)}</td><td>${money(r.profit)}</td><td>${money(r.net)}</td><td>${money(r.personal)}</td><td class="g2030-green">${money(r.cumulative)}</td><td>${number(model.p.conversion,1)} %</td><td>${number(r.visits)}</td><td>${number(model.p.paidShare)} %</td><td>${number(model.p.roas,2)}</td><td>${money(r.ads)}</td><td>${money(r.cpa,2)}</td><td>${money(r.cac,2)}</td><td>${money(a?.revenue,2)}${a&&a.days!==new Date(Date.UTC(r.year,Number(r.month.slice(5)),0)).getUTCDate()?' (partiel)':''}</td><td>${number(a?.orders)}</td></tr>`;}).join('')+'</tbody>';
  }
  function drawChart(){if(!model?.valid)return;const k=$('g2030ChartMetric').value, rs=model.rows, W=850,H=265,L=82,R=24,T=20,B=40, max=Math.max(1,...rs.map(r=>r[k]))*1.08,x=i=>L+(W-L-R)*i/(rs.length-1),y=v=>H-B-v/max*(H-T-B),fmt=k==='orders'?number:money;
    let svg=`<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Progression mensuelle simulée">`;
    for(let i=0;i<5;i++){const v=max*i/4;svg+=`<line x1="${L}" x2="${W-R}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e6df"/><text x="${L-10}" y="${y(v)+4}" text-anchor="end" font-size="11" fill="#666e67">${fmt(v)}</text>`;}
    const path=rs.map((r,i)=>`${i?'L':'M'}${x(i)},${y(r[k])}`).join(' ');svg+=`<path d="${path} L${x(rs.length-1)},${y(0)} L${x(0)},${y(0)} Z" fill="#e2ede5"/><path d="${path}" stroke="#315f4d" stroke-width="3" fill="none"/>`;
    rs.forEach((r,i)=>{if(i%6===0||i===rs.length-1)svg+=`<text x="${x(i)}" y="${H-12}" text-anchor="middle" font-size="10" fill="#666e67">${monthLabel(r.month)}</text>`;svg+=`<circle cx="${x(i)}" cy="${y(r[k])}" r="2.5" fill="#315f4d"/><rect class="chart-hit" data-g2030-chart-index="${i}" x="${x(i)-9}" y="${T}" width="18" height="${H-T-B}" tabindex="0" aria-label="${monthLabel(r.month)} : ${fmt(r[k])}"><title>${monthLabel(r.month)} : ${fmt(r[k])}</title></rect>`;});
    $('g2030Chart').innerHTML=svg+'</svg>';$('g2030ChartReadout').textContent='Fin de période : '+fmt(rs.at(-1)[k])+' · scénario, pas une valeur réelle.';
    $('g2030Chart').querySelectorAll('[data-g2030-chart-index]').forEach(hit=>{for(const t of ['focus','mouseenter','click'])hit.addEventListener(t,()=>{const r=rs[Number(hit.dataset.g2030ChartIndex)];$('g2030ChartReadout').textContent=monthLabel(r.month)+' : '+fmt(r[k]);});});
  }
  function exportCSV(){if(!model?.valid)return;const p=model.p,rows=[['Mois','CA HT','Commandes','Marge avant IS (%)','Bénéfice avant IS','Net société','Net personnel simulé','Épargne cumulée','Conversion cible (%)','Visites','Part payante (%)','ROAS HT','Budget publicitaire','CPA HT','CAC HT']];model.rows.forEach(r=>rows.push([r.month,r.revenue,r.orders,r.margin*100,r.profit,r.net,r.personal,r.cumulative,p.conversion,r.visits,p.paidShare,p.roas,r.ads,r.cpa,r.cac]));const csv='\ufeff'+rows.map(r=>r.map(v=>typeof v==='number'?v.toFixed(2).replace('.',','):v??'').join(';')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='TESIGN-objectifs-2030.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return {buildModel,clean,init,renderActual,DEFAULTS,START,END};
});
