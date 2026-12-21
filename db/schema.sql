-- db/schema.sql
-- Drop in reverse dependency order so this file can be re-run safely
DROP TABLE IF EXISTS order_items;
DROP TABLE IF EXISTS orders;
DROP TABLE IF EXISTS products;
DROP TABLE IF EXISTS customers;

-- People who buy
CREATE TABLE customers (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name         TEXT NOT NULL,
  email        TEXT NOT NULL UNIQUE,
  city         TEXT NOT NULL,
  signup_date  DATE NOT NULL
);

-- The "menu": current catalog price
CREATE TABLE products (
  id        INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name      TEXT NOT NULL,
  category  TEXT NOT NULL,
  price     NUMERIC(10,2) NOT NULL CHECK (price >= 0)
);

-- The bill header: who ordered, when, and its status
CREATE TABLE orders (
  id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id  INTEGER NOT NULL REFERENCES customers(id),
  order_date   DATE NOT NULL,
  status       TEXT NOT NULL
               CHECK (status IN ('pending', 'shipped', 'delivered', 'cancelled'))
);

-- The lines on the bill: which product, how many, at what price back then
CREATE TABLE order_items (
  id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id),
  product_id  INTEGER NOT NULL REFERENCES products(id),
  quantity    INTEGER NOT NULL CHECK (quantity >= 1),
  unit_price  NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0)  -- price snapshot at purchase time
);

-- Indexes on foreign key columns (Postgres does NOT create these automatically)
CREATE INDEX idx_orders_customer_id     ON orders(customer_id);
CREATE INDEX idx_orders_order_date      ON orders(order_date);
CREATE INDEX idx_order_items_order_id   ON order_items(order_id);
CREATE INDEX idx_order_items_product_id ON order_items(product_id);