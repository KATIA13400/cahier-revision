/* Version iPad : remplace le pont claude.ai par un appel direct à l'API Claude, avec la clé du parent.
   La clé reste dans le stockage de cet appareil. Elle n'est jamais écrite dans les fichiers du site. */
{
const K='revise-cle', MODELE='claude-haiku-5-5';
const lire=()=>{try{return localStorage.getItem(K)||''}catch{return''}};
const b64=b=>new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(r.result.split(',')[1]);r.onerror=ko;r.readAsDataURL(b)});
const jpeg=async b=>{const m=await createImageBitmap(b),k=Math.min(1,1568/Math.max(m.width,m.height)),c=document.createElement('canvas');c.width=Math.round(m.width*k);c.height=Math.round(m.height*k);c.getContext('2d').drawImage(m,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.88).split(',')[1]};
const faute=(code,fr)=>({code,fr});
function traduire(e){const A=window.Anthropic;
 if(e?.fr)return e;
 if(e instanceof A.APIUserAbortError)return faute('cancelled');
 if(e instanceof A.AuthenticationError||e instanceof A.PermissionDeniedError)return faute('cle',"La clé Claude n’est pas acceptée. Un parent doit la vérifier dans Réglages.");
 if(e instanceof A.RateLimitError)return faute('rate_limited');
 if(e instanceof A.APIConnectionError)return faute('reseau',"Pas de connexion à Internet, ou Claude ne répond pas. Vérifie le wifi puis réessaie.");
 if(e instanceof A.BadRequestError&&/credit|billing|usage limit/i.test(e.message))return faute('credit',"Il n’y a plus de crédit Claude, ou la limite est atteinte. Un parent doit vérifier son compte.");
 return faute('upstream_error')}
async function sample(input,o={}){
 const cle=lire();if(!cle)throw faute('cle',"L’application n’est pas encore réglée. Un parent doit ajouter la clé Claude dans Réglages.");
 try{
  const client=new Anthropic({apiKey:cle,dangerouslyAllowBrowser:true,maxRetries:1,timeout:60000});
  const messages=(typeof input==='string'?[{role:'user',content:input}]:input.map(m=>({...m})));
  if(o.images?.length){const im=[];for(const b of o.images){let data;try{data=await jpeg(b)}catch{throw faute('image_rejected')}im.push({type:'image',source:{type:'base64',media_type:'image/jpeg',data}})}
   const d=messages.at(-1);d.content=[...im,{type:'text',text:d.content}]}
  const s=client.messages.stream({model:MODELE,max_tokens:32000,output_config:{effort:o.effort||'medium'},messages},{signal:o.signal});
  let text='';s.on('text',delta=>{text+=delta;if(!o.signal?.aborted)o.onText?.({text,delta})});
  const m=await s.finalMessage();
  if(m.stop_reason==='refusal')throw faute('refused');
  if(!text.trim())throw faute('empty_completion');
  return{text,truncated:m.stop_reason==='max_tokens'};
 }catch(e){throw traduire(e)}}
sample.json=async(i,o)=>{const{text}=await sample(i,o);const a=text.search(/[{[]/),z=Math.max(text.lastIndexOf('}'),text.lastIndexOf(']'));try{return JSON.parse(text.slice(a,z+1))}catch{throw faute('invalid_json')}};
sample.limits=async()=>({images:{maxCount:5}});
window.claude={use:async n=>n==='sample'?sample:null};
navigator.storage?.persist?.().catch(()=>{});

addEventListener('DOMContentLoaded',()=>{
 const d=document.getElementById('reglages'),i=document.getElementById('cle'),m=document.getElementById('cle-etat'),b=document.getElementById('ouvrir-reglages'),v=document.getElementById('cle-ok'),x=document.getElementById('cle-non');
 const etat=()=>{m.textContent=lire()?'Une clé est enregistrée sur cet appareil.':'Aucune clé enregistrée sur cet appareil.';x.hidden=!lire();b.classList.toggle('go',!lire())};
 b.onclick=()=>{i.value='';etat();d.showModal()};document.getElementById('cle-fermer').onclick=()=>d.close();
 x.onclick=()=>{localStorage.removeItem(K);etat()};
 document.getElementById('cle-form').onsubmit=async e=>{e.preventDefault();const k=i.value.trim();if(!k)return;
  if(!/^sk-ant-/.test(k)||/^sk-ant-admin/.test(k)){m.textContent='Ce n’est pas une clé API Claude. Elle commence par sk-ant-api.';return}
  v.disabled=true;m.textContent='Je vérifie la clé…';
  try{await new Anthropic({apiKey:k,dangerouslyAllowBrowser:true,maxRetries:0,timeout:15000}).models.retrieve(MODELE);localStorage.setItem(K,k);i.value='';etat();m.textContent='C’est bon, l’application est prête.'}
  catch(e){m.textContent=e instanceof Anthropic.APIConnectionTimeoutError?'Claude ne répond pas depuis cet appareil. Un filtre bloque peut-être api.anthropic.com (Temps d’écran, wifi, VPN). La clé n’a pas été enregistrée.':e instanceof Anthropic.NotFoundError?'Cette clé n’a pas accès au modèle utilisé par l’application.':traduire(e).fr||'La vérification a échoué. Réessaie.'}
  v.disabled=false};
 etat()});
}
