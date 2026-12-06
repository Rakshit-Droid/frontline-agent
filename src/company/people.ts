// Made-up customers and orders, generated from a fixed seed so every run gives the same data.
// Names are common Indian first and last names combined at random; emails use example.com,
// a domain reserved for examples, so no message could ever reach a real person.
import { CATEGORIES, PAYMENTS, TIERS, TODAY, ZONES, COD_LIMIT, type Category, type Payment, type Tier, type Zone } from './facts.ts';

export interface Customer { id: number; name: string; email: string; phoneLast4: string; tier: Tier; zone: Zone; city: string }
export interface OrderItem { sku: string; name: string; category: Category; price: number; qty: number; finalSale: boolean }
export type OrderStatus = 'placed' | 'dispatched' | 'delivered' | 'cancelled' | 'returned';
export interface Order {
  id: string; customerId: number; placed: string; status: OrderStatus; delivered: string | null;
  promised: string; payment: Payment; items: OrderItem[]; total: number; refunded: number;
}

/** A small seeded random number generator (a linear congruential generator). */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

const FIRST = ['Aarav', 'Diya', 'Ishaan', 'Ananya', 'Kabir', 'Meera', 'Rohan', 'Saanvi', 'Vihaan', 'Aditi', 'Arjun', 'Kavya', 'Nikhil', 'Priya', 'Rahul', 'Sneha', 'Farhan', 'Zoya', 'Karan', 'Neha', 'Siddharth', 'Pooja', 'Imran', 'Tara', 'Dev', 'Lakshmi', 'Manish', 'Ritika', 'Arnav', 'Fatima'];
const LAST = ['Sharma', 'Iyer', 'Reddy', 'Khan', 'Patel', 'Das', 'Nair', 'Gupta', 'Singh', 'Mehta', 'Bose', 'Rao', 'Joshi', 'Kulkarni', 'Banerjee', 'Fernandes', 'Ahmed', 'Chatterjee', 'Menon', 'Verma'];
const CITIES: Record<Zone, string[]> = {
  metro: ['Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Kolkata', 'Hyderabad', 'Pune'],
  'rest of India': ['Jaipur', 'Lucknow', 'Indore', 'Kochi', 'Nagpur', 'Bhopal', 'Coimbatore', 'Vadodara'],
  remote: ['Guwahati', 'Shillong', 'Srinagar', 'Leh', 'Port Blair', 'Imphal'],
};
const PRODUCTS: Record<Category, [string, number][]> = {
  electronics: [['Smart table lamp', 2499], ['Electric kettle', 1799], ['Air purifier', 8999], ['Bluetooth speaker', 3499]],
  furniture: [['Sheesham coffee table', 12999], ['Bookshelf, 5 shelves', 7499], ['Cane armchair', 9999], ['Queen bed frame', 24999]],
  kitchen: [['Cast iron pan', 1899], ['Chef knife', 1299], ['Glass storage jars, set of 6', 899], ['Stoneware dinner set', 3999]],
  textiles: [['Cotton bedsheet set', 1599], ['Linen curtains, pair', 2299], ['Bath towel set', 1199], ['Wool rug, 5x8 ft', 6999]],
  decor: [['Brass vase', 1499], ['Framed print', 1999], ['Round wall mirror', 3299], ['Scented candle trio', 799]],
};

const pick = <T>(r: () => number, xs: readonly T[]) => xs[Math.floor(r() * xs.length)];
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function makeCustomers(count = 200, seed = 20261206): Customer[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const first = pick(r, FIRST), last = pick(r, LAST);
    const zone = r() < 0.55 ? 'metro' : r() < 0.8 ? 'rest of India' : 'remote';
    const t = r();
    return {
      id: i + 1, name: `${first} ${last}`, email: `${first}.${last}.${i + 1}@example.com`.toLowerCase(),
      phoneLast4: String(Math.floor(r() * 10000)).padStart(4, '0'), tier: (t < 0.7 ? 'standard' : t < 0.9 ? 'silver' : 'gold') as Tier,
      zone: zone as Zone, city: pick(r, CITIES[zone as Zone]),
    };
  });
}

export function makeOrders(customers: Customer[], count = 600, seed = 20261207): Order[] {
  const r = rng(seed);
  return Array.from({ length: count }, (_, i) => {
    const c = pick(r, customers);
    const items: OrderItem[] = Array.from({ length: 1 + Math.floor(r() * 3) }, () => {
      const category = pick(r, CATEGORIES);
      const [name, price] = pick(r, PRODUCTS[category]);
      return { sku: `${category.slice(0, 3).toUpperCase()}-${PRODUCTS[category].findIndex((p) => p[0] === name) + 1}`, name, category, price, qty: r() < 0.85 ? 1 : 2, finalSale: r() < 0.08 };
    });
    const total = items.reduce((n, it) => n + it.price * it.qty, 0);
    let payment = pick(r, PAYMENTS);
    if (payment === 'cash on delivery' && total > COD_LIMIT) payment = 'UPI';
    const placed = addDays(TODAY, -Math.floor(r() * 90));
    const promisedDays = c.zone === 'metro' ? 4 : c.zone === 'remote' ? 12 : 7;
    const promised = addDays(placed, promisedDays);
    const age = (Date.parse(TODAY) - Date.parse(placed)) / 86400000;
    const s = r();
    let status: OrderStatus = age < 2 ? 'placed' : age < promisedDays ? (s < 0.9 ? 'dispatched' : 'cancelled') : s < 0.82 ? 'delivered' : s < 0.9 ? 'returned' : s < 0.95 ? 'cancelled' : 'dispatched';
    // Some deliveries run late, so the goodwill rule has cases to apply to.
    const delivered = status === 'delivered' || status === 'returned' ? addDays(promised, r() < 0.15 ? 1 + Math.floor(r() * 6) : -Math.floor(r() * 2)) : null;
    if (delivered && delivered > TODAY) status = 'dispatched';
    return {
      id: `NH-${String(100001 + i)}`, customerId: c.id, placed, status, delivered: delivered && delivered <= TODAY ? delivered : null,
      promised, payment, items, total, refunded: status === 'returned' ? total : 0,
    };
  });
}
