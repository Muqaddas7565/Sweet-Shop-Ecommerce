
 // Import PostgreSQL package
const { Pool } = require("pg");

// Load environment variables
require("dotenv").config();

// Connect with PostgreSQL
const db = new Pool({
    user: process.env.DB_USER,       // Database username
    host: process.env.DB_HOST,       // Database host
    database: process.env.DB_NAME,   // Database name
    password: process.env.DB_PASSWORD, // Database password
    port: process.env.DB_PORT        // Database port
});

// Export database connection
module.exports = db;
