const router = require('express').Router();
const { requirePermission } = require('../middleware/permission');
const { pool } = require('../db');
const { allow } = require('../middleware/auth');
const { distanceMeters } = require('../services/geo');
const { audit } = require('../services/audit');

router.get('/today', requirePermission('attendance.view'), async (req,res)=>{
  const [rows]=await pool.execute(
    `SELECT a.id,a.employee_id,e.employee_code,e.full_name,a.work_date,a.check_in,a.check_out,a.status,a.check_in_distance_m
     FROM attendance a JOIN employees e ON e.id=a.employee_id WHERE a.work_date=CURDATE()
     AND (?='all' OR a.employee_id=?) ORDER BY a.check_in DESC`,
    [req.user.role==='employee'?'self':'all',req.user.id]);
  res.json({attendance:rows});
});
router.post('/verify', requirePermission('face.use'), async (req,res)=>{
  const {descriptor,latitude,longitude,accuracy,action}=req.body||{};
  if(!Array.isArray(descriptor)||descriptor.length!==128||![latitude,longitude,accuracy].every(Number.isFinite))
    return res.status(400).json({message:'Face descriptor and valid GPS coordinates are required.'});
  if(!['checkin','checkout'].includes(action)) return res.status(400).json({message:'Action must be checkin or checkout.'});
  const [[gpsSetting]]=await pool.execute(`SELECT setting_value FROM app_settings WHERE setting_key='gps_max_accuracy_m'`);
  const maxGpsAccuracy=Number(gpsSetting?.setting_value||process.env.GEOFENCE_MAX_ACCURACY_METERS||100);
  if(accuracy>maxGpsAccuracy) return res.status(400).json({message:`GPS accuracy is ${Math.round(accuracy)}m; maximum allowed is ${maxGpsAccuracy}m. Move outdoors and retry.`});
  const [urows]=await pool.execute('SELECT id,office_id,face_descriptor_enc,face_enrollment_locked FROM employees WHERE id=?',[req.user.id]);
  const u=urows[0];
  if(!u.face_descriptor_enc) return res.status(403).json({message:'Face enrollment is required before attendance.'});
  const [offices]=await pool.execute('SELECT id,latitude,longitude,radius_m,is_active FROM offices WHERE id=?',[u.office_id]);
  if(!offices.length||!offices[0].is_active) return res.status(403).json({message:'No active office geofence is assigned.'});
  const office=offices[0], distance=distanceMeters(latitude,longitude,office.latitude,office.longitude);
  if(distance>office.radius_m) return res.status(403).json({message:`Outside assigned office geofence (${Math.round(distance)}m away; radius ${office.radius_m}m).`});
  let stored;
  try {
    const crypto=require('crypto'), key=Buffer.from(process.env.BIOMETRIC_ENCRYPTION_KEY||'','hex');
    if(key.length!==32) throw new Error('key');
    const raw=Buffer.from(u.face_descriptor_enc,'base64');
    const iv=raw.subarray(0,12), tag=raw.subarray(12,28), data=raw.subarray(28);
    const decipher=crypto.createDecipheriv('aes-256-gcm',key,iv); decipher.setAuthTag(tag);
    stored=JSON.parse(Buffer.concat([decipher.update(data),decipher.final()]).toString());
  } catch { return res.status(500).json({message:'Unable to read enrolled face template.'}); }
  const dist=Math.sqrt(descriptor.reduce((sum,v,i)=>sum+(Number(v)-Number(stored[i]))**2,0));
  if(dist>Number(process.env.FACE_MATCH_THRESHOLD||0.48)) return res.status(403).json({message:'Face did not match the enrolled employee.'});
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows]=await conn.execute('SELECT * FROM attendance WHERE employee_id=? AND work_date=CURDATE() FOR UPDATE',[req.user.id]);
    if(action==='checkin'){
      if(rows.length&&rows[0].check_in){await conn.rollback();return res.status(409).json({message:'You have already checked in today.'});}
      const [r]=await conn.execute(
        `INSERT INTO attendance (employee_id,work_date,check_in,check_in_lat,check_in_lng,check_in_accuracy_m,check_in_distance_m,status)
         VALUES (?,CURDATE(),NOW(),?,?,?,?, 'present')
         ON DUPLICATE KEY UPDATE check_in=NOW(),check_in_lat=VALUES(check_in_lat),check_in_lng=VALUES(check_in_lng),check_in_accuracy_m=VALUES(check_in_accuracy_m),check_in_distance_m=VALUES(check_in_distance_m)`,
        [req.user.id,latitude,longitude,accuracy,distance]);
    } else {
      if(!rows.length||!rows[0].check_in){await conn.rollback();return res.status(409).json({message:'Check in before checking out.'});}
      if(rows[0].check_out){await conn.rollback();return res.status(409).json({message:'You have already checked out today.'});}
      await conn.execute('UPDATE attendance SET check_out=NOW(),check_out_lat=?,check_out_lng=?,check_out_accuracy_m=?,check_out_distance_m=? WHERE id=?',[latitude,longitude,accuracy,distance,rows[0].id]);
    }
    await conn.commit();
    await audit(req.user.id,`attendance.${action}`,'attendance',rows[0]?.id||null,{distanceMeters:Math.round(distance)});
    res.json({ok:true,message:action==='checkin'?'Check-in recorded.':'Check-out recorded.',distanceMeters:Math.round(distance)});
  } catch(e){await conn.rollback();res.status(500).json({message:'Attendance could not be recorded.'});}
  finally{conn.release();}
});
router.post('/face/enroll', requirePermission('face.use'), async (req,res)=>{
  const {descriptor}=req.body||{};
  if(!Array.isArray(descriptor)||descriptor.length!==128||descriptor.some(v=>!Number.isFinite(Number(v))))
    return res.status(400).json({message:'A valid 128-value face descriptor is required.'});
  const [rows]=await pool.execute('SELECT face_enrollment_locked FROM employees WHERE id=?',[req.user.id]);
  if(rows[0]?.face_enrollment_locked) return res.status(403).json({message:'Face enrollment is locked. Ask an administrator to unlock it.'});
  const crypto=require('crypto'),key=Buffer.from(process.env.BIOMETRIC_ENCRYPTION_KEY||'','hex');
  if(key.length!==32) return res.status(500).json({message:'Biometric encryption key must be 32-byte hex.'});
  const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
  const encrypted=Buffer.concat([cipher.update(JSON.stringify(descriptor)),cipher.final()]);
  const packed=Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
  await pool.execute('UPDATE employees SET face_descriptor_enc=?,face_enrolled_at=NOW(),face_enrollment_locked=1 WHERE id=?',[packed,req.user.id]);
  await audit(req.user.id,'face.enrolled','employee',req.user.id);
  res.json({ok:true,message:'Face enrolled and enrollment locked.'});
});
module.exports=router;
