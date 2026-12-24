const mysql = require("mysql2/promise");
const fs = require("fs");

function createSslConfig() {
  if (process.env.DB_SSL_CA) {
    return {
      ca: fs.readFileSync(process.env.DB_SSL_CA),
      rejectUnauthorized: true,
      minVersion: "TLSv1.2",
    };
  }

  // Local MySQL installations commonly use a self-signed certificate.
  // TLS still encrypts the authentication exchange and public-key transfer.
  return {
    rejectUnauthorized: false,
    minVersion: "TLSv1.2",
  };
}

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl: createSslConfig(),
  waitForConnections: true,
  connectionLimit: 10,
  supportBigNumbers: true,
  bigNumberStrings: true,
  dateStrings: true,
});

module.exports = pool;
