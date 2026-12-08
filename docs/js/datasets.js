import { toCSV } from './csv.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

// 365 synthetic days for one coffee shop. Three festival days are planted as outliers.
export function makeCoffee(seed = 11) {
  const r = rng(seed);
  const header = ['date', 'weekday', 'month', 'weather', 'tempF', 'customers', 'avgTicket', 'revenue', 'lattePct', 'promo', 'staff'];
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const mo = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const festivals = new Set([126, 203, 291]);
  const rows = [];
  const start = Date.UTC(2025, 0, 1);
  for (let d = 0; d < 365; d++) {
    const dt = new Date(start + d * 864e5);
    const day = dt.getUTCDay(), m = dt.getUTCMonth();
    const temp = 52 + 28 * -Math.cos(((d - 15) / 365) * 2 * Math.PI) + gauss(r) * 6;
    const wr = r();
    const weather = temp < 33 && wr < 0.4 ? 'Snow' : wr < 0.22 ? 'Rain' : wr < 0.5 ? 'Cloudy' : 'Sunny';
    const promo = r() < 0.18 ? 'Yes' : 'No';
    let cust = 150 + (day === 0 || day === 6 ? 40 : day === 5 ? 25 : 0) + (temp < 45 ? 22 : 0) - (weather === 'Rain' ? 18 : 0) + (promo === 'Yes' ? 38 : 0) + gauss(r) * 14;
    if (festivals.has(d)) cust *= 3.3;
    cust = Math.max(40, Math.round(cust));
    const ticket = +(Math.max(3.2, 6.1 + (temp > 75 ? 0.9 : 0) + (promo === 'Yes' ? -0.7 : 0) + gauss(r) * 0.45)).toFixed(2);
    const latte = Math.round(Math.min(70, Math.max(22, 41 + (temp < 45 ? 12 : temp > 78 ? -14 : 0) + gauss(r) * 4)));
    const staff = Math.max(2, Math.min(9, Math.round(cust / 38 + gauss(r) * 0.4)));
    rows.push([dt.toISOString().slice(0, 10), wd[day], mo[m], weather, temp.toFixed(1), cust, ticket, (cust * ticket).toFixed(2), latte, promo, staff]);
  }
  return { header, rows, csv: toCSV(header, rows) };
}

export const KY_COUNTIES = ('Adair Allen Anderson Ballard Barren Bath Bell Boone Bourbon Boyd Boyle Bracken Breathitt Breckinridge Bullitt Butler Caldwell Calloway Campbell Carlisle Carroll Carter Casey Christian Clark Clay Clinton Crittenden Cumberland Daviess Edmonson Elliott Estill Fayette Fleming Floyd Franklin Fulton Gallatin Garrard Grant Graves Grayson Green Greenup Hancock Hardin Harlan Harrison Hart Henderson Henry Hickman Hopkins Jackson Jefferson Jessamine Johnson Kenton Knott Knox Larue Laurel Lawrence Lee Leslie Letcher Lewis Lincoln Livingston Logan Lyon McCracken McCreary McLean Madison Magoffin Marion Marshall Martin Mason Meade Menifee Mercer Metcalfe Monroe Montgomery Morgan Muhlenberg Nelson Nicholas Ohio Oldham Owen Owsley Pendleton Perry Pike Powell Pulaski Robertson Rockcastle Rowan Russell Scott Shelby Simpson Spencer Taylor Todd Trigg Trimble Union Warren Washington Wayne Webster Whitley Wolfe Woodford').split(' ');

const REGIONS = {
  'Eastern Mountains': 'Bell Breathitt Carter Clay Elliott Estill Floyd Harlan Jackson Johnson Knott Knox Laurel Lawrence Lee Leslie Letcher Magoffin Martin Menifee Morgan Owsley Perry Pike Powell Rockcastle Rowan Whitley Wolfe McCreary Greenup Boyd Lewis',
  'Bluegrass': 'Anderson Bourbon Boyle Clark Fayette Franklin Garrard Harrison Jessamine Madison Mercer Montgomery Nicholas Scott Woodford Bath Fleming Mason Robertson Lincoln Washington',
  'Northern Kentucky': 'Boone Campbell Kenton Bracken Carroll Gallatin Grant Owen Pendleton Trimble',
  'Louisville Area': 'Jefferson Bullitt Oldham Shelby Spencer Henry Meade Hardin Nelson Larue',
  'Western Coalfield': 'Christian Caldwell Crittenden Hopkins Livingston Lyon Muhlenberg Todd Trigg Union Webster Hancock Daviess Henderson McLean Ohio Butler Breckinridge',
  'Purchase': 'Ballard Calloway Carlisle Fulton Graves Hickman Marshall McCracken',
};
export function regionOf(county) {
  for (const [k, v] of Object.entries(REGIONS)) if (v.split(' ').includes(county)) return k;
  return 'South Central';
}
const ANCHOR = { Jefferson: 782000, Fayette: 322000, Kenton: 169000, Boone: 135000, Warren: 135000, Hardin: 112000, Daviess: 103000, Campbell: 93000, Madison: 93000, Bullitt: 82000, Christian: 72000, Oldham: 68000, McCracken: 66000, Laurel: 62000, Scott: 58000, Pike: 56000, Jessamine: 54000, Boyd: 48000, Henderson: 45000 };

// SAMPLE DATA. Names are real counties; every number is invented with plausible shapes. Not official statistics.
export function makeKentucky(seed = 5) {
  const r = rng(seed);
  const header = ['county', 'region', 'population', 'medianIncome', 'unemploymentPct', 'medianAge', 'broadbandPct', 'areaSqMi', 'forestPct', 'povertyPct'];
  const rows = KY_COUNTIES.map(c => {
    const region = regionOf(c);
    const east = region === 'Eastern Mountains', urban = ['Louisville Area', 'Northern Kentucky'].includes(region) || c === 'Fayette';
    const pop = ANCHOR[c] ?? Math.round(Math.exp(Math.log(13000) + gauss(r) * 0.75) * (east ? 0.9 : 1));
    const income = Math.round(Math.max(26000, 49000 + (urban ? 16000 : 0) + (east ? -11000 : 0) + Math.log(pop / 13000) * 3800 + gauss(r) * 4500));
    const unemp = +Math.max(2.4, 4.4 + (east ? 2.2 : 0) - (urban ? 0.9 : 0) + gauss(r) * 0.8).toFixed(1);
    const age = +(Math.min(48, Math.max(31, 40.5 + (urban ? -2 : 0) + (east ? 0.8 : 0) + gauss(r) * 2.1))).toFixed(1);
    const bb = Math.round(Math.min(97, Math.max(48, 78 + (urban ? 11 : 0) + (east ? -12 : 0) + gauss(r) * 5)));
    const area = Math.round(Math.max(105, 330 + gauss(r) * 130 + (east ? 40 : 0)));
    const forest = Math.round(Math.min(92, Math.max(8, (east ? 78 : region === 'Purchase' ? 14 : 36) + gauss(r) * 11)));
    const pov = +Math.max(5, 15 + (east ? 9 : 0) - (urban ? 4 : 0) + gauss(r) * 2.8).toFixed(1);
    return [c, region, pop, income, unemp, age, bb, area, forest, pov];
  });
  return { header, rows, csv: toCSV(header, rows) };
}
