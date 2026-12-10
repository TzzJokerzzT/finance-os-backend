/**
 * Entorno de la suite. Se ejecuta antes de importar la aplicación, porque la
 * configuración se valida al construir el módulo raíz.
 */
process.env.NODE_ENV = 'test';

if (!process.env.TEST_DATABASE_URL && !process.env.TEST_DIRECT_DATABASE_URL) {
  throw new Error(
    'Define TEST_DATABASE_URL (o TEST_DIRECT_DATABASE_URL) con la base de datos de desarrollo ' +
      'y test: una rama de Supabase o el PostgreSQL que levanta CI. La suite corre contra ' +
      'PostgreSQL real, nunca contra mocks.',
  );
}

// No se copia a DATABASE_URL: la aplicación resuelve la conexión por NODE_ENV y así la
// suite prueba la misma regla que producción, sin poder tocar la base de producción.

// Determinismo: la suite usa el contador en memoria, no la instancia de Upstash del
// desarrollador. Sin esto, un entorno con Upstash configurado cambiaría el resultado
// del test de límites según la red.
delete process.env.UPSTASH_REDIS_REST_URL;
delete process.env.UPSTASH_REDIS_REST_TOKEN;

// Los tests de comportamiento no deben chocar con el rate limiting; el test
// dedicado levanta su propia app con límites bajos. Sin UPSTASH_* configurado, el
// almacenamiento cae a memoria del proceso, que es justo lo que necesita la suite.
process.env.THROTTLE_GLOBAL_LIMIT ??= '1000';
process.env.THROTTLE_AUTH_LIMIT ??= '1000';
process.env.THROTTLE_REGISTER_LIMIT ??= '1000';
