const router=require('express').Router();
const {pool}=require('../db');
const {allow}=require('../middleware/auth');
const roles=['admin','hr','manager','employee'];
router.get('/',allow('super_admin','admin'),async(req,res)=>{
 const [rows]=await pool.execute('SELECT role_name,permission_key,allowed FROM role_permissions ORDER BY role_name,permission_key');
 res.json({permissions:rows,roles});
});
router.put('/',allow('super_admin'),async(req,res)=>{
 const items=req.body?.permissions;
 if(!Array.isArray(items))return res.status(400).json({message:'permissions array required'});
 const conn=await pool.getConnection();
 try{
  await conn.beginTransaction();
  for(const p of items){
   if(!roles.includes(p.role)||typeof p.key!=='string'||typeof p.allowed!=='boolean')throw Error('Invalid permission item');
   await conn.execute(`INSERT INTO role_permissions(role_name,permission_key,allowed) VALUES(?,?,?)
    ON DUPLICATE KEY UPDATE allowed=VALUES(allowed)`,[p.role,p.key,p.allowed]);
  }
  await conn.commit();res.json({ok:true});
 }catch(e){await conn.rollback();res.status(400).json({message:e.message})}finally{conn.release()}
});
module.exports=router;
