/**
 * Entorno de la suite. Se ejecuta antes de importar la aplicación, porque la
 * configuración se valida al construir el módulo raíz.
 */
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgres://finance_os:finance_os_dev@localhost:5432/finance_os_test';

// Los tests de comportamiento no deben chocar con el rate limiting; el test
// dedicado crea su propia app con límites bajos.
process.env.THROTTLE_GLOBAL_LIMIT ??= '1000';
process.env.THROTTLE_AUTH_LIMIT ??= '1000';
process.env.THROTTLE_REGISTER_LIMIT ??= '1000';
