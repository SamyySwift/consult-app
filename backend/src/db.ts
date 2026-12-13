import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const connectionString = process.env.DATABASE_URL;

export const pool = new Pool({
  connectionString: connectionString || 'postgresql://postgres:postgres@localhost:5432/consult',
  ssl: process.env.NODE_ENV === 'production' && !connectionString?.includes('localhost')
    ? { rejectUnauthorized: false }
    : undefined,
});

export async function initDatabase() {
  console.log('🔄 Initializing and migrating database schema...');
  const client = await pool.connect();
  try {
    await client.query(`
      -- Users / Profiles Table
      CREATE TABLE IF NOT EXISTS public.users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        first_name TEXT NOT NULL,
        last_name TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        phone TEXT DEFAULT '',
        avatar_url TEXT,
        role TEXT DEFAULT 'client',
        is_verified BOOLEAN DEFAULT FALSE,
        license_number TEXT,
        vehicle_type TEXT,
        vehicle_plate TEXT,
        is_online BOOLEAN DEFAULT FALSE,
        rating NUMERIC(3, 2) DEFAULT 5.0,
        total_trips INT DEFAULT 0,
        current_lat DOUBLE PRECISION,
        current_lng DOUBLE PRECISION,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Ensure driver columns exist on users
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS license_number TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS vehicle_type TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS vehicle_plate TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS rating NUMERIC(3, 2) DEFAULT 5.0;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS total_trips INT DEFAULT 0;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS current_lat DOUBLE PRECISION;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS current_lng DOUBLE PRECISION;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS is_profile_completed BOOLEAN DEFAULT FALSE;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS date_of_birth TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS residential_address TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS state_lga TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS emergency_contact_name TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS emergency_contact_phone TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS emergency_contact_relationship TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS nin_number TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS driver_license_image TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS apple_id TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS google_id TEXT;
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
      ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_apple_id ON public.users(apple_id) WHERE apple_id IS NOT NULL;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_id ON public.users(google_id) WHERE google_id IS NOT NULL;

      -- Email Verifications (OTP) Table
      CREATE TABLE IF NOT EXISTS public.email_verifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email TEXT NOT NULL,
        otp_code TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        verified BOOLEAN DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_email_verif_lookup 
      ON public.email_verifications(email, otp_code);

      -- Bookings Table
      CREATE TABLE IF NOT EXISTS public.bookings (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
        driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
        booking_reference TEXT UNIQUE NOT NULL,
        pickup_address TEXT NOT NULL,
        dropoff_address TEXT NOT NULL,
        pickup_lat DOUBLE PRECISION,
        pickup_lng DOUBLE PRECISION,
        dropoff_lat DOUBLE PRECISION,
        dropoff_lng DOUBLE PRECISION,
        driver_lat DOUBLE PRECISION,
        driver_lng DOUBLE PRECISION,
        service_type TEXT NOT NULL,
        transport_tier TEXT NOT NULL DEFAULT 'standard',
        transport_mode TEXT DEFAULT 'standard',
        total_amount NUMERIC(12, 2) NOT NULL,
        status TEXT DEFAULT 'pending',
        vehicle_details JSONB,
        document_paths JSONB DEFAULT '[]'::jsonb,
        has_insurance BOOLEAN DEFAULT FALSE,
        insurance_amount NUMERIC(12, 2) DEFAULT 0,
        pickup_datetime TIMESTAMPTZ,
        assigned_at TIMESTAMPTZ,
        confirmed_at TIMESTAMPTZ,
        picked_up_at TIMESTAMPTZ,
        completed_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Ensure all tracking & driver columns exist on bookings
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS transport_mode TEXT DEFAULT 'standard';
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS transport_tier TEXT;
      UPDATE public.bookings SET transport_tier = COALESCE(service_type, 'standard') WHERE transport_tier IS NULL;
      ALTER TABLE public.bookings ALTER COLUMN transport_tier SET DEFAULT 'standard';
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS driver_lat DOUBLE PRECISION;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS driver_lng DOUBLE PRECISION;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS driver_location_at TIMESTAMPTZ;
      -- Last status the client was emailed about, so repeated updates don't re-send
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS last_notified_status TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS document_paths JSONB DEFAULT '[]'::jsonb;
      -- Photos of the vehicle the client attaches when booking (up to 5)
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_photos JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS has_insurance BOOLEAN DEFAULT FALSE;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS base_price NUMERIC(12, 2) DEFAULT 0;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS insurance_fee NUMERIC(12, 2) DEFAULT 0;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_value NUMERIC(14, 2) DEFAULT 0;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_type TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_make TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_model TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_year TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_color TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_vin TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS pickup_datetime TIMESTAMPTZ;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS picked_up_at TIMESTAMPTZ;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS pickup_condition_desc TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS pickup_condition_images JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS pickup_condition_audio TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS client_signature_url TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS client_acknowledged_at TIMESTAMPTZ;

      -- Who to reach about a job the admin entered by hand. Bookings made in
      -- the client app join public.users for this; a walk-in has no account,
      -- so the dashboard records the contact on the booking itself.
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS contact_name TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS contact_phone TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS contact_email TEXT;
      -- Entered from the admin dashboard rather than booked in the client app
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS created_by_admin BOOLEAN DEFAULT FALSE;

      -- Paystack payment tracking: unpaid -> pending (checkout opened) -> paid
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_status TEXT DEFAULT 'unpaid';
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_reference TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS payment_channel TEXT;
      ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ;
      CREATE INDEX IF NOT EXISTS idx_bookings_payment_reference ON public.bookings(payment_reference);

      -- Pricing Configuration Table (Admin)
      CREATE TABLE IF NOT EXISTS public.pricing_config (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT DEFAULT '',
        base_price NUMERIC(12, 2) DEFAULT 0,
        enclosed_addon NUMERIC(12, 2) DEFAULT 0,
        insurance_rate NUMERIC(12, 2) DEFAULT 0,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Default Pricing Seeds if empty
      INSERT INTO public.pricing_config (name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'Sedan / Hatchback', 'Standard passenger vehicles', 75000, 25000, 5000
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE name = 'Sedan / Hatchback');

      INSERT INTO public.pricing_config (name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'SUV / Crossover', 'Mid to full-size sport utility vehicles', 95000, 30000, 7500
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE name = 'SUV / Crossover');

      INSERT INTO public.pricing_config (name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'Truck / Van', 'Pickup trucks, cargo vans, and commercial units', 120000, 40000, 10000
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE name = 'Truck / Van');

      -- Global App Settings (Admin)
      CREATE TABLE IF NOT EXISTS public.app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- Insurance fee = vehicle worth x this percentage
      INSERT INTO public.app_settings (key, value)
      VALUES ('insurance_percentage', '1.5')
      ON CONFLICT (key) DO NOTHING;

      -- Partner companies drivers can work for (managed by admins)
      CREATE TABLE IF NOT EXISTS public.partners (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        contact_name TEXT DEFAULT '',
        contact_phone TEXT DEFAULT '',
        contact_email TEXT DEFAULT '',
        address TEXT DEFAULT '',
        registration_number TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        is_active BOOLEAN DEFAULT TRUE,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      -- Company a driver drives for; kept when a partner is deactivated
      ALTER TABLE public.users ADD COLUMN IF NOT EXISTS partner_id UUID REFERENCES public.partners(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_users_partner_id ON public.users(partner_id);

      -- In-app notifications for the client app's bell, written by the booking
      -- status notifier alongside the status email
      CREATE TABLE IF NOT EXISTS public.notifications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        booking_id UUID REFERENCES public.bookings(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        body TEXT NOT NULL DEFAULT '',
        type TEXT NOT NULL DEFAULT 'transit_update',
        is_read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_notifications_user_id
        ON public.notifications(user_id, created_at DESC);

      -- Push tokens, so a notification reaches a phone whose app is closed.
      -- One row per device; a token may move between accounts on a shared
      -- phone, so the token is the key and user_id is overwritten.
      CREATE TABLE IF NOT EXISTS public.device_tokens (
        token TEXT PRIMARY KEY,
        user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        platform TEXT NOT NULL DEFAULT 'unknown',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_device_tokens_user_id
        ON public.device_tokens(user_id);

      -- Stable key the booking wizard looks a tier up by, so admins stay free to
      -- rename the tier without breaking the app
      ALTER TABLE public.pricing_config ADD COLUMN IF NOT EXISTS service_type TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_pricing_config_service_type
        ON public.pricing_config(service_type) WHERE service_type IS NOT NULL;

      -- The three tiers the booking wizard offers, seeded to the prices the app
      -- used to hardcode so no existing quote moves. Rows without a
      -- service_type are legacy and the app ignores them.
      INSERT INTO public.pricing_config (service_type, name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'standard', 'Standard', 'Reliable delivery at the best price', 75000, 30000, 0
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE service_type = 'standard');

      INSERT INTO public.pricing_config (service_type, name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'express', 'Express', 'Faster delivery with priority handling', 120000, 30000, 0
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE service_type = 'express');

      INSERT INTO public.pricing_config (service_type, name, description, base_price, enclosed_addon, insurance_rate)
      SELECT 'whiteGlove', 'White Glove', 'Premium door-to-door, full inspection', 200000, 30000, 0
      WHERE NOT EXISTS (SELECT 1 FROM public.pricing_config WHERE service_type = 'whiteGlove');

      -- One live emailed code per admin at a time, for sign-up and sign-in.
      -- Stored hashed, with a count of wrong guesses so it can't be brute-forced.
      CREATE TABLE IF NOT EXISTS public.admin_otps (
        user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL,
        code_hash TEXT NOT NULL,
        attempts INT NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      -- The company's own trucks and car carriers, so fuel and repairs can be
      -- put against the vehicle they were spent on. capacity is how many cars
      -- a carrier holds.
      CREATE TABLE IF NOT EXISTS public.fleet_vehicles (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        plate_number TEXT NOT NULL DEFAULT '',
        kind TEXT NOT NULL DEFAULT 'carrier',
        make_model TEXT NOT NULL DEFAULT '',
        capacity INT,
        driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
        status TEXT NOT NULL DEFAULT 'active',
        notes TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );

      -- What money is spent on. Admins add and rename these; applies_to says
      -- whether a category is offered for trip expenses, company expenses or both.
      CREATE TABLE IF NOT EXISTS public.expense_categories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        applies_to TEXT NOT NULL DEFAULT 'both',
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        sort_order INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_name
        ON public.expense_categories (LOWER(name));

      INSERT INTO public.expense_categories (name, applies_to, sort_order)
      SELECT v.name, v.applies_to, v.sort_order
      FROM (VALUES
        ('Feeding', 'trip', 10),
        ('Accommodation', 'trip', 20),
        ('Transport fare', 'trip', 30),
        ('Tolls & levies', 'both', 40),
        ('Fuel', 'both', 50),
        ('Repairs & maintenance', 'company', 60),
        ('Vehicle parts', 'company', 70),
        ('Salaries & wages', 'company', 80),
        ('Office & admin', 'company', 90),
        ('Other', 'both', 100)
      ) AS v(name, applies_to, sort_order)
      WHERE NOT EXISTS (SELECT 1 FROM public.expense_categories);

      -- Money paid out, recorded by an admin. A trip expense belongs to a job
      -- (and usually its driver); a company expense may still name the job,
      -- driver or fleet vehicle it was for. Deleting only sets deleted_at, so
      -- the books keep a trail.
      CREATE TABLE IF NOT EXISTS public.expenses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        kind TEXT NOT NULL,
        category_id UUID REFERENCES public.expense_categories(id) ON DELETE SET NULL,
        amount NUMERIC(14, 2) NOT NULL,
        spent_on DATE NOT NULL DEFAULT CURRENT_DATE,
        booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
        driver_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
        fleet_vehicle_id UUID REFERENCES public.fleet_vehicles(id) ON DELETE SET NULL,
        description TEXT NOT NULL DEFAULT '',
        paid_to TEXT NOT NULL DEFAULT '',
        payment_method TEXT NOT NULL DEFAULT 'cash',
        receipt_url TEXT,
        recorded_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        deleted_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS idx_expenses_spent_on ON public.expenses(spent_on DESC) WHERE deleted_at IS NULL;
      CREATE INDEX IF NOT EXISTS idx_expenses_booking_id ON public.expenses(booking_id);
      CREATE INDEX IF NOT EXISTS idx_expenses_driver_id ON public.expenses(driver_id);
      CREATE INDEX IF NOT EXISTS idx_expenses_fleet_vehicle_id ON public.expenses(fleet_vehicle_id);

      CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON public.bookings(user_id);
      CREATE INDEX IF NOT EXISTS idx_bookings_driver_id ON public.bookings(driver_id);
      CREATE INDEX IF NOT EXISTS idx_bookings_status ON public.bookings(status);
    `);
    console.log('✅ Database schema and migrations applied successfully');
  } catch (err) {
    console.error('❌ Error initializing database schema:', err);
    throw err;
  } finally {
    client.release();
  }
}
