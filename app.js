/* ====================================================================
   Smart Centralized Vehicle Service Management System (SCVSMS)
   JavaScript Core Engine (app.js)
   ==================================================================== */

// --- API & CLIENT STATE ---
// Derive API URL relative to current page when served over HTTP(S).
// Falls back to 'api.php' for environments where `window` is not available.
const API_URL = (typeof window !== 'undefined' && window.location && window.location.protocol && window.location.protocol.startsWith('http'))
    ? new URL('api.php', window.location.href).toString()
    : 'api.php';
const db = {
    vehicles: [],
    appointments: [],
    passportCache: {}
};

// Global QR code instance
let qrCodeInstance = null;
let vinLookupRequestId = 0;

// Initialize on DOM load
document.addEventListener('DOMContentLoaded', initApp);

async function apiFetch(params) {
    const query = new URLSearchParams(params).toString();
    try {
        const url = `${API_URL}?${query}`;
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Server returned ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error('API GET error (url=' + (API_URL || '') + '):', error);
        return { status: 'error', message: error.message || 'Unable to reach API', debug_url: `${API_URL}?${query}` };
    }
}

async function apiPost(params) {
    const formData = new FormData();
    Object.entries(params).forEach(([key, value]) => {
        formData.append(key, value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : value);
    });
    try {
        const response = await fetch(API_URL, {
            method: 'POST',
            body: formData
        });
        if (!response.ok) {
            throw new Error(`Server returned ${response.status}`);
        }
        return await response.json();
    } catch (error) {
        console.error('API POST error (url=' + (API_URL || '') + '):', error);
        return { status: 'error', message: error.message || 'Unable to reach API', debug_url: API_URL };
    }
}

async function initApp() {
    if (window.location.protocol === 'file:') {
        document.body.insertAdjacentHTML('afterbegin', '<div style="padding:16px; background:#ffebcc; color:#333; font-weight:700; text-align:center;">Please run this app through a web server (XAMPP). Copy the project into xampp/htdocs and open via http://localhost/</div>');
        return;
    }

    await Promise.all([loadVehicles(), loadAppointments()]);
    initTabNavigation();
    initDashboardCharts();
    initServiceFormDefaults();
    renderVehiclePassport();
    initStep1QRPreview();
    updateBotPreview();
    renderAppointmentsTable();
}

function normalizeVehicleRecord(row) {
    return {
        id: row.vehicle_id || row.id,
        vin: row.vin,
        plate: row.license_plate || row.plate,
        make: row.make,
        model: row.model,
        year: row.year,
        fuel: row.fuel_type || row.fuel,
        ownerName: row.owner_name || row.ownerName || row.full_name || '',
        phone: row.phone,
        odometer: row.current_odometer || row.odometer || 0,
        qrToken: row.qr_code_token || row.qrToken || `QR_${(row.make || '').toUpperCase()}_${row.vin}`
    };
}

async function loadVehicles() {
    try {
        const result = await apiFetch({ action: 'get_vehicles' });
        db.vehicles = result.status === 'success' ? result.data.map(normalizeVehicleRecord) : [];
    } catch (error) {
        console.error('Unable to load vehicles:', error);
        db.vehicles = [];
    }

    renderFleetTable();
    populateVehicleSelects();
    setKpiMetrics();
}

async function loadAppointments() {
    try {
        const result = await apiFetch({ action: 'get_appointments' });
        db.appointments = result.status === 'success' ? result.data : [];
    } catch (error) {
        console.error('Unable to load appointments:', error);
        db.appointments = [];
    }
}

async function fetchPassport(vin) {
    if (!vin) return null;
    if (db.passportCache[vin]) {
        return db.passportCache[vin];
    }

    try {
        const result = await apiFetch({ action: 'get_passport', vin });
        if (result.status === 'success') {
            db.passportCache[vin] = result;
            return result;
        }
    } catch (error) {
        console.error('Unable to fetch passport data:', error);
    }
    return null;
}

function setKpiMetrics() {
    document.getElementById('metric-vehicles').innerText = db.vehicles.length.toLocaleString();
    document.getElementById('metric-passports').innerText = db.vehicles.length.toLocaleString();
}

function initStep1QRPreview() {
    const veh = db.vehicles[0];
    if (!veh) return;
    document.getElementById('checkin-veh-title').innerText = `${veh.make} ${veh.model} (${veh.plate})`;
    document.getElementById('checkin-veh-vin').innerText = veh.vin;
    document.getElementById('checkin-veh-owner').innerText = veh.ownerName;

    const qrCanvas = document.getElementById('checkin-qr-canvas');
    if (qrCanvas) {
        qrCanvas.innerHTML = '';
        new QRCode(qrCanvas, {
            text: `https://garageone.app/passport?vin=${veh.vin}&token=${veh.qrToken}`,
            width: 140,
            height: 140,
            colorDark : "#0b0f19",
            colorLight : "#ffffff",
            correctLevel : QRCode.CorrectLevel.H
        });
    }
}

// --- TAB NAVIGATION ---
function initTabNavigation() {
    const navBtns = document.querySelectorAll('.nav-btn');
    navBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');
            switchTab(targetTab);
        });
    });
}

function switchTab(tabId) {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.view-section').forEach(s => s.classList.remove('active'));

    const btn = document.querySelector(`.nav-btn[data-tab="${tabId}"]`);
    if (btn) btn.classList.add('active');

    const section = document.getElementById(tabId);
    if (section) section.classList.add('active');

    if (tabId === 'passport-view') {
        renderVehiclePassport();
    }
}

// --- DASHBOARD ANALYTICS ---
function initDashboardCharts() {
    const ctx = document.getElementById('revenueChart');
    if (!ctx) return;

    new Chart(ctx, {
        type: 'line',
        data: {
            labels: ['Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug (Est)'],
            datasets: [
                {
                    label: 'Service Count',
                    data: [420, 480, 510, 560, 620, 680],
                    borderColor: '#3b82f6',
                    backgroundColor: 'rgba(59, 130, 246, 0.1)',
                    fill: true,
                    tension: 0.4
                },
                {
                    label: 'WhatsApp Bot Booked',
                    data: [180, 240, 290, 340, 410, 490],
                    borderColor: '#25d366',
                    backgroundColor: 'rgba(37, 211, 102, 0.05)',
                    fill: true,
                    tension: 0.4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { labels: { color: '#9ca3af' } } },
            scales: {
                x: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } },
                y: { ticks: { color: '#9ca3af' }, grid: { color: 'rgba(255,255,255,0.05)' } }
            }
        }
    });

    // Populate activity feed
    const feed = document.getElementById('activity-feed');
    if (feed) {
        feed.innerHTML = `
            <div class="timeline-item" style="padding-left:0; margin-bottom:12px;">
                <span class="timeline-date"><i class="fa-solid fa-check text-success"></i> 10 mins ago</span>
                <p>Digital Invoice <strong>#INV-2026-101</strong> created for BMW 320d (₹17,110)</p>
            </div>
            <div class="timeline-item" style="padding-left:0; margin-bottom:12px;">
                <span class="timeline-date"><i class="fa-brands fa-whatsapp text-success"></i> 45 mins ago</span>
                <p>Smart WhatsApp reminder dispatched to <strong>Rajesh Kumar (+91 9819001122)</strong></p>
            </div>
            <div class="timeline-item" style="padding-left:0; margin-bottom:12px;">
                <span class="timeline-date"><i class="fa-solid fa-qrcode text-primary"></i> 2 hours ago</span>
                <p>Windshield QR Passport scanned by <strong>Priya Sharma</strong> (Mercedes-Benz C200)</p>
            </div>
        `;
    }
}

// --- STEP 1: VEHICLE CHECK-IN ---
function setVINLookupStatus(message, color) {
    const status = document.getElementById('vin-lookup-status');
    if (!status) return;
    status.innerText = message;
    status.style.color = color || 'var(--text-muted)';
}

function handleVINInput() {
    const vinInput = document.getElementById('vin-input');
    if (!vinInput) return;

    const vin = vinInput.value.trim().toUpperCase();
    vinInput.value = vin;

    if (vin.length === 0) {
        setVINLookupStatus('Paste a 17-character VIN to look up vehicle details.');
        return;
    }

    if (vin.length < 17) {
        setVINLookupStatus(`${17 - vin.length} more character${17 - vin.length === 1 ? '' : 's'} required.`);
        return;
    }

    if (!/^[A-Z0-9]{17}$/.test(vin)) {
        setVINLookupStatus('VIN must contain exactly 17 letters and numbers.', '#f87171');
        return;
    }

    setVINLookupStatus('VIN ready. Click Fetch Details to load vehicle information.', 'var(--primary)');
}

async function lookupVIN(vin, requestId) {
    setVINLookupStatus('Looking up vehicle details...', 'var(--primary)');

    try {
        let result;
        try {
            result = await Promise.race([
                apiFetch({ action: 'decode_vin', vin }),
                new Promise((_, reject) => setTimeout(() => reject(new Error('Backend VIN lookup timed out')), 8000))
            ]);
        } catch (backendError) {
            console.warn('Backend VIN lookup delayed; using direct decoder fallback.', backendError);
            const response = await fetch(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValuesExtended/${encodeURIComponent(vin)}?format=json`);
            if (!response.ok) throw new Error(`VIN service returned ${response.status}`);
            const payload = await response.json();
            const decodedVehicle = payload.Results && payload.Results[0];
            result = decodedVehicle ? {
                status: decodedVehicle.ErrorCode === '6' || decodedVehicle.ErrorCode === '7' ? 'error' : 'success',
                data: {
                    make: decodedVehicle.Make || '',
                    model: [decodedVehicle.Model, decodedVehicle.Series, decodedVehicle.Trim].filter(Boolean).join(' '),
                    year: decodedVehicle.ModelYear || '',
                    fuel: decodedVehicle.FuelTypePrimary || ''
                },
                message: 'Vehicle details could not be decoded'
            } : { status: 'error', message: 'Vehicle details could not be decoded' };
        }

        if (requestId !== vinLookupRequestId) return;
        if (result.status !== 'success' || !result.data) throw new Error(result.message || 'VIN was not decoded');

        const make = result.data.make || '';
        const model = result.data.model || '';
        const year = result.data.year || '';
        const fuel = result.data.fuel || '';
        const knownVehicle = db.vehicles.find(v => v.vin === vin);
        const plate = result.data.plate || knownVehicle?.plate || '';
        const ownerName = result.data.owner_name || knownVehicle?.ownerName || '';
        const phone = result.data.phone || knownVehicle?.phone || '';

        document.getElementById('make-input').value = make;
        document.getElementById('model-input').value = model;
        document.getElementById('year-input').value = year;
        if (plate) document.getElementById('plate-input').value = plate;
        if (ownerName) document.getElementById('owner-input').value = ownerName;
        if (phone) document.getElementById('phone-input').value = phone;

        const fuelInput = document.getElementById('fuel-input');
        const normalizedFuel = fuel.toLowerCase() === 'gasoline' ? 'petrol' : fuel.toLowerCase();
        const matchingFuel = Array.from(fuelInput.options).find(option => option.value.toLowerCase() === normalizedFuel);
        if (matchingFuel) fuelInput.value = matchingFuel.value;

        const filledFields = [make, model, year].filter(Boolean).length;
        if (!filledFields && !plate) {
            setVINLookupStatus('VIN decoded, but no vehicle details were available.', 'var(--success)');
        } else if (plate || ownerName || phone) {
            setVINLookupStatus('Vehicle already registered. Every field except the odometer reading was filled in.', 'var(--success)');
        } else {
            setVINLookupStatus(`Vehicle details found.${fuel && matchingFuel ? ' Fuel type also filled.' : ''} Enter plate, customer details and odometer reading.`, 'var(--success)');
        }
    } catch (error) {
        if (requestId !== vinLookupRequestId) return;
        console.error('VIN lookup error:', error);
        setVINLookupStatus('VIN lookup unavailable. Please enter the vehicle details manually.', '#f87171');
    }
}

function fetchVINDetails() {
    const vinInput = document.getElementById('vin-input');
    if (!vinInput) return;

    const vin = vinInput.value.trim().toUpperCase();
    vinInput.value = vin;

    if (!/^[A-Z0-9]{17}$/.test(vin)) {
        setVINLookupStatus('Enter a valid 17-character VIN first.', '#f87171');
        vinInput.focus();
        return;
    }

    const requestId = ++vinLookupRequestId;
    lookupVIN(vin, requestId);
}

async function handleCheckin(e) {
    e.preventDefault();
    const vin = document.getElementById('vin-input').value.trim();
    const plate = document.getElementById('plate-input').value.trim();
    const make = document.getElementById('make-input').value.trim();
    const model = document.getElementById('model-input').value.trim();
    const year = parseInt(document.getElementById('year-input').value);
    const ownerName = document.getElementById('owner-input').value.trim();
    const phone = document.getElementById('phone-input').value.trim();
    const odometer = parseInt(document.getElementById('odo-input').value);
    const fuel = document.getElementById('fuel-input').value;

    if (!vin || !ownerName || !phone) {
        alert('VIN, owner name, and phone are required.');
        return;
    }

    const result = await apiPost({
        action: 'register_vehicle',
        vin,
        plate,
        make,
        model,
        year,
        owner_name: ownerName,
        phone,
        odometer,
        fuel
    });

    if (result.status !== 'success') {
        alert(`Unable to save vehicle: ${result.message || 'Unknown error'}`);
        return;
    }

    const qrToken = result.qr_token || `QR_${make.toUpperCase()}_${vin}`;
    const existingIndex = db.vehicles.findIndex(v => v.vin === vin);
    const vehicle = normalizeVehicleRecord({
        vehicle_id: result.vehicle_id || (existingIndex >= 0 ? db.vehicles[existingIndex].id : db.vehicles.length + 1),
        vin,
        plate,
        make,
        model,
        year,
        fuel_type: fuel,
        owner_name: ownerName,
        phone,
        current_odometer: odometer,
        qr_code_token: qrToken
    });

    if (existingIndex >= 0) {
        db.vehicles[existingIndex] = vehicle;
    } else {
        db.vehicles.unshift(vehicle);
    }

    document.getElementById('checkin-veh-title').innerText = `${make} ${model} (${plate})`;
    document.getElementById('checkin-veh-vin').innerText = vin;
    document.getElementById('checkin-veh-owner').innerText = ownerName;

    const qrCanvas = document.getElementById('checkin-qr-canvas');
    qrCanvas.innerHTML = '';
    new QRCode(qrCanvas, {
        text: `https://garageone.app/passport?vin=${vin}&token=${qrToken}`,
        width: 140,
        height: 140,
        colorDark : "#0b0f19",
        colorLight : "#ffffff",
        correctLevel : QRCode.CorrectLevel.H
    });

    const msg = `Hi ${ownerName} 👋 Your vehicle (${make} ${model} - ${plate}) has been registered at GarageOne! Here is your permanent Digital Vehicle Passport QR Code Link: https://garageone.app/passport?vin=${vin}`;
    document.getElementById('checkin-whatsapp-status-text').innerText = msg;

    populateVehicleSelects();
    setKpiMetrics();

    alert(result.message);
}

function sendCheckinQRWhatsApp() {
    const vin = document.getElementById('checkin-veh-vin').innerText;
    const owner = document.getElementById('checkin-veh-owner').innerText;
    alert(`[WhatsApp Cloud API]\n\nResending Digital Passport QR Code link to ${owner}!\n\nLink: https://garageone.app/passport?vin=${vin}`);
}

function renderFleetTable() {
    const tbody = document.getElementById('fleet-table-body');
    if (!tbody) return;

    tbody.innerHTML = db.vehicles.map(v => `
        <tr>
            <td><strong>${v.vin}</strong><br><small class="text-muted">${v.plate}</small></td>
            <td>${v.make} ${v.model} (${v.year})</td>
            <td>${v.ownerName}<br><small class="text-muted">${v.phone}</small></td>
            <td><strong>${v.odometer.toLocaleString()} KM</strong></td>
            <td>
                <button class="btn btn-secondary btn-sm" onclick="selectVehicleForService('${v.vin}')">
                    <i class="fa-solid fa-wrench"></i> Log Service
                </button>
            </td>
        </tr>
    `).join('');
}

function filterFleet() {
    const term = document.getElementById('fleet-search').value.toLowerCase();
    const rows = document.querySelectorAll('#fleet-table-body tr');
    rows.forEach(r => {
        r.style.display = r.innerText.toLowerCase().includes(term) ? '' : 'none';
    });
}

function populateVehicleSelects() {
    const selects = ['srv-vin-select', 'passport-veh-select', 'bot-veh-select', 'app-veh-select'];
    selects.forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        el.innerHTML = db.vehicles.map(v => `
            <option value="${v.vin}">${v.make} ${v.model} (${v.plate}) - VIN: ${v.vin}</option>
        `).join('');
    });
}

// --- STEP 2 & 3: LOG SERVICE & DIGITAL INVOICE ---
function initServiceFormDefaults() {
    document.getElementById('srv-date').value = new Date().toISOString().split('T')[0];
    addPartRow('Fully Synthetic Engine Oil 5W-30 (5L)', 'Part', 1, 4500);
    addPartRow('Genuine Oil Filter Element', 'Part', 1, 1200);
    addPartRow('Labor - Annual Maintenance Charge', 'Labor', 1, 2200);
    onVehicleSelectForService();
}

function mechanicQuickSearch() {
    const term = (document.getElementById('srv-quick-lookup').value || '').trim().toLowerCase();
    if (!term) return;

    const matchedVeh = db.vehicles.find(v => 
        v.plate.toLowerCase().includes(term) || 
        v.vin.toLowerCase().includes(term) || 
        v.make.toLowerCase().includes(term) || 
        v.model.toLowerCase().includes(term)
    );

    if (matchedVeh) {
        document.getElementById('srv-vin-select').value = matchedVeh.vin;
        onVehicleSelectForService();
    }
}

function selectVehicleForService(vin) {
    populateVehicleSelects();
    document.getElementById('srv-vin-select').value = vin;
    onVehicleSelectForService();
    switchTab('service-entry-view');
}

function onVehicleSelectForService() {
    const vin = document.getElementById('srv-vin-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    if (veh) {
        document.getElementById('srv-odo').value = veh.odometer;
        recalcNextDue();
        updateInvoicePreview();
    }
}

function addPartRow(name = '', type = 'Part', qty = 1, price = 0) {
    const container = document.getElementById('parts-container');
    const div = document.createElement('div');
    div.className = 'part-row';
    div.innerHTML = `
        <input type="text" placeholder="Part description / Labor charge" class="p-name" value="${name}" oninput="updateInvoicePreview()" required>
        <select class="p-type" onchange="updateInvoicePreview()">
            <option value="Part" ${type==='Part'?'selected':''}>Part</option>
            <option value="Labor" ${type==='Labor'?'selected':''}>Labor</option>
            <option value="Consumable" ${type==='Consumable'?'selected':''}>Consumable</option>
        </select>
        <input type="hidden" class="p-qty" value="1">
        <input type="number" placeholder="Price (₹)" class="p-price" value="${price}" min="0" oninput="updateInvoicePreview()" required>
        <button type="button" class="btn btn-secondary btn-sm text-danger" onclick="this.parentElement.remove(); updateInvoicePreview();"><i class="fa-solid fa-trash"></i></button>
    `;
    container.appendChild(div);
    updateInvoicePreview();
}

async function extractServiceItemsFromPaper(event) {
    const file = event.target.files[0];
    const status = document.getElementById('paper-upload-status');
    if (!file) return;
    if (!window.Tesseract) {
        status.innerText = 'OCR library is unavailable. Check your internet connection and refresh.';
        status.style.color = '#f87171';
        return;
    }

    status.innerText = 'Reading the uploaded paper...';
    status.style.color = 'var(--primary)';
    try {
        const result = await Tesseract.recognize(file, 'eng', {
            logger: message => {
                if (message.status === 'recognizing text') {
                    status.innerText = `Reading paper... ${Math.round((message.progress || 0) * 100)}%`;
                }
            }
        });
        const items = parseServicePaperText(result.data.text);
        if (!items.length) throw new Error('No part names and prices were detected');

        document.getElementById('parts-container').innerHTML = '';
        items.forEach(item => addPartRow(item.name, item.type, 1, item.price));
        status.innerText = `${items.length} item(s) extracted. Review the rows before saving.`;
        status.style.color = 'var(--success)';
    } catch (error) {
        console.error('Paper OCR error:', error);
        status.innerText = 'Could not read the paper. Use a brighter, clearer photo or enter the rows manually.';
        status.style.color = '#f87171';
    }
}

function parseServicePaperText(text) {
    const lines = text.split(/\r?\n/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const items = [];
    let pendingName = '';

    lines.forEach(line => {
        const priceMatch = line.match(/(?:₹|rs\.?|inr\s*)?\s*([\d][\d,\s]*(?:\.\d{1,2})?)\s*(?:rs\.?|inr)?\s*$/i);
        const numberIsAttachedToWord = priceMatch && /[A-Za-z]$/.test(line.slice(0, priceMatch.index));
        if (priceMatch && !numberIsAttachedToWord) {
            const price = Number(priceMatch[1].replace(/[\s,]/g, ''));
            const namePart = line.slice(0, priceMatch.index).replace(/[|:=-]+\s*$/, '').trim();
            const name = [pendingName, namePart].filter(Boolean).join(' ').trim();
            pendingName = '';
            if (name && Number.isFinite(price)) {
                const type = /\b(labou?r|workmanship|service charge)\b/i.test(name) ? 'Labor' : 'Part';
                items.push({ name, type, price });
            }
            return;
        }

        if (!/^\d+[\d,\s]*(?:\.\d{1,2})?$/.test(line)) {
            pendingName = [pendingName, line].filter(Boolean).join(' ').trim();
        }
    });

    return items;
}

function recalcNextDue() {
    const currOdo = parseInt(document.getElementById('srv-odo').value) || 0;
    const addKm = parseInt(document.getElementById('due-km-add').value) || 10000;
    const addMonths = parseInt(document.getElementById('due-months').value) || 6;

    const nextKm = currOdo + addKm;
    const nextDate = new Date();
    nextDate.setMonth(nextDate.getMonth() + addMonths);
    const dateStr = nextDate.toISOString().split('T')[0];

    document.getElementById('calculated-due-km').innerText = nextKm.toLocaleString();
    document.getElementById('calculated-due-date').innerText = dateStr;
}

function updateInvoicePreview() {
    const vin = document.getElementById('srv-vin-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    if (!veh) return;

    document.getElementById('inv-cust-name').innerText = veh.ownerName;
    document.getElementById('inv-cust-phone').innerText = veh.phone;
    document.getElementById('inv-veh-title').innerText = `${veh.make} ${veh.model} (${veh.year})`;
    document.getElementById('inv-veh-vin').innerText = veh.vin;
    document.getElementById('inv-veh-odo').innerText = `${(document.getElementById('srv-odo').value || veh.odometer).toLocaleString()} KM`;

    const rows = document.querySelectorAll('.part-row');
    let subtotal = 0;
    let itemsHTML = '';

    rows.forEach(r => {
        const name = r.querySelector('.p-name').value || 'Unspecified Item';
        const type = r.querySelector('.p-type').value;
        const qty = parseInt(r.querySelector('.p-qty').value) || 0;
        const price = parseFloat(r.querySelector('.p-price').value) || 0;
        const lineTotal = qty * price;
        subtotal += lineTotal;

        itemsHTML += `
            <tr>
                <td>${name}</td>
                <td><small class="inv-badge">${type}</small></td>
                <td class="text-right">₹${price.toLocaleString()}</td>
                <td class="text-right"><strong>₹${lineTotal.toLocaleString()}</strong></td>
            </tr>
        `;
    });

    const tax = 0;
    const total = subtotal;

    document.getElementById('inv-items-body').innerHTML = itemsHTML;
    document.getElementById('inv-subtotal').innerText = `₹${subtotal.toLocaleString(undefined, {minimumFractionDigits: 2})}`;
    document.getElementById('inv-total').innerText = `₹${total.toLocaleString(undefined, {minimumFractionDigits: 2})}`;
}

async function handleSaveService(e) {
    e.preventDefault();
    const vin = document.getElementById('srv-vin-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    if (!veh) {
        alert('Please select a valid vehicle before saving service.');
        return;
    }

    const odo = parseInt(document.getElementById('srv-odo').value);
    const date = document.getElementById('srv-date').value;
    const mechanic = document.getElementById('srv-mechanic').value;
    const repairs = document.getElementById('srv-repairs').value;
    const dueKm = parseInt(document.getElementById('calculated-due-km').innerText.replace(/,/g, ''));
    const dueDate = document.getElementById('calculated-due-date').innerText;

    const rows = document.querySelectorAll('.part-row');
    let items = [];
    let subtotal = 0;
    rows.forEach(r => {
        const name = r.querySelector('.p-name').value || 'Unspecified Item';
        const type = r.querySelector('.p-type').value;
        const qty = parseInt(r.querySelector('.p-qty').value) || 0;
        const price = parseFloat(r.querySelector('.p-price').value) || 0;
        subtotal += (qty * price);
        items.push({ name, type, qty, price });
    });

    const tax = 0;
    const total = subtotal;

    const result = await apiPost({
        action: 'save_service',
        vin,
        odometer: odo,
        service_date: date,
        mechanic_name: mechanic,
        repairs,
        next_due_date: dueDate,
        next_due_km: dueKm,
        subtotal,
        tax,
        total,
        items
    });

    if (result.status !== 'success') {
        alert(`Unable to save service record: ${result.message || 'Unknown error'}`);
        return;
    }

    veh.odometer = odo;
    db.passportCache[vin] = null;
    if (result.invoice_num) {
        document.getElementById('inv-num').innerText = result.invoice_num;
    }

    alert(result.message);
    populateVehicleSelects();
    setKpiMetrics();
    switchTab('passport-view');
}

function printInvoice() {
    window.print();
}

// --- STEP 4 & 5: DIGITAL VEHICLE PASSPORT & QR ---
async function renderVehiclePassport() {
    const select = document.getElementById('passport-veh-select');
    if (!select) return;
    const vin = select.value || db.vehicles[0]?.vin;
    const veh = db.vehicles.find(v => v.vin === vin);
    if (!veh) return;

    document.getElementById('pass-title').innerText = `${veh.make} ${veh.model} (${veh.year})`;
    document.getElementById('pass-vin').innerText = veh.vin;
    document.getElementById('pass-plate').innerText = veh.plate;
    document.getElementById('pass-odo').innerText = `${veh.odometer.toLocaleString()} KM`;
    document.getElementById('pass-fuel').innerText = veh.fuel;
    document.getElementById('pass-owner').innerText = veh.ownerName;

    const qrDiv = document.getElementById('qrcode-canvas');
    qrDiv.innerHTML = '';
    qrCodeInstance = new QRCode(qrDiv, {
        text: `https://garageone.app/passport?vin=${veh.vin}&token=${veh.qrToken}`,
        width: 120,
        height: 120,
        colorDark : "#0b0f19",
        colorLight : "#ffffff",
        correctLevel : QRCode.CorrectLevel.H
    });

    const passportData = await fetchPassport(vin);
    const records = passportData?.records || [];
    const timeline = document.getElementById('passport-timeline');
    if (records.length === 0) {
        timeline.innerHTML = `<p class="text-muted">No prior service logs registered for this vehicle.</p>`;
    } else {
        timeline.innerHTML = records.map(r => `
            <div class="timeline-item">
                <div class="timeline-dot"></div>
                <div class="timeline-content">
                    <span class="timeline-date"><i class="fa-solid fa-calendar-day"></i> ${r.service_date} | ${r.odometer_reading.toLocaleString()} KM</span>
                    <h4 style="margin: 4px 0; color:#fff;">Invoice ${r.invoice_num || ''} - ₹${parseFloat(r.total_amount || r.total || 0).toLocaleString()}</h4>
                    <p style="font-size:13px; color:var(--text-muted); mb-2;"><strong>Repairs:</strong> ${r.repairs_performed || r.repairs || ''}</p>
                    <p style="font-size:12px; color:var(--primary);"><strong>Assigned Mechanic:</strong> ${r.mechanic_name || r.mechanic || ''}</p>
                    <div style="margin-top:6px; font-size:11px; background:rgba(255,255,255,0.05); padding:6px; border-radius:4px;">
                        <i class="fa-solid fa-clock-rotate-left text-warning"></i> Next Due: <strong>${r.next_service_date || r.nextDueDate || ''}</strong> or <strong>${(r.next_service_odometer || r.nextDueKm || 0).toLocaleString()} KM</strong>
                    </div>
                </div>
            </div>
        `).join('');
    }
}

function downloadQR() {
    alert("Sticker QR Code generated! Saved high-resolution PNG ready for physical printing on vehicle windshield.");
}

function shareQRToCustomer() {
    const vin = document.getElementById('passport-veh-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    alert(`[WhatsApp API Action]\n\nUnique Digital Passport QR Code link shared with ${veh.ownerName} (${veh.phone})!\n\nLink: https://garageone.app/passport?vin=${veh.vin}`);
}

async function simulateQRScan() {
    const vin = document.getElementById('passport-veh-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    const passportData = await fetchPassport(vin);
    const records = passportData?.records || [];

    const modalContent = document.getElementById('scan-modal-content');
    modalContent.innerHTML = `
        <div style="background:rgba(255,255,255,0.05); padding:12px; border-radius:8px; margin-bottom:14px;">
            <h3 style="color:#fff;">${veh.make} ${veh.model} (${veh.year})</h3>
            <p style="font-size:12px; color:var(--text-muted);">VIN: ${veh.vin} | Plate: ${veh.plate}</p>
            <p style="font-size:12px; color:var(--success); margin-top:4px;"><i class="fa-solid fa-tachograph-digital"></i> Odometer: ${veh.odometer.toLocaleString()} KM</p>
        </div>
        <h4>Verified Service Logs (${records.length})</h4>
        ${records.map(r => `
            <div style="border-bottom:1px solid rgba(255,255,255,0.1); padding:8px 0;">
                <small style="color:var(--primary); font-weight:700;">${r.service_date || r.date} @ ${(r.odometer_reading || r.odometer).toLocaleString()} KM</small>
                <p style="font-size:13px; color:#fff;">${r.repairs_performed || r.repairs}</p>
                <small style="color:var(--text-muted);">Serviced by ${r.mechanic_name || r.mechanic} (${r.invoice_num || r.invoiceNum || ''})</small>
            </div>
        `).join('')}
    `;

    document.getElementById('scan-modal').classList.add('active');
}

function closeScanModal() {
    document.getElementById('scan-modal').classList.remove('active');
}

// --- STEP 6: SMART WHATSAPP REMINDER BOT ---
async function updateBotPreview() {
    const vin = document.getElementById('bot-veh-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    const passportData = await fetchPassport(vin);
    const records = passportData?.records || [];
    const lastRec = records[0] || { service_date: '2026-02-15', odometer_reading: 70000, next_service_date: '2026-08-15', next_service_odometer: 80000 };
    const lastServiceOdometer = Number(lastRec.odometer_reading ?? lastRec.odometer ?? 0);
    const nextServiceOdometer = Number(lastRec.next_service_odometer ?? lastRec.nextDueKm ?? 0);
    const nextServiceDate = lastRec.next_service_date || lastRec.nextDueDate || 'Not scheduled';

    document.getElementById('bot-last-service-date').innerText = `${lastRec.service_date || lastRec.date} (${lastServiceOdometer.toLocaleString()} KM)`;
    document.getElementById('bot-current-odo').innerText = `${Number(veh?.odometer || 0).toLocaleString()} KM`;
    document.getElementById('bot-threshold').innerText = `${nextServiceOdometer.toLocaleString()} KM or ${nextServiceDate}`;

    const kmDiff = nextServiceOdometer - Number(veh?.odometer || 0);
    const badge = document.getElementById('bot-due-badge');

    if (kmDiff <= 5000) {
        badge.className = "badge badge-warning";
        badge.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> DUE IN ${kmDiff.toLocaleString()} KM (RECOMMENDED NOW)`;
    } else {
        badge.className = "badge badge-success";
        badge.innerHTML = `<i class="fa-solid fa-check"></i> SERVICE UP TO DATE`;
    }

    renderWhatsAppMessage(veh, { ...lastRec, nextDueKm: nextServiceOdometer, nextDueDate: nextServiceDate });
}

function renderWhatsAppMessage(veh, lastRec) {
    const checkboxes = document.querySelectorAll('.checkbox-group input:checked');
    let serviceList = Array.from(checkboxes).map(c => `• ${c.value}`).join('\n');

    const currentOdometer = Number(veh?.odometer || 0);
    const nextDueKm = Number(lastRec.nextDueKm ?? lastRec.next_service_odometer ?? 0);
    const nextDueDate = lastRec.nextDueDate || lastRec.next_service_date || 'Not scheduled';
    const msg = `
Hi <strong>${veh.ownerName}</strong> 👋<br><br>
Your <strong>${veh.make} ${veh.model}</strong> (${veh.plate}) has completed <strong>${currentOdometer.toLocaleString()} km</strong> since its last service at GarageOne Workshop.<br><br>
<strong>Recommended Maintenance:</strong><br>
${serviceList.replace(/\n/g, '<br>')}<br><br>
<strong>Next Service Due:</strong><br>
${nextDueKm.toLocaleString()} km or ${nextDueDate}<br><br>
<a href="#" style="color:#34b7f1; text-decoration:none;" onclick="switchTab('customer-view'); return false;">👉 Click here to book your appointment online</a>
    `;

    document.getElementById('whatsapp-message-bubble').innerHTML = msg;
}

function dispatchWhatsAppNotification() {
    const vin = document.getElementById('bot-veh-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    alert(`[WhatsApp API Simulated]\n\nAutomated reminder message dispatched to ${veh.ownerName} (${veh.phone})!`);
}

// --- CUSTOMER PORTAL & APPOINTMENTS ---
async function handleBookAppointment(e) {
    e.preventDefault();
    const vin = document.getElementById('app-veh-select').value;
    const veh = db.vehicles.find(v => v.vin === vin);
    const date = document.getElementById('app-date').value;
    const time = document.getElementById('app-time').value;
    const notes = document.getElementById('app-notes').value;

    if (!vin || !date || !time) {
        alert('Please select a vehicle, date, and time for the appointment.');
        return;
    }

    const result = await apiPost({
        action: 'add_appointment',
        vin,
        preferred_date: date,
        preferred_time: time,
        service_notes: notes
    });

    if (result.status !== 'success') {
        alert(`Unable to create appointment: ${result.message || 'Unknown error'}`);
        return;
    }

    db.appointments.unshift({
        id: result.appointment_id,
        vin,
        customer: veh ? veh.ownerName : 'Customer',
        date,
        time,
        status: 'Requested'
    });
    renderAppointmentsTable();
    alert(result.message);
}

function renderAppointmentsTable() {
    const tbody = document.getElementById('appointments-table-body');
    if (!tbody) return;

    tbody.innerHTML = db.appointments.map(a => `
        <tr>
            <td><strong>${a.appointment_id || a.id}</strong></td>
            <td>${a.customer_name || a.customer || 'Unknown'} (${a.vin})</td>
            <td>${a.preferred_date || a.date} @ ${formatAppointmentTime(a.preferred_time || a.time)}</td>
            <td><span class="role-badge">${a.status}</span></td>
        </tr>
    `).join('');
}

function formatAppointmentTime(timeValue) {
    if (!timeValue) return '';
    const time = timeValue.trim();
    if (/^\d{2}:\d{2}:\d{2}$/.test(time)) {
        const [h, m] = time.split(':');
        const hour = parseInt(h, 10);
        const suffix = hour >= 12 ? 'PM' : 'AM';
        const displayHour = hour % 12 === 0 ? 12 : hour % 12;
        return `${displayHour}:${m} ${suffix}`;
    }
    return time;
}
