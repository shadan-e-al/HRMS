const {pool}=require('../db');
function requirePermission(permission){
 return async(req,res,next)=>{
  try{
   if(req.user.role==='super_admin')return next();
   const [rows]=await pool.execute('SELECT allowed FROM role_permissions WHERE role_name=? AND permission_key=?',[req.user.role,permission]);
   if(rows.length&&rows[0].allowed)return next();
   return res.status(403).json({message:`Permission required: ${permission}`});
  }catch(e){next(e)}
 };
}
module.exports={requirePermission};
