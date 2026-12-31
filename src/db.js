const mysql = require('mysql2/promise');
const pool = mysql.createPool({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER, password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  // Local MySQL may use sha256_password without TLS. Keep retrieval enabled
  // only when explicitly enabled, or by default in development mode.
  allowPublicKeyRetrieval: process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL === 'true' ||
    (process.env.NODE_ENV !== 'production' && process.env.DB_ALLOW_PUBLIC_KEY_RETRIEVAL !== 'false'),
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 10),
  queueLimit: 0, timezone: '+05:30', dateStrings: true,
  decimalNumbers: true, charset: 'utf8mb4'
});
module.exports = { pool };
