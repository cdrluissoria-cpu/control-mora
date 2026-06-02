/* =========================================================
   CONTROL DE MORA ESCOLAR - FRONTEND
   Lee de Apps Script (GET), guarda novedades (POST),
   cruza mora + personas + novedades, render de paneles.
   ========================================================= */

const STATE = {
  colegios: [],    // lista de colegios detectados en la planilla
  colegio: null,   // id del colegio activo (nombre de hoja Mora)
  fecha: null,     // fecha de corte activa
  fechas: [],      // fechas de corte disponibles
  rows: [],        // mora del colegio+fecha (ya filtrada Saldo>0 al usar F.total)
  personas: [],
  novedades: [],
  updatedAt: null,
  current: null
};

// Atajos al colegio activo
function coleObj(){ return (STATE.colegios||[]).find(c=>c.id===STATE.colegio) || null; }
function coleUrl(){ return CONFIG.APPS_SCRIPT_URL; }
function coleToken(){ return CONFIG.ACCESS_TOKEN; }
function coleNombre(){ const c=coleObj(); return c ? c.nombre : (CONFIG.TITULO||'Control de Mora'); }
function coleMoneda(){ return CONFIG.MONEDA || '$'; }

const $ = (s, r=document) => r.querySelector(s);
const $$ = (s, r=document) => [...r.querySelectorAll(s)];

/* ---------- utilidades ---------- */
const norm = v => (v===undefined||v===null) ? '' : String(v).trim();
const lower = v => norm(v).toLowerCase();
function money(n){ const x=Number(String(n).replace(/[^0-9.-]/g,''))||0; return coleMoneda() + x.toLocaleString('es-AR',{minimumFractionDigits:0,maximumFractionDigits:2}); }
function num(n){ return Number(String(n).replace(/[^0-9.-]/g,''))||0; }
function daysAgo(dStr){ if(!dStr) return Infinity; const d=new Date(dStr); if(isNaN(d)) return Infinity; return Math.floor((Date.now()-d.getTime())/86400000); }
function pick(obj, keys){ for(const k of keys){ if(obj[k]!==undefined && obj[k]!=='') return obj[k]; } return ''; }

/* Mapeo a los nombres REALES del export de Aulica.
   La hoja Mora trae: Fecha, Ciclo, Curso, Edo., Documento, Legajo, Apellido,
   Nombre, Responsable, Concepto, Año, Período, Importe, Interés, ..., Saldo. */
const F = {
  idAlumno:   o=>pick(o,['Legajo','ID alumno']),
  idFamilia:  o=>'', // Aulica no trae ID de familia; agrupamos por Responsable
  familia:    o=>pick(o,['Responsable','Familia']),
  alumno:     o=>{
    const ap=pick(o,['Apellido']); const no=pick(o,['Nombre']);
    if(ap||no) return (norm(ap)+' '+norm(no)).trim();
    return pick(o,['Apellido y Nombres','Alumno']);
  },
  nivel:      o=>pick(o,['Ciclo','Nivel']),
  curso:      o=>pick(o,['Curso']),
  concepto:   o=>pick(o,['Concepto']),
  mesAdeud:   o=>pick(o,['Período','Periodo','Mes']),
  // DEUDA REAL = Saldo, y solo cuenta si es > 0 (lo confirmaste).
  saldo:      o=>num(pick(o,['Saldo'])),
  total:      o=>{ const s=num(pick(o,['Saldo'])); return s>0?s:0; },
  estado:     o=>pick(o,['Edo.','Estado']),
  fecha:      o=>pick(o,['Fecha']),
  venc:       o=>pick(o,['Fecha de vencimiento','Vencimiento'])
};

/* Limpia un telefono al formato wa.me. Aulica trae cosas como
   "/ 3813687561" o "3863417855 / 3863417841" (dos numeros). */
function limpiarTel(raw){
  let s=String(raw||'').trim();
  if(!s) return '';
  // si hay varios numeros separados por "/", tomar el primero no vacio
  const partes=s.split('/').map(x=>x.replace(/[^0-9]/g,'')).filter(Boolean);
  let t=partes[0]||'';
  if(!t) return '';
  // Argentina: WhatsApp usa 54 + 9 + (area sin 0) + numero sin 15.
  // Los celulares locales suelen venir como 10 digitos (area+numero).
  if(t.startsWith('54')) return t;            // ya tiene pais
  t=t.replace(/^0/,'').replace(/^15/,'');      // sacar 0 y 15 si vinieran
  if(t.length>=10) return '549'+t;             // movil AR
  return '54'+t;                               // fijo u otro
}

/* =========================================================
   CARGA DE DATOS
   ========================================================= */
async function api(params){
  const url = new URL(coleUrl());
  Object.entries(params).forEach(([k,v])=> url.searchParams.set(k,v));
  url.searchParams.set('token', coleToken());
  const res = await fetch(url.toString());
  if(!res.ok) throw new Error('HTTP '+res.status);
  const data = await res.json();
  if(!data.ok) throw new Error(data.error||'Error desconocido del servidor');
  return data;
}

async function apiPost(payload){
  payload.token = coleToken();
  const res = await fetch(coleUrl(), {
    method:'POST',
    // text/plain evita preflight CORS con Apps Script
    headers:{'Content-Type':'text/plain;charset=utf-8'},
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if(!data.ok) throw new Error(data.error||'Error al guardar');
  return data;
}

async function loadAll(colegio, fecha){
  showLoader('Cargando datos...');
  try{
    const params={action:'getAll'};
    if(colegio) params.colegio=colegio;
    if(fecha) params.fecha=fecha;
    const data = await api(params);
    STATE.colegios = data.colegios || [];
    STATE.colegio = data.colegio;
    STATE.fechas = data.fechas || [];
    STATE.fecha = data.fecha;
    // Filtramos a deuda real (Saldo>0) de una vez para todo el sistema.
    STATE.rows = (data.rows || []).filter(r=> F.saldo(r) > 0);
    STATE.personas = data.personas || [];
    STATE.novedades = data.novedades || [];
    STATE.updatedAt = data.updatedAt;
    hydrate();
    renderAll();
  }catch(err){
    toast('No se pudo cargar: '+err.message,'bad');
    console.error(err);
  }finally{ hideLoader(); }
}

async function reloadNovedades(){
  try{
    const data = await api({action:'getAll', colegio:STATE.colegio, fecha:STATE.fecha});
    STATE.novedades = data.novedades || [];
  }catch(err){ console.warn('No se pudieron recargar novedades', err); }
}

/* =========================================================
   CRUCE / ENRIQUECIMIENTO
   ========================================================= */
function hydrate(){
  // index de personas por Legajo y por nombre
  const pById = {}, pByName = {};
  STATE.personas.forEach(p=>{
    const id = norm(pick(p,['Legajo','ID alumno']));
    const nm = lower(pick(p,['Apellido y Nombres','Alumno']));
    if(id) pById[id]=p;
    if(nm) pByName[nm]=p;
  });
  STATE._pById=pById; STATE._pByName=pByName;

  // novedades por alumno (clave legajo o nombre)
  const novByKey = {};
  STATE.novedades.forEach(n=>{
    const k = norm(pick(n,['ID alumno','Legajo'])) || lower(pick(n,['Alumno']));
    if(!k) return;
    (novByKey[k]=novByKey[k]||[]).push(n);
  });
  Object.values(novByKey).forEach(arr=> arr.sort((a,b)=> (b.Fecha+''+(b.Hora||'')).localeCompare(a.Fecha+''+(a.Hora||''))));
  STATE._novByKey=novByKey;

  // enriquecer filas de mora
  STATE.rows.forEach(r=>{
    const id = norm(F.idAlumno(r));
    const nm = lower(F.alumno(r));
    const persona = STATE._pById[id] || STATE._pByName[nm] || {};
    r._persona = persona;
    const c = contactoDe(persona, F.familia(r));
    r._tel   = c.tel;
    r._email = c.email;
    r._resp  = c.resp || norm(F.familia(r));
    const novs = novByKey[id] || novByKey[nm] || [];
    r._novs = novs;
    r._ultima = novs[0] || null;
    r._seguim = r._ultima ? norm(pick(r._ultima,['Estado de seguimiento'])) : '';
    r._proxAccion = r._ultima ? norm(pick(r._ultima,['Proxima accion','Próxima acción'])) : '';
    r._diasSinGestion = r._ultima ? daysAgo(r._ultima.Fecha) : Infinity;
  });
}

/* En Aulica el contacto esta en los familiares (Familiar 1/2/3), no en el alumno.
   Elegimos el familiar cuyo nombre coincide con el Responsable de la deuda;
   si no, el primero que tenga telefono o email. */
function contactoDe(persona, responsable){
  if(!persona || !Object.keys(persona).length) return {tel:'',email:'',resp:''};
  const respKey = simplifyName(responsable);
  // OJO: la 1er columna Telefono/Email es del ALUMNO (suele venir vacia).
  // El Familiar 1 usa 'Teléfono 2'/'Email 2', el Familiar 2 'Teléfono 3'/'Email 3', etc.
  const fams=[
    {nombre:pick(persona,['Familiar 1']), tel:pick(persona,['Teléfono 2','Telefono 2']), email:pick(persona,['Email 2'])},
    {nombre:pick(persona,['Familiar 2']), tel:pick(persona,['Teléfono 3','Telefono 3']), email:pick(persona,['Email 3'])},
    {nombre:pick(persona,['Familiar 3']), tel:pick(persona,['Teléfono 4','Telefono 4']), email:pick(persona,['Email 4'])}
  ];
  let elegido = fams.find(f=> respKey && simplifyName(f.nombre) && simplifyName(f.nombre).includes(respKey.split(' ')[0]));
  if(!elegido) elegido = fams.find(f=> limpiarTel(f.tel));
  if(!elegido) elegido = fams.find(f=> norm(f.email));
  if(!elegido) elegido = fams[0];
  return { tel: limpiarTel(elegido.tel), email: norm(elegido.email), resp: norm(elegido.nombre) };
}
function simplifyName(s){ return lower(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim(); }

/* =========================================================
   RENDER GENERAL
   ========================================================= */
function renderAll(){
  $('#colegioNombre').textContent = coleNombre();
  document.title = coleNombre()+' · Control de Mora';
  $('#lastUpdate').textContent = STATE.updatedAt ? ('Actualizado: '+STATE.updatedAt) : '';
  renderSelectors();
  buildFilterOptions();
  renderPanel();
  renderTable();
  renderReporte();
}

function renderSelectors(){
  // Colegios
  const sc=$('#selColegio'); sc.innerHTML='';
  (STATE.colegios||[]).forEach(c=>{
    const o=document.createElement('option'); o.value=c.id; o.textContent=c.nombre;
    if(c.id===STATE.colegio) o.selected=true; sc.appendChild(o);
  });
  // Fechas de corte
  const sf=$('#selMonth'); sf.innerHTML='';
  (STATE.fechas||[]).forEach(f=>{
    const o=document.createElement('option'); o.value=f; o.textContent=fmtFecha(f);
    if(f===STATE.fecha) o.selected=true; sf.appendChild(o);
  });
}
function fmtFecha(f){
  // f viene como YYYY-MM-DD; mostrar DD/MM/YYYY
  const m=String(f).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : f;
}

/* ---------- PANEL EJECUTIVO ---------- */
function renderPanel(){
  const rows=STATE.rows;
  const totalDeuda = rows.reduce((s,r)=>s+F.total(r),0);
  const alumnos = new Set(rows.map(r=>norm(F.idAlumno(r))||lower(F.alumno(r)))).size;
  const familias = new Set(rows.map(r=>norm(F.idFamilia(r))||lower(F.familia(r)))).size;

  // compromisos desde novedades
  let compPend=0, compVenc=0, importeComp=0;
  STATE.novedades.forEach(n=>{
    const comp = lower(pick(n,['Compromiso de pago']));
    if(comp==='si'||comp==='sí'||comp==='true'){
      const f = pick(n,['Fecha prometida de pago','Fecha prometida']);
      const imp = num(pick(n,['Importe comprometido']));
      importeComp += imp;
      if(f && new Date(f) < new Date()) compVenc++; else compPend++;
    }
  });

  // gestion reciente
  const dias = CONFIG.DIAS_SIN_GESTION||15;
  const sinGestFam = new Set(), sinGestAlu = new Set();
  rows.forEach(r=>{
    if(r._diasSinGestion > dias){
      sinGestFam.add(norm(F.idFamilia(r))||lower(F.familia(r)));
      sinGestAlu.add(norm(F.idAlumno(r))||lower(F.alumno(r)));
    }
  });
  const gestionadas = rows.filter(r=>r._diasSinGestion<=dias).length;
  const pctGest = rows.length ? Math.round(gestionadas/rows.length*100) : 0;

  const kpis=[
    {l:'Deuda total del mes', v:money(totalDeuda)},
    {l:'Alumnos morosos', v:alumnos},
    {l:'Familias morosas', v:familias},
    {l:'% deuda gestionada', v:pctGest+'%'},
    {l:'Compromisos pendientes', v:compPend},
    {l:'Compromisos vencidos', v:compVenc, alert:compVenc>0},
    {l:'Importe comprometido', v:money(importeComp)},
    {l:'Familias sin gestion', v:sinGestFam.size, alert:sinGestFam.size>0},
    {l:'Alumnos sin gestion', v:sinGestAlu.size, alert:sinGestAlu.size>0}
  ];
  $('#kpiGrid').innerHTML = kpis.map(k=>`
    <div class="kpi ${k.alert?'alert':''}">
      <div class="label">${k.l}</div>
      <div class="value">${k.v}</div>
    </div>`).join('');

  renderBars('#chartNivel', groupSum(rows, F.nivel));
  renderBars('#chartConcepto', groupSum(rows, F.concepto));
  renderRanking('#rankFamilias', topFamilias(rows,8));
  renderSinGestion('#sinGestion', rows, dias);
}

function groupSum(rows, keyFn){
  const m={};
  rows.forEach(r=>{ const k=norm(keyFn(r))||'(sin dato)'; m[k]=(m[k]||0)+F.total(r); });
  return Object.entries(m).sort((a,b)=>b[1]-a[1]);
}
function renderBars(sel, entries){
  const max=Math.max(1,...entries.map(e=>e[1]));
  $(sel).innerHTML = entries.length ? entries.map(([k,v])=>`
    <div class="bar-row">
      <span title="${k}">${k}</span>
      <div class="bar-track"><div class="bar-fill" style="width:${Math.max(4,v/max*100)}%"></div></div>
      <span class="bar-val">${money(v)}</span>
    </div>`).join('') : '<p class="empty">Sin datos</p>';
}
function topFamilias(rows,n){
  const m={};
  rows.forEach(r=>{ const k=norm(F.familia(r))||'(sin familia)'; m[k]=(m[k]||0)+F.total(r); });
  return Object.entries(m).sort((a,b)=>b[1]-a[1]).slice(0,n);
}
function renderRanking(sel, entries){
  $(sel).innerHTML = entries.length ? entries.map(([k,v])=>`
    <div class="rank-item"><span>${k}</span><span class="amt">${money(v)}</span></div>`).join('')
    : '<p class="empty">Sin datos</p>';
}
function renderSinGestion(sel, rows, dias){
  const seen={}, list=[];
  rows.forEach(r=>{
    if(r._diasSinGestion>dias){
      const k=norm(F.familia(r))||lower(F.alumno(r));
      if(seen[k]) return; seen[k]=1;
      list.push([norm(F.familia(r))+' · '+norm(F.alumno(r)), r._diasSinGestion===Infinity?'sin gestion':r._diasSinGestion+' dias']);
    }
  });
  $(sel).innerHTML = list.length ? list.slice(0,10).map(([k,v])=>`
    <div class="rank-item"><span>${k}</span><span class="amt">${v}</span></div>`).join('')
    : '<p class="empty">Todo gestionado recientemente</p>';
}

/* ---------- FILTROS ---------- */
function buildFilterOptions(){
  fillSelect('#fNivel','Nivel', uniq(STATE.rows.map(F.nivel)));
  fillSelect('#fCurso','Curso', uniq(STATE.rows.map(F.curso)));
  fillSelect('#fEstado','Estado deuda', uniq(STATE.rows.map(F.estado)));
  fillSelect('#fSeguimiento','Seguimiento', uniq(STATE.novedades.map(n=>pick(n,['Estado de seguimiento']))));
  fillSelect('#fMedio','Medio contacto', uniq(STATE.novedades.map(n=>pick(n,['Medio de contacto']))));
  fillSelect('#fResponsable','Responsable', uniq(STATE.novedades.map(n=>pick(n,['Responsable de gestion','Responsable de gestión']))));
}
function uniq(arr){ return [...new Set(arr.map(norm).filter(Boolean))].sort(); }
function fillSelect(sel,label,opts){
  const el=$(sel); const cur=el.value;
  el.innerHTML='<option value="">'+label+': todos</option>'+opts.map(o=>`<option>${o}</option>`).join('');
  if(opts.includes(cur)) el.value=cur;
}

function filteredRows(){
  const q=lower($('#fBuscar').value);
  const fN=$('#fNivel').value, fC=$('#fCurso').value, fE=$('#fEstado').value;
  const fS=$('#fSeguimiento').value, fM=$('#fMedio').value, fR=$('#fResponsable').value;
  const fComp=$('#fCompromiso').value, fWa=$('#fWhatsapp').value, fEm=$('#fEmail').value;

  return STATE.rows.filter(r=>{
    if(q && !(lower(F.familia(r)).includes(q)||lower(F.alumno(r)).includes(q))) return false;
    if(fN && norm(F.nivel(r))!==fN) return false;
    if(fC && norm(F.curso(r))!==fC) return false;
    if(fE && norm(F.estado(r))!==fE) return false;
    if(fS && r._seguim!==fS) return false;
    if(fM){ const tieneMedio=(r._novs||[]).some(n=>norm(pick(n,['Medio de contacto']))===fM); if(!tieneMedio) return false; }
    if(fR){ const tieneResp=(r._novs||[]).some(n=>norm(pick(n,['Responsable de gestion','Responsable de gestión']))===fR); if(!tieneResp) return false; }
    if(fComp){ const con=(r._novs||[]).some(n=>['si','sí'].includes(lower(pick(n,['Compromiso de pago'])))); if(fComp==='con'&&!con) return false; if(fComp==='sin'&&con) return false; }
    if(fWa){ if(fWa==='con'&&!r._tel) return false; if(fWa==='sin'&&r._tel) return false; }
    if(fEm){ if(fEm==='con'&&!r._email) return false; if(fEm==='sin'&&r._email) return false; }
    return true;
  });
}

/* ---------- TABLA ---------- */
function seguimBadge(s){
  const x=lower(s);
  if(!x) return '<span class="badge neutral">sin gestion</span>';
  if(x.includes('regular')) return `<span class="badge ok">${s}</span>`;
  if(x.includes('compromiso')||x.includes('contact')) return `<span class="badge warn">${s}</span>`;
  if(x.includes('sin respuesta')) return `<span class="badge bad">${s}</span>`;
  return `<span class="badge neutral">${s}</span>`;
}
function renderTable(){
  const rows=filteredRows();
  const tb=$('#tablaBody'); tb.innerHTML='';
  $('#tablaVacia').classList.toggle('hidden', rows.length>0);
  rows.forEach((r,i)=>{
    const ult=r._ultima;
    const ultTxt = ult ? (norm(ult.Fecha)+' · '+norm(pick(ult,['Detalle de la gestion','Detalle de la gestión'])).slice(0,40)) : '—';
    const tr=document.createElement('tr');
    tr.innerHTML=`
      <td>${norm(F.familia(r))}</td>
      <td>${norm(F.alumno(r))}</td>
      <td>${norm(F.nivel(r))}</td>
      <td>${norm(F.curso(r))}</td>
      <td>${norm(F.concepto(r))}</td>
      <td>${norm(F.mesAdeud(r))}</td>
      <td class="num">${money(F.total(r))}</td>
      <td>${norm(F.estado(r))}</td>
      <td>${ultTxt}</td>
      <td>${seguimBadge(r._seguim)}</td>
      <td>${r._proxAccion||'—'}</td>
      <td></td>`;
    const acc=document.createElement('div'); acc.className='row-actions';
    acc.append(
      miniBtn('Ficha', ()=>openFicha(r)),
      miniBtn('Novedad', ()=>openNovedad(r)),
      miniBtn('WhatsApp', ()=>openMsg(r,'wa'),'wa'),
      miniBtn('Email', ()=>openMsg(r,'email'))
    );
    tr.lastElementChild.appendChild(acc);
    tb.appendChild(tr);
  });
}
function miniBtn(txt,fn,cls=''){ const b=document.createElement('button'); b.className='mini '+cls; b.textContent=txt; b.onclick=fn; return b; }

/* =========================================================
   FICHA (drawer)
   ========================================================= */
function rowsOfAlumno(r){
  const id=norm(F.idAlumno(r)), nm=lower(F.alumno(r));
  return STATE.rows.filter(x=> (norm(F.idAlumno(x))&&norm(F.idAlumno(x))===id) || lower(F.alumno(x))===nm);
}
function openFicha(r){
  STATE.current=r;
  const p=r._persona||{};
  const propias=rowsOfAlumno(r);
  const deuda=propias.reduce((s,x)=>s+F.total(x),0);
  $('#fichaTitulo').textContent = norm(F.alumno(r))||norm(F.familia(r));

  const conceptos=propias.map(x=>`<div class="ficha-row"><span>${norm(F.concepto(x))} · ${norm(F.mesAdeud(x))}</span><span>${money(F.total(x))}</span></div>`).join('')||'<p class="empty">Sin conceptos</p>';
  const novs=(r._novs||[]).map(n=>`
    <div class="nov-item">
      <div class="meta">${norm(n.Fecha)} ${norm(n.Hora)} · ${norm(pick(n,['Medio de contacto']))} · ${norm(pick(n,['Responsable de gestion','Responsable de gestión']))}</div>
      <div>${norm(pick(n,['Detalle de la gestion','Detalle de la gestión']))}</div>
      ${['si','sí'].includes(lower(pick(n,['Compromiso de pago'])))?`<div class="meta">Compromiso: ${money(pick(n,['Importe comprometido']))} · ${norm(pick(n,['Fecha prometida de pago','Fecha prometida']))}</div>`:''}
    </div>`).join('')||'<p class="empty">Sin novedades registradas</p>';

  $('#fichaBody').innerHTML=`
    <div class="ficha-block">
      <h4>Datos personales</h4>
      <div class="ficha-row"><span>Familia</span><span>${norm(F.familia(r))}</span></div>
      <div class="ficha-row"><span>Nivel / Curso</span><span>${norm(F.nivel(r))} · ${norm(F.curso(r))}</span></div>
      <div class="ficha-row"><span>Responsable</span><span>${r._resp||'—'}</span></div>
      <div class="ficha-row"><span>WhatsApp</span><span>${r._tel||'—'}</span></div>
      <div class="ficha-row"><span>Email</span><span>${r._email||'—'}</span></div>
      <div class="ficha-row"><span>Domicilio</span><span>${norm(pick(p,['Domicilio']))||'—'}</span></div>
    </div>
    <div class="ficha-block">
      <h4>Deuda actual: ${money(deuda)}</h4>
      ${conceptos}
    </div>
    <div class="ficha-block">
      <h4>Seguimiento</h4>
      <div class="ficha-row"><span>Estado</span><span>${seguimBadge(r._seguim)}</span></div>
      <div class="ficha-row"><span>Proxima accion</span><span>${r._proxAccion||'—'}</span></div>
    </div>
    <div class="ficha-block">
      <h4>Historial de novedades</h4>
      ${novs}
    </div>
    <div class="row-actions" style="margin-top:8px">
      <button class="btn btn-primary" id="fNov">Cargar novedad</button>
      <button class="btn btn-ghost" id="fWa">WhatsApp</button>
      <button class="btn btn-ghost" id="fEmail">Email</button>
    </div>`;
  $('#fNov').onclick=()=>openNovedad(r);
  $('#fWa').onclick=()=>openMsg(r,'wa');
  $('#fEmail').onclick=()=>openMsg(r,'email');
  $('#ficha').classList.add('open');
  $('#overlay').classList.remove('hidden');
}
function closeFicha(){ $('#ficha').classList.remove('open'); $('#overlay').classList.add('hidden'); }

/* =========================================================
   NOVEDAD (modal)
   ========================================================= */
let savingNov=false;
function openNovedad(r){
  STATE.current=r;
  $('#nvFamilia').value=norm(F.familia(r));
  $('#nvAlumno').value=norm(F.alumno(r));
  $('#nvMes').value=STATE.fecha||'';
  $('#nvResponsable').value=CONFIG.RESPONSABLE_DEFECTO||'';
  $('#nvDetalle').value=''; $('#nvImporte').value=''; $('#nvProxAccion').value='';
  $('#nvFechaProm').value=''; $('#nvFechaProx').value='';
  $('#nvCompromiso').value='No'; $('#nvSeguimiento').value='Pendiente';
  $('#nvError').classList.add('hidden');
  $('#modalNovedad').classList.remove('hidden');
}
function closeNovedad(){ $('#modalNovedad').classList.add('hidden'); }

async function saveNovedad(){
  if(savingNov) return;
  const r=STATE.current; if(!r) return;
  const detalle=$('#nvDetalle').value.trim();
  if(!norm(F.familia(r)) && !norm(F.alumno(r))){ return novErr('Falta familia o alumno.'); }
  if(!detalle){ return novErr('El detalle de la gestion es obligatorio.'); }

  savingNov=true; $('#nvSave').disabled=true; $('#nvSave').textContent='Guardando...';
  const novedad={
    'ID alumno':norm(F.idAlumno(r)),
    'ID familia':norm(F.idFamilia(r)),
    'Familia':norm(F.familia(r)),
    'Alumno':norm(F.alumno(r)),
    'Mes relacionado':$('#nvMes').value,
    'Tipo de contacto':$('#nvTipo').value,
    'Medio de contacto':$('#nvMedio').value,
    'Detalle de la gestion':detalle,
    'Detalle de la gestión':detalle,
    'Compromiso de pago':$('#nvCompromiso').value,
    'Fecha prometida de pago':$('#nvFechaProm').value,
    'Importe comprometido':$('#nvImporte').value,
    'Responsable de gestion':$('#nvResponsable').value,
    'Responsable de gestión':$('#nvResponsable').value,
    'Estado de seguimiento':$('#nvSeguimiento').value,
    'Proxima accion':$('#nvProxAccion').value,
    'Próxima acción':$('#nvProxAccion').value,
    'Fecha proxima accion':$('#nvFechaProx').value,
    'Fecha próxima acción':$('#nvFechaProx').value,
    'Origen de la novedad':'GitHub Pages'
  };
  try{
    await apiPost({action:'saveNovedad', novedad, colegio:STATE.colegio});
    toast('Novedad guardada','ok');
    closeNovedad();
    await reloadNovedades();
    hydrate(); renderPanel(); renderTable(); renderReporte();
    if($('#ficha').classList.contains('open')) openFicha(STATE.current);
  }catch(err){ novErr('Error al guardar: '+err.message); }
  finally{ savingNov=false; $('#nvSave').disabled=false; $('#nvSave').textContent='Guardar novedad'; }
}
function novErr(m){ const e=$('#nvError'); e.textContent=m; e.classList.remove('hidden'); }

/* =========================================================
   MENSAJES (WhatsApp / Email)
   ========================================================= */
let msgMode='wa';
function fillTemplate(tpl, r){
  const propias=rowsOfAlumno(r);
  const imp=propias.reduce((s,x)=>s+F.total(x),0);
  const conceptos=[...new Set(propias.map(x=>norm(F.concepto(x))).filter(Boolean))].join(', ');
  return tpl
    .replaceAll('{responsable}', r._resp||norm(F.familia(r)))
    .replaceAll('{colegio}', coleNombre())
    .replaceAll('{alumno}', norm(F.alumno(r)))
    .replaceAll('{curso}', norm(F.curso(r)))
    .replaceAll('{moneda}', coleMoneda())
    .replaceAll('{importe}', num(imp).toLocaleString('es-AR'))
    .replaceAll('{conceptos}', conceptos||'conceptos varios')
    .replaceAll('{mes}', norm(F.mesAdeud(r))||fmtFecha(STATE.fecha||''));
}
function openMsg(r, mode){
  STATE.current=r; msgMode=mode;
  $('#msgError').classList.add('hidden');
  const sel=$('#msgTemplate'); sel.innerHTML='';
  if(mode==='wa'){
    if(!r._tel){ toast('Esta persona no tiene WhatsApp cargado','bad'); return; }
    $('#msgTitulo').textContent='Generar WhatsApp';
    $('#msgSubjectWrap').classList.add('hidden');
    Object.keys(CONFIG.WHATSAPP_TEMPLATES).forEach(k=>sel.add(new Option(k,k)));
  }else{
    if(!r._email){ toast('Esta persona no tiene email cargado','bad'); return; }
    $('#msgTitulo').textContent='Generar Email';
    $('#msgSubjectWrap').classList.remove('hidden');
    Object.keys(CONFIG.EMAIL_TEMPLATES).forEach(k=>sel.add(new Option(k,k)));
  }
  applyTemplate();
  $('#modalMsg').classList.remove('hidden');
}
function applyTemplate(){
  const r=STATE.current; const key=$('#msgTemplate').value;
  if(msgMode==='wa'){
    $('#msgBody').value=fillTemplate(CONFIG.WHATSAPP_TEMPLATES[key]||'', r);
  }else{
    const t=CONFIG.EMAIL_TEMPLATES[key]||{subject:'',body:''};
    $('#msgSubject').value=fillTemplate(t.subject, r);
    $('#msgBody').value=fillTemplate(t.body, r);
  }
}
function closeMsg(){ $('#modalMsg').classList.add('hidden'); }

async function sendMsg(){
  const r=STATE.current; const body=$('#msgBody').value.trim();
  if(!body){ msgErr('El mensaje no puede estar vacio.'); return; }

  if(msgMode==='wa'){
    const tel=r._tel.replace(/[^0-9]/g,'');
    if(tel.length<8){ msgErr('Telefono WhatsApp invalido.'); return; }
    window.open(`https://wa.me/${tel}?text=${encodeURIComponent(body)}`,'_blank');
    closeMsg();
    offerRegister(r,'WhatsApp', body);
  }else{
    const email=r._email;
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)){ msgErr('Email invalido.'); return; }
    const subject=$('#msgSubject').value.trim();
    // Por defecto usa mailto (sin enviar desde servidor). 
    window.location.href=`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    closeMsg();
    offerRegister(r,'Email', body);
  }
}
function msgErr(m){ const e=$('#msgError'); e.textContent=m; e.classList.remove('hidden'); }

/* Tras generar mensaje, ofrecer registrar como novedad */
function offerRegister(r, medio, mensaje){
  if(!confirm(`¿Registrar esta gestion por ${medio} como novedad?`)) return;
  openNovedad(r);
  $('#nvMedio').value=medio;
  $('#nvTipo').value='Saliente';
  $('#nvSeguimiento').value='Pendiente de respuesta';
  $('#nvDetalle').value=`[${medio}] `+mensaje.slice(0,400);
}

/* =========================================================
   REPORTES
   ========================================================= */
function renderReporte(){
  const tipo=$('#repTipo').value;
  let headers=[], data=[];

  const rows=STATE.rows, novs=STATE.novedades;
  const dias=CONFIG.DIAS_SIN_GESTION||15;

  if(tipo==='nivel'||tipo==='curso'||tipo==='concepto'){
    const fn = tipo==='nivel'?F.nivel : tipo==='curso'?F.curso : F.concepto;
    headers=['Categoria','Registros','Deuda total'];
    const m={};
    rows.forEach(r=>{const k=norm(fn(r))||'(sin dato)'; m[k]=m[k]||{c:0,t:0}; m[k].c++; m[k].t+=F.total(r);});
    data=Object.entries(m).sort((a,b)=>b[1].t-a[1].t).map(([k,v])=>[k,v.c,money(v.t)]);
  }
  else if(tipo==='familia'||tipo==='alumno'){
    const fn = tipo==='familia'?F.familia:F.alumno;
    headers=['Nombre','Conceptos','Deuda total','Ultima gestion','Seguimiento'];
    const m={};
    rows.forEach(r=>{const k=norm(fn(r))||'(sin dato)'; m[k]=m[k]||{c:0,t:0,r}; m[k].c++; m[k].t+=F.total(r);});
    data=Object.entries(m).sort((a,b)=>b[1].t-a[1].t).map(([k,v])=>[k,v.c,money(v.t),v.r._ultima?norm(v.r._ultima.Fecha):'—',v.r._seguim||'—']);
  }
  else if(tipo==='responsable'){
    headers=['Responsable','Gestiones'];
    const m={};
    novs.forEach(n=>{const k=norm(pick(n,['Responsable de gestion','Responsable de gestión']))||'(sin dato)'; m[k]=(m[k]||0)+1;});
    data=Object.entries(m).sort((a,b)=>b[1]-a[1]);
  }
  else if(tipo==='sinGestionAlumno'||tipo==='sinGestionFamilia'){
    const fn = tipo==='sinGestionAlumno'?F.alumno:F.familia;
    headers=['Nombre','Dias sin gestion','Deuda'];
    const seen={};
    rows.forEach(r=>{
      if(r._diasSinGestion>dias){
        const k=norm(fn(r)); if(seen[k]) return; seen[k]=1;
        data.push([k, r._diasSinGestion===Infinity?'sin gestion':r._diasSinGestion, money(F.total(r))]);
      }
    });
  }
  else if(tipo==='compVencidos'||tipo==='compProximos'){
    headers=['Alumno','Familia','Importe comprometido','Fecha prometida','Responsable'];
    const hoy=new Date(); const limite=new Date(); limite.setDate(hoy.getDate()+7);
    novs.forEach(n=>{
      if(!['si','sí'].includes(lower(pick(n,['Compromiso de pago'])))) return;
      const f=pick(n,['Fecha prometida de pago','Fecha prometida']); if(!f) return;
      const fd=new Date(f); if(isNaN(fd)) return;
      const vencido = fd<hoy;
      const proximo = fd>=hoy && fd<=limite;
      if((tipo==='compVencidos'&&vencido)||(tipo==='compProximos'&&proximo)){
        data.push([norm(pick(n,['Alumno'])),norm(pick(n,['Familia'])),money(pick(n,['Importe comprometido'])),norm(f),norm(pick(n,['Responsable de gestion','Responsable de gestión']))]);
      }
    });
  }
  else if(tipo==='whatsapp'||tipo==='email'){
    const medio= tipo==='whatsapp'?'whatsapp':'email';
    headers=['Fecha','Alumno','Familia','Detalle','Responsable'];
    novs.filter(n=>lower(pick(n,['Medio de contacto']))===medio).forEach(n=>{
      data.push([norm(n.Fecha),norm(pick(n,['Alumno'])),norm(pick(n,['Familia'])),norm(pick(n,['Detalle de la gestion','Detalle de la gestión'])).slice(0,60),norm(pick(n,['Responsable de gestion','Responsable de gestión']))]);
    });
  }
  else if(tipo==='evolucion'){
    headers=['Mes','Registros','Deuda total'];
    showLoader('Calculando evolucion...');
    loadEvolucion().finally(hideLoader);
    return;
  }

  paintReporte(headers,data);
}
function paintReporte(headers,data){
  const t=$('#tablaReporte');
  t.querySelector('thead').innerHTML='<tr>'+headers.map(h=>`<th>${h}</th>`).join('')+'</tr>';
  t.querySelector('tbody').innerHTML = data.length
    ? data.map(row=>'<tr>'+row.map(c=>`<td>${c}</td>`).join('')+'</tr>').join('')
    : `<tr><td colspan="${headers.length}" class="empty">Sin datos</td></tr>`;
  STATE._lastReport={headers,data};
}
async function loadEvolucion(){
  const data=[];
  for(const f of STATE.fechas){
    try{
      const r = f===STATE.fecha ? {rows:STATE.rows}
        : await api({action:'getMora', colegio:STATE.colegio, fecha:f});
      const rows=(r.rows||[]).filter(x=>F.saldo(x)>0);
      data.push([fmtFecha(f), rows.length, money(rows.reduce((s,x)=>s+F.total(x),0))]);
    }catch(e){ data.push([fmtFecha(f),'error','—']); }
  }
  paintReporte(['Fecha de corte','Registros','Deuda total'],data);
}

/* =========================================================
   EXPORTAR CSV
   ========================================================= */
function exportCSV(headers, rows, filename){
  const esc=v=>`"${String(v).replace(/"/g,'""')}"`;
  const csv=[headers.map(esc).join(','), ...rows.map(r=>r.map(esc).join(','))].join('\n');
  const blob=new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=filename; a.click();
}
function exportTabla(){
  const rows=filteredRows().map(r=>[
    norm(F.familia(r)),norm(F.alumno(r)),norm(F.nivel(r)),norm(F.curso(r)),
    norm(F.concepto(r)),norm(F.mesAdeud(r)),F.total(r),norm(F.estado(r)),
    r._ultima?norm(r._ultima.Fecha):'',r._seguim,r._proxAccion
  ]);
  exportCSV(['Familia/Responsable','Alumno','Ciclo','Curso','Concepto','Periodo','Adeudado','Estado','Ultima gestion','Seguimiento','Proxima accion'],rows,`mora_${STATE.fecha||''}.csv`);
}

/* =========================================================
   UI HELPERS
   ========================================================= */
function showLoader(t='Cargando...'){ $('#loaderTxt').textContent=t; $('#loader').classList.remove('hidden'); }
function hideLoader(){ $('#loader').classList.add('hidden'); }
let toastT;
function toast(msg,type=''){ const el=$('#toast'); el.textContent=msg; el.className='toast '+type; el.classList.remove('hidden'); clearTimeout(toastT); toastT=setTimeout(()=>el.classList.add('hidden'),3200); }

/* =========================================================
   EVENTOS
   ========================================================= */
function bind(){
  $('#selColegio').onchange=e=>{ STATE.colegio=e.target.value; STATE.fecha=null; try{localStorage.setItem('coleActivo',e.target.value);}catch(x){} closeFicha(); loadAll(STATE.colegio); };
  $$('.tab').forEach(t=>t.onclick=()=>{
    $$('.tab').forEach(x=>x.classList.remove('active')); t.classList.add('active');
    $$('.view').forEach(v=>v.classList.remove('active'));
    $('#view-'+t.dataset.view).classList.add('active');
  });
  $('#selMonth').onchange=e=>loadAll(STATE.colegio, e.target.value);
  $('#btnRefresh').onclick=()=>loadAll(STATE.colegio, STATE.fecha);

  ['#fBuscar','#fNivel','#fCurso','#fEstado','#fSeguimiento','#fMedio','#fResponsable','#fCompromiso','#fWhatsapp','#fEmail']
    .forEach(s=>{ const el=$(s); el.oninput=renderTable; el.onchange=renderTable; });
  $('#btnExport').onclick=exportTabla;

  $('#repTipo').onchange=renderReporte;
  $('#btnRepExport').onclick=()=>{ const r=STATE._lastReport; if(r) exportCSV(r.headers,r.data,'reporte.csv'); };

  $('#fichaClose').onclick=closeFicha;
  $('#overlay').onclick=closeFicha;

  $('#novClose').onclick=closeNovedad;
  $('#nvCancel').onclick=closeNovedad;
  $('#nvSave').onclick=saveNovedad;

  $('#msgClose').onclick=closeMsg;
  $('#msgCancel').onclick=closeMsg;
  $('#msgTemplate').onchange=applyTemplate;
  $('#msgSend').onclick=sendMsg;
}

/* =========================================================
   INIT
   ========================================================= */
window.addEventListener('DOMContentLoaded',()=>{
  bind();
  if(!CONFIG.APPS_SCRIPT_URL || CONFIG.APPS_SCRIPT_URL.includes('PEGA_TU_ID')){
    toast('Configura APPS_SCRIPT_URL en config.js','bad');
    return;
  }
  // recordar ultimo colegio elegido
  let inicial=null; try{ inicial=localStorage.getItem('coleActivo'); }catch(e){}
  loadAll(inicial||undefined);
});
