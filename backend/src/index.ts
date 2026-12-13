import express from 'express';
import http from 'http';
import cors from 'cors';
import compression from 'compression';
import dotenv from 'dotenv';
import { initDatabase, pool } from './db';
import { attachRealtime } from './realtime';
import { authRouter } from './routes/auth';
import { brandRouter } from './routes/brand';
import { bookingsRouter } from './routes/bookings';
import { driverRouter } from './routes/driver';
import { adminRouter } from './routes/admin';
import { adminAuthRouter, requireAdmin } from './adminAuth';
import { uploadRouter } from './routes/upload';
import { filesRouter } from './routes/files';
import { mapsRouter } from './routes/maps';
import { notificationsRouter } from './routes/notifications';
import { paymentsRouter } from './routes/payments';

dotenv.config();

const app = express();
// Railway's proxy sets X-Forwarded-For; trust its one hop so req.ip is the
// caller's address, which the admin sign-in lockout counts failures by
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;

app.use(cors());
// JSON shrinks 5-10x, and egress is billed per GB
app.use(compression());
app.use(express.json({
  limit: '20mb',
  // Paystack signs the raw bytes of webhook calls
  verify: (req, _res, buf) => {
    (req as any).rawBody = buf;
  },
}));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Health Check
app.get('/health', async (_req, res) => {
  let dbStatus = 'disconnected';
  try {
    const dbRes = await pool.query('SELECT 1');
    if (dbRes.rows.length > 0) dbStatus = 'connected';
  } catch (err: any) {
    dbStatus = `error: ${err.message}`;
  }

  res.json({
    status: 'ok',
    service: 'Full Speed Logistics API',
    timestamp: new Date().toISOString(),
    database: dbStatus,
  });
});

// Mount API Routes
app.use('/api/auth', authRouter);
app.use('/api/brand', brandRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/driver', driverRouter);
// Sign-in stays open; every other admin route needs an admin's token
app.use('/api/admin/auth', adminAuthRouter);
app.use('/api/admin', requireAdmin, adminRouter);
app.use('/api/upload', uploadRouter);
app.use('/api/files', filesRouter);
app.use('/api/maps', mapsRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/payments', paymentsRouter);

async function startServer() {
  try {
    if (process.env.DATABASE_URL) {
      await initDatabase();
    } else {
      console.warn('⚠️ No DATABASE_URL set. Running in deferred DB mode.');
    }

    const server = http.createServer(app);
    attachRealtime(server);

    server.listen(PORT, () => {
      console.log(`🚀 Full Speed Logistics API server running on port ${PORT}`);
    });
  } catch (err) {
    console.error('❌ Failed to start server:', err);
    process.exit(1);
  }
}

startServer();
