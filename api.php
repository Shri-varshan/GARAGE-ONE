<?php
// ====================================================================
// Smart Centralized Vehicle Service Management System (SCVSMS)
// REST API Controller File (api.php)
// Backend Architecture: PHP 8.3 + MySQL (PDO)
// ====================================================================

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');

// Respond to CORS preflight requests early
if (isset($_SERVER['REQUEST_METHOD']) && $_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

require_once __DIR__ . '/config.php';

$action = isset($_REQUEST['action']) ? $_REQUEST['action'] : '';
$db = Database::getInstance();

try {
    switch ($action) {

        // 0. DECODE VIN USING SERVER-SIDE VEHICLE DATABASE
        case 'decode_vin':
            $vin = strtoupper(trim($_REQUEST['vin'] ?? ''));

            if (!preg_match('/^[A-Z0-9]{17}$/', $vin)) {
                echo json_encode(['status' => 'error', 'message' => 'VIN must contain exactly 17 letters and numbers.']);
                break;
            }

            $decoderUrl = 'https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/' . rawurlencode($vin) . '?format=json';
            $decoderResponse = false;

            if (function_exists('curl_init')) {
                $curl = curl_init($decoderUrl);
                curl_setopt_array($curl, [
                    CURLOPT_RETURNTRANSFER => true,
                    CURLOPT_FOLLOWLOCATION => true,
                    CURLOPT_CONNECTTIMEOUT => 10,
                    CURLOPT_TIMEOUT => 20,
                    CURLOPT_HTTPHEADER => ['Accept: application/json', 'User-Agent: GarageOne-SCVSMS']
                ]);
                $decoderResponse = curl_exec($curl);
                curl_close($curl);
            }

            if ($decoderResponse === false || $decoderResponse === '') {
                $context = stream_context_create([
                    'http' => [
                        'method' => 'GET',
                        'timeout' => 20,
                        'ignore_errors' => true,
                        'header' => "Accept: application/json\r\nUser-Agent: GarageOne-SCVSMS\r\n"
                    ]
                ]);
                $decoderResponse = @file_get_contents($decoderUrl, false, $context);
            }
            $decoderPayload = $decoderResponse ? json_decode($decoderResponse, true) : null;
            $decodedVehicle = $decoderPayload['Results'][0] ?? null;

            // A VIN already registered in the workshop supplies the details the
            // public decoder cannot know (plate, owner, phone).
            $stmtKnown = $db->prepare(
                "SELECT v.license_plate, v.make, v.model, v.year, v.fuel_type, u.full_name AS owner_name, u.phone
                FROM vehicles v
                JOIN users u ON v.owner_id = u.user_id
                WHERE v.vin = ?"
            );
            $stmtKnown->execute([$vin]);
            $knownVehicle = $stmtKnown->fetch() ?: [];

            if (!$decodedVehicle || in_array((string)($decodedVehicle['ErrorCode'] ?? ''), ['6', '7'], true)) {
                if (!$knownVehicle) {
                    echo json_encode(['status' => 'error', 'message' => 'Vehicle details could not be found for this VIN.']);
                    break;
                }
                $decodedVehicle = [];
            }

            // Build a descriptive "Model & Variant" from the decoded model, series and trim.
            $modelParts = [];
            foreach (['Model', 'Series', 'Trim'] as $field) {
                $value = trim($decodedVehicle[$field] ?? '');
                if ($value !== '' && !in_array(strtolower($value), array_map('strtolower', $modelParts), true)) {
                    $modelParts[] = $value;
                }
            }

            echo json_encode([
                'status' => 'success',
                'data' => [
                    // The workshop's own record wins over the public decoder for a registered vehicle.
                    'make' => $knownVehicle['make'] ?? trim($decodedVehicle['Make'] ?? ''),
                    'model' => $knownVehicle['model'] ?? implode(' ', $modelParts),
                    'year' => (string)($knownVehicle['year'] ?? trim($decodedVehicle['ModelYear'] ?? '')),
                    'fuel' => $knownVehicle['fuel_type'] ?? trim($decodedVehicle['FuelTypePrimary'] ?? ''),
                    'plate' => $knownVehicle['license_plate'] ?? '',
                    'owner_name' => $knownVehicle['owner_name'] ?? '',
                    'phone' => $knownVehicle['phone'] ?? '',
                    'known_vehicle' => !empty($knownVehicle)
                ]
            ]);
            break;
        
        // 1. GET ALL VEHICLES
        case 'get_vehicles':
            $stmt = $db->query("
                SELECT v.*, u.full_name as owner_name, u.phone 
                FROM vehicles v 
                JOIN users u ON v.owner_id = u.user_id 
                ORDER BY v.vehicle_id DESC
            ");
            echo json_encode(['status' => 'success', 'data' => $stmt->fetchAll()]);
            break;

        // 2. REGISTER / CHECK-IN NEW VEHICLE (VIN)
        case 'register_vehicle':
            $vin = trim($_POST['vin'] ?? '');
            $plate = trim($_POST['plate'] ?? '');
            $make = trim($_POST['make'] ?? '');
            $model = trim($_POST['model'] ?? '');
            $year = intval($_POST['year'] ?? 2021);
            $ownerName = trim($_POST['owner_name'] ?? '');
            $phone = trim($_POST['phone'] ?? '');
            $odometer = intval($_POST['odometer'] ?? 0);
            $fuel = $_POST['fuel'] ?? 'Diesel';

            if (empty($vin) || empty($ownerName)) {
                echo json_encode(['status' => 'error', 'message' => 'VIN and Owner Name required']);
                exit;
            }

            // Create or fetch owner user
            $stmtUser = $db->prepare("SELECT user_id FROM users WHERE phone = ? LIMIT 1");
            $stmtUser->execute([$phone]);
            $user = $stmtUser->fetch();

            if (!$user) {
                $stmtInsUser = $db->prepare("INSERT INTO users (full_name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, 'customer')");
                $stmtInsUser->execute([
                    $ownerName,
                    strtolower(str_replace(' ', '', $ownerName)) . '@example.com',
                    $phone,
                    password_hash(bin2hex(random_bytes(8)), PASSWORD_DEFAULT)
                ]);
                $ownerId = $db->lastInsertId();
            } else {
                $ownerId = $user['user_id'];
            }

            // Check if vehicle exists
            $stmtVeh = $db->prepare("SELECT vehicle_id FROM vehicles WHERE vin = ?");
            $stmtVeh->execute([$vin]);
            $veh = $stmtVeh->fetch();

            if ($veh) {
                // Update odometer & details
                $stmtUpd = $db->prepare("UPDATE vehicles SET current_odometer = ?, license_plate = ? WHERE vehicle_id = ?");
                $stmtUpd->execute([$odometer, $plate, $veh['vehicle_id']]);
                $vehId = $veh['vehicle_id'];
            } else {
                // Insert new vehicle
                $qrToken = "QR_" . strtoupper($make) . "_" . $vin;
                $stmtInsVeh = $db->prepare("INSERT INTO vehicles (owner_id, vin, make, model, year, license_plate, fuel_type, current_odometer, qr_code_token) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)");
                $stmtInsVeh->execute([$ownerId, $vin, $make, $model, $year, $plate, $fuel, $odometer, $qrToken]);
                $vehId = $db->lastInsertId();
            }

            echo json_encode([
                'status' => 'success',
                'message' => 'Vehicle registered & saved in MySQL Database!',
                'vehicle_id' => $vehId,
                'qr_token' => "QR_" . strtoupper($make) . "_" . $vin
            ]);
            break;

        // 3. GET DIGITAL VEHICLE PASSPORT BY VIN
        case 'get_passport':
            $vin = isset($_GET['vin']) ? $_GET['vin'] : '';
            $stmt = $db->prepare(
                "SELECT v.*, u.full_name as owner_name, u.phone 
                FROM vehicles v 
                JOIN users u ON v.owner_id = u.user_id 
                WHERE v.vin = ?"
            );
            $stmt->execute([$vin]);
            $vehicle = $stmt->fetch();

            if ($vehicle) {
                $stmtRecords = $db->prepare(
                    "SELECT sr.*, u.full_name as mechanic_name, inv.invoice_number 
                    FROM service_records sr 
                    LEFT JOIN users u ON sr.mechanic_id = u.user_id 
                    LEFT JOIN invoices inv ON sr.record_id = inv.record_id 
                    WHERE sr.vehicle_id = ? 
                    ORDER BY sr.service_date DESC"
                );
                $stmtRecords->execute([$vehicle['vehicle_id']]);
                $records = $stmtRecords->fetchAll();

                echo json_encode([
                    'status' => 'success',
                    'vehicle' => $vehicle,
                    'records' => $records
                ]);
            } else {
                echo json_encode(['status' => 'error', 'message' => 'Vehicle VIN not found']);
            }
            break;

        // 4. GET APPOINTMENTS
        case 'get_appointments':
            $stmt = $db->query(
                "SELECT a.appointment_id, a.preferred_date, a.preferred_time, a.status, v.vin, u.full_name as customer_name 
                FROM appointments a 
                JOIN vehicles v ON a.vehicle_id = v.vehicle_id 
                JOIN users u ON a.customer_id = u.user_id 
                ORDER BY a.appointment_id DESC"
            );
            echo json_encode(['status' => 'success', 'data' => $stmt->fetchAll()]);
            break;

        // 5. ADD APPOINTMENT
        case 'add_appointment':
            $vin = trim($_POST['vin'] ?? '');
            $preferredDate = $_POST['preferred_date'] ?? date('Y-m-d');
            $preferredTime = $_POST['preferred_time'] ?? '09:00 AM';
            $serviceNotes = trim($_POST['service_notes'] ?? '');

            $stmtV = $db->prepare("SELECT vehicle_id, owner_id FROM vehicles WHERE vin = ?");
            $stmtV->execute([$vin]);
            $vehicle = $stmtV->fetch();

            if (!$vehicle) {
                echo json_encode(['status' => 'error', 'message' => 'Vehicle not found for appointment']);
                exit;
            }

            $stmtAppt = $db->prepare(
                "INSERT INTO appointments (vehicle_id, customer_id, preferred_date, preferred_time, service_notes, status) 
                VALUES (?, ?, ?, ?, ?, 'Requested')"
            );
            $stmtAppt->execute([$vehicle['vehicle_id'], $vehicle['owner_id'], $preferredDate, $preferredTime, $serviceNotes]);
            $appointmentId = $db->lastInsertId();

            echo json_encode([
                'status' => 'success',
                'message' => 'Appointment created successfully!',
                'appointment_id' => 'APT-' . $appointmentId
            ]);
            break;

        // 6. LOG SERVICE VISIT & GENERATE INVOICE
        case 'save_service':
            $vin = trim($_POST['vin'] ?? '');
            $odometer = intval($_POST['odometer'] ?? 0);
            $serviceDate = $_POST['service_date'] ?? date('Y-m-d');
            $mechanicName = $_POST['mechanic_name'] ?? 'Alex Turner';
            $repairs = $_POST['repairs'] ?? '';
            $nextDueDate = $_POST['next_due_date'] ?? date('Y-m-d', strtotime('+6 months'));
            $nextDueKm = intval($_POST['next_due_km'] ?? ($odometer + 10000));
            $subtotal = floatval($_POST['subtotal'] ?? 0);
            $tax = 0.00;
            $total = $subtotal;
            $itemsJson = $_POST['items'] ?? '[]';
            $serviceItems = json_decode($itemsJson, true);

            $stmtV = $db->prepare("SELECT vehicle_id FROM vehicles WHERE vin = ?");
            $stmtV->execute([$vin]);
            $v = $stmtV->fetch();

            if (!$v) {
                echo json_encode(['status' => 'error', 'message' => 'Invalid Vehicle VIN']);
                exit;
            }

            $stmtSrv = $db->prepare(
                "INSERT INTO service_records 
                (vehicle_id, mechanic_id, service_date, odometer_reading, repairs_performed, next_service_date, next_service_odometer, total_amount, status)
                VALUES (?, 2, ?, ?, ?, ?, ?, ?, 'Invoiced')"
            );
            $stmtSrv->execute([$v['vehicle_id'], $serviceDate, $odometer, $repairs, $nextDueDate, $nextDueKm, $total]);
            $recordId = $db->lastInsertId();

            if (is_array($serviceItems)) {
                $stmtItem = $db->prepare(
                    "INSERT INTO service_items (record_id, item_name, item_type, quantity, unit_price) VALUES (?, ?, ?, ?, ?)"
                );
                foreach ($serviceItems as $item) {
                    $stmtItem->execute([
                        $recordId,
                        $item['name'] ?? 'Unspecified Item',
                        $item['type'] ?? 'Part',
                        intval($item['qty'] ?? 1),
                        floatval($item['price'] ?? 0)
                    ]);
                }
            }

            $invNum = "INV-" . date('Y', strtotime($serviceDate)) . "-" . (100 + $recordId);
            $stmtInv = $db->prepare(
                "INSERT INTO invoices (invoice_number, record_id, invoice_date, subtotal, tax_amount, grand_total, payment_status)
                VALUES (?, ?, ?, ?, ?, ?, 'Paid')"
            );
            $stmtInv->execute([$invNum, $recordId, $serviceDate, $subtotal, $tax, $total]);

            echo json_encode([
                'status' => 'success',
                'message' => 'Service Record & Invoice created in MySQL Database!',
                'record_id' => $recordId,
                'invoice_num' => $invNum
            ]);
            break;

        default:
            echo json_encode(['status' => 'online', 'architecture' => 'PHP 8.3 + MySQL (PDO)', 'message' => 'SCVSMS PHP API Engine Active']);
            break;
    }
} catch (Exception $e) {
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
?>
