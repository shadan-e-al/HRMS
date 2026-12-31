CREATE DATABASE IF NOT EXISTS smart_hrms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE smart_hrms;

CREATE TABLE IF NOT EXISTS departments (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL UNIQUE,
 description VARCHAR(500), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS designations (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(120) NOT NULL,
 department_id BIGINT UNSIGNED NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT fk_designation_department FOREIGN KEY(department_id) REFERENCES departments(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS offices (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(150) NOT NULL,
 address VARCHAR(500), latitude DECIMAL(10,7) NOT NULL, longitude DECIMAL(10,7) NOT NULL,
 radius_m INT UNSIGNED NOT NULL DEFAULT 100, is_active BOOLEAN NOT NULL DEFAULT TRUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employees (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 employee_code VARCHAR(40) NOT NULL UNIQUE, full_name VARCHAR(160) NOT NULL,
 email VARCHAR(190) NOT NULL UNIQUE, password_hash VARCHAR(255) NOT NULL,
 phone VARCHAR(40), role ENUM('super_admin','admin','hr','manager','employee') NOT NULL DEFAULT 'employee',
 department_id BIGINT UNSIGNED NULL, designation_id BIGINT UNSIGNED NULL, office_id BIGINT UNSIGNED NULL,
 manager_id BIGINT UNSIGNED NULL, joining_date DATE NULL,
 is_active BOOLEAN NOT NULL DEFAULT TRUE, tracking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
 face_descriptor_enc MEDIUMTEXT NULL, face_enrolled_at DATETIME NULL,
 face_enrollment_locked BOOLEAN NOT NULL DEFAULT FALSE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX idx_employee_department(department_id), INDEX idx_employee_office(office_id), INDEX idx_employee_manager(manager_id),
 CONSTRAINT fk_employee_department FOREIGN KEY(department_id) REFERENCES departments(id) ON DELETE SET NULL,
 CONSTRAINT fk_employee_designation FOREIGN KEY(designation_id) REFERENCES designations(id) ON DELETE SET NULL,
 CONSTRAINT fk_employee_office FOREIGN KEY(office_id) REFERENCES offices(id) ON DELETE SET NULL,
 CONSTRAINT fk_employee_manager FOREIGN KEY(manager_id) REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS shifts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
 start_time TIME NOT NULL, end_time TIME NOT NULL, break_minutes SMALLINT UNSIGNED DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employee_shifts (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 shift_id BIGINT UNSIGNED NOT NULL, effective_from DATE NOT NULL, effective_to DATE NULL,
 INDEX idx_employee_shift(employee_id,effective_from),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE,
 FOREIGN KEY(shift_id) REFERENCES shifts(id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS attendance (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 work_date DATE NOT NULL, check_in DATETIME NULL, check_out DATETIME NULL,
 check_in_lat DECIMAL(10,7), check_in_lng DECIMAL(10,7), check_in_accuracy_m DECIMAL(8,2), check_in_distance_m DECIMAL(10,2),
 check_out_lat DECIMAL(10,7), check_out_lng DECIMAL(10,7), check_out_accuracy_m DECIMAL(8,2), check_out_distance_m DECIMAL(10,2),
 status ENUM('present','late','half_day','absent') NOT NULL DEFAULT 'present',
 source VARCHAR(30) NOT NULL DEFAULT 'face_gps', notes VARCHAR(500),
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_attendance_day(employee_id,work_date),
 INDEX idx_attendance_date(work_date), INDEX idx_attendance_employee_date(employee_id,work_date),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS location_points (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 latitude DECIMAL(10,7) NOT NULL, longitude DECIMAL(10,7) NOT NULL, accuracy_m DECIMAL(8,2),
 recorded_at DATETIME NOT NULL, INDEX idx_location_employee_time(employee_id,recorded_at),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS leave_requests (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 start_date DATE NOT NULL, end_date DATE NOT NULL, reason VARCHAR(1000) NOT NULL,
 status ENUM('pending','approved','rejected','cancelled') NOT NULL DEFAULT 'pending',
 reviewed_by BIGINT UNSIGNED NULL, reviewed_at DATETIME NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_leave_status(status), FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE,
 FOREIGN KEY(reviewed_by) REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS holidays (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, name VARCHAR(150) NOT NULL,
 holiday_date DATE NOT NULL UNIQUE, description VARCHAR(500)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payroll_runs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 period_month CHAR(7) NOT NULL, basic_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
 allowances_amount DECIMAL(12,2) NOT NULL DEFAULT 0, deductions_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
 gross_amount DECIMAL(12,2) NOT NULL DEFAULT 0, net_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
 status ENUM('draft','approved','paid') NOT NULL DEFAULT 'draft',
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, UNIQUE KEY uq_payroll_employee_month(employee_id,period_month),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS retention_holds (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 reason VARCHAR(500) NOT NULL, expires_at DATETIME NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_retention_employee(employee_id), FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, actor_employee_id BIGINT UNSIGNED NULL,
 action VARCHAR(100) NOT NULL, entity_type VARCHAR(80) NOT NULL, entity_id BIGINT UNSIGNED NULL,
 details_json JSON NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX idx_audit_entity(entity_type,entity_id), INDEX idx_audit_created(created_at),
 FOREIGN KEY(actor_employee_id) REFERENCES employees(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS app_settings (
 setting_key VARCHAR(120) PRIMARY KEY, setting_value TEXT NOT NULL, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;


CREATE TABLE IF NOT EXISTS role_permissions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, role_name ENUM('admin','hr','manager','employee') NOT NULL,
 permission_key VARCHAR(120) NOT NULL, allowed BOOLEAN NOT NULL DEFAULT FALSE,
 UNIQUE KEY uq_role_permission(role_name,permission_key)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS salary_structures (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 basic_amount DECIMAL(12,2) NOT NULL DEFAULT 0, hra_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
 allowances_amount DECIMAL(12,2) NOT NULL DEFAULT 0, deductions_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
 effective_from DATE NOT NULL, effective_to DATE NULL,
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE,
 INDEX idx_salary_employee_effective(employee_id,effective_from)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS employee_documents (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY, employee_id BIGINT UNSIGNED NOT NULL,
 document_type VARCHAR(80) NOT NULL, original_name VARCHAR(255) NOT NULL,
 storage_key VARCHAR(500) NOT NULL, mime_type VARCHAR(120), size_bytes BIGINT UNSIGNED,
 uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;


-- Individual employee permission overrides. These take precedence over role_permissions.
CREATE TABLE IF NOT EXISTS user_permissions (
 id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
 employee_id BIGINT UNSIGNED NOT NULL, permission_key VARCHAR(120) NOT NULL, allowed BOOLEAN NOT NULL DEFAULT FALSE,
 updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 UNIQUE KEY uq_user_permission(employee_id,permission_key),
 INDEX idx_user_permission_key(permission_key),
 FOREIGN KEY(employee_id) REFERENCES employees(id) ON DELETE CASCADE
) ENGINE=InnoDB;

