// App settings.
//
// authEnabled: false (default) = no accounts. Everything (quote history, logo, prices, options) is
//   stored in the visitor's own browser; Supabase and Google sign-in are not loaded or called.
// authEnabled: true = Google sign-in with invitations and the Supabase database (needs the two values below
//   and supabase/schema.sql, see README).
//
// Supabase settings (Dashboard → Project Settings → API). The anon key is meant to be public: row level
// security in supabase/schema.sql keeps each painter's data private. Never put the service_role key here.
window.PAINTCALC_CONFIG = {
  authEnabled: false,
  supabaseUrl: '',
  supabaseAnonKey: ''
};
