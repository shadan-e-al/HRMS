require('dotenv').config();
const app = require('./src/app');
const { pool } = require('./src/db');

const port = Number(process.env.PORT || 5000);
(async () => {
  try {
    await pool.query('SELECT 1');
    app.listen(port, '0.0.0.0', () => {
    console.log(`Smart HRMS listening on 0.0.0.0:${port}`);
});
  } catch (err) {
    console.error('Database connection failed:', err.message);
    process.exit(1);
  }
})();

