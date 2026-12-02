import { formatShiftCountWithOffset } from './shiftCountTable.js';

document.addEventListener('DOMContentLoaded', async () => {
    const apiUrl = window.location.hostname === 'localhost'
        ? 'http://localhost:3000'
        : window.location.origin;

    const tableBody = document.getElementById('accumulated-shift-counts-body');

    try {
        const response = await fetch(`${apiUrl}/shift-schedule/accumulated-counts`, {
            method: 'GET',
            headers: {
                'Authorization': 'Bearer ' + (localStorage.getItem('token') || sessionStorage.getItem('token')),
                'Content-Type': 'application/json'
            }
        });

        if (!response.ok) {
            throw new Error('Error al obtener los datos acumulados');
        }

        const accumulatedData = await response.json();

        Object.entries(accumulatedData)
            .sort(([a], [b]) => a.localeCompare(b)) // Orden alfabético por username
            .forEach(([username, counts]) => {
                const row = document.createElement('tr');

                const userCell = document.createElement('td');
                userCell.textContent = username;
                row.appendChild(userCell);

                const weekCell = document.createElement('td');
                weekCell.textContent = formatShiftCountWithOffset(counts.week, username, 'week');
                row.appendChild(weekCell);

                const weekendCell = document.createElement('td');
                weekendCell.textContent = formatShiftCountWithOffset(counts.weekend, username, 'weekend');
                row.appendChild(weekendCell);

                const saturdayCell = document.createElement('td');
                saturdayCell.textContent = formatShiftCountWithOffset(counts.saturday, username, 'saturday');
                row.appendChild(saturdayCell);

                tableBody.appendChild(row);
            });
    } catch (error) {
        console.error('❌ Error al cargar los datos acumulados:', error);
    }
});
