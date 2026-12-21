// scripts/generate-seed.js
import { writeFileSync } from "node:fs";

// ---------- Seeded random number generator (mulberry32) ----------
// Black box: returns a function that gives numbers in [0, 1), like Math.random(),
// but always the same sequence for the same seed.
function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(42);

// ---------- Helpers (all use our seeded `random`, never Math.random) ----------
const randInt = (min, max) => Math.floor(random() * (max - min + 1)) + min;
const pick = (arr) => arr[Math.floor(random() * arr.length)];
function pickWeighted(options) {
  const total = options.reduce((s, o) => s + o.weight, 0);
  let r = random() * total;
  for (const o of options) { if ((r -= o.weight) < 0) return o.value; }
  return options[options.length - 1].value;
}
function randomDate(start, end) {
  const s = new Date(start).getTime(), e = new Date(end).getTime();
  return new Date(s + Math.floor(random() * (e - s + 1)));
}
const toISODate = (d) => d.toISOString().slice(0, 10);          // Date -> "2025-11-14"
const sqlString = (v) => `'${String(v).replace(/'/g, "''")}'`;  // D'Souza -> 'D''Souza'

// ---------- Static data ----------
const FIRST = ["Rahul","Priya","Amit","Sneha","Arjun","Ananya","Vikram","Neha","Rohan","Kavya","Aditya","Isha","Karan","Pooja","Siddharth","Meera","Nikhil","Riya","Varun","Tanvi","Harsh","Diya","Yash","Shreya","Manish","Aisha","Kunal","Nisha","Dev","Sara","Ravi","D'Souza"];
const LAST = ["Sharma","Patel","Iyer","Reddy","Singh","Gupta","Nair","Joshi","Mehta","Kulkarni","Desai","Rao","Verma","Chopra","Bose","Kapoor","Shirke","Pillai","D'Cruz","Malhotra"];
const CITIES = [
  { value: "Mumbai", weight: 20 }, { value: "Pune", weight: 15 }, { value: "Bengaluru", weight: 18 },
  { value: "Delhi", weight: 15 }, { value: "Hyderabad", weight: 10 }, { value: "Chennai", weight: 10 },
  { value: "Kolkata", weight: 7 }, { value: "Ahmedabad", weight: 5 },
];
const PRODUCTS = [
  ["Mechanical Keyboard","Electronics",2499],["Wireless Mouse","Electronics",799],["USB-C Hub","Electronics",1499],
  ["Noise Cancelling Headphones","Electronics",7999],["27-inch Monitor","Electronics",15999],["Webcam HD","Electronics",2199],
  ["Laptop Stand","Electronics",1299],["Portable SSD 1TB","Electronics",6499],["Smartwatch","Electronics",4999],["Bluetooth Speaker","Electronics",2999],
  ["Atomic Habits","Books",499],["Clean Code","Books",899],["The Pragmatic Programmer","Books",999],["Designing Data-Intensive Applications","Books",1899],
  ["Sapiens","Books",599],["Deep Work","Books",450],["System Design Interview","Books",1299],["Ikigai","Books",350],
  ["Cotton T-Shirt","Clothing",599],["Denim Jacket","Clothing",2499],["Running Shoes","Clothing",3499],["Hoodie","Clothing",1499],
  ["Formal Shirt","Clothing",1199],["Chinos","Clothing",1799],["Sports Socks (3 pack)","Clothing",299],
  ["Coffee Mug","Home",249],["Desk Lamp","Home",1199],["Bedsheet Set","Home",1599],["Non-stick Pan","Home",1399],
  ["Water Bottle","Home",499],["Wall Clock","Home",899],["Indoor Plant Pot","Home",399],
  ["Yoga Mat","Sports",999],["Dumbbell Set 10kg","Sports",2299],["Cricket Bat","Sports",3999],["Football","Sports",899],
  ["Badminton Racket","Sports",1599],["Skipping Rope","Sports",249],["Cycling Gloves","Sports",699],["Resistance Bands","Sports",799],
];
const STATUSES = [
  { value: "delivered", weight: 70 }, { value: "shipped", weight: 10 },
  { value: "pending", weight: 8 }, { value: "cancelled", weight: 12 },
];

// ---------- Generate customers ----------
const NUM_CUSTOMERS = 200;
const NUM_ORDERS = 1500;

const customers = [];
const usedEmails = new Set();
for (let i = 0; i < NUM_CUSTOMERS; i++) {
  const first = pick(FIRST), last = pick(LAST);
  const base = `${first}.${last}`.toLowerCase().replace(/[^a-z.]/g, "");
  let email = `${base}@example.com`, n = 2;
  while (usedEmails.has(email)) email = `${base}${n++}@example.com`;  // keep emails UNIQUE
  usedEmails.add(email);
  customers.push({
    id: i + 1,
    name: `${first} ${last}`,
    email,
    city: pickWeighted(CITIES),
    signupDate: randomDate("2023-06-01", "2025-10-31"),
  });
}

const products = PRODUCTS.map(([name, category, price], i) => ({ id: i + 1, name, category, price }));

// ---------- Generate orders + order items ----------
const orders = [];
const orderItems = [];
const START = new Date("2024-01-01");
const END = new Date("2025-12-31");

for (let i = 0; i < NUM_ORDERS; i++) {
  // 1. Random customer
  const customer = pick(customers);

  // 2. Order date: never before the customer signed up, never before START
  const from = customer.signupDate < START ? START : customer.signupDate;
  const orderDate = randomDate(from, END);

  // 3. The order (bill header)
  const order = {
    id: i + 1,
    customerId: customer.id,
    orderDate,
    status: pickWeighted(STATUSES),
  };
  orders.push(order);

  // 4. 1–4 line items, no duplicate product within the same order
  const numItems = randInt(1, 4);
  const chosen = new Set();
  for (let j = 0; j < numItems; j++) {
    const product = pick(products);
    if (chosen.has(product.id)) continue;
    chosen.add(product.id);

    // Price snapshot: everything was 10% cheaper in 2024
    const unitPrice = orderDate.getUTCFullYear() === 2024
      ? Math.round(product.price * 0.9)
      : product.price;

    orderItems.push({
      orderId: order.id,
      productId: product.id,
      quantity: randInt(1, 3),
      unitPrice,
    });
  }
}

// ---------- Write SQL ----------
const lines = [];
lines.push("BEGIN;");
lines.push("TRUNCATE order_items, orders, products, customers RESTART IDENTITY;");
lines.push("INSERT INTO customers (name, email, city, signup_date) VALUES");
lines.push(customers.map(c => `(${sqlString(c.name)}, ${sqlString(c.email)}, ${sqlString(c.city)}, ${sqlString(toISODate(c.signupDate))})`).join(",\n") + ";");
lines.push("INSERT INTO products (name, category, price) VALUES");
lines.push(products.map(p => `(${sqlString(p.name)}, ${sqlString(p.category)}, ${p.price.toFixed(2)})`).join(",\n") + ";");
lines.push("INSERT INTO orders (customer_id, order_date, status) VALUES");
lines.push(orders.map(o => `(${o.customerId}, ${sqlString(toISODate(o.orderDate))}, ${sqlString(o.status)})`).join(",\n") + ";");
lines.push("INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES");
lines.push(orderItems.map(it => `(${it.orderId}, ${it.productId}, ${it.quantity}, ${it.unitPrice.toFixed(2)})`).join(",\n") + ";");
lines.push("COMMIT;");

writeFileSync("db/seed.sql", lines.join("\n") + "\n");
console.log(`Wrote db/seed.sql: ${customers.length} customers, ${products.length} products, ${orders.length} orders, ${orderItems.length} order items`);