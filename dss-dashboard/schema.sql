-- Database: database_riraphobworks_dss_dashbord_valpha
CREATE DATABASE IF NOT EXISTS `database_riraphobworks_dss_dashbord_valpha` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `database_riraphobworks_dss_dashbord_valpha`;

-- Projects table
CREATE TABLE `projects` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `name` VARCHAR(255) NOT NULL,
  `description` TEXT,
  `status` ENUM('planning','active','on_hold','completed','cancelled') DEFAULT 'planning',
  `start_date` DATE,
  `end_date` DATE,
  `budget` DECIMAL(15,2) DEFAULT 0,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Metrics table (performance data points)
CREATE TABLE `project_metrics` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `project_id` INT NOT NULL,
  `metric_name` VARCHAR(100) NOT NULL,
  `metric_value` DECIMAL(15,4) NOT NULL,
  `metric_unit` VARCHAR(50),
  `recorded_date` DATE NOT NULL,
  `notes` TEXT,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE CASCADE,
  INDEX `idx_project_date` (`project_id`, `recorded_date`),
  INDEX `idx_metric_name` (`metric_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Chat sessions
CREATE TABLE `chat_sessions` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `session_id` VARCHAR(64) UNIQUE NOT NULL,
  `project_id` INT NULL,
  `title` VARCHAR(255) DEFAULT 'New Conversation',
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON DELETE SET NULL,
  INDEX `idx_session_id` (`session_id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Chat messages
CREATE TABLE `chat_messages` (
  `id` INT AUTO_INCREMENT PRIMARY KEY,
  `session_id` VARCHAR(64) NOT NULL,
  `role` ENUM('user','assistant','system') NOT NULL,
  `content` TEXT NOT NULL,
  `metadata` JSON NULL,
  `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (`session_id`) REFERENCES `chat_sessions`(`session_id`) ON DELETE CASCADE,
  INDEX `idx_session_created` (`session_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Sample data for testing
INSERT INTO `projects` (`name`, `description`, `status`, `start_date`, `end_date`, `budget`) VALUES
('Project Alpha', 'E-commerce platform redesign', 'active', '2026-01-15', '2026-07-31', 150000.00),
('Project Beta', 'Mobile app development', 'active', '2026-03-01', '2026-09-30', 200000.00),
('Project Gamma', 'Data warehouse migration', 'planning', '2026-06-01', '2026-12-31', 300000.00),
('Project Delta', 'API gateway implementation', 'completed', '2025-10-01', '2026-03-31', 80000.00);

-- Sample metrics for Project Alpha (id=1)
INSERT INTO `project_metrics` (`project_id`, `metric_name`, `metric_value`, `metric_unit`, `recorded_date`, `notes`) VALUES
(1, 'completion_rate', 72.5, '%', '2026-07-01', 'On track for Q3 delivery'),
(1, 'budget_spent', 108750.00, 'USD', '2026-07-01', '72.5% of budget used'),
(1, 'team_velocity', 42.0, 'points/sprint', '2026-07-01', 'Stable velocity'),
(1, 'bug_count', 12, 'count', '2026-07-01', 'Critical: 2, High: 4, Medium: 6'),
(1, 'code_coverage', 78.5, '%', '2026-07-01', 'Target: 80%'),
(1, 'deployment_frequency', 3.0, 'per_week', '2026-07-01', 'Regular deployments'),
(1, 'customer_satisfaction', 4.2, '/5', '2026-07-01', 'Latest survey results'),
(1, 'resource_utilization', 85.0, '%', '2026-07-01', 'Near capacity');

-- Sample metrics for Project Beta (id=2)
INSERT INTO `project_metrics` (`project_id`, `metric_name`, `metric_value`, `metric_unit`, `recorded_date`, `notes`) VALUES
(2, 'completion_rate', 45.0, '%', '2026-07-01', 'Behind schedule by 2 weeks'),
(2, 'budget_spent', 95000.00, 'USD', '2026-07-01', '47.5% of budget used'),
(2, 'team_velocity', 28.0, 'points/sprint', '2026-07-01', 'Velocity dropped last 3 sprints'),
(2, 'bug_count', 28, 'count', '2026-07-01', 'Critical: 5, High: 10, Medium: 13'),
(2, 'code_coverage', 62.0, '%', '2026-07-01', 'Below target'),
(2, 'deployment_frequency', 1.0, 'per_week', '2026-07-01', 'Infrequent deployments'),
(2, 'customer_satisfaction', 3.5, '/5', '2026-07-01', 'Needs improvement'),
(2, 'resource_utilization', 95.0, '%', '2026-07-01', 'Overallocation risk');

-- Sample metrics for Project Gamma (id=3)
INSERT INTO `project_metrics` (`project_id`, `metric_name`, `metric_value`, `metric_unit`, `recorded_date`, `notes`) VALUES
(3, 'completion_rate', 0.0, '%', '2026-07-01', 'Planning phase'),
(3, 'budget_spent', 5000.00, 'USD', '2026-07-01', 'Initial planning costs'),
(3, 'team_velocity', 0.0, 'points/sprint', '2026-07-01', 'Team not yet assigned'),
(3, 'bug_count', 0, 'count', '2026-07-01', 'No development yet');

-- Sample metrics for Project Delta (id=4)
INSERT INTO `project_metrics` (`project_id`, `metric_name`, `metric_value`, `metric_unit`, `recorded_date`, `notes`) VALUES
(4, 'completion_rate', 100.0, '%', '2026-03-31', 'Delivered on time'),
(4, 'budget_spent', 78500.00, 'USD', '2026-03-31', 'Under budget by 1.9%'),
(4, 'team_velocity', 38.0, 'points/sprint', '2026-03-31', 'Consistent delivery'),
(4, 'bug_count', 3, 'count', '2026-03-31', 'All resolved'),
(4, 'code_coverage', 85.0, '%', '2026-03-31', 'Exceeded target'),
(4, 'deployment_frequency', 2.0, 'per_week', '2026-03-31', 'Regular cadence'),
(4, 'customer_satisfaction', 4.7, '/5', '2026-03-31', 'Highly satisfied'),
(4, 'resource_utilization', 75.0, '%', '2026-03-31', 'Healthy utilization');