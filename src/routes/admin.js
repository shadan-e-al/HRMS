const router=require('express').Router();
const {pool}=require('../db');
const {allow}=require('../middleware/auth');
const {audit}=require('../services/audit');
const {requirePermission}=require('../middleware/permission');


// GPS accuracy policy: readable by signed-in employees; editable by Super Admin.
router.get('/settings/gps-accuracy',async(req,res)=>{
 const fallback=Math.min(500,Math.max(10,Number(process.env.GEOFENCE_MAX_ACCURACY_METERS||100)));
 await pool.execute(`INSERT IGNORE INTO app_settings(setting_key,setting_value) VALUES('gps_max_accuracy_m',?)`,[String(fallback)]);
 const [[row]]=await pool.execute(`SELECT setting_value FROM app_settings WHERE setting_key='gps_max_accuracy_m'`);
 const maxAccuracyMeters=Number(row?.setting_value||fallback);
 res.json({maxAccuracyMeters});
});
router.patch('/settings/gps-accuracy',allow('super_admin'),async(req,res)=>{
 const value=Number(req.body?.maxAccuracyMeters);
 if(!Number.isFinite(value)||!Number.isInteger(value)||value<10||value>500)
  return res.status(400).json({message:'GPS accuracy must be a whole number between 10 and 500 metres.'});
 await pool.execute(`INSERT INTO app_settings(setting_key,setting_value) VALUES('gps_max_accuracy_m',?) ON DUPLICATE KEY UPDATE setting_value=VALUES(setting_value)`,[String(value)]);
 await audit(req.user.id,'settings.gps_accuracy_updated','app_setting',null,{maxAccuracyMeters:value});
 res.json({ok:true,maxAccuracyMeters:value});
});

router.get('/offices',requirePermission('offices.view'),async(req,res)=>{const [rows]=await pool.execute('SELECT * FROM offices ORDER BY name');res.json({offices:rows});});
router.post('/offices',allow('super_admin','admin','hr'),requirePermission('offices.manage'),async(req,res)=>{
 const b=req.body||{}; if(!b.name||![b.latitude,b.longitude,b.radiusM].every(Number.isFinite))return res.status(400).json({message:'Name, latitude, longitude and radius are required.'});
 const [r]=await pool.execute('INSERT INTO offices(name,address,latitude,longitude,radius_m) VALUES(?,?,?,?,?)',[b.name,b.address||null,b.latitude,b.longitude,b.radiusM]);
 await audit(req.user.id,'office.created','office',r.insertId);res.status(201).json({id:r.insertId});
});
router.patch('/employees/:id/tracking',allow('super_admin','admin','hr'),requirePermission('tracking.manage'),async(req,res)=>{
 const enabled=!!req.body.enabled;
 await pool.execute('UPDATE employees SET tracking_enabled=? WHERE id=?',[enabled,req.params.id]);
 await audit(req.user.id,'tracking.permission_changed','employee',req.params.id,{enabled});
 res.json({ok:true,trackingEnabled:enabled});
});
router.get('/locations/tracking-status',async(req,res)=>{
 const [[employee]]=await pool.execute('SELECT tracking_enabled FROM employees WHERE id=? LIMIT 1',[req.user.id]);
 const [[session]]=await pool.execute('SELECT EXISTS(SELECT 1 FROM attendance WHERE employee_id=? AND work_date=CURDATE() AND check_in IS NOT NULL AND check_out IS NULL) AS active',[req.user.id]);
 res.json({trackingEnabled:!!employee?.tracking_enabled,activeSession:!!session?.active});
});
router.post('/locations/ping',async(req,res)=>{
 const {latitude,longitude,accuracy}=req.body||{};
 if(![latitude,longitude,accuracy].every(Number.isFinite))return res.status(400).json({message:'Valid coordinates required.'});
 const [[setting]]=await pool.execute(`SELECT setting_value FROM app_settings WHERE setting_key='gps_max_accuracy_m'`);
 const maxAccuracy=Number(setting?.setting_value||process.env.GEOFENCE_MAX_ACCURACY_METERS||100);
 if(accuracy>maxAccuracy)return res.status(400).json({message:`GPS accuracy is ${Math.round(accuracy)}m; the administrator allows up to ${maxAccuracy}m. Move outdoors and retry.`});
 const [u]=await pool.execute('SELECT tracking_enabled FROM employees WHERE id=?',[req.user.id]);
 if(!u[0]?.tracking_enabled)return res.status(403).json({message:'Live tracking is disabled for this employee.'});
 const [a]=await pool.execute('SELECT id FROM attendance WHERE employee_id=? AND work_date=CURDATE() AND check_in IS NOT NULL AND check_out IS NULL',[req.user.id]);
 if(!a.length)return res.status(403).json({message:'Tracking is available only during an active work session.'});
 // Store each accepted GPS fix. Do not suppress stationary/small-movement fixes:
 // the employee's selected tracking mode is continuous location history.
 await pool.execute('INSERT INTO location_points(employee_id,latitude,longitude,accuracy_m,recorded_at) VALUES(?,?,?,?,NOW())',[req.user.id,latitude,longitude,accuracy]);
 res.json({ok:true,skipped:false});
});
router.get('/locations/tracking-employees',allow('super_admin','admin','hr','manager'),requirePermission('tracking.view'),async(req,res)=>{
 const [rows]=await pool.execute("SELECT id,employee_code,full_name FROM employees WHERE is_active=1 AND tracking_enabled=1 AND role<>'super_admin' ORDER BY full_name LIMIT 500");
 res.json({employees:rows});
});
router.get('/locations/live',allow('super_admin','admin','hr','manager'),requirePermission('tracking.view'),async(req,res)=>{
 const [rows]=await pool.execute(
 `SELECT e.id,e.employee_code,e.full_name,lp.latitude,lp.longitude,lp.accuracy_m,lp.recorded_at
  FROM employees e JOIN (SELECT employee_id,MAX(id) mid FROM location_points FORCE INDEX (idx_location_time_employee) WHERE recorded_at>=NOW()-INTERVAL 15 MINUTE GROUP BY employee_id) x ON x.employee_id=e.id
  JOIN location_points lp ON lp.id=x.mid WHERE e.tracking_enabled=1 ORDER BY lp.recorded_at DESC LIMIT 500`);
 res.json({locations:rows});
});
router.get('/locations/:employeeId/history',allow('super_admin','admin','hr','manager'),requirePermission('tracking.view'),async(req,res)=>{
 const employeeId=Number(req.params.employeeId);
 if(!Number.isSafeInteger(employeeId)||employeeId<1)return res.status(400).json({message:'Invalid employee ID.'});
 const from=String(req.query.from||'').trim();
 const to=String(req.query.to||'').trim();
 const validDate=v=>!v||/^\d{4}-\d{2}-\d{2}$/.test(v);
 if(!validDate(from)||!validDate(to))return res.status(400).json({message:'Dates must use YYYY-MM-DD format.'});
 const [employees]=await pool.execute('SELECT id,employee_code,full_name,tracking_enabled FROM employees WHERE id=? LIMIT 1',[employeeId]);
 if(!employees.length)return res.status(404).json({message:'Employee not found.'});
 const clauses=['employee_id=?'],params=[employeeId];
 if(from){clauses.push('recorded_at>=?');params.push(from+' 00:00:00')}
 if(to){clauses.push('recorded_at<DATE_ADD(?,INTERVAL 1 DAY)');params.push(to+' 00:00:00')}
 if(!from&&!to)clauses.push('recorded_at>=NOW()-INTERVAL 24 HOUR');
 const limit=Math.min(1500,Math.max(1,Number(req.query.limit)||1000));
 const [rows]=await pool.execute(
  `SELECT id,latitude,longitude,accuracy_m,recorded_at FROM location_points WHERE ${clauses.join(' AND ')} ORDER BY recorded_at ASC LIMIT ${limit}`,
  params
 );
 res.json({employee:employees[0],history:rows});
});
router.get('/dashboard',allow('super_admin','admin','hr','manager'),requirePermission('dashboard.view'),async(req,res)=>{
 const [[tot]]=await pool.execute('SELECT COUNT(*) total FROM employees WHERE is_active=1');
 const [[today]]=await pool.execute("SELECT COUNT(*) present, SUM(check_in IS NOT NULL AND check_out IS NULL) working FROM attendance WHERE work_date=CURDATE()");
 const [[late]]=await pool.execute("SELECT COUNT(*) late FROM attendance WHERE work_date=CURDATE() AND status='late'");
 res.json({totalEmployees:tot.total,present:today.present||0,working:today.working||0,late:late.late||0,absent:Math.max(0,tot.total-(today.present||0))});
});
module.exports=router;
