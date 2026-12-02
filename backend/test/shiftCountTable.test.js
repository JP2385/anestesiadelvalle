const test = require('node:test');
const assert = require('node:assert/strict');

test('muestra la compensación de asignación junto al acumulado real', async () => {
    const { updateShiftCountsTableWithAccumulated } = await import('../../frontend/js/shiftCountTable.js');
    const originals = {
        window: global.window,
        document: global.document,
        fetch: global.fetch,
        localStorage: global.localStorage,
        sessionStorage: global.sessionStorage
    };

    const body = {
        rows: [],
        set innerHTML(value) { this.rows = []; },
        appendChild(row) { this.rows.push(row); }
    };
    const elements = {
        'year-select': { value: '2026' },
        'month-select': { value: '11' },
        'shift-counts-body': body
    };

    try {
        global.window = { location: { hostname: 'localhost' } };
        global.localStorage = { getItem: () => null };
        global.sessionStorage = { getItem: () => null };
        global.document = {
            getElementById: id => elements[id],
            createElement: () => ({
                textContent: '',
                children: [],
                appendChild(child) { this.children.push(child); }
            })
        };
        global.fetch = async () => ({
            ok: true,
            json: async () => [{
                month: '2026-11',
                shiftCounts: [
                    { username: 'jbo', weekdayShifts: 17, weekendShifts: 4, saturdayShifts: 2 },
                    { username: 'rriso', weekdayShifts: 10, weekendShifts: 7, saturdayShifts: 1 },
                    { username: 'lharriague', weekdayShifts: 5, weekendShifts: 3, saturdayShifts: 2 },
                    { username: 'otro', weekdayShifts: 5, weekendShifts: 2, saturdayShifts: 1 }
                ]
            }]
        });

        await updateShiftCountsTableWithAccumulated(
            { jbo: 3, rriso: 1.5, lharriague: 1, otro: 1 },
            { jbo: 2, rriso: 1, lharriague: 2, otro: 0 },
            { jbo: 1, rriso: 0, lharriague: 1, otro: 0 }
        );

        const rows = body.rows.map(row => row.children.map(cell => cell.textContent));
        assert.deepEqual(rows, [
            ['jbo', '3', '2', '1', '20 (+66)', '6 (+28)', '3 (+4)'],
            ['rriso', '1.5', '1', '0', '11.5 (+65)', '8 (+42)', '1 (+5)'],
            ['lharriague', '1', '2', '1', '6 (+13)', '5 (+10)', '3 (+2)'],
            ['otro', '1', '0', '0', '6', '2', '1']
        ]);
    } finally {
        Object.assign(global, originals);
    }
});

test('el informe de acumulados muestra las mismas compensaciones sin modificar los conteos', async () => {
    const originals = {
        window: global.window,
        document: global.document,
        fetch: global.fetch,
        localStorage: global.localStorage,
        sessionStorage: global.sessionStorage
    };
    const body = {
        rows: [],
        appendChild(row) { this.rows.push(row); }
    };
    let onReady;

    try {
        global.window = { location: { hostname: 'localhost' } };
        global.localStorage = { getItem: () => null };
        global.sessionStorage = { getItem: () => null };
        global.document = {
            addEventListener: (event, callback) => { if (event === 'DOMContentLoaded') onReady = callback; },
            getElementById: () => body,
            createElement: () => ({
                textContent: '',
                children: [],
                appendChild(child) { this.children.push(child); }
            })
        };
        const counts = {
            rriso: { week: 11.5, weekend: 8, saturday: 1 },
            lharriague: { week: 6, weekend: 5, saturday: 3 },
            otro: { week: 6, weekend: 2, saturday: 1 },
            jbo: { week: 20, weekend: 6, saturday: 3 }
        };
        global.fetch = async () => ({ ok: true, json: async () => counts });

        await import('../../frontend/js/totalShiftAccumulated.js');
        await onReady();

        const rows = body.rows.map(row => row.children.map(cell => cell.textContent));
        assert.deepEqual(rows, [
            ['jbo', '20 (+66)', '6 (+28)', '3 (+4)'],
            ['lharriague', '6 (+13)', '5 (+10)', '3 (+2)'],
            ['otro', '6', '2', '1'],
            ['rriso', '11.5 (+65)', '8 (+42)', '1 (+5)']
        ]);
        assert.equal(counts.jbo.week, 20);
        assert.equal(counts.rriso.weekend, 8);
    } finally {
        Object.assign(global, originals);
    }
});
