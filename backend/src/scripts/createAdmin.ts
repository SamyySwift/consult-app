/**
 * Creates a dashboard admin, or resets the password of an existing one.
 *
 *   npm run create-admin -- <email> "<First Last>"
 *
 * The password is asked for at the prompt, so it never lands in shell history.
 * An existing account with that email (a client, say) is promoted to admin and
 * given the new password.
 */
import bcrypt from 'bcryptjs';
import readline from 'readline';
import { pool } from '../db';

function askHidden(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    // Echo nothing while the password is typed
    (rl as any)._writeToOutput = (s: string) => {
      if (s.startsWith(question)) process.stdout.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function main() {
  const [emailArg, nameArg] = process.argv.slice(2);
  if (!emailArg) {
    console.error('Usage: npm run create-admin -- <email> "<First Last>"');
    process.exit(1);
  }

  const email = emailArg.trim().toLowerCase();
  const [firstName = 'Admin', ...rest] = (nameArg || 'Admin').trim().split(/\s+/);
  const lastName = rest.join(' ');

  const password = await askHidden('Password (12+ characters): ');
  if (password.length < 12) {
    console.error('The password must be at least 12 characters.');
    process.exit(1);
  }
  if ((await askHidden('Repeat password: ')) !== password) {
    console.error('The passwords do not match.');
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, 12);
  const result = await pool.query(
    `INSERT INTO public.users (first_name, last_name, email, password_hash, role, is_verified)
     VALUES ($1, $2, $3, $4, 'admin', TRUE)
     ON CONFLICT (email) DO UPDATE
       SET role = 'admin', password_hash = EXCLUDED.password_hash, is_verified = TRUE,
           first_name = EXCLUDED.first_name, last_name = EXCLUDED.last_name, updated_at = NOW()
     RETURNING id, (xmax = 0) AS created`,
    [firstName, lastName, email, hash]
  );

  const { id, created } = result.rows[0];
  console.log(`${created ? 'Created' : 'Updated'} admin ${email} (${id}).`);
  await pool.end();
}

main().catch(async (err) => {
  console.error('Could not create the admin:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
