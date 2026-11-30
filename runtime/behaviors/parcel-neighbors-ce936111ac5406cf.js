export default async function install(app) {
 const layer = app.layers[app.config.layerId];
 const mount = app.getMount('parcel-neighbors');
 let generation = 0, controller, highlight;
 let blueHighlight=null, focusSequence=0, focusController=null, focusState={state:'idle'};
 const extremes={maximum:[],minimum:[]};
 const fmt = new Intl.NumberFormat('lt-LT', {minimumFractionDigits: 2, maximumFractionDigits: 4});
 const root = document.createElement('div');
 root.style.cssText = 'display:grid;gap:16px;min-width:0;color:var(--app-text)';
 const chosen = document.createElement('div');
 chosen.style.cssText = 'font-size:14px;overflow-wrap:anywhere';
 const status = document.createElement('div');
 status.setAttribute('role','status'); status.setAttribute('aria-live','polite');
 status.style.cssText = 'font-size:13px;color:var(--app-text-muted)';
 const grid = document.createElement('div');
 grid.style.cssText = 'display:grid;gap:12px;min-width:0';
 const cells = {};
 for (const [key, label] of [['count','Gretimų sklypų skaičius'],['average','Vidutinis kaimyninių sklypų plotas'],['maximum','Didžiausias kaimyninis sklypas'],['minimum','Mažiausias kaimyninis sklypas']]) {
  const card = document.createElement('div'); card.style.cssText = 'padding:14px;border:1px solid var(--app-border);border-radius:var(--app-radius);background:var(--app-surface-raised);min-width:0';
  const interactive=key==='maximum'||key==='minimum';
  if(interactive)card.dataset.extreme=key;
  const heading = document.createElement(interactive?'calcite-button':'div');
  if(interactive){heading.id='neighbor-'+key;heading.appearance='transparent';heading.width='full';heading.disabled=true;heading.setAttribute('aria-label',label+' – priartinti ir pažymėti mėlynai');}
  heading.textContent = label; heading.style.cssText = 'font-size:13px;color:var(--app-text-muted);margin-bottom:6px';
  const value = document.createElement('div'); value.style.cssText = 'font-size:28px;font-weight:500;line-height:1.2;font-variant-numeric:tabular-nums';
  const detail = document.createElement('div'); detail.style.cssText = 'font-size:12px;color:var(--app-text-muted);margin-top:6px;overflow-wrap:anywhere';
  card.append(heading,value,detail); grid.append(card); cells[key] = {value,detail,heading,card};
 }
 const note = document.createElement('p');
 note.textContent = 'Gretimi – bendra riba arba tašku besiliečiantys sklypai. Pasirinktas sklypas neįtraukiamas. Plotai – NTR įregistruoti, ha. Oranžine spalva paryškinami kaimynai.';
 note.style.cssText = 'font-size:12px;line-height:1.5;color:var(--app-text-muted);margin:0';
 root.append(chosen,status,grid,note); mount.replaceChildren(root);
 app.view.highlights.add({name:'parcel-neighbor-outline',color:'#ff8800',haloOpacity:1,fillOpacity:0.55});
 const profile = app.view.highlights.find(h => h.name === 'parcel-neighbor-outline');
 app.view.highlights.add({name:'neighbor-extreme-blue',color:'#0080ff',haloOpacity:1,fillOpacity:0.65});
 const blueProfile=app.view.highlights.find(h=>h.name==='neighbor-extreme-blue');
 function clearBlue(){focusSequence++;focusController?.abort();blueHighlight?.remove();blueHighlight=null;focusState={state:'idle'};for(const k of ['maximum','minimum'])cells[k].card.style.borderColor='var(--app-border)';}
 function blank() {clearBlue();extremes.maximum=[];extremes.minimum=[];for (const [key,cell] of Object.entries(cells)) {cell.value.textContent='—';cell.detail.textContent='';if(key==='maximum'||key==='minimum')cell.heading.disabled=true;} }
 async function focusExtreme(key){const ids=extremes[key];if(!ids?.length)return;clearBlue();const sequence=focusSequence;focusController=new AbortController();focusState={state:'loading',key};
 try{const q=layer.createQuery();q.objectIds=ids;const result=await layer.queryExtent(q,{signal:focusController.signal});if(sequence!==focusSequence)return;if(!result.extent)throw new Error('Sklypo ribos nepasiekiamos.');const lv=await app.view.whenLayerView(layer);if(sequence!==focusSequence)return;
 blueHighlight=lv.highlight(ids,{name:'neighbor-extreme-blue'});cells[key].card.style.borderColor='var(--app-accent)';status.textContent=(key==='maximum'?'Didžiausias':'Mažiausias')+' kaimyninis sklypas pažymėtas mėlynai.'+(ids.length>1?' Vienodo ploto sklypų: '+ids.length+'.':'');
 await app.view.goTo(result.extent.clone().expand(1.6),{duration:650});if(sequence!==focusSequence)return;focusState={state:'focused',key,ids:[...ids],color:'#0080ff'};
 }catch(e){if(sequence!==focusSequence)return;focusState={state:e.name==='AbortError'?'interrupted':'error',message:e.message};if(e.name!=='AbortError')status.textContent='Nepavyko priartinti: '+e.message;}}
 const onExtremeClick=event=>{const card=event.target.closest('[data-extreme]');if(card&&grid.contains(card))void focusExtreme(card.dataset.extreme);};grid.addEventListener('click',onExtremeClick);
 app.actions.register('neighbor-focus-state',()=>({...focusState}));
 app.actions.register('clear-neighbor-focus',()=>{clearBlue();return {state:'idle'};});
 function reset() { generation++; controller?.abort(); highlight?.remove(); highlight=null; blank(); chosen.textContent='Pasirinktas sklypas: —'; status.textContent='Paspauskite sklypą žemėlapyje.'; root.removeAttribute('aria-busy'); return {state:'idle'}; }
 reset();
 const identify = f => f.attributes.kadastro_nr || f.attributes.unikalus_nr || ('ID ' + f.attributes.objectid);
 const area = f => {const v=f.attributes.skl_plotas;return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;};
 document.addEventListener('parcel-analysis-clear',reset);
 app.onCleanup(()=>document.removeEventListener('parcel-analysis-clear',reset));
 app.actions.register('reset-parcel-neighbors', reset);
 app.actions.register('analyze-parcel-neighbors', async ({graphic}) => {
  const current = ++generation; controller?.abort(); controller = new AbortController(); const options={signal:controller.signal};
  highlight?.remove(); highlight=null; blank(); chosen.textContent='Pasirinktas sklypas: kraunama…'; status.textContent='Ieškoma gretimų sklypų…'; root.setAttribute('aria-busy','true');
  try {
   await layer.load();
   const selectedQuery=layer.createQuery(); selectedQuery.objectIds=[graphic.getObjectId()]; selectedQuery.outFields=['objectid','kadastro_nr','unikalus_nr','skl_plotas']; selectedQuery.returnGeometry=true;
   const selected=(await layer.queryFeatures(selectedQuery, options)).features[0];
   if (!selected?.geometry) throw new Error('Pasirinkto sklypo ribos nepasiekiamos.');
   if (current !== generation) return {state:'superseded'};
   chosen.textContent='Pasirinktas sklypas: '+identify(selected);
   const q=layer.createQuery(); q.geometry=selected.geometry; q.spatialRelationship='touches'; q.returnGeometry=false;
   const ids=[...new Set(await layer.queryObjectIds(q,options))].filter(id=>String(id)!==String(selected.getObjectId()));
   if (current !== generation) return {state:'superseded'};
   const neighbors=[];
   for(let start=0;start<ids.length;start+=200) {
    const batch=ids.slice(start,start+200); const bq=layer.createQuery(); bq.objectIds=batch; bq.outFields=['objectid','kadastro_nr','unikalus_nr','skl_plotas']; bq.returnGeometry=false;
    const result=await layer.queryFeatures(bq,options);
    if(result.exceededTransferLimit || result.features.length!==batch.length) throw new Error('Nepavyko gauti visų kaimynų duomenų. Pasirinkite sklypą dar kartą.');
    neighbors.push(...result.features);
    if(current!==generation) return {state:'superseded'};
   }
   const valid=neighbors.filter(f=>area(f)!==null);
   const values=valid.map(area); const average=values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
   const min=values.length ? Math.min(...values) : null; const max=values.length ? Math.max(...values) : null;
   const smallest=valid.filter(f=>area(f)===min); const largest=valid.filter(f=>area(f)===max);
   let highlighted=false;
   if(ids.length) {try {const lv=await app.view.whenLayerView(layer); if(current!==generation)return {state:'superseded'}; highlight=lv.highlight(ids,{name:'parcel-neighbor-outline'}); highlighted=true;}catch(e){if(current!==generation)return {state:'superseded'};}}
   extremes.maximum=largest.map(f=>f.getObjectId());extremes.minimum=smallest.map(f=>f.getObjectId());
   cells.maximum.heading.disabled=!largest.length;cells.minimum.heading.disabled=!smallest.length;
   cells.count.value.textContent=String(ids.length);
   cells.average.value.textContent=average===null?'—':fmt.format(average)+' ha';
   cells.maximum.value.textContent=max===null?'—':fmt.format(max)+' ha';
   cells.minimum.value.textContent=min===null?'—':fmt.format(min)+' ha';
   function names(features) {return features.slice(0,3).map(identify).join('; ')+(features.length>3?' ir dar '+(features.length-3):'');}
   cells.maximum.detail.textContent=largest.length ? (largest.length>1?'Vienodo ploto sklypai: ':'Kadastro / unikalus Nr.: ')+names(largest):'';
   cells.minimum.detail.textContent=smallest.length ? (smallest.length>1?'Vienodo ploto sklypai: ':'Kadastro / unikalus Nr.: ')+names(smallest):'';
   const missing=neighbors.length-valid.length;
   cells.average.detail.textContent=missing ? 'Skaičiuota pagal '+valid.length+' iš '+ids.length+' sklypų; '+missing+' neturi tinkamo registruoto ploto.':'';
   status.textContent=ids.length ? 'Rodikliai atnaujinti.'+(highlighted?'':' Kaimynų paryškinimas nepasiekiamas.') : 'Besiliečiančių sklypų nerasta. Tarpai tarp ribų nelaikomi kaimynyste.';
   root.removeAttribute('aria-busy');
   return {state:'ready',selectedId:selected.getObjectId(),selectedLabel:identify(selected),count:ids.length,neighborIds:ids,validAreaCount:valid.length,averageHa:average,maximumHa:max,minimumHa:min,largestIds:largest.map(f=>f.getObjectId()),smallestIds:smallest.map(f=>f.getObjectId()),panelText:root.textContent};
  } catch(error) { if(current!==generation)return {state:'superseded'}; blank(); root.removeAttribute('aria-busy'); status.textContent='Nepavyko apskaičiuoti: '+error.message; return {state:'error',message:error.message}; }
 });
 app.onCleanup(()=>{generation++;controller?.abort();clearBlue();grid.removeEventListener('click',onExtremeClick);if(blueProfile)app.view.highlights.remove(blueProfile);highlight?.remove();if(profile)app.view.highlights.remove(profile);mount.replaceChildren();});
}