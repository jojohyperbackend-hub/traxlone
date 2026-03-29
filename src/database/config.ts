import mysql from 'mysql2/promise'
import type { Pool } from 'mysql2/promise'

const pool: Pool = mysql.createPool({
  host:               process.env.DB_HOST     ?? '127.0.0.1',
  user:               process.env.DB_USER     ?? 'root',
  password:           process.env.DB_PASSWORD ?? '',
  database:           process.env.DB_NAME     ?? 'traxlone',
  port:               Number(process.env.DB_PORT ?? 3306),
  waitForConnections: true,
  connectionLimit:    10,
  queueLimit:         0,
  connectTimeout:     10000,
})

export default pool