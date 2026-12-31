require('dotenv').config();
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');

function connectionOptions(includeDatabase = false) {
  const options = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ||
      (process.env.NODE_ENV !== 'production' && process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false'),
    multipleStatements: true
  };
  if (includeDatabase) options.database = process.env.DB_NAME;
  return options;
}

(async () => {
  const database = process.env.DB_NAME || 'smart_hrms_app';
  if (!/^[A-Za-z0-9_]+$/.test(database)) {
    throw new Error('DB_NAME may contain only letters, numbers, and underscores.');
  }

  // Create/use a dedicated database. This intentionally avoids modifying an
  // older database that may contain tables from a different HRMS application.
  const admin = await mysql.createConnection(connectionOptions(false));
  await admin.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();

  const db = await mysql.createConnection(connectionOptions(true));
  try {
    const schemaPath = path.join(__dirname, '..', 'database', 'schema.sql');
    let sql = fs.readFileSync(schemaPath, 'utf8');
    // The schema file historically declared smart_hrms itself. The active
    // database is now selected from .env, so remove those two fixed statements.
    sql = sql.replace(/^\s*CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS\s+smart_hrms[^;]*;\s*/i, '');
    sql = sql.replace(/^\s*USE\s+smart_hrms\s*;\s*/i, '');
    await db.query(sql);
    console.log(`Database schema installed in '${database}'.`);
  } finally {
    await db.end();
  }
})().catch(error => {
  console.error(error.message);
  process.exit(1);
});
