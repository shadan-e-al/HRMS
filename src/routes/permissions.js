const router=require('express').Router();
const {pool}=require('../db');
const {allow}=require('../middleware/auth');
const roles=['admin','hr','manager','employee'];
const defaults={admin:['dashboard.view','employees.view','employees.manage','attendance.view','attendance.correct','leave.view','leave.review','offices.view','offices.manage','face.use','tracking.view','tracking.manage','payroll.view','payroll.manage','reports.view','reports.export'],hr:['dashboard.view','employees.view','employees.manage','attendance.view','leave.view','leave.review','offices.view','face.use','tracking.view','payroll.view','reports.view','reports.export'],manager:['dashboard.view','attendance.view','leave.view','leave.review','tracking.view','reports.view','reports.export'],employee:['face.use','leave.view']};
const keys=['dashboard.view','employees.view','employees.manage','attendance.view','attendance.correct','leave.view','leave.review','offices.view','offices.manage','face.use','tracking.view','tracking.manage','payroll.view','payroll.manage','reports.view','reports.export','permissions.manage'];
router.get('/me',async(req,res)=>{
 if(req.user.role==='super_admin')return res.json({permissions:keys});
 const [roleRows]=await pool.execute('SELECT permission_key,allowed FROM role_permissions WHERE role_name=?',[req.user.role]);
 const [userRows]=await pool.execute('SELECT permission_key,allowed FROM user_permissions WHERE employee_id=?',[req.user.id]);
 const effective=new Map(keys.map(k=>[k,defaults[req.user.role]?.includes(k)||false]));for(const x of roleRows)effective.set(x.permission_key,!!x.allowed);
 for(const x of userRows)effective.set(x.permission_key,!!x.allowed);
 res.json({permissions:keys.filter(k=>k!=='permissions.manage'&&effective.get(k)===true)});
});
router.get('/',allow('super_admin','admin'),async(req,res)=>{
 const [rows]=await pool.execute('SELECT role_name,permission_key,allowed FROM role_permissions ORDER BY role_name,permission_key');
 res.json({permissions:rows,roles,keys,defaults});
});
router.put('/',allow('super_admin'),async(req,res)=>{
 const items=req.body?.permissions;if(!Array.isArray(items))return res.status(400).json({message:'permissions array required'});
 const conn=await pool.getConnection();try{await conn.beginTransaction();for(const p of items){if(!roles.includes(p.role)||!keys.includes(p.key)||typeof p.allowed!=='boolean'||(p.key==='permissions.manage'&&p.allowed))throw Error('Invalid permission item');await conn.execute('INSERT INTO role_permissions(role_name,permission_key,allowed) VALUES(?,?,?) ON DUPLICATE KEY UPDATE allowed=VALUES(allowed)',[p.role,p.key,p.allowed]);}await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();res.status(400).json({message:e.message});}finally{conn.release();}
});
router.get('/users',allow('super_admin'),async(req,res)=>{const q=`%${String(req.query.q||'').trim()}%`;const [rows]=await pool.execute("SELECT id,employee_code,full_name,email,role FROM employees WHERE is_active=1 AND role<>'super_admin' AND (full_name LIKE ? OR email LIKE ? OR employee_code LIKE ?) ORDER BY full_name LIMIT 500",[q,q,q]);res.json({users:rows});});
router.get('/users/:id',allow('super_admin'),async(req,res)=>{const id=Number(req.params.id);if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({message:'Invalid employee id'});const [[user]]=await pool.execute("SELECT id,full_name,email,role FROM employees WHERE id=? AND role<>'super_admin'",[id]);if(!user)return res.status(404).json({message:'Employee not found'});const [roleRows]=await pool.execute('SELECT permission_key,allowed FROM role_permissions WHERE role_name=?',[user.role]);const [userRows]=await pool.execute('SELECT permission_key,allowed FROM user_permissions WHERE employee_id=?',[id]);const map=new Map(keys.map(k=>[k,defaults[user.role]?.includes(k)||false]));for(const x of roleRows)map.set(x.permission_key,!!x.allowed);for(const x of userRows)map.set(x.permission_key,!!x.allowed);res.json({user,permissions:keys.map(key=>({key,allowed:key==='permissions.manage'?false:map.get(key)===true,custom:key==='permissions.manage'?false:userRows.some(x=>x.permission_key===key)}))});});
router.put('/users/:id',allow('super_admin'),async(req,res)=>{const id=Number(req.params.id),items=req.body?.permissions;if(!Number.isSafeInteger(id)||id<1||!Array.isArray(items))return res.status(400).json({message:'Valid user and permissions are required'});const [[user]]=await pool.execute("SELECT id FROM employees WHERE id=? AND role<>'super_admin'",[id]);if(!user)return res.status(404).json({message:'Employee not found'});const conn=await pool.getConnection();try{await conn.beginTransaction();for(const p of items){if(!keys.includes(p.key)||typeof p.allowed!=='boolean'||(p.key==='permissions.manage'&&p.allowed))throw Error('Invalid permission item');await conn.execute('INSERT INTO user_permissions(employee_id,permission_key,allowed) VALUES(?,?,?) ON DUPLICATE KEY UPDATE allowed=VALUES(allowed)',[id,p.key,p.allowed]);}await conn.commit();res.json({ok:true});}catch(e){await conn.rollback();res.status(400).json({message:e.message});}finally{conn.release();}});
module.exports=router;
