const {pool}=require('../db');
const defaults={
 admin:['dashboard.view','employees.view','employees.manage','attendance.view','attendance.correct','leave.view','leave.review','offices.view','offices.manage','face.use','tracking.view','tracking.manage','payroll.view','payroll.manage','reports.view','reports.export'],
 hr:['dashboard.view','employees.view','employees.manage','attendance.view','leave.view','leave.review','offices.view','face.use','tracking.view','payroll.view','reports.view','reports.export'],
 manager:['dashboard.view','attendance.view','leave.view','leave.review','tracking.view','reports.view','reports.export'],
 employee:['face.use','leave.view']
};
function requirePermission(permission){
 return async(req,res,next)=>{
  try{
   if(req.user.role==='super_admin')return next();
   const [userRows]=await pool.execute('SELECT allowed FROM user_permissions WHERE employee_id=? AND permission_key=? LIMIT 1',[req.user.id,permission]);
   if(userRows.length)return userRows[0].allowed?next():res.status(403).json({message:`Permission required: ${permission}`});
   const [roleRows]=await pool.execute('SELECT allowed FROM role_permissions WHERE role_name=? AND permission_key=? LIMIT 1',[req.user.role,permission]);
   if(roleRows.length?roleRows[0].allowed:defaults[req.user.role]?.includes(permission))return next();
   return res.status(403).json({message:`Permission required: ${permission}`});
  }catch(e){next(e)}
 };
}
module.exports={requirePermission};
