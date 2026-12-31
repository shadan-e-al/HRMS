const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../db');
const { auth } = require('../middleware/auth');

router.post('/login', async (req,res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({message:'Email and password are required.'});
  const [rows] = await pool.execute(
    'SELECT id, employee_code, full_name, email, password_hash, role, is_active FROM employees WHERE email=? LIMIT 1',
    [String(email).trim().toLowerCase()]
  );
  const u = rows[0];
  if (!u || !u.is_active || !(await bcrypt.compare(password, u.password_hash)))
    return res.status(401).json({message:'Invalid email or password.'});
  const token = jwt.sign({sub:u.id}, process.env.JWT_SECRET, {expiresIn:process.env.JWT_EXPIRES_IN || '8h'});
  res.cookie('hrms_token', token, {httpOnly:true, secure:process.env.NODE_ENV==='production', sameSite:'lax', maxAge:8*60*60*1000});
  res.json({user:{id:u.id,employeeCode:u.employee_code,name:u.full_name,email:u.email,role:u.role}});
});
router.get('/me', auth, (req,res)=>res.json({user:{id:req.user.id,employeeCode:req.user.employee_code,name:req.user.full_name,email:req.user.email,role:req.user.role}}));
router.post('/logout', (req,res)=>{res.clearCookie('hrms_token',{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production'});res.json({ok:true});});
module.exports = router;
