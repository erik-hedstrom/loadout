// SAMPLE: existing database convention (one shared pg pool, parameterised SQL).
export async function createPool(options = {}) {
  // Imported lazily so the unit tests run without installing pg.
  const { default: pg } = await import('pg');
  return new pg.Pool({ connectionString: process.env.DATABASE_URL, ...options });
}
