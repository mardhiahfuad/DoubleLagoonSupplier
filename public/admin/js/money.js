// Pengiraan wang dan berat guna integer sahaja (tiada floating point).
// Wang = sen (RM x 100). Berat = gram.

/** "20.50" -> 2050 (scale 2). "95.5" -> 95500 (scale 3). Return null jika tidak sah. */
export function parseDecimal(input, scale) {
  const s = String(input ?? '').trim().replace(/,/g, '');
  const m = /^(\d+)(?:\.(\d+))?$/.exec(s);
  if (!m) return null;
  const frac = m[2] ?? '';
  if (frac.length > scale) return null;
  const padded = frac.padEnd(scale, '0');
  const n = Number(m[1] + padded);
  return Number.isSafeInteger(n) ? n : null;
}

export const parseRM = (s) => parseDecimal(s, 2); // -> sen
export const parseKg = (s) => parseDecimal(s, 3); // -> gram

export function formatRM(sen) {
  const neg = sen < 0;
  const abs = Math.abs(sen);
  const ringgit = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const cents = String(abs % 100).padStart(2, '0');
  return `${neg ? '-' : ''}RM${ringgit}.${cents}`;
}

export function formatKg(g) {
  const whole = Math.floor(g / 1000);
  const rest = String(g % 1000).padStart(3, '0').replace(/0+$/, '');
  return `${whole}${rest ? '.' + rest : ''} kg`;
}

/** gram x (sen/kg) -> sen, dibundarkan separuh ke atas, integer sahaja */
function amountSen(grams, priceSenPerKg) {
  return Math.floor((grams * priceSenPerKg + 500) / 1000);
}

/**
 * Formula bil (disahkan):
 *  berat boleh bil = berat muatan - berat ikan mati
 *  potongan        = berat ikan mati x harga/kg
 *  bil akhir       = berat boleh bil x harga/kg
 */
export function calcBilling({ loadingG, deadG, priceSenPerKg }) {
  if (![loadingG, deadG, priceSenPerKg].every(Number.isInteger)) {
    throw new Error('Nilai mesti nombor bulat (gram / sen).');
  }
  if (loadingG <= 0) throw new Error('Berat muatan mesti lebih daripada 0.');
  if (priceSenPerKg <= 0) throw new Error('Harga mesti lebih daripada 0.');
  if (deadG < 0) throw new Error('Berat ikan mati tidak boleh negatif.');
  if (deadG > loadingG) throw new Error('Berat ikan mati melebihi berat muatan.');

  const billableG = loadingG - deadG;
  return {
    loadingG,
    deadG,
    billableG,
    priceSenPerKg,
    grossSen: amountSen(loadingG, priceSenPerKg),
    deductionSen: amountSen(deadG, priceSenPerKg),
    finalSen: amountSen(billableG, priceSenPerKg),
  };
}

/** Baki = jumlah bil - jumlah bayaran; status bayaran */
export function paymentStatus(finalSen, paidSen) {
  if (paidSen <= 0) return 'UNPAID';
  if (paidSen >= finalSen) return 'PAID';
  return 'PARTIAL';
}
