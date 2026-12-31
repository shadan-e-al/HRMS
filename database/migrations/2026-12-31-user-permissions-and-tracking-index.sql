-- Run once against an existing HRMS database.
CREATE TABLE IF NOT EXISTS user_permissions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 permission_key VARCHAR(120) NOT NULL, allowed BOOLEAN NOT NULL DEFAULT FALSE,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_user_permission(employee_id,permission_key), INDEX idx_user_permission_key(permission_key),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;
-- If this index already exists, skip this statement.
ALTER TABLE location_points ADD INDEX idx_location_time_employee(recorded_at,employee_id);
