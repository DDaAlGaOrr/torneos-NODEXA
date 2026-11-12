/**
 * Importa un respaldo .sql a una base remota (p. ej. MySQL de Railway).
 *
 * Uso (PowerShell):
 *   $env:DATABASE_URL = "<MYSQL_PUBLIC_URL de Railway>"
 *   node scripts/import-dump.cjs "C:\ruta\al\respaldo.sql"
 *
 * Borra y vuelve a crear las tablas que vengan en el respaldo.
 */
const fs = require('fs');
const mysql = require('mysql2/promise');

(async () => {
  const url = process.env.DATABASE_URL;
  const file = process.argv[2];
  if (!url || !file) {
    console.error('Falta DATABASE_URL o la ruta del archivo .sql');
    process.exit(1);
  }
  const sql = fs.readFileSync(file, 'utf8');
  const conn = await mysql.createConnection({ uri: url, multipleStatements: true });
  await conn.query(sql);
  const [tables] = await conn.query('SHOW TABLES');
  console.log(`Importación terminada: ${tables.length} tablas.`);
  await conn.end();
})().catch((e) => {
  console.error('No se pudo importar:', e.message);
  process.exit(1);
});
