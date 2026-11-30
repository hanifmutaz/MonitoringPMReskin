const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resolveAlasanTelat, resolveAlasanTelatOnEdit, validateAlasanTelatShape } = require('./alasanTelat');

describe('resolveAlasanTelat', () => {
  test('tepat waktu -> alasan diabaikan (null)', () => {
    assert.equal(resolveAlasanTelat(true, 'tidak dipakai'), null);
  });

  test('dikecualikan dari ketepatan (null) -> null', () => {
    assert.equal(resolveAlasanTelat(null, undefined), null);
  });

  test('telat tanpa alasan -> error validasi alasan_telat', () => {
    assert.throws(() => resolveAlasanTelat(false, undefined), (err) => {
      assert.ok(err.errors?.alasan_telat || err.details?.alasan_telat || /alasan/i.test(err.message + JSON.stringify(err)));
      return true;
    });
  });

  test('telat dengan alasan terlalu pendek -> error', () => {
    assert.throws(() => resolveAlasanTelat(false, ' ab '));
  });

  test('telat dengan alasan valid -> disimpan (trim)', () => {
    assert.equal(resolveAlasanTelat(false, '  Line running terus, tidak ada jeda  '), 'Line running terus, tidak ada jeda');
  });
});

describe('validateAlasanTelatShape', () => {
  test('kosong boleh', () => assert.equal(validateAlasanTelatShape(undefined), null));
  test('bukan string ditolak', () => assert.ok(validateAlasanTelatShape(123)));
  test('lebih dari 500 karakter ditolak', () => assert.ok(validateAlasanTelatShape('x'.repeat(501))));
});

describe('resolveAlasanTelatOnEdit', () => {
  test('baris tepat waktu / dikecualikan: alasan tersimpan tidak berubah', () => {
    assert.equal(resolveAlasanTelatOnEdit(true, null, 'diabaikan'), null);
    assert.equal(resolveAlasanTelatOnEdit(null, null, 'diabaikan'), null);
  });

  test('baris telat, alasan tidak dikirim: tetap alasan lama', () => {
    assert.equal(resolveAlasanTelatOnEdit(false, 'Mesin rusak', undefined), 'Mesin rusak');
  });

  test('baris telat, alasan baru valid: diganti (di-trim)', () => {
    assert.equal(resolveAlasanTelatOnEdit(false, 'Mesin rusak', '  Menunggu sparepart  '), 'Menunggu sparepart');
  });

  test('baris telat, alasan dikirim kosong/pendek: ditolak (tidak bisa dikosongkan)', () => {
    assert.throws(() => resolveAlasanTelatOnEdit(false, 'Mesin rusak', ''));
    assert.throws(() => resolveAlasanTelatOnEdit(false, 'Mesin rusak', 'abc'));
  });
});

const { resolveLateFields, resolveLateFieldsOnEdit, validateActionPencegahanShape } = require('./alasanTelat');

describe('resolveLateFields (alasan + action pencegahan)', () => {
  test('tepat waktu -> keduanya null', () => {
    assert.deepEqual(resolveLateFields(true, { alasan_telat: 'x'.repeat(10), action_pencegahan: 'y'.repeat(10) }), {
      alasan_telat: null,
      action_pencegahan: null,
    });
  });

  test('telat tanpa action -> error action_pencegahan', () => {
    assert.throws(
      () => resolveLateFields(false, { alasan_telat: 'Line running terus' }),
      (err) => {
        assert.ok(err.errors.action_pencegahan);
        assert.equal(err.errors.alasan_telat, undefined);
        return true;
      }
    );
  });

  test('telat tanpa keduanya -> dua error sekaligus', () => {
    assert.throws(
      () => resolveLateFields(false, {}),
      (err) => {
        assert.ok(err.errors.alasan_telat);
        assert.ok(err.errors.action_pencegahan);
        return true;
      }
    );
  });

  test('telat lengkap -> trim keduanya', () => {
    assert.deepEqual(resolveLateFields(false, { alasan_telat: ' Part telat datang ', action_pencegahan: ' Order 2 minggu lebih awal ' }), {
      alasan_telat: 'Part telat datang',
      action_pencegahan: 'Order 2 minggu lebih awal',
    });
  });
});

describe('resolveLateFieldsOnEdit', () => {
  test('tidak dikirim -> tetap (termasuk data lama tanpa action)', () => {
    assert.deepEqual(resolveLateFieldsOnEdit(false, { alasan_telat: 'lama sekali', action_pencegahan: null }, {}), {
      alasan_telat: 'lama sekali',
      action_pencegahan: null,
    });
  });

  test('action dikirim kosong pada baris telat -> error', () => {
    assert.throws(() => resolveLateFieldsOnEdit(false, { alasan_telat: 'lama sekali' }, { action_pencegahan: '  ' }));
  });

  test('baris tepat waktu -> kiriman diabaikan', () => {
    assert.deepEqual(resolveLateFieldsOnEdit(true, {}, { action_pencegahan: 'abaikan saja' }), {
      alasan_telat: null,
      action_pencegahan: null,
    });
  });
});

describe('validateActionPencegahanShape', () => {
  test('kosong boleh', () => assert.equal(validateActionPencegahanShape(''), null));
  test('lebih dari 500 karakter ditolak', () => assert.ok(validateActionPencegahanShape('x'.repeat(501))));
});
