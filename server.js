const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Журналирование: время, метод, адрес каждого запроса
app.use((req, res, next) => {
  console.log(new Date().toISOString(), req.method, req.url);
  next();
});

// Подключение к БД: строка берётся только из переменной окружения
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

app.get('/', (req, res) => {
  res.send('Cloud project is running');
});

app.get('/info', (req, res) => {
  res.json({ status: 'ok', variant: process.env.STUDENT_VARIANT || 'not-set' });
});

// Health-check: сервис жив (БД не проверяется)
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    time: new Date().toISOString()
  });
});

// Расширенный health-check: проверяет связь с БД
app.get('/health/db', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    res.status(200).json({ status: 'ok', database: 'connected' });
  } catch (err) {
    console.error('Health DB error:', err.message);
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

// GET /api/rooms — все номера
app.get('/api/rooms', async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM rooms ORDER BY id');
    res.status(200).json(r.rows);
  } catch (err) {
    console.error('DB error (GET /api/rooms):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/rooms/:id — один номер
app.get('/api/rooms/:id', async (req, res) => {
  try {
    if (!/^\d+$/.test(req.params.id)) {
      return res.status(400).json({ error: 'id должен быть числом' });
    }
    const r = await pool.query('SELECT * FROM rooms WHERE id=$1', [req.params.id]);
    if (r.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json(r.rows[0]);
  } catch (err) {
    console.error('DB error (GET /api/rooms/:id):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/rooms — новый номер, с проверкой двух обязательных полей
app.post('/api/rooms', async (req, res) => {
  try {
    const { type, price } = req.body || {};
    if (!type || price === undefined || price === null || price === '') {
      return res.status(400).json({ error: 'type и price обязательны' });
    }
    if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
      return res.status(400).json({ error: 'price должен быть положительным числом' });
    }
    const r = await pool.query(
      'INSERT INTO rooms(type, price) VALUES($1, $2) RETURNING *',
      [type, price]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    console.error('DB error (POST /api/rooms):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Неизвестный адрес — 404 в JSON
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

app.listen(PORT, () => console.log(`Server started on ${PORT}`));
