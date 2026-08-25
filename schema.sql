-- ====================================================================
-- Smart Centralized Vehicle Service Management System (SCVSMS)
-- Database Schema Script (MySQL / MariaDB)
-- Location: 02_Database/schema.sql
-- ====================================================================

CREATE DATABASE IF NOT EXISTS `scvsms_db` DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `scvsms_db`;

-- 1. Users Table (Admin, Staff/Mechanic, Customer)
CREATE TABLE IF NOT EXISTS `users` (
    `user_id` INT AUTO_INCREMENT PRIMARY KEY,
    `full_name` VARCHAR(100) NOT NULL,
    `email` VARCHAR(100) UNIQUE NOT NULL,
    `phone` VARCHAR(20) NOT NULL,
    `password_hash` VARCHAR(255) NOT NULL,
    `role` ENUM('admin', 'workshop_staff', 'mechanic', 'customer') NOT NULL DEFAULT 'customer',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2. Vehicles Table (Linked by VIN)
CREATE TABLE IF NOT EXISTS `vehicles` (
    `vehicle_id` INT AUTO_INCREMENT PRIMARY KEY,
    `owner_id` INT NOT NULL,
    `vin` VARCHAR(17) UNIQUE NOT NULL,
    `make` VARCHAR(50) NOT NULL,
    `model` VARCHAR(50) NOT NULL,
    `year` INT NOT NULL,
    `license_plate` VARCHAR(20) NOT NULL,
    `fuel_type` ENUM('Petrol', 'Diesel', 'Electric', 'Hybrid', 'CNG') DEFAULT 'Petrol',
    `current_odometer` INT DEFAULT 0,
    `qr_code_token` VARCHAR(64) UNIQUE NOT NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`owner_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 3. Service Records Table
CREATE TABLE IF NOT EXISTS `service_records` (
    `record_id` INT AUTO_INCREMENT PRIMARY KEY,
    `vehicle_id` INT NOT NULL,
    `mechanic_id` INT NOT NULL,
    `service_date` DATE NOT NULL,
    `odometer_reading` INT NOT NULL,
    `customer_complaints` TEXT,
    `repairs_performed` TEXT NOT NULL,
    `mechanic_notes` TEXT,
    `next_service_date` DATE,
    `next_service_odometer` INT,
    `total_amount` DECIMAL(10,2) DEFAULT 0.00,
    `status` ENUM('In Inspection', 'In Progress', 'Completed', 'Invoiced') DEFAULT 'Completed',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`vehicle_id`) ON DELETE CASCADE,
    FOREIGN KEY (`mechanic_id`) REFERENCES `users`(`user_id`)
) ENGINE=InnoDB;

-- 4. Service Items / Parts Replaced Table
CREATE TABLE IF NOT EXISTS `service_items` (
    `item_id` INT AUTO_INCREMENT PRIMARY KEY,
    `record_id` INT NOT NULL,
    `item_name` VARCHAR(150) NOT NULL,
    `item_type` ENUM('Part', 'Labor', 'Consumable') DEFAULT 'Part',
    `quantity` INT DEFAULT 1,
    `unit_price` DECIMAL(10,2) NOT NULL,
    `subtotal` DECIMAL(10,2) GENERATED ALWAYS AS (`quantity` * `unit_price`) STORED,
    FOREIGN KEY (`record_id`) REFERENCES `service_records`(`record_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5. Invoices Table
CREATE TABLE IF NOT EXISTS `invoices` (
    `invoice_id` INT AUTO_INCREMENT PRIMARY KEY,
    `invoice_number` VARCHAR(30) UNIQUE NOT NULL,
    `record_id` INT UNIQUE NOT NULL,
    `invoice_date` DATE NOT NULL,
    `subtotal` DECIMAL(10,2) NOT NULL,
    `tax_amount` DECIMAL(10,2) DEFAULT 0.00,
    `discount_amount` DECIMAL(10,2) DEFAULT 0.00,
    `grand_total` DECIMAL(10,2) NOT NULL,
    `payment_status` ENUM('Pending', 'Paid', 'Partially Paid') DEFAULT 'Pending',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`record_id`) REFERENCES `service_records`(`record_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 6. WhatsApp Reminders Log Table
CREATE TABLE IF NOT EXISTS `whatsapp_reminders` (
    `reminder_id` INT AUTO_INCREMENT PRIMARY KEY,
    `vehicle_id` INT NOT NULL,
    `customer_phone` VARCHAR(20) NOT NULL,
    `scheduled_date` DATE NOT NULL,
    `due_km` INT NOT NULL,
    `recommended_services` TEXT NOT NULL,
    `status` ENUM('Scheduled', 'Sent', 'Failed', 'Booked') DEFAULT 'Scheduled',
    `sent_at` DATETIME NULL,
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`vehicle_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 7. Appointments Table
CREATE TABLE IF NOT EXISTS `appointments` (
    `appointment_id` INT AUTO_INCREMENT PRIMARY KEY,
    `vehicle_id` INT NOT NULL,
    `customer_id` INT NOT NULL,
    `preferred_date` DATE NOT NULL,
    `preferred_time` TIME NOT NULL,
    `service_notes` TEXT,
    `status` ENUM('Requested', 'Confirmed', 'Cancelled', 'Completed') DEFAULT 'Requested',
    `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`vehicle_id`) ON DELETE CASCADE,
    FOREIGN KEY (`customer_id`) REFERENCES `users`(`user_id`) ON DELETE CASCADE
) ENGINE=InnoDB;

-- SEED DEMO DATA --
INSERT INTO `users` (`user_id`, `full_name`, `email`, `phone`, `password_hash`, `role`) VALUES
(1, 'Workshop Administrator', 'admin@garagetech.com', '+91 9876543210', 'hash_admin', 'admin'),
(2, 'Alex Turner (Lead Mechanic)', 'alex@garagetech.com', '+91 9876543211', 'hash_mechanic', 'mechanic'),
(3, 'Rajesh Kumar', 'rajesh.kumar@example.com', '+91 9819001122', 'hash_customer', 'customer');

INSERT INTO `vehicles` (`vehicle_id`, `owner_id`, `vin`, `make`, `model`, `year`, `license_plate`, `fuel_type`, `current_odometer`, `qr_code_token`) VALUES
(1, 3, 'WBA3A5C50DF123456', 'BMW', '320d', 2021, 'MH-02-CB-8899', 'Diesel', 75000, 'QR_BMW_WBA3A5C50DF123456');

INSERT INTO `service_records` (`record_id`, `vehicle_id`, `mechanic_id`, `service_date`, `odometer_reading`, `customer_complaints`, `repairs_performed`, `mechanic_notes`, `next_service_date`, `next_service_odometer`, `total_amount`, `status`) VALUES
(101, 1, 2, '2026-02-15', 70000, 'Minor noise from front brakes, annual oil service', 'Engine oil change, Synthetic 5W30 replaced, Front brake pad replacement, Multi-point safety check', 'Vehicle in prime condition. Brake discs inspected OK.', '2026-08-15', 80000, 14500.00, 'Invoiced');

INSERT INTO `service_items` (`record_id`, `item_name`, `item_type`, `quantity`, `unit_price`) VALUES
(101, 'Fully Synthetic Engine Oil 5W-30 (5L)', 'Part', 1, 4500.00),
(101, 'Genuine Oil Filter Element', 'Part', 1, 1200.00),
(101, 'Front Brake Pad Kit (Ceramic)', 'Part', 1, 6500.00),
(101, 'Labor - Comprehensive Service & Inspection', 'Labor', 1, 2300.00);

INSERT INTO `invoices` (`invoice_number`, `record_id`, `invoice_date`, `subtotal`, `tax_amount`, `discount_amount`, `grand_total`, `payment_status`) VALUES
('INV-2026-101', 101, '2026-02-15', 14500.00, 2610.00, 500.00, 16610.00, 'Paid');

INSERT INTO `whatsapp_reminders` (`vehicle_id`, `customer_phone`, `scheduled_date`, `due_km`, `recommended_services`, `status`) VALUES
(1, '+91 9819001122', '2026-08-15', 80000, 'Engine Oil Replacement, Oil Filter Replacement, Air Filter, General Vehicle Inspection', 'Scheduled');
