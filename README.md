# Smart Centralized Vehicle Service Management System (SCVSMS) / GarageOne

Welcome to the **GarageOne - Smart Centralized Vehicle Service Management System (SCVSMS)** project directory!

## 📁 Directory Structure & Deliverables

- **`02_Database/schema.sql`**: Production-ready MySQL Relational Database Schema containing all 7 entities (`users`, `vehicles`, `service_records`, `service_items`, `invoices`, `whatsapp_reminders`, `appointments`) and pre-seeded demo records.
- **`05_Source_Code/index.html`**: Web Application interface featuring 6 complete modules (Dashboard, Check-in, Service Logger, QR Digital Vehicle Passport, Smart WhatsApp Bot, and Customer Appointment Portal).
- **`05_Source_Code/styles.css`**: CSS Design System with dark glassmorphism aesthetic, responsive grids, WhatsApp phone mockup styles, and printable invoice layouts.
- **`05_Source_Code/app.js`**: Core engine handling real-time VIN lookups, service record creation, invoice calculation, QR code rendering, and WhatsApp reminder simulation.

---

## 🚀 Quick Start / How to Run

1. **Interactive Web App**:
   - Simply open `d:/GarageOne/05_Source_Code/index.html` in any web browser (Chrome, Edge, Firefox, Safari).
   - Test the step-by-step workflow:
     1. **Vehicle Check-In**: Register or lookup a vehicle by VIN.
     2. **Log Service**: Add parts/labor charges and generate instant digital invoices.
     3. **Vehicle Passport & QR**: Scan or view the live lifetime service history linked to the vehicle's QR code.
     4. **Smart WhatsApp Bot**: Trigger personalized maintenance notifications calculating mileage (KM) and calendar due dates.

2. **MySQL Database Deployment (XAMPP / Cloud Server)**:
   - Import `d:/GarageOne/02_Database/schema.sql` into phpMyAdmin or MySQL Command Line:
     ```bash
     mysql -u root -p < d:\GarageOne\02_Database\schema.sql
     ```
