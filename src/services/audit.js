const { pool } = require('../db');
async function audit(actorId, action, entityType, entityId, details = {}) {
  // Keep metadata minimal; never store face descriptors, passwords or raw location payloads here.
  await pool.execute(
    'INSERT INTO audit_logs (actor_employee_id, action, entity_type, entity_id, details_json) VALUES (?,?,?,?,?)',
    [actorId, action, entityType, entityId || null, JSON.stringify(details)]
  );
}
module.exports = { audit };
