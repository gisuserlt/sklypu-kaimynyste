export default async function install(app) {
 const layer=app.layers[app.config.layerId], mount=app.getMount('similar-parcels');
 let selected=null, epoch=0, controller=null, highlight=null, last={state:'idle'}, busy=false;
 let focusedHighlight=null, focusedId=null, focusSequence=0, focusing=false;
 const resultFeatures=new Map();
 const fmt=(v,d=2)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:d}).format(v);
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const root=el('div');root.style.cssText='display:grid;gap:12px;min-width:0;color:var(--app-text)';
 const selectedText=el('div','Pasirinkite sklypą žemėlapyje.');selectedText.style.overflowWrap='anywhere';
 const controls=el('div');controls.style.cssText='display:grid;grid-template-columns:1fr 1fr;gap:10px';
 function select(label,id,options,value){const wrap=el('calcite-label',label),s=el('calcite-select');s.id=id;s.setAttribute('label',label);for(const [v,t] of options){const o=el('calcite-option',t);o.setAttribute('value',String(v));if(String(v)===String(value))o.setAttribute('selected','');s.append(o);}s.value=String(value);wrap.append(s);controls.append(wrap);return s;}
 const radius=select('Paieškos atstumas','similar-radius',[[250,'250 m'],[500,'500 m'],[1000,'1 km'],[2000,'2 km']],500);
 const tolerance=select('Ploto skirtumas','similar-tolerance',[[10,'±10 %'],[20,'±20 %'],[30,'±30 %'],[50,'±50 %']],30);
 const button=el('calcite-button','Rask panašų sklypą');button.id='similar-search';button.disabled=true;button.width='full';
 const status=el('div','Paieška prasidės pasirinkus sklypą.');status.setAttribute('role','status');status.setAttribute('aria-live','polite');status.style.cssText='font-size:13px;color:var(--app-text-muted)';
 const baseline=el('div');baseline.style.cssText='font-size:12px;line-height:1.5;color:var(--app-text-muted)';
 const results=el('div');results.style.cssText='display:grid;gap:10px';
 const note=el('p','Rodomi iki 10 geriausių atitikmenų nustatytoje teritorijoje ir ploto intervale. Plotas – registruotas (ha), perimetras – geometrinis (m), forma – kompaktiškumas 4πA/P² (ne kontūro sutapimas). Tankis – kitų sklypų, kertančių 100 m apskritimą apie ribų stačiakampio centrą, skaičius / 3,1416 ha. Visi kriterijai turi po 25 % svorio.');note.style.cssText='font-size:12px;line-height:1.5;color:var(--app-text-muted);margin:0';
 root.append(selectedText,controls,button,status,baseline,results,note);mount.replaceChildren(root);
 app.view.highlights.add({name:'similar-parcels-highlight',color:'#a78bfa',haloOpacity:1,fillOpacity:0.12});
 const profile=app.view.highlights.find(h=>h.name==='similar-parcels-highlight');
 app.view.highlights.add({name:'similar-parcel-yellow',color:'#ffff00',haloOpacity:1,fillOpacity:0.65});
 const yellowProfile=app.view.highlights.find(h=>h.name==='similar-parcel-yellow');
 const fields=['objectid','kadastro_nr','unikalus_nr','skl_plotas','Shape__Area','Shape__Length'];
 const label=f=>f.attributes.kadastro_nr||f.attributes.unikalus_nr||String(f.getObjectId());
 function metrics(f){const a=f.attributes;const area=a.skl_plotas,perimeter=a.Shape__Length,geometricArea=a.Shape__Area; if(![area,perimeter,geometricArea].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||!f.geometry?.extent)return null;return {area,perimeter,compactness:4*Math.PI*geometricArea/(perimeter*perimeter)};}
 function clearFocus(){focusSequence++;focusedHighlight?.remove();focusedHighlight=null;focusedId=null;focusing=false;for(const card of results.children)card.style.borderColor='var(--app-border)';}
 function clearResults(){clearFocus();resultFeatures.clear();highlight?.remove();highlight=null;results.replaceChildren();baseline.textContent='';}
 async function focusResult(id){const f=resultFeatures.get(String(id));if(!f)return {state:'missing'};const sequence=++focusSequence;focusing=true;focusedHighlight?.remove();focusedHighlight=null;focusedId=null;
 try{const lv=await app.view.whenLayerView(layer);if(sequence!==focusSequence)return {state:'superseded'};focusedHighlight=lv.highlight([f.getObjectId()],{name:'similar-parcel-yellow'});focusedId=f.getObjectId();for(const card of results.children)card.style.borderColor=card.dataset.parcelId===String(id)?'var(--app-accent)':'var(--app-border)';status.textContent='Geltonai pažymėtas sklypas: '+label(f)+'.';await app.view.goTo(f.geometry.extent.clone().expand(1.6),{duration:650});return {state:'focused',id:focusedId};}
 catch(e){if(sequence===focusSequence&&e.name!=='AbortError')status.textContent='Nepavyko priartinti sklypo: '+e.message;return {state:'error',message:e.message};}finally{if(sequence===focusSequence)focusing=false;}}
 const onResultClick=event=>{const card=event.target.closest('[data-parcel-id]');if(card&&results.contains(card))void focusResult(card.dataset.parcelId);};results.addEventListener('click',onResultClick);
 app.actions.register('clear-similar-focus',()=>{clearFocus();return {state:'cleared'};});
 function invalidate(){epoch++;controller?.abort();busy=false;button.loading=false;button.disabled=!selected;clearResults();last={state:selected?'stale':'idle'};status.textContent=selected?'Nustatymai pakeisti. Spauskite „Rask panašų sklypą“.':'Pasirinkite sklypą žemėlapyje.';}
 radius.addEventListener('calciteSelectChange',invalidate);tolerance.addEventListener('calciteSelectChange',invalidate);
 async function density(f,options){const q=layer.createQuery();q.geometry=f.geometry.extent.center;q.distance=app.config.densityRadius;q.units='meters';q.spatialRelationship='intersects';q.where='('+q.where+') AND objectid <> '+Number(f.getObjectId());const n=await layer.queryFeatureCount(q,options);return {count:n,value:n/(Math.PI*Math.pow(app.config.densityRadius,2)/10000)};}
 const similarity=(a,b)=>a===b?1:Math.min(a,b)/Math.max(a,b);
 function snapshot(){return {...last,busy,focusedId,focusing,focusColor:focusedHighlight?'#ffff00':null,buttonDisabled:button.disabled,panelText:root.textContent};}
 async function search(){if(!selected)return snapshot();const current=++epoch;controller?.abort();controller=new AbortController();const options={signal:controller.signal};busy=true;button.loading=true;button.disabled=true;clearResults();last={state:'loading'};status.textContent='Ieškoma kandidatų…';
 try{
  const source=selected,base=metrics(source);if(!base)throw new Error('Pasirinktam sklypui trūksta teigiamo ploto arba perimetro duomenų.');
  const r=Number(radius.value),t=Number(tolerance.value)/100;
  const q=layer.createQuery();q.geometry=source.geometry;q.distance=r;q.units='meters';q.spatialRelationship='intersects';q.where='('+q.where+') AND objectid <> '+Number(source.getObjectId())+' AND skl_plotas >= '+(base.area*(1-t))+' AND skl_plotas <= '+(base.area*(1+t));
  const count=await layer.queryFeatureCount(q,options);if(current!==epoch)return {state:'superseded'};
  if(count>app.config.candidateLimit){last={state:'limit',count};status.textContent='Rasta '+count+' kandidatų. Patikimai interaktyviai lyginami iki '+app.config.candidateLimit+'. Sumažinkite paieškos atstumą arba ploto intervalą – atsitiktinė imtis nenaudojama.';return snapshot();}
  const ids=await layer.queryObjectIds(q,options);const candidates=[];
  for(let i=0;i<ids.length;i+=100){const b=layer.createQuery();b.objectIds=ids.slice(i,i+100);b.outFields=fields;b.returnGeometry=true;const fs=await layer.queryFeatures(b,options);if(fs.exceededTransferLimit||fs.features.length!==b.objectIds.length)throw new Error('Gauti ne visi kandidatai. Pakartokite paiešką.');candidates.push(...fs.features);}
  const baseDensity=await density(source,options);if(current!==epoch)return {state:'superseded'};
  const valid=candidates.map(f=>({f,m:metrics(f)})).filter(x=>x.m);let index=0,done=0;const scored=[];
  status.textContent='Lyginamas kaimynystės tankis: 0 / '+valid.length;
  await Promise.all(Array.from({length:Math.min(4,valid.length)},async()=>{while(index<valid.length){if(current!==epoch)return;const x=valid[index++];const d=await density(x.f,options);if(current!==epoch)return;const parts={area:similarity(base.area,x.m.area),perimeter:similarity(base.perimeter,x.m.perimeter),shape:similarity(base.compactness,x.m.compactness),density:similarity(baseDensity.value,d.value)};scored.push({...x,d,parts,score:100*(parts.area+parts.perimeter+parts.shape+parts.density)/4});done++;status.textContent='Lyginamas kaimynystės tankis: '+done+' / '+valid.length;}}));
  if(current!==epoch)return {state:'superseded'};
  scored.sort((a,b)=>b.score-a.score||Number(a.f.getObjectId())-Number(b.f.getObjectId()));const top=scored.slice(0,10);
  baseline.textContent='Pasirinktas: '+fmt(base.area,4)+' ha · '+fmt(base.perimeter,1)+' m · kompaktiškumas '+fmt(base.compactness,3)+' · tankis '+fmt(baseDensity.value)+' sklyp./ha ('+baseDensity.count+' sklypų).';
  for(const [i,x] of top.entries()){resultFeatures.set(String(x.f.getObjectId()),x.f);const card=el('div');card.dataset.parcelId=String(x.f.getObjectId());card.style.cursor='pointer';card.style.cssText='padding:12px;border:1px solid var(--app-border);border-radius:var(--app-radius);background:var(--app-surface-raised);overflow-wrap:anywhere';const title=el('calcite-button',(i+1)+'. '+label(x.f)+' · '+fmt(x.score,1)+' %');title.appearance='transparent';title.width='full';title.setAttribute('aria-label','Priartinti ir geltonai pažymėti sklypą '+label(x.f));title.style.fontWeight='600';const details=el('div',fmt(x.m.area,4)+' ha · '+fmt(x.m.perimeter,1)+' m · forma '+fmt(x.m.compactness,3)+' · tankis '+fmt(x.d.value)+' sklyp./ha');details.style.cssText='font-size:12px;line-height:1.6;margin-top:6px';const parts=el('div','Atitikimas: plotas '+fmt(x.parts.area*100,0)+' %, forma '+fmt(x.parts.shape*100,0)+' %, perimetras '+fmt(x.parts.perimeter*100,0)+' %, tankis '+fmt(x.parts.density*100,0)+' %.');parts.style.cssText='font-size:12px;color:var(--app-text-muted);line-height:1.5';card.append(title,details,parts);results.append(card);}
  let mapped=true;if(top.length){try{const lv=await app.view.whenLayerView(layer);if(current!==epoch)return {state:'superseded'};highlight=lv.highlight(top.map(x=>x.f.getObjectId()),{name:'similar-parcels-highlight'});}catch(e){mapped=false;}}
  if(current!==epoch)return {state:'superseded'};
  status.textContent=top.length?'Palyginti '+valid.length+' sklypai; rodomi '+top.length+' geriausių atitikmenų. '+(mapped?'Violetinė spalva – panašūs sklypai.':'Žemėlapio paryškinimas nepasiekiamas.'):'Pagal šias ribas tinkamų sklypų nerasta.';
  if(candidates.length>valid.length)status.textContent+=' Praleista be tinkamų rodiklių: '+(candidates.length-valid.length)+'.';
  last={state:'ready',selectedId:source.getObjectId(),radius:r,tolerance:t,candidateCount:candidates.length,evaluatedCount:valid.length,base:{...base,density:baseDensity},results:top.map(x=>({id:x.f.getObjectId(),label:label(x.f),score:x.score,...x.m,density:x.d,parts:x.parts}))};return snapshot();
 }catch(e){if(current!==epoch)return {state:'superseded'};clearResults();last={state:'error',message:e.message};status.textContent='Paieška nepavyko: '+e.message;return snapshot();}finally{if(current===epoch){busy=false;button.loading=false;button.disabled=!selected;}}
 }
 async function choose({graphic}){invalidate();selected=null;button.disabled=true;selectedText.textContent='Skaitomas pasirinktas sklypas…';const current=++epoch;controller=new AbortController();try{const q=layer.createQuery();q.objectIds=[graphic.getObjectId()];q.outFields=fields;q.returnGeometry=true;const f=(await layer.queryFeatures(q,{signal:controller.signal})).features[0];if(current!==epoch)return {state:'superseded'};if(!f?.geometry)throw new Error('Sklypo ribos nepasiekiamos.');selected=f;selectedText.textContent='Lyginama su: '+label(f);button.disabled=false;return await search();}catch(e){if(current!==epoch)return {state:'superseded'};last={state:'error',message:e.message};status.textContent='Paieška nepavyko: '+e.message;return snapshot();}}
 const resetAll=()=>{selected=null;invalidate();selectedText.textContent='Pasirinkite sklypą žemėlapyje.';};
 document.addEventListener('parcel-analysis-clear',resetAll);app.onCleanup(()=>document.removeEventListener('parcel-analysis-clear',resetAll));
 const click=()=>{void search();};button.addEventListener('click',click);
 app.actions.register('choose-similar-parcel',choose);app.actions.register('search-similar-parcels',search);app.actions.register('similar-parcels-state',snapshot);app.actions.register('reset-similar-parcels',()=>{selected=null;invalidate();selectedText.textContent='Pasirinkite sklypą žemėlapyje.';return snapshot();});
 app.onCleanup(()=>{epoch++;controller?.abort();clearFocus();results.removeEventListener('click',onResultClick);resultFeatures.clear();if(yellowProfile)app.view.highlights.remove(yellowProfile);highlight?.remove();if(profile)app.view.highlights.remove(profile);radius.removeEventListener('calciteSelectChange',invalidate);tolerance.removeEventListener('calciteSelectChange',invalidate);button.removeEventListener('click',click);mount.replaceChildren();});
}