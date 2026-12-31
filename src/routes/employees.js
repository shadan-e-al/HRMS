const router = require('express').Router();
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const { allow } = require('../middleware/auth');
const { audit } = require('../services/audit');
const { requirePermission } = require('../middleware/permission');

router.get('/', requirePermission('employees.view'), async (req,res)=>{
  const q = `%${String(req.query.q||'').trim()}%`;
  const [rows] = await pool.execute(
    `SELECT e.id,e.employee_code,e.full_name,e.email,e.phone,e.role,e.is_active,e.tracking_enabled,e.face_enrolled_at,e.face_enrollment_locked,
      d.name department_name, ds.name designation_name, o.name office_name
     FROM employees e LEFT JOIN departments d ON d.id=e.department_id
     LEFT JOIN designations ds ON ds.id=e.designation_id LEFT JOIN offices o ON o.id=e.office_id
     WHERE e.full_name LIKE ? OR e.email LIKE ? OR e.employee_code LIKE ? ORDER BY e.full_name LIMIT 500`,[q,q,q]);
  res.json({employees:rows});
});
router.post('/', allow('super_admin','admin','hr'), requirePermission('employees.manage'), async (req,res)=>{
  const b=req.body||{};
  const required=['employeeCode','fullName','email','password','officeId'];
  if(required.some(k=>!b[k])) return res.status(400).json({message:'Employee code, name, email, password and office are required.'});
  const hash=await bcrypt.hash(b.password, Number(process.env.BCRYPT_ROUNDS||12));
  try {
    const [r]=await pool.execute(
      `INSERT INTO employees (employee_code,full_name,email,password_hash,phone,role,department_id,designation_id,office_id,manager_id,joining_date)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [b.employeeCode,b.fullName,String(b.email).toLowerCase(),hash,b.phone||null,b.role||'employee',b.departmentId||null,b.designationId||null,b.officeId,b.managerId||null,b.joiningDate||null]);
    await audit(req.user.id,'employee.created','employee',r.insertId,{employeeCode:b.employeeCode});
    res.status(201).json({id:r.insertId,message:'Employee created. Face enrollment is pending.'});
  } catch(e) { res.status(e.code==='ER_DUP_ENTRY'?409:500).json({message:e.code==='ER_DUP_ENTRY'?'Employee code or email already exists.':'Unable to create employee.'}); }
});
router.patch('/:id', allow('super_admin','admin','hr'), requirePermission('employees.manage'), async (req,res)=>{
  const b=req.body||{};
  const allowed={fullName:'full_name',phone:'phone',role:'role',departmentId:'department_id',designationId:'designation_id',officeId:'office_id',managerId:'manager_id',isActive:'is_active',trackingEnabled:'tracking_enabled'};
  const sets=[], vals=[];
  for(const [k,col] of Object.entries(allowed)) if(b[k]!==undefined){sets.push(`${col}=?`);vals.push(b[k]);}
  if(!sets.length) return res.status(400).json({message:'No editable fields supplied.'});
  vals.push(req.params.id);
  await pool.execute(`UPDATE employees SET ${sets.join(',')}, updated_at=NOW() WHERE id=?`,vals);
  await audit(req.user.id,'employee.updated','employee',req.params.id,{fields:Object.keys(b)});
  res.json({ok:true});
});
router.post('/:id/face/unlock', allow('super_admin','admin'), requirePermission('employees.manage'), async (req,res)=>{
  await pool.execute('UPDATE employees SET face_enrollment_locked=0 WHERE id=?',[req.params.id]);
  await audit(req.user.id,'face.enrollment_unlocked','employee',req.params.id);
  res.json({ok:true,message:'Face enrollment unlocked. Employee must complete enrollment again.'});
});
router.delete('/:id', allow('super_admin'), async (req,res)=>{
  const id=req.params.id;
  const conn=await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [r]=await conn.execute('SELECT id FROM employees WHERE id=? FOR UPDATE',[id]);
    if(!r.length){await conn.rollback();return res.status(404).json({message:'Employee not found.'});}
    // Payroll/statutory records may be subject to legal retention. The schema supports an explicit hold.
    const [holds]=await conn.execute('SELECT COUNT(*) n FROM retention_holds WHERE employee_id=? AND (expires_at IS NULL OR expires_at>NOW())',[id]);
    if(holds[0].n){await conn.rollback();return res.status(409).json({message:'Deletion blocked by an active legal retention hold.'});}
    await conn.execute('DELETE FROM employees WHERE id=?',[id]); // dependent operational records cascade
    await conn.commit();
    res.json({ok:true,message:'Employee and cascade-linked operational records deleted. Backup expiry remains governed by backup retention policy.'});
  } catch(e){await conn.rollback();res.status(500).json({message:'Deletion failed.'});}
  finally{conn.release();}
});
module.exports=router;
