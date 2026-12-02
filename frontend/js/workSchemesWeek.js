import { fetchUserPermissions, isAdmin } from './authUtils.js';

// URL de la API: cambiará según el entorno
const apiUrl = window.location.hostname === 'localhost' 
    ? 'http://localhost:3000' 
    : window.location.origin;

const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const dayLabels = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes'];
const schemeOptions = ['Mañana', 'Tarde', 'Mañana y Tarde', 'Variable', 'No trabaja'];
const schemeClassByValue = {
    'Mañana': 'option-morning',
    'Tarde': 'option-afternoon',
    'Mañana y Tarde': 'option-morning-afternoon',
    'Variable': 'option-long',
    'No trabaja': 'option-no-work'
};
const schemeClasses = Object.values(schemeClassByValue);
let users = [];
let savedSchedules = new Map();
let editing = false;
let saving = false;

function applySchemeColor(element, scheme) {
    element.classList.remove(...schemeClasses);
    const schemeClass = schemeClassByValue[scheme];
    if (schemeClass) element.classList.add(schemeClass);
}

function renderTables() {
    document.querySelector('#work-schedule-table tbody').replaceChildren();
    document.querySelector('#province-schedule-table tbody').replaceChildren();
    populateTable(users);
    populateProvinceTable(users);
}

function getChanges(user) {
    const saved = savedSchedules.get(user._id);
    return days.filter(day => user.workSchedule[day] !== saved[day]);
}

function renderEditor() {
    const tableBody = document.querySelector('#scheme-editor-table tbody');
    tableBody.replaceChildren();
    users.forEach(user => {
        const row = document.createElement('tr');
        const name = document.createElement('td');
        name.textContent = user.username;
        name.classList.add('work-site');
        row.appendChild(name);

        days.forEach((day, index) => {
            const cell = document.createElement('td');
            const select = document.createElement('select');
            select.setAttribute('aria-label', `${user.username}, ${dayLabels[index]}`);
            const current = user.workSchedule[day];
            if (!schemeOptions.includes(current)) {
                const option = document.createElement('option');
                option.value = current ?? '';
                option.textContent = current || 'Sin esquema';
                option.disabled = true;
                select.appendChild(option);
            }
            schemeOptions.forEach(scheme => {
                const option = document.createElement('option');
                option.value = scheme;
                option.textContent = scheme;
                applySchemeColor(option, scheme);
                select.appendChild(option);
            });
            select.value = current ?? '';
            applySchemeColor(select, select.value);
            select.addEventListener('change', () => {
                applySchemeColor(select, select.value);
                user.workSchedule[day] = select.value;
                renderTables();
                updateControls();
            });
            cell.appendChild(select);
            row.appendChild(cell);
        });
        tableBody.appendChild(row);
    });
}

function updateControls() {
    const changed = users.some(user => getChanges(user).length > 0);
    document.querySelector('#edit-schemes').hidden = editing;
    document.querySelector('#save-schemes').hidden = !editing;
    document.querySelector('#cancel-schemes').hidden = !editing;
    document.querySelector('#scheme-editor').hidden = !editing;
    document.querySelector('#save-schemes').disabled = saving || !changed;
    document.querySelector('#cancel-schemes').disabled = saving;
    document.querySelectorAll('#scheme-editor-table select').forEach(select => {
        select.disabled = saving;
    });
}

async function saveChanges() {
    saving = true;
    updateControls();
    const status = document.querySelector('#scheme-status');
    status.textContent = 'Guardando cambios...';
    const failures = [];

    for (const user of users) {
        const changedDays = getChanges(user);
        if (!changedDays.length) continue;

        const updates = {};
        changedDays.forEach(day => {
            updates[`workSchedule.${day}`] = user.workSchedule[day];
        });
        try {
            const response = await fetch(`${apiUrl}/auth/user/${encodeURIComponent(user._id)}`, {
                method: 'PUT',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': 'Bearer ' + (localStorage.getItem('token') || sessionStorage.getItem('token'))
                },
                body: JSON.stringify(updates)
            });
            if (!response.ok) {
                throw new Error(`Error del servidor (${response.status})`);
            }
            const saved = savedSchedules.get(user._id);
            changedDays.forEach(day => {
                saved[day] = user.workSchedule[day];
            });
        } catch (error) {
            failures.push(`${user.username}: ${error.message}`);
        }
    }

    saving = false;
    if (failures.length) {
        status.textContent = `No se pudieron guardar algunos usuarios. Los demás cambios ya se guardaron; podés reintentar los pendientes:\n${failures.join('\n')}`;
    } else {
        editing = false;
        status.textContent = 'Esquemas guardados correctamente.';
    }
    updateControls();
}

// Función para agrupar usuarios por esquema y días
function groupUsersByDay(users) {
    const schedules = {
        Mañana: { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [] },
        Tarde: { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [] },
        Variable: { monday: [], tuesday: [], wednesday: [], thursday: [], friday: [] },
    };

    // Filtrar al usuario montes_esposito
    const filteredUsers = users.filter(user => user.username !== 'montes_esposito');

    filteredUsers.forEach(user => {
        for (let day in user.workSchedule) {
            const schedule = user.workSchedule[day];
            
            // Si el usuario trabaja mañana y tarde, agregarlo a ambas categorías
            if (schedule === 'Mañana y Tarde') {
                schedules['Mañana'][day].push(user);
                schedules['Tarde'][day].push(user);
            } else if (schedules[schedule]) {
                schedules[schedule][day].push(user); // Guardar el usuario en la franja correspondiente
            }
        }
    });

    return schedules;
}

// Función para generar la primera tabla
function populateTable(users) {
    const tableBody = document.querySelector('#work-schedule-table tbody');
    const schedules = groupUsersByDay(users);

    // Inicializar totales por día
    const dailyTotals = { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 };

    for (let [schedule, days] of Object.entries(schedules)) {
        const maxRows = Math.max(...Object.values(days).map(users => users.length));

        for (let rowIndex = 0; rowIndex < maxRows; rowIndex++) {
            const row = document.createElement('tr');

            if (rowIndex === 0) {
                const scheduleCell = document.createElement('td');
                scheduleCell.textContent = schedule;
                scheduleCell.rowSpan = maxRows;
                scheduleCell.classList.add('work-site');
                row.appendChild(scheduleCell);
            }

            for (let day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) {
                const cell = document.createElement('td');
                const user = days[day][rowIndex];

                if (user) {
                    cell.textContent = user.username;
                    
                    // Aplicar la clase CSS según la categoría de la fila actual (schedule)
                    if (schedule === 'Mañana') {
                        cell.classList.add('option-morning');
                    } else if (schedule === 'Tarde') {
                        cell.classList.add('option-afternoon');
                    } else if (schedule === 'Variable') {
                        cell.classList.add('option-long');
                    }

                    // Incrementar el contador del día
                    dailyTotals[day]++;
                }

                row.appendChild(cell);
            }

            tableBody.appendChild(row);
        }
    }

    // Agregar fila de totales
    const totalRow = document.createElement('tr');
    const totalLabelCell = document.createElement('td');
    totalLabelCell.textContent = 'Totales';
    totalLabelCell.classList.add('work-site');
    totalRow.appendChild(totalLabelCell);

    for (let day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) {
        const totalCell = document.createElement('td');
        totalCell.textContent = dailyTotals[day];
        totalRow.appendChild(totalCell);
    }

    tableBody.appendChild(totalRow);
}

// Función para generar la segunda tabla
function populateProvinceTable(users) {
    const tableBody = document.querySelector('#province-schedule-table tbody');

    // Inicializar estructura para contar usuarios por provincia, esquema y día
    const provinceCounts = {
        'Rionegrinos Mañana': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Rionegrinos Tarde': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Rionegrinos Variable': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Neuquinos Mañana': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Neuquinos Tarde': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Neuquinos Variable': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Mixtos Mañana': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Mixtos Tarde': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 },
        'Mixtos Variable': { monday: 0, tuesday: 0, wednesday: 0, thursday: 0, friday: 0 }
    };

    // Clasificar usuarios y contarlos según su provincia, esquema y día
    users.forEach(user => {
        for (let day in user.workSchedule) {
            const schedule = user.workSchedule[day];

            if (schedule) {
                let category = '';

                if (user.worksInPrivateRioNegro && !user.worksInPrivateNeuquen) {
                    category = 'Rionegrinos';
                } else if (user.worksInPrivateNeuquen && !user.worksInPrivateRioNegro) {
                    category = 'Neuquinos';
                } else if (user.worksInPrivateRioNegro && user.worksInPrivateNeuquen) {
                    category = 'Mixtos';
                }

                if (category) {
                    // Si el usuario trabaja mañana y tarde, contarlo en ambas categorías
                    if (schedule === 'Mañana y Tarde') {
                        const morningKey = `${category} Mañana`;
                        const afternoonKey = `${category} Tarde`;
                        if (provinceCounts[morningKey]) {
                            provinceCounts[morningKey][day]++;
                        }
                        if (provinceCounts[afternoonKey]) {
                            provinceCounts[afternoonKey][day]++;
                        }
                    } else {
                        const key = `${category} ${schedule}`;
                        if (provinceCounts[key]) {
                            provinceCounts[key][day]++;
                        }
                    }
                }
            }
        }
    });

    // Generar las filas de la tabla
    for (let category in provinceCounts) {
        const row = document.createElement('tr');

        // Determinar la clase CSS a aplicar en función del esquema de trabajo
        let scheduleType = category.includes('Mañana') ? 'option-morning' :
                           category.includes('Tarde') ? 'option-afternoon' :
                           category.includes('Variable') ? 'option-long' : '';

        // Celda de la combinación Provincia + Esquema
        const categoryCell = document.createElement('td');
        categoryCell.textContent = category;
        categoryCell.classList.add('work-site');
        row.appendChild(categoryCell);

        // Celdas de conteo por día con la clase correspondiente
        for (let day of ['monday', 'tuesday', 'wednesday', 'thursday', 'friday']) {
            const cell = document.createElement('td');
            cell.textContent = provinceCounts[category][day];
            if (scheduleType) {
                cell.classList.add(scheduleType);
            }
            row.appendChild(cell);
        }

        tableBody.appendChild(row);
    }
}

window.addEventListener('DOMContentLoaded', async () => {
    const status = document.querySelector('#scheme-status');
    try {
        const [response, permissions] = await Promise.all([
            fetch(`${apiUrl}/auth/users`, {
                headers: {
                    'Authorization': 'Bearer ' + (localStorage.getItem('token') || sessionStorage.getItem('token'))
                }
            }),
            fetchUserPermissions()
        ]);
        if (!response.ok) throw new Error(`Error del servidor (${response.status})`);
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error('La respuesta de usuarios no es válida');
        users = data.map(user => ({ ...user, workSchedule: { ...user.workSchedule } }));
        savedSchedules = new Map(users.map(user => [user._id, { ...user.workSchedule }]));
        renderTables();

        if (!permissions) {
            status.textContent = 'No se pudieron cargar los permisos de edición.';
        } else if (isAdmin()) {
            document.querySelector('#edit-schemes').hidden = false;
        }
    } catch (error) {
        status.textContent = `No se pudieron cargar los esquemas: ${error.message}`;
        return;
    }

    document.querySelector('#edit-schemes').addEventListener('click', () => {
        editing = true;
        status.textContent = '';
        renderEditor();
        updateControls();
    });

    document.querySelector('#cancel-schemes').addEventListener('click', () => {
        users.forEach(user => {
            user.workSchedule = { ...savedSchedules.get(user._id) };
        });
        editing = false;
        status.textContent = 'Cambios pendientes descartados.';
        renderTables();
        updateControls();
    });

    document.querySelector('#save-schemes').addEventListener('click', saveChanges);
    window.addEventListener('beforeunload', event => {
        if (editing && users.some(user => getChanges(user).length > 0)) {
            event.preventDefault();
            event.returnValue = '';
        }
    });
});
