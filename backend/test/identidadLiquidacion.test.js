// En Río Negro puede haber dos liquidaciones distintas con la misma fecha: la
// identidad es (origen, fecha, meta.nroLiquidacion).

const test = require('node:test');
const assert = require('node:assert/strict');

const Liquidacion = require('../src/app/models/liquidacionModel');
const { guardarDesdePayload } = require('../src/app/controllers/liquidacionController');

// Reemplaza la base por un array en memoria
function baseEnMemoria(t, iniciales = []) {
    const base = iniciales.map(d => new Liquidacion(d));
    t.mock.method(Liquidacion, 'find', async ({ origen, fecha }) =>
        base.filter(l => l.origen === origen && l.fecha >= fecha.$gte && l.fecha < fecha.$lt));
    t.mock.method(Liquidacion.prototype, 'save', async function () {
        if (!base.includes(this)) base.push(this);
        return this;
    });
    t.mock.method(console, 'log', () => {});
    return base;
}

function payload(nroLiquidacion, monto, origen = 'Río Negro') {
    return {
        origen,
        fecha: '2026-12-23',
        meta: {
            nroLiquidacion,
            profesional: '549 - Anestesiólogos del Valle, S.A.',
            tipo: 'privada',
            totalACobrar: monto
        },
        ingresos: [{ tipo: 'empresa', monto }]
    };
}

async function importar(...payloads) {
    const escritas = new Set();
    const resumen = [];
    for (const p of payloads) resumen.push(await guardarDesdePayload(p, {}, null, [], escritas));
    return resumen;
}

const montos = base => base.map(l => [l.nroLiquidacion, l.ingresos[0].monto]);
const DOS_DEL_23 = [['84', 237117291.02], ['85', 98558534.71]];
const dosPayloads = () => DOS_DEL_23.map(([nro, monto]) => payload(nro, monto));

test('dos liquidaciones de RN del mismo día con distinto nro se persisten las dos', async t => {
    const base = baseEnMemoria(t);
    const resumen = await importar(...dosPayloads());

    assert.deepEqual(resumen.map(r => r.accion), ['creada', 'creada']);
    assert.deepEqual(montos(base), DOS_DEL_23);
});

test('reprocesarlas actualiza cada una sin duplicar', async t => {
    const base = baseEnMemoria(t);
    await importar(...dosPayloads());
    const resumen = await importar(...dosPayloads().reverse());

    assert.deepEqual(resumen.map(r => r.accion), ['actualizada', 'actualizada']);
    assert.deepEqual(montos(base), DOS_DEL_23);
});

test('la que estaba guardada sin número se reutiliza una sola vez y avisa', async t => {
    const base = baseEnMemoria(t, [{
        origen: 'Río Negro', fecha: '2026-12-23',
        ingresos: [{ tipo: 'empresa', monto: 98558534.71 }]
    }]);
    const [r84, r85] = await importar(...dosPayloads());

    assert.deepEqual([r84.accion, r85.accion], ['actualizada', 'creada']);
    assert.ok(r84.warnings.some(w => w.includes('sin número')));
    assert.deepEqual(montos(base), DOS_DEL_23);
});

test('RN sin nro: la segunda del mismo día no pisa a la primera y avisa', async t => {
    const base = baseEnMemoria(t);
    const [, segunda] = await importar(payload('', 100), payload('', 200));

    assert.equal(segunda.accion, 'omitida');
    assert.ok(segunda.warnings.some(w => w.includes('NO SE GUARDÓ')));
    assert.deepEqual(montos(base), [['', 100]]);
});

test('una con nro no pisa a la sin nro que llegó en el mismo job', async t => {
    const base = baseEnMemoria(t);
    await importar(payload('', 100), payload('84', 200));

    assert.deepEqual(montos(base), [['', 100], ['84', 200]]);
});

test('Neuquén sigue actualizando por fecha, sin avisos de número', async t => {
    const base = baseEnMemoria(t);
    await importar(payload('', 100, 'Neuquén'));
    const [r] = await importar(payload('', 200, 'Neuquén'));

    assert.equal(r.accion, 'actualizada');
    assert.ok(!r.warnings.some(w => w.includes('número')));
    assert.deepEqual(montos(base), [['', 200]]);
});
