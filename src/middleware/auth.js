const jwt = require('jsonwebtoken');
const { pool } = require('../db');

async function auth(req, res, next) {
  try {
    const token = req.cookies.hrms_token || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) return res.status(401).json({ message: 'Authentication required.' });
    const payload = jwt.verify(token, process.env.JWT_SECRET);
    const [rows] = await pool.execute(
      `SELECT id, employee_code, full_name, email, role, is_active FROM employees WHERE id=? LIMIT 1`,
      [payload.sub]
    );
    if (!rows.length || !rows[0].is_active) return res.status(401).json({ message: 'Account is inactive.' });
    req.user = rows[0];
    next();
  } catch { res.status(401).json({ message: 'Invalid or expired session.' }); }
}
function allow(...roles) {
  return (req, res, next) => roles.includes(req.user.role)
    ? next() : res.status(403).json({ message: 'You do not have permission for this action.' });
}
module.exports = { auth, allow };
