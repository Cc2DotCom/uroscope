/* Claude dışı (bağımsız web/PWA) çalışma katmanı: window.claude yoksa devreye girer. */
(function(){
if (window.claude) return;
const EU='https://eutils.ncbi.nlm.nih.gov/entrez/eutils/';
const LS={get(k,f){try{const v=localStorage.getItem(k);return v?JSON.parse(v):f}catch(e){return f}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
/* NCBI: anahtarsız en fazla 3 istek/sn */
let last=0,chain=Promise.resolve();
function eu(path,params,asText){const u=new URL(EU+path);Object.entries(params).forEach(([k,v])=>{if(v!==undefined&&v!==null&&v!=='')u.searchParams.set(k,v)});u.searchParams.set('tool','uroloji_pwa');
  const run=async()=>{const w=Math.max(0,last+380-Date.now());if(w)await new Promise(r=>setTimeout(r,w));last=Date.now();
    for(let t=0;t<3;t++){const r=await fetch(u);if(r.status===429){await new Promise(z=>setTimeout(z,800*(t+1)));continue}if(!r.ok)throw new Error('ncbi '+r.status);return asText?r.text():r.json()}throw new Error('ncbi 429')};
  const p=chain.then(run,run);chain=p.catch(()=>{});return p}
const ymdS=s=>s?String(s).replace(/-/g,'/'):'';
async function search(i){const sort=i.sort==='pub_date'?'pub_date':'relevance';
  const j=await eu('esearch.fcgi',{db:'pubmed',term:i.query,retmax:i.max_results||20,retstart:i.retstart||0,sort,datetype:i.date_from||i.date_to?(i.datetype||'pdat'):'',mindate:ymdS(i.date_from),maxdate:ymdS(i.date_to),retmode:'json'});
  const r=j.esearchresult||{};return{total_count:+r.count||0,pmids:r.idlist||[]}}
const tx=(n,s)=>{const e=n&&n.querySelector(s);return e?e.textContent.trim():''};
const PMC={};
async function metaF(i){const ids=(i.pmids||[]).map(String);if(!ids.length)return{articles:[]};
  const xml=await eu('efetch.fcgi',{db:'pubmed',id:ids.join(','),retmode:'xml'},true);const d=new DOMParser().parseFromString(xml,'text/xml');
  const arts=[...d.querySelectorAll('PubmedArticle')].map(a=>{const pmid=tx(a,'MedlineCitation>PMID');const ids={};a.querySelectorAll('PubmedData ArticleIdList ArticleId').forEach(x=>ids[x.getAttribute('IdType')]=x.textContent.trim());if(ids.pmc)PMC[pmid]=ids.pmc;
    const ad=a.querySelector('Article>ArticleDate');const pdn=a.querySelector('JournalIssue PubDate');
    const pdObj=pdn?{year:tx(pdn,'Year')||(tx(pdn,'MedlineDate').match(/\d{4}/)||[''])[0],month:tx(pdn,'Month'),day:tx(pdn,'Day')}:null;
    const abs=[...a.querySelectorAll('Abstract>AbstractText')].map(x=>{const l=x.getAttribute('Label');return(l?l+': ':'')+x.textContent.trim()}).join('\n');
    return{identifiers:{pmid,doi:ids.doi||''},title:tx(a,'Article>ArticleTitle'),journal:{iso_abbreviation:tx(a,'Journal>ISOAbbreviation'),title:tx(a,'Journal>Title')},
      electronic_publication_date:ad?{year:tx(ad,'Year'),month:tx(ad,'Month'),day:tx(ad,'Day')}:null,publication_date:pdObj,
      authors:[...a.querySelectorAll('AuthorList>Author')].map(x=>({last_name:tx(x,'LastName'),fore_name:tx(x,'ForeName'),initials:tx(x,'Initials'),collective_name:tx(x,'CollectiveName'),affiliations:[...x.querySelectorAll('AffiliationInfo>Affiliation')].map(y=>y.textContent.trim())})),
      article_types:[...a.querySelectorAll('PublicationTypeList>PublicationType')].map(x=>x.textContent.trim()),
      keywords:[...a.querySelectorAll('KeywordList>Keyword')].map(x=>x.textContent.trim()),mesh_terms:[...a.querySelectorAll('MeshHeading>DescriptorName')].map(x=>x.textContent.trim()),abstract:abs}});
  return{articles:arts}}
async function conv(i){const ids=(i.ids||[]).map(String);const need=ids.filter(p=>!(p in PMC));
  if(need.length){const j=await eu('esummary.fcgi',{db:'pubmed',id:need.join(','),retmode:'json'});const res=j.result||{};need.forEach(p=>{const it=res[p];const x=it&&(it.articleids||[]).find(a=>a.idtype==='pmc');PMC[p]=x?x.value:''})}
  return{records:ids.map(p=>({pmid:p,pmcid:PMC[p]||''}))}}
async function related(i){const j=await eu('elink.fcgi',{dbfrom:'pubmed',db:'pubmed',id:(i.pmids||[])[0],cmd:'neighbor',linkname:'pubmed_pubmed',retmode:'json'});
  const ls=(j.linksets||[])[0]||{};const db=(ls.linksetdbs||[]).find(x=>x.linkname==='pubmed_pubmed');return{linksets:[{linksetdbs:[{linkname:'pubmed_pubmed',links:((db&&db.links)||[]).slice(0,(i.max_results||8)+1).map(String)}]}]}}
const T={search_articles:search,get_article_metadata:metaF,convert_article_ids:conv,find_related_articles:related};
const mcp={async callTool(server,name,input){if(server!=='PubMed'||!T[name])throw new Error('nomcp');return T[name](input||{})}};
/* veritabanı: günler days.json'dan, kişisel veriler cihazda */
function col(path){const key='uro_db_'+path;const all=()=>LS.get(key,{});
  const snap=o=>({docs:Object.entries(o).map(([id,v])=>({id,exists:true,data:()=>v}))});
  return{doc:id=>({get:async()=>{const v=all()[id];return{exists:v!==undefined,id,data:()=>v}},set:async v=>{const o=all();o[id]=v;LS.set(key,o)},delete:async()=>{const o=all();delete o[id];LS.set(key,o)}}),
    get:async()=>snap(all()),orderBy(){return this},limit(){return this}}}
let daysCache=null;
const db={collection(path){if(path!=='days')return col(path);const q={orderBy(){return q},limit(){return q},get:async()=>{if(!daysCache){const r=await fetch('days.json',{cache:'no-cache'});daysCache=r.ok?await r.json():[]}return{docs:daysCache.map(x=>({id:x.date,exists:true,data:()=>x}))}}};return q}};
const user={id:async()=>'local'};
/* yapay zekâ: kullanıcının kendi Anthropic API anahtarı, doğrudan tarayıcıdan */
const MODEL={quick:'claude-haiku-5-5',default:'claude-sonnet-5-5'};
async function sample(input,opts={}){const key=LS.get('uro_key','');if(!key){const e=new Error('nokey');e.code='not_granted';throw e}
  const tools=opts.tools||[];let msgs=typeof input==='string'?[{role:'user',content:input}]:input.map(m=>({role:m.role,content:m.content}));let text='';
  for(let step=0;step<8;step++){const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':key,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'},
      body:JSON.stringify({model:MODEL[opts.modelTier]||MODEL.default,max_tokens:4096,messages:msgs,tools:tools.length?tools.map(t=>({name:t.name,description:t.description,input_schema:t.inputSchema})):undefined})});
    if(r.status===429){const e=new Error('rate');e.code='rate_limited';throw e}if(r.status===401){const e=new Error('key');e.code='not_granted';throw e}if(!r.ok)throw new Error('api '+r.status);
    const j=await r.json();const t=(j.content||[]).filter(c=>c.type==='text').map(c=>c.text).join('');if(t){text+=(text?'\n\n':'')+t;opts.onText&&opts.onText({text})}
    const uses=(j.content||[]).filter(c=>c.type==='tool_use');if(j.stop_reason!=='tool_use'||!uses.length)break;
    msgs.push({role:'assistant',content:j.content});const res=[];for(const u of uses){const tool=tools.find(x=>x.name===u.name);let out;try{out=tool?await tool.execute(u.input||{}):'Bilinmeyen araç'}catch(e){out='Hata: '+(e.message||e)}res.push({type:'tool_result',tool_use_id:u.id,content:typeof out==='string'?out:JSON.stringify(out)})}
    msgs.push({role:'user',content:res})}
  return{text}}
const smp=Object.assign((i,o)=>sample(i,o),{});
const caps={mcp,db,user,sample:smp,desktop:null,ui:null};
window.claude={use:n=>Promise.resolve(n==='sample'?(LS.get('uro_key','')?smp:null):caps[n]||null),standalone:true};
/* PWA */
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
let bip=null;addEventListener('beforeinstallprompt',e=>{e.preventDefault();bip=e;const b=document.getElementById('install');if(b){b.style.display='inline-flex';b.textContent='Uygulamayı yükle';b.onclick=async()=>{bip.prompt();await bip.userChoice;bip=null;b.style.display='none'}}});
addEventListener('DOMContentLoaded',()=>{const k=document.getElementById('pKey');if(k){k.value=LS.get('uro_key','');k.onchange=()=>{LS.set('uro_key',k.value.trim());location.reload()}}
  const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)&&!navigator.standalone;const h=document.getElementById('iosHint');if(h&&ios)h.hidden=false;
  const s=document.querySelector('#srcSeg [data-s="ss"]');if(s)s.remove()});
})();
