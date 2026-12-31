require('dotenv').config();
const app = require('./src/app');
const { pool } = require('./src/db');

const port = Number(process.env.PORT || 5000);
(async () => {
  try {
    await pool.query('SELECT 1');
    app.listen(port, '127.0.0.1', () => console.log(`Smart HRMS listening on 127.0.0.1:${port}`));
  } catch (err) {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  }
})();
