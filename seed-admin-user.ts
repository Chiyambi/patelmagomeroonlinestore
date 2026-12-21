import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

// Optional one-time setup helper. Supply credentials through environment variables.

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  console.error('Missing required environment variables:');
  console.error('- VITE_SUPABASE_URL');
  console.error('- SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

async function seedAdminUser() {
  const email = process.env.INITIAL_OWNER_EMAIL;
  const password = process.env.INITIAL_OWNER_PASSWORD;
  if (!email || !password) throw new Error('Set INITIAL_OWNER_EMAIL and INITIAL_OWNER_PASSWORD.');

  console.log(`Creating admin user: ${email}`);

  // Create user in Supabase Auth
  const { data: userData, error: userError } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { name: email, role: 'owner' },
  });

  if (userError) {
    console.error('Error creating user in Auth:', userError.message);
    process.exit(1);
  }

  if (!userData.user) {
    console.error('User creation returned no user data');
    process.exit(1);
  }

  console.log(`User created in Auth with ID: ${userData.user.id}`);

  // Add user to admin_users table
  const { error: adminError } = await supabase
    .from('admin_users')
    .insert({
      user_id: userData.user.id,
      email,
      name: email,
      role: 'owner',
    });

  if (adminError) {
    console.error('Error adding user to admin_users table:', adminError.message);
    // Clean up the auth user if we can't add to admin_users
    await supabase.auth.admin.deleteUser(userData.user.id);
    process.exit(1);
  }

  console.log('✅ Admin user seeded successfully!');
  console.log(`Email: ${email}`);
  console.log(`Password: ${password}`);
  console.log(`User ID: ${userData.user.id}`);
}

seedAdminUser().catch((error) => {
  console.error('Unexpected error:', error);
  process.exit(1);
});
