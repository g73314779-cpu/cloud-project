require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public'))); // веб-интерфейс

// Подключение к облачной БД Neon (строка в переменной DATABASE_URL)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Логирование запросов
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.url}`);
  next();
});

// Проверка данных комнаты. Возвращает текст ошибки или null
function validate(b) {
  if (!b.number || String(b.number).trim() === '') return 'number обязателен';
  if (!b.type || String(b.type).trim() === '') return 'type обязателен';
  if (!Number.isInteger(Number(b.price)) || Number(b.price) <= 0) return 'price должен быть целым числом > 0';
  if (!Number.isInteger(Number(b.capacity)) || Number(b.capacity) <= 0) return 'capacity должен быть целым числом > 0';
  return null;
}

// Создать таблицу и 5 записей при старте
async function initDb() {
  await pool.query(`CREATE TABLE IF NOT EXISTS rooms (
    id SERIAL PRIMARY KEY,
    number VARCHAR(10) NOT NULL UNIQUE,
    type VARCHAR(30) NOT NULL,
    price INTEGER NOT NULL CHECK (price > 0),
    capacity INTEGER NOT NULL CHECK (capacity > 0),
    is_booked BOOLEAN NOT NULL DEFAULT FALSE)`);
  await pool.query(`INSERT INTO rooms (number,type,price,capacity) VALUES
    ('101','Стандарт',15000,2),('102','Стандарт',15000,2),
    ('201','Комфорт',25000,3),('202','Люкс',40000,4),
    ('301','Президентский',90000,6) ON CONFLICT (number) DO NOTHING`);
}

// ---- Мониторинг ----
app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.get('/health/db', async (req, res) => {
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', db: 'connected' }); }
  catch (e) { res.status(503).json({ status: 'error', db: 'unavailable' }); }
});

// ---- CRUD /api/rooms ----
// READ: все
app.get('/api/rooms', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM rooms ORDER BY id');
    res.json(r.rows);
  } catch (e) { console.error(e.message); res.status(500).json({ error: 'Ошибка сервера' }); }
});

// READ: одна
app.get('/api/rooms/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id должен быть числом' });
  try {
    const r = await pool.query('SELECT * FROM rooms WHERE id=$1', [id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Комната не найдена' });
    res.json(r.rows[0]);
  } catch (e) { console.error(e.message); res.status(500).json({ error: 'Ошибка сервера' }); }
});

// CREATE
app.post('/api/rooms', async (req, res) => {
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  const { number, type, price, capacity } = req.body;
  try {
    const r = await pool.query(
      'INSERT INTO rooms (number,type,price,capacity) VALUES ($1,$2,$3,$4) RETURNING *',
      [String(number).trim(), String(type).trim(), Number(price), Number(capacity)]);
    res.status(201).json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Комната с таким номером уже есть' });
    console.error(e.message); res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// UPDATE
app.put('/api/rooms/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id должен быть числом' });
  const err = validate(req.body);
  if (err) return res.status(400).json({ error: err });
  const { number, type, price, capacity, is_booked } = req.body;
  try {
    const r = await pool.query(
      `UPDATE rooms SET number=$1,type=$2,price=$3,capacity=$4,is_booked=$5 WHERE id=$6 RETURNING *`,
      [String(number).trim(), String(type).trim(), Number(price), Number(capacity), !!is_booked, id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Комната не найдена' });
    res.json(r.rows[0]);
  } catch (e) {
    if (e.code === '23505') return res.status(400).json({ error: 'Комната с таким номером уже есть' });
    console.error(e.message); res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// DELETE
app.delete('/api/rooms/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'id должен быть числом' });
  try {
    const r = await pool.query('DELETE FROM rooms WHERE id=$1 RETURNING id', [id]);
    if (!r.rows.length) return res.status(404).json({ error: 'Комната не найдена' });
    res.json({ message: 'Удалено', id });
  } catch (e) { console.error(e.message); res.status(500).json({ error: 'Ошибка сервера' }); }
});

// Неизвестный маршрут API
app.use('/api', (req, res) => res.status(404).json({ error: 'Маршрут не найден' }));

const PORT = process.env.PORT || 3000;
initDb()
  .catch(e => console.error('Ошибка инициализации БД:', e.message))
  .finally(() => app.listen(PORT, () => console.log('Сервер запущен на порту ' + PORT)));
