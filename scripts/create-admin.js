require('dotenv').config();
const bcrypt = require('bcryptjs');
const mysql = require('mysql2/promise');

(async () => {
  const [, , emailArg, password, name = 'Super Admin'] = process.argv;
  if (!emailArg || !password) {
    console.error('Usage: npm run admin:create -- admin@example.com "StrongPassword" "Admin Name"');
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ||
      (process.env.NODE_ENV !== 'production' && process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false')
  });

  try {
    const [columns] = await db.execute(
      `SELECT COLUMN_NAME FROM information_schema.columns WHERE table_schema=? AND table_name='employees'`,
      [process.env.DB_NAME]
    );
    const names = new Set(columns.map(c => c.COLUMN_NAME));
    const required = ['employee_code', 'full_name', 'email', 'password_hash', 'role', 'is_active'];
    const missing = required.filter(column => !names.has(column));
    if (missing.length) {
      throw new Error(`employees table is missing required columns: ${missing.join(', ')}. Run npm run db:init again.`);
    }

    const hash = await bcrypt.hash(password, Number(process.env.BCRYPT_ROUNDS || 12));
    const [existing] = await db.execute('SELECT id FROM employees WHERE email=? LIMIT 1', [email]);

    if (existing.length) {
      await db.execute(
        `UPDATE employees SET full_name=?, password_hash=?, role='super_admin', is_active=1 WHERE id=?`,
        [name, hash, existing[0].id]
      );
      console.log(`Super Admin account updated for ${email}.`);
    } else {
      let employeeCode = 'SUPERADMIN';
      const [codeRows] = await db.execute('SELECT id FROM employees WHERE employee_code=? LIMIT 1', [employeeCode]);
      if (codeRows.length) employeeCode = `SUPERADMIN-${Date.now()}`;
      await db.execute(
        `INSERT INTO employees (employee_code, full_name, email, password_hash, role, is_active)
         VALUES (?, ?, ?, ?, 'super_admin', 1)`,
        [employeeCode, name, email, hash]
      );
      console.log(`Super Admin created for ${email}.`);
    }
  } finally {
    await db.end();
  }
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
