# Database Design & Entity Relationship (ER) Documentation
## Smart Centralized Vehicle Service Management System (SCVSMS)

---

### 1. Database Architecture Overview

The database is built on **MySQL 8.0 / MariaDB** using the InnoDB storage engine to enforce strict relational integrity, foreign key constraints, and transactional safety.

---

### 2. Entity Details & Schema Definitions

```
+------------------+          +-------------------+          +---------------------+
|      USERS       | 1      * |     VEHICLES      | 1      * |   SERVICE_RECORDS   |
+------------------+----------+-------------------+----------+---------------------+
| user_id (PK)     |          | vehicle_id (PK)   |          | record_id (PK)      |
| full_name        |          | owner_id (FK)     |          | vehicle_id (FK)     |
| email            |          | vin (UNIQUE)      |          | mechanic_id (FK)    |
| phone            |          | make, model, year |          | service_date        |
| role             |          | license_plate     |          | odometer_reading    |
+------------------+          | current_odometer  |          | repairs_performed   |
                              | qr_code_token     |          | next_service_date   |
                              +-------------------+          | next_service_odo    |
                                      |                      +---------------------+
                                      |                                 |
                                      | 1                               | 1
                                      |                                 |
                                      | *                               | *
                            +-------------------+             +---------------------+
                            | WHATSAPP_REMINDERS|             |    SERVICE_ITEMS    |
                            +-------------------+             +---------------------+
                            | reminder_id (PK)  |             | item_id (PK)        |
                            | vehicle_id (FK)   |             | record_id (FK)      |
                            | customer_phone    |             | item_name           |
                            | due_km            |             | item_type           |
                            | recommended_srv   |             | quantity, unit_price|
                            | status            |             | subtotal (STORED)   |
                            +-------------------+             +---------------------+
```

---

### 3. Normalization Analysis

- **1NF (First Normal Form)**: All columns contain atomic values. Line items for invoices are separated into `service_items` rather than comma-separated lists.
- **2NF (Second Normal Form)**: All non-key attributes are fully functionally dependent on primary keys.
- **3NF (Third Normal Form)**: No transitive dependencies exist. For example, customer contact information belongs to `users`, not duplicated inside `service_records`.

---

### 4. Indexing & Optimization Strategy

1. **`idx_vin`**: UNIQUE index on `vehicles(vin)` for instant O(1) VIN lookup speed.
2. **`idx_qr_token`**: UNIQUE index on `vehicles(qr_code_token)` for rapid smartphone QR code scanning.
3. **`idx_service_vehicle`**: Index on `service_records(vehicle_id, service_date)` to accelerate timeline rendering.
