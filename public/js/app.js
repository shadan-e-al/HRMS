const $=s=>document.querySelector(s);let me=null,stream=null,descriptor=null,modelsReady=false,trackingTimer=null,trackingStatusTimer=null,trackingLiveTimer=null;
let effectivePermissions=new Set(),trackingWatchId=null,trackingPingQueue=Promise.resolve();
const pagePermission={dashboard:'dashboard.view',employees:'employees.view',attendance:'attendance.view',leaves:'leave.view',offices:'offices.view',face:'face.use',tracking:'tracking.view',payroll:'payroll.view',reports:'reports.view',settings:'permissions.manage'};
const api=async(url,opts={})=>{const r=await fetch(url,{credentials:'same-origin',headers:{'Content-Type':'application/json',...(opts.headers||{})},...opts});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error(d.message||'Request failed');return d};
function toast(s){const t=$('#toast');t.textContent=s;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),2600)}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function role(...r){return r.includes(me.role)}
function page(p){if(me?.role!=='super_admin'&&!effectivePermissions.has(pagePermission[p])){toast('You do not have permission to open this section.');return}document.querySelectorAll('.page').forEach(x=>x.classList.add('hidden'));$('#'+p).classList.remove('hidden');$('#pageName').textContent=p[0].toUpperCase()+p.slice(1);document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===p));$('#sidebar').classList.remove('open');if(p==='dashboard')dashboard();if(p==='employees')employees();if(p==='attendance')attendance();if(p==='leaves')leaves();if(p==='offices')offices();if(p==='tracking'){loadTrackingEmployees();startLiveMapRefresh();}else stopLiveMapRefresh();if(p==='payroll')payroll();if(p==='settings')permissions()}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>page(b.dataset.page));
$('#menu').onclick=()=>$('#sidebar').classList.toggle('open');$('#theme').onclick=()=>document.body.classList.toggle('dark');
$('#loginForm').onsubmit=async e=>{e.preventDefault();try{const d=await api('/api/auth/login',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});me=d.user;show()}catch(x){$('#loginError').textContent=x.message}};
async function show(){try{const pd=await api('/api/permissions/me');effectivePermissions=new Set(pd.permissions||[])}catch(e){effectivePermissions=new Set()}applyNavigationPermissions();$('#login').classList.add('hidden');$('#app').classList.remove('hidden');$('#who').textContent=(me.name||me.full_name||'User')+' · '+me.role;$('#firstName').textContent=' '+(me.name||me.full_name||'User').split(' ')[0];$('#today').textContent=new Date().toLocaleDateString();const firstPage=Object.keys(pagePermission).find(k=>me.role==='super_admin'||effectivePermissions.has(pagePermission[k]));if(firstPage)page(firstPage);await syncTracking();if(me.role==='employee'&&!trackingStatusTimer)trackingStatusTimer=setInterval(syncTracking,30000)}
function applyNavigationPermissions(){document.querySelectorAll('[data-page]').forEach(b=>{const key=b.dataset.permission||pagePermission[b.dataset.page];b.classList.toggle('hidden',me?.role!=='super_admin'&&!effectivePermissions.has(key));});document.querySelectorAll('.page').forEach(section=>{const key=pagePermission[section.id];section.classList.toggle('hidden',me?.role!=='super_admin'&&!effectivePermissions.has(key));});}
async function init(){try{const d=await api('/api/auth/me');me=d.user;await show()}catch{}}
$('#logout').onclick=async()=>{stopLiveMapRefresh();stopTracking();if(trackingStatusTimer)clearInterval(trackingStatusTimer);trackingStatusTimer=null;await api('/api/auth/logout',{method:'POST'});location.reload()};
async function dashboard(){if(!role('super_admin','admin','hr','manager'))return;try{const d=await api('/api/admin/dashboard');$('#total').textContent=d.totalEmployees;$('#present').textContent=d.present;$('#working').textContent=d.working;$('#late').textContent=d.late}catch(e){toast(e.message)}}
async function offices(){try{const d=await api('/api/admin/offices');$('#officeList').innerHTML=d.offices.map(o=>`<p><b>${esc(o.name)}</b> · ${o.radius_m}m radius · ${o.latitude}, ${o.longitude}</p>`).join('')||'No office locations yet.';$('#eo').innerHTML=d.offices.map(o=>`<option value="${o.id}">${esc(o.name)}</option>`).join('')}catch(e){toast(e.message)}}
$('#createOffice').onclick=async()=>{try{await api('/api/admin/offices',{method:'POST',body:JSON.stringify({name:$('#on').value,address:$('#oa').value,latitude:Number($('#olat').value),longitude:Number($('#olng').value),radiusM:Number($('#orad').value)})});toast('Office created');offices()}catch(e){toast(e.message)}};
async function employees(){try{const d=await api('/api/employees?q='+encodeURIComponent($('#search').value));$('#employeeRows').innerHTML=d.employees.map(u=>`<tr><td>${esc(u.full_name)}</td><td>${esc(u.employee_code)}</td><td>${u.role}</td><td>${esc(u.office_name||'—')}</td><td>${u.face_enrolled_at?'Enrolled':'Pending'}</td><td>${u.tracking_enabled?'Enabled':'Disabled'}</td><td>${role('super_admin','admin','hr')?`<button data-track="${u.id}" data-enabled="${u.tracking_enabled?0:1}">${u.tracking_enabled?'Disable':'Enable'} tracking</button> ${u.face_enrollment_locked?`<button data-unlock="${u.id}">Unlock face</button>`:''}`:'—'}</td></tr>`).join('');document.querySelectorAll('[data-track]').forEach(b=>b.onclick=async()=>{const old=b.textContent;b.disabled=true;b.textContent='Saving…';try{const d=await api('/api/admin/employees/'+b.dataset.track+'/tracking',{method:'PATCH',body:JSON.stringify({enabled:b.dataset.enabled==='1'})});toast(d.trackingEnabled?'Tracking permission enabled. Employee must be checked in and keep the app open.':'Tracking permission disabled.');await employees()}catch(e){toast(e.message);b.disabled=false;b.textContent=old}});document.querySelectorAll('[data-unlock]').forEach(b=>b.onclick=async()=>{if(confirm('Unlock face enrollment for this employee?')){await api('/api/employees/'+b.dataset.unlock+'/face/unlock',{method:'POST'});employees()}})}catch(e){toast(e.message)}}
$('#search').oninput=()=>employees();
$('#createEmployee').onclick=async()=>{try{await api('/api/employees',{method:'POST',body:JSON.stringify({employeeCode:$('#ec').value,fullName:$('#en').value,email:$('#ee').value,password:$('#ep').value,role:$('#er').value,officeId:Number($('#eo').value)})});toast('Employee created');employees()}catch(e){toast(e.message)}};
async function attendance(){try{const d=await api('/api/attendance/today');$('#attendanceRows').innerHTML=d.attendance.map(a=>`<tr><td>${esc(a.full_name)}</td><td>${a.work_date}</td><td>${a.check_in||'—'}</td><td>${a.check_out||'—'}</td><td>${a.status}</td></tr>`).join('')||'<tr><td colspan="5">No attendance yet.</td></tr>'}catch(e){toast(e.message)}}
async function leaves(){try{const d=await api('/api/hr/leaves');$('#leaveRows').innerHTML=d.leaves.map(l=>`<tr><td>${esc(l.full_name)}</td><td>${l.start_date} – ${l.end_date}</td><td>${esc(l.reason)}</td><td>${l.status}</td><td>${role('super_admin','admin','hr','manager')&&l.status==='pending'?`<button data-leave="${l.id}" data-status="approved">Approve</button> <button data-leave="${l.id}" data-status="rejected">Reject</button>`:'—'}</td></tr>`).join('')||'<tr><td colspan="5">No leave requests.</td></tr>';document.querySelectorAll('[data-leave]').forEach(b=>b.onclick=async()=>{await api('/api/hr/leaves/'+b.dataset.leave,{method:'PATCH',body:JSON.stringify({status:b.dataset.status})});leaves()})}catch(e){toast(e.message)}}
$('#applyLeave').onclick=async()=>{try{await api('/api/hr/leaves',{method:'POST',body:JSON.stringify({startDate:$('#ls').value,endDate:$('#le').value,reason:$('#lr').value})});toast('Leave request submitted');leaves()}catch(e){toast(e.message)}};
async function loadModels(){if(modelsReady)return;await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri('/models'),faceapi.nets.faceLandmark68Net.loadFromUri('/models'),faceapi.nets.faceRecognitionNet.loadFromUri('/models')]);modelsReady=true}
$('#startCam').onclick=async()=>{try{await loadModels();stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});$('#cam').srcObject=stream;$('#enroll').disabled=false;$('#faceStatus').textContent='Camera ready. Keep your face centred.'}catch(e){$('#faceStatus').textContent='Camera/model error: '+e.message}};
$('#stopCam').onclick=()=>{stream?.getTracks().forEach(t=>t.stop());stream=null;$('#cam').srcObject=null;$('#enroll').disabled=true};
async function captureDescriptor(){const result=await faceapi.detectSingleFace($('#cam'),new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withFaceDescriptor();if(!result)throw Error('No face detected. Adjust lighting and try again.');return Array.from(result.descriptor)}
$('#enroll').onclick=async()=>{try{const desc=await captureDescriptor();await api('/api/attendance/face/enroll',{method:'POST',body:JSON.stringify({descriptor:desc})});$('#faceStatus').textContent='Face enrolled. Enrollment is now locked.';toast('Face enrolled')}catch(e){toast(e.message)}};
let gpsMaxAccuracyMeters=100;
async function refreshGpsAccuracy(){try{const s=await api('/api/admin/settings/gps-accuracy');gpsMaxAccuracyMeters=Number(s.maxAccuracyMeters)||100;return gpsMaxAccuracyMeters}catch(e){return gpsMaxAccuracyMeters}}
async function gps(){
 if(!navigator.geolocation)throw Error('This device/browser does not provide GPS location.');
 await refreshGpsAccuracy();
 let lastAccuracy=null,lastError=null;
 for(let attempt=1;attempt<=3;attempt++){
  try{
   const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0}));
   const result={latitude:pos.coords.latitude,longitude:pos.coords.longitude,accuracy:pos.coords.accuracy};
   lastAccuracy=result.accuracy;
   if(Number.isFinite(lastAccuracy)&&lastAccuracy<=gpsMaxAccuracyMeters)return result;
  }catch(e){lastError=e;if(e.code===1)throw Error('Location permission is denied. Allow location access in your browser settings.');}
  if(attempt<3)await new Promise(r=>setTimeout(r,1800));
 }
 if(Number.isFinite(lastAccuracy))throw Error(`GPS accuracy is ${Math.round(lastAccuracy)}m. The administrator allows up to ${gpsMaxAccuracyMeters}m. Move outdoors, wait for GPS to settle, and retry.`);
 throw Error(lastError?.message||'Unable to get a GPS fix. Please retry outdoors.');
}
async function mark(action){try{if(!stream)throw Error('Start the camera first.');const desc=await captureDescriptor(),pos=await gps();const d=await api('/api/attendance/verify',{method:'POST',body:JSON.stringify({...pos,descriptor:desc,action})});$('#attendanceStatus').textContent=d.message+' · '+d.distanceMeters+'m from office';toast(d.message);if(action==='checkin')startTracking();else stopTracking()}catch(e){$('#attendanceStatus').textContent=e.message;toast(e.message)}}
function sendTrackedPosition(position){
 if(!me||me.role!=='employee')return;
 const coords=position.coords;
 const pos={latitude:coords.latitude,longitude:coords.longitude,accuracy:coords.accuracy};
 // Preserve every browser-reported GPS fix in order, including while this tab is hidden.
 trackingPingQueue=trackingPingQueue.then(async()=>{
  if(!me||me.role!=='employee'||trackingWatchId===null)return;
  await refreshGpsAccuracy();
  if(!Number.isFinite(pos.accuracy)||pos.accuracy>gpsMaxAccuracyMeters)return;
  try{await api('/api/admin/locations/ping',{method:'POST',body:JSON.stringify(pos)});}
  catch(e){if(e.message&&/disabled|active work session/i.test(e.message))stopTracking();}
 }).catch(e=>console.warn('GPS update failed:',e));
}
function startTracking(){
 stopTracking();
 if(!me||me.role!=='employee'||!navigator.geolocation)return;
 // watchPosition is event-driven: send each new GPS fix instead of polling every 2 minutes.
 // Do not pause it on document.visibilitychange; hidden-tab updates are allowed where the browser permits.
 trackingWatchId=navigator.geolocation.watchPosition(sendTrackedPosition,e=>{
  if(e.code===1)toast('Location permission was denied. Tracking cannot continue.');
  else console.warn('GPS watch:',e.message||e);
 },{enableHighAccuracy:true,maximumAge:0,timeout:30000});
}
function stopTracking(){
 if(trackingWatchId!==null&&navigator.geolocation)navigator.geolocation.clearWatch(trackingWatchId);
 trackingWatchId=null;
 if(trackingTimer)clearInterval(trackingTimer);
 trackingTimer=null;
}
async function syncTracking(){if(!me||me.role!=='employee')return;try{const s=await api('/api/admin/locations/tracking-status');if(s.trackingEnabled&&s.activeSession){if(trackingWatchId===null)startTracking()}else stopTracking()}catch(e){stopTracking()}}
$('#checkin').onclick=()=>mark('checkin');$('#checkout').onclick=()=>mark('checkout');
init();

let map=null,markers=null,historyLayer=null,historyRefreshTimer=null;
async function ensureTrackingMap(){
 if(!window.L)throw Error('Map library not loaded');
 if(!map){
  map=L.map('liveMap',{scrollWheelZoom:true}).setView([22.5,79.0],5);
  // Use keyless community OSM tile endpoints with automatic fallback. The previous
  // Esri endpoint returned "Map data not yet available" in the user's browser.
  const tileSources=[
   {url:'https://tile.openstreetmap.de/{z}/{x}/{y}.png',attribution:'© OpenStreetMap contributors · tiles © openstreetmap.de'},
   {url:'https://tile.openstreetmap.fr/hot/{z}/{x}/{y}.png',attribution:'© OpenStreetMap contributors · HOT style'},
   {url:'https://tile.openstreetmap.org/{z}/{x}/{y}.png',attribution:'© OpenStreetMap contributors'}
  ];
  let tileSourceIndex=0, tileFallbackStarted=false;
  const addTileSource=()=>{
   const source=tileSources[tileSourceIndex];
   const layer=L.tileLayer(source.url,{maxZoom:19,attribution:source.attribution, crossOrigin:true, updateWhenIdle:true, keepBuffer:2});
   layer.on('tileerror',()=>{
    if(tileFallbackStarted)return;
    tileFallbackStarted=true;
    if(tileSourceIndex<tileSources.length-1){
     map.removeLayer(layer);tileSourceIndex++;tileFallbackStarted=false;
     addTileSource();
     if(!window.__hrmsTileFallbackShown){window.__hrmsTileFallbackShown=true;toast('Switching to an alternate map tile source…')}
    }else if(!window.__hrmsTileErrorShown){
     window.__hrmsTileErrorShown=true;toast('Map tiles are unavailable from the configured providers. Check internet access or firewall restrictions.');
    }
   });
   layer.addTo(map);
  };
  addTileSource();markers=L.layerGroup().addTo(map);historyLayer=L.layerGroup().addTo(map);
 }
 setTimeout(()=>map.invalidateSize(),100);
}
async function loadTrackingEmployees(){
 try{
  const today=new Date();const localToday=new Date(today.getTime()-today.getTimezoneOffset()*60000).toISOString().slice(0,10);
  if(!$('#historyFrom').value)$('#historyFrom').value=localToday;
  if(!$('#historyTo').value)$('#historyTo').value=localToday;
  const d=await api('/api/admin/locations/tracking-employees');
  const select=$('#historyEmployee'),current=select.value;
  select.innerHTML='<option value="">Select employee</option>'+d.employees.map(e=>`<option value="${e.id}">${esc(e.full_name)} (${esc(e.employee_code)})</option>`).join('');
  if(current&&d.employees.some(e=>String(e.id)===current))select.value=current;
  else if(d.employees.length===1)select.value=String(d.employees[0].id);
  if(select.value)await showEmployeeHistory();
 }catch(e){toast(e.message)}
}
async function loadMap(){
 try{
  await ensureTrackingMap();
  const d=await api('/api/admin/locations/live');
  markers.clearLayers();
  d.locations.forEach(p=>L.marker([p.latitude,p.longitude]).bindPopup(`<b>${esc(p.full_name)}</b><br>${esc(p.employee_code)}<br>${esc(p.recorded_at)}<br>Accuracy: ${Math.round(Number(p.accuracy_m)||0)} m`).addTo(markers));
  if(d.locations.length&&!$('#historyEmployee').value)map.fitBounds(d.locations.map(p=>[p.latitude,p.longitude]),{padding:[30,30],maxZoom:14});
  $('#trackingList').textContent=`${d.locations.length} employee location(s) updated in the last 15 minutes. Select an employee below to view their route history.`;
 }catch(e){toast(e.message)}
}
async function showEmployeeHistory(){
 const id=$('#historyEmployee').value;
 if(!id){$('#historyStatus').textContent='Choose an employee first.';return}
 try{
  await ensureTrackingMap();
  const q=new URLSearchParams();
  if($('#historyFrom').value)q.set('from',$('#historyFrom').value);
  if($('#historyTo').value)q.set('to',$('#historyTo').value);
  q.set('limit','1500');
  const d=await api(`/api/admin/locations/${encodeURIComponent(id)}/history?${q.toString()}`);
  historyLayer.clearLayers();
  const pts=d.history||[];
  if(pts.length){
   const coords=pts.map(p=>[Number(p.latitude),Number(p.longitude)]);
   L.polyline(coords,{color:'#6258e8',weight:5,opacity:.85}).addTo(historyLayer);
   L.circleMarker(coords[0],{radius:7,color:'#15803d',fillColor:'#22c55e',fillOpacity:1}).bindPopup('First recorded location<br>'+esc(pts[0].recorded_at)).addTo(historyLayer);
   L.circleMarker(coords[coords.length-1],{radius:8,color:'#b91c1c',fillColor:'#ef4444',fillOpacity:1}).bindPopup('Latest recorded location<br>'+esc(pts[pts.length-1].recorded_at)).addTo(historyLayer);
   pts.forEach((p,i)=>{if(i===0||i===pts.length-1)return;L.circleMarker([p.latitude,p.longitude],{radius:3,color:'#4338ca',fillOpacity:.8}).bindPopup(`${esc(p.recorded_at)}<br>Accuracy: ${Math.round(Number(p.accuracy_m)||0)} m`).addTo(historyLayer)});
   map.fitBounds(coords,{padding:[35,35],maxZoom:16});
  }
  $('#historyStatus').textContent=`${d.employee.full_name} · ${pts.length} recorded GPS point(s) · ${d.employee.tracking_enabled?'Tracking permission enabled':'Tracking permission disabled'}. The route connects recorded points; it does not represent continuous GPS between updates.`;
  $('#historyRows').innerHTML=pts.slice().reverse().map(p=>`<tr><td>${esc(p.recorded_at)}</td><td>${Number(p.latitude).toFixed(6)}</td><td>${Number(p.longitude).toFixed(6)}</td><td>${Math.round(Number(p.accuracy_m)||0)} m</td></tr>`).join('')||'<tr><td colspan="4">No location history found for this employee and date range.</td></tr>';
 }catch(e){$('#historyStatus').textContent=e.message;toast(e.message)}
}
function startLiveMapRefresh(){stopLiveMapRefresh();loadMap();trackingLiveTimer=setInterval(()=>{if(!document.hidden&&!$('#tracking').classList.contains('hidden'))loadMap()},90000)}
function stopLiveMapRefresh(){if(trackingLiveTimer)clearInterval(trackingLiveTimer);trackingLiveTimer=null}
$('#refreshMap').onclick=loadMap;
$('#showHistory').onclick=showEmployeeHistory;
$('#historyEmployee').onchange=showEmployeeHistory;
$('#historyFrom').onchange=showEmployeeHistory;
$('#historyTo').onchange=showEmployeeHistory;
$('#historyAutoRefresh').onchange=()=>{
 if(historyRefreshTimer)clearInterval(historyRefreshTimer);
 historyRefreshTimer=null;
 if($('#historyAutoRefresh').checked)historyRefreshTimer=setInterval(()=>{if(!document.hidden&&!$('#tracking').classList.contains('hidden')&&$('#historyEmployee').value)showEmployeeHistory()},120000);
};
$('#historyAutoRefresh').dispatchEvent(new Event('change'));
async function payroll(){
 try{const d=await api('/api/hr/payroll');$('#payRows').innerHTML=d.payroll.map(p=>`<tr><td>${esc(p.full_name)}</td><td>${p.period_month}</td><td>${p.gross_amount}</td><td>${p.net_amount}</td><td>${p.status}</td></tr>`).join('')||'<tr><td colspan="5">No payroll records.</td></tr>'}catch(e){toast(e.message)}
}
$('#makePayroll').onclick=async()=>{
 try{const basic=Number($('#pb').value),allowance=Number($('#pa').value||0),deduction=Number($('#pd').value||0);
 await api('/api/hr/payroll',{method:'POST',body:JSON.stringify({employeeId:Number($('#peid').value),periodMonth:$('#ppm').value,basicAmount:basic,allowancesAmount:allowance,deductionsAmount:deduction,grossAmount:basic+allowance})});
 toast('Payroll draft created');payroll()
 }catch(e){toast(e.message)}
};
async function download(kind){
 const q=new URLSearchParams();if($('#rf').value)q.set('from',$('#rf').value);if($('#rt').value)q.set('to',$('#rt').value);if($('#rs').value)q.set('status',$('#rs').value);
 const r=await fetch('/api/reports/attendance.'+kind+'?'+q,{credentials:'same-origin'});if(!r.ok){const d=await r.json();throw Error(d.message||'Export failed')}
 const blob=await r.blob(),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='hrms-attendance.'+kind;a.click();URL.revokeObjectURL(url)
}
$('#xlsx').onclick=()=>download('xlsx').catch(e=>toast(e.message));$('#pdf').onclick=()=>download('pdf').catch(e=>toast(e.message));
const permissionKeys=['dashboard.view','employees.view','employees.manage','attendance.view','attendance.correct','leave.view','leave.review','offices.view','offices.manage','face.use','tracking.view','tracking.manage','payroll.view','payroll.manage','reports.view','reports.export','permissions.manage'];
async function permissions(){
 try{
  const d=await api('/api/permissions');
  const existing=new Map(d.permissions.map(x=>[x.role_name+':'+x.permission_key,!!x.allowed]));
  $('#permissionMatrix').innerHTML=['admin','hr','manager','employee'].map(r=>`<h3>${r}</h3>`+permissionKeys.map(k=>{const val=existing.has(r+':'+k)?existing.get(r+':'+k):(d.defaults?.[r]||[]).includes(k);return `<label style="display:inline-flex;align-items:center;gap:7px;margin:8px 14px 8px 0"><input type="checkbox" data-role="${r}" data-key="${k}" ${val?'checked':''}>${k}</label>`}).join('')).join('');
  const users=await api('/api/permissions/users');$('#permissionUser').innerHTML='<option value="">Select employee</option>'+users.users.map(u=>`<option value="${u.id}">${esc(u.full_name)} · ${esc(u.employee_code)} · ${esc(u.role)}</option>`).join('');
  try{const gps=await api('/api/admin/settings/gps-accuracy');$('#gpsMaxAccuracy').value=gps.maxAccuracyMeters;gpsMaxAccuracyMeters=Number(gps.maxAccuracyMeters)||100;$('#gpsAccuracyStatus').textContent=`Current maximum accepted GPS uncertainty: ${gpsMaxAccuracyMeters} metres.`}catch(gpsError){$('#gpsAccuracyStatus').textContent='GPS setting could not be loaded: '+gpsError.message}
 }catch(e){toast(e.message)}
}
async function loadSelectedUserPermissions(){const id=$('#permissionUser').value;if(!id){$('#userPermissionMatrix').innerHTML='';$('#saveUserPermissions').disabled=true;return}try{const d=await api('/api/permissions/users/'+id);$('#userPermissionMatrix').innerHTML=d.permissions.map(p=>`<label style="display:flex;align-items:center;gap:9px;margin:9px 0"><input type="checkbox" data-user-key="${p.key}" ${p.allowed?'checked':''}>${p.key}${p.custom?' · custom override':' · role default'}</label>`).join('');$('#saveUserPermissions').disabled=false;$('#userPermissionStatus').textContent=`Editing access for ${d.user.full_name}. Checked permissions are allowed; unchecked permissions are denied for this employee.`}catch(e){toast(e.message)}}
$('#loadUserPermissions').onclick=loadSelectedUserPermissions;$('#permissionUser').onchange=loadSelectedUserPermissions;
$('#saveUserPermissions').onclick=async()=>{const id=$('#permissionUser').value;const permissions=[...document.querySelectorAll('#userPermissionMatrix input')].map(x=>({key:x.dataset.userKey,allowed:x.checked}));try{await api('/api/permissions/users/'+id,{method:'PUT',body:JSON.stringify({permissions})});toast('Individual employee permissions saved.');await loadSelectedUserPermissions()}catch(e){toast(e.message)}};
$('#savePermissions').onclick=async()=>{const permissions=[...document.querySelectorAll('#permissionMatrix input')].map(x=>({role:x.dataset.role,key:x.dataset.key,allowed:x.checked}));try{await api('/api/permissions',{method:'PUT',body:JSON.stringify({permissions})});toast('Role defaults saved.')}catch(e){toast(e.message)}};
$('#saveGpsAccuracy').onclick=async()=>{
 const input=$('#gpsMaxAccuracy'),value=Number(input.value);
 if(!Number.isInteger(value)||value<10||value>500){toast('Enter a whole number between 10 and 500 metres.');return}
 const button=$('#saveGpsAccuracy');button.disabled=true;
 try{const d=await api('/api/admin/settings/gps-accuracy',{method:'PATCH',body:JSON.stringify({maxAccuracyMeters:value})});gpsMaxAccuracyMeters=d.maxAccuracyMeters;$('#gpsAccuracyStatus').textContent=`Saved. Maximum accepted GPS uncertainty is ${d.maxAccuracyMeters} metres.`;toast('GPS accuracy setting saved.')}catch(e){toast(e.message)}finally{button.disabled=false}
};
