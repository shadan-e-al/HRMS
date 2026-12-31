const router=require('express').Router();
const {requirePermission}=require('../middleware/permission');
const {pool}=require('../db');
const {allow}=require('../middleware/auth');

const resources={
 departments:{table:'departments',fields:['name','description']},
 designations:{table:'designations',fields:['name','department_id']},
 shifts:{table:'shifts',fields:['name','start_time','end_time','break_minutes']},
 holidays:{table:'holidays',fields:['name','holiday_date','description']}
};
for(const [route,cfg] of Object.entries(resources)){
 router.get('/'+route,async(req,res)=>{const [rows]=await pool.query(`SELECT * FROM ${cfg.table} ORDER BY id DESC`);res.json({items:rows});});
 router.post('/'+route,allow('super_admin','admin','hr'),async(req,res)=>{
  const vals=cfg.fields.map(f=>req.body[f]??null);
  if(!vals[0])return res.status(400).json({message:'Name is required.'});
  const cols=cfg.fields.join(','),marks=cfg.fields.map(()=>'?').join(',');
  const [r]=await pool.execute(`INSERT INTO ${cfg.table} (${cols}) VALUES (${marks})`,vals);
  res.status(201).json({id:r.insertId});
 });
}
router.post('/leaves',requirePermission('leave.view'),async(req,res)=>{
 const b=req.body||{};if(!b.startDate||!b.endDate||!b.reason)return res.status(400).json({message:'Dates and reason are required.'});
 const [r]=await pool.execute('INSERT INTO leave_requests(employee_id,start_date,end_date,reason,status) VALUES(?,?,?,?,?)',[req.user.id,b.startDate,b.endDate,b.reason,'pending']);
 res.status(201).json({id:r.insertId,status:'pending'});
});
router.get('/leaves',requirePermission('leave.view'),async(req,res)=>{
 const own=req.user.role==='employee';
 const [rows]=await pool.execute(`SELECT l.*,e.full_name,e.employee_code FROM leave_requests l JOIN employees e ON e.id=l.employee_id ${own?'WHERE l.employee_id=?':''} ORDER BY l.created_at DESC LIMIT 500`,own?[req.user.id]:[]);
 res.json({leaves:rows});
});
router.patch('/leaves/:id',allow('super_admin','admin','hr','manager'),requirePermission('leave.review'),async(req,res)=>{
 if(!['approved','rejected'].includes(req.body.status))return res.status(400).json({message:'Status must be approved or rejected.'});
 await pool.execute('UPDATE leave_requests SET status=?,reviewed_by=?,reviewed_at=NOW() WHERE id=? AND status="pending"',[req.body.status,req.user.id,req.params.id]);
 res.json({ok:true});
});
router.get('/salary-structures/:employeeId',allow('super_admin','admin','hr'),async(req,res)=>{
 const [rows]=await pool.execute('SELECT * FROM salary_structures WHERE employee_id=? ORDER BY effective_from DESC',[req.params.employeeId]);
 res.json({salaryStructures:rows});
});
router.post('/salary-structures',allow('super_admin','admin','hr'),async(req,res)=>{
 const b=req.body||{};
 if(!b.employeeId||!b.effectiveFrom||!Number.isFinite(b.basicAmount))return res.status(400).json({message:'Employee, effective date and basic amount are required.'});
 const [r]=await pool.execute(`INSERT INTO salary_structures(employee_id,basic_amount,hra_amount,allowances_amount,deductions_amount,effective_from,effective_to)
 VALUES(?,?,?,?,?,?,?)`,[b.employeeId,b.basicAmount,b.hraAmount||0,b.allowancesAmount||0,b.deductionsAmount||0,b.effectiveFrom,b.effectiveTo||null]);
 res.status(201).json({id:r.insertId});
});
router.get('/payroll',allow('super_admin','admin','hr'),requirePermission('payroll.view'),async(req,res)=>{
 const [rows]=await pool.execute('SELECT p.*,e.employee_code,e.full_name FROM payroll_runs p JOIN employees e ON e.id=p.employee_id ORDER BY p.period_month DESC LIMIT 500');
 res.json({payroll:rows});
});
router.post('/payroll',allow('super_admin','admin','hr'),requirePermission('payroll.manage'),async(req,res)=>{
 const b=req.body||{};if(!b.employeeId||!b.periodMonth||!Number.isFinite(b.grossAmount))return res.status(400).json({message:'Employee, period and gross amount are required.'});
 const [r]=await pool.execute('INSERT INTO payroll_runs(employee_id,period_month,basic_amount,allowances_amount,deductions_amount,gross_amount,net_amount,status) VALUES(?,?,?,?,?,?,?,?)',
 [b.employeeId,b.periodMonth,b.basicAmount||0,b.allowancesAmount||0,b.deductionsAmount||0,b.grossAmount,b.grossAmount-(b.deductionsAmount||0),'draft']);
 res.status(201).json({id:r.insertId});
});
module.exports=router;
