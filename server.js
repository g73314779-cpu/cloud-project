const express = require('express');
const { Pool } = require('pg');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Журналирование: время, метод и адрес каждого запроса
app.use((req, res, next) => {
  console.log(new Date().toISOString(), req.method, req.url);
  next();
});

// Строка подключения берётся только из переменной окружения
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// Проверка входных данных для POST и PUT: type и price обязательны
function validateRoom(body) {
  const { type, price, capacity } = body || {};
  if (!type || price === undefined || price === null || price === '') {
    return 'type и price обязательны';
  }
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    return 'price должен быть положительным числом';
  }
  if (capacity !== undefined && (!Number.isInteger(capacity) || capacity < 1)) {
    return 'capacity должен быть целым числом от 1';
  }
  return null;
}

const isId = (v) => /^\d+$/.test(v);

app.get('/', (req, res) => {
  res.send('Cloud project is running');
});

app.get('/info', (req, res) => {
  res.json({ status: 'ok', variant: process.env.STUDENT_VARIANT || 'not-set' });
});

// Health-check: сервис жив
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', time: new Date().toISOString() });
});

// Health-check БД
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
    if (!isId(req.params.id)) {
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

// POST /api/rooms — создать номер
app.post('/api/rooms', async (req, res) => {
  try {
    const problem = validateRoom(req.body);
    if (problem) {
      return res.status(400).json({ error: problem });
    }
    const { type, price, capacity = 1 } = req.body;
    const r = await pool.query(
      'INSERT INTO rooms(type, price, capacity) VALUES($1, $2, $3) RETURNING *',
      [type, price, capacity]
    );
    res.status(201).json(r.rows[0]);
  } catch (err) {
    console.error('DB error (POST /api/rooms):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PUT /api/rooms/:id — изменить номер
app.put('/api/rooms/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) {
      return res.status(400).json({ error: 'id должен быть числом' });
    }
    const problem = validateRoom(req.body);
    if (problem) {
      return res.status(400).json({ error: problem });
    }
    const { type, price, capacity = 1 } = req.body;
    const r = await pool.query(
      'UPDATE rooms SET type=$1, price=$2, capacity=$3 WHERE id=$4 RETURNING *',
      [type, price, capacity, req.params.id]
    );
    if (r.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json(r.rows[0]);
  } catch (err) {
    console.error('DB error (PUT /api/rooms/:id):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/rooms/:id — удалить номер
app.delete('/api/rooms/:id', async (req, res) => {
  try {
    if (!isId(req.params.id)) {
      return res.status(400).json({ error: 'id должен быть числом' });
    }
    const r = await pool.query('DELETE FROM rooms WHERE id=$1 RETURNING *', [req.params.id]);
    if (r.rows.length === 0) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.status(200).json({ deleted: r.rows[0] });
  } catch (err) {
    console.error('DB error (DELETE /api/rooms/:id):', err.message);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Неизвестный адрес — 404
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Общий обработчик ошибок: клиенту не отправляем stack trace
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err.message);
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Некорректный JSON' });
  }
  res.status(500).json({ error: 'Internal server error' });
});

app.listen(PORT, () => console.log(`Server started on ${PORT}`));
