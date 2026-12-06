-- Схема базы данных (Neon PostgreSQL)
CREATE TABLE IF NOT EXISTS rooms (
  id          SERIAL PRIMARY KEY,
  number      VARCHAR(10)  NOT NULL UNIQUE,   -- номер комнаты
  type        VARCHAR(30)  NOT NULL,          -- тип: Стандарт, Люкс...
  price       INTEGER      NOT NULL CHECK (price > 0), -- цена за ночь, тенге
  capacity    INTEGER      NOT NULL CHECK (capacity > 0), -- мест
  is_booked   BOOLEAN      NOT NULL DEFAULT FALSE      -- забронирован ли
);

INSERT INTO rooms (number, type, price, capacity) VALUES
 ('101','Стандарт',15000,2),
 ('102','Стандарт',15000,2),
 ('201','Комфорт',25000,3),
 ('202','Люкс',40000,4),
 ('301','Президентский',90000,6)
ON CONFLICT (number) DO NOTHING;
