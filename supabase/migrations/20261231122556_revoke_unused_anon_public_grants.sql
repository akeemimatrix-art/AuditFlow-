-- Reduce the public Data API surface: anonymous sessions do not use
-- application tables or sequences. Keep authenticated and service_role
-- privileges unchanged; existing RLS policies continue to govern users.
REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- New application tables/sequences created by postgres must be granted
-- explicitly before they are reachable through an anonymous Data API role.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL PRIVILEGES ON SEQUENCES FROM anon;
