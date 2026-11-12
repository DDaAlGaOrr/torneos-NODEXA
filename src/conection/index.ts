import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

/** Zona horaria de la liga (Culiacán / Tucson: UTC-7 sin horario de verano) */
const DB_TIMEZONE = '-07:00';

const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    port: process.env.DB_PORT ? parseInt(process.env.DB_PORT) : 3306,
    waitForConnections: true,
    connectionLimit: process.env.DB_CONNECTION_LIMIT ? parseInt(process.env.DB_CONNECTION_LIMIT) : 10,
    queueLimit: 0,
    timezone: DB_TIMEZONE,

});

// La sesión de MySQL usa la misma zona que el pool: así NOW() y CURRENT_TIMESTAMP
// guardan la hora de la liga aunque el servidor de la base esté en UTC (p. ej. Railway).
pool.on('connection', (connection) => {
    connection.query(`SET time_zone = '${DB_TIMEZONE}'`);
});

export default pool;