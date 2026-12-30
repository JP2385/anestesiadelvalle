const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const frontend = path.join(__dirname, '..', '..', 'frontend');
const html = fs.readFileSync(path.join(frontend, 'informe-ingresos-individual.html'), 'utf8');
const script = fs.readFileSync(path.join(frontend, 'js', 'informeIngresosIndividual.js'), 'utf8')
    .replace(/^import .*;\r?\n/gm, '');

async function renderDashboard(evolucionMensual) {
    const elements = Object.fromEntries(
        [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => [id, { innerHTML: '' }])
    );
    const charts = [];
    const errors = [];
    let onReady;
    const context = {
        window: { location: { hostname: 'localhost' } },
        localStorage: { getItem: () => 'token' },
        sessionStorage: { getItem: () => null },
        document: {
            addEventListener: (event, callback) => { if (event === 'DOMContentLoaded') onReady = callback; },
            getElementById: id => elements[id]
        },
        fetch: async () => ({
            json: async () => ({
                success: true, saldoTotalHistorico: 0, deudaActual: 0,
                proximoPago: null, evolucionMensual, historialPagos: []
            })
        }),
        renderLineChart: (element, labels, series) => { charts.push({ element, labels, series }); },
        toast: { error: message => errors.push(message) }
    };
    vm.runInNewContext(script, context);
    onReady();
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(errors, []);
    return { elements, chart: charts[0] };
}

test('la tabla individual muestra los mismos meses y valores que el gráfico', async () => {
    const meses = [
        { periodo: '2026-05', neuquen: 1234.56, rioNegro: 2000, total: 3234.56 },
        { periodo: '2026-06', neuquen: -25.5, rioNegro: 0, total: -25.5 }
    ];
    const { elements, chart } = await renderDashboard(meses);
    const rows = [...elements['evolucion-body'].innerHTML.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
        .map(([, row]) => [...row.matchAll(/<td>(.*?)<\/td>/g)].map(([, cell]) => cell));

    assert.deepEqual(Array.from(chart.labels), ['May 2026', 'Jun 2026']);
    assert.deepEqual(Array.from(chart.series, s => Array.from(s.values)), [
        [3234.56, -25.5], [1234.56, -25.5], [2000, 0]
    ]);
    assert.deepEqual(rows, [
        ['May 2026', '$1.234,56', '$2.000,00', '$3.234,56'],
        ['Jun 2026', '$-25,50', '$0,00', '$-25,50']
    ]);
});

test('la tabla individual informa cuando no hay datos', async () => {
    const { elements, chart } = await renderDashboard([]);
    assert.equal(chart.labels.length, 0);
    assert.match(elements['evolucion-body'].innerHTML, /colspan="4"[^>]*>No hay datos para mostrar/);
});
