
// Import packages
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");

// Create Express app
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Home route
app.get("/", (req, res) => {
    res.send("E-Commerce Server is Running!");
});

// Test database connection
app.get("/test-db", async (req, res) => {
    try {
        await db.query("SELECT NOW()");
        res.send("Database Connected Successfully!");
    }
    catch (error) {
        console.log(error.message);
        res.status(500).send("Database Connection Failed!");
    }
});

// ===============================
// SIGNUP API
// ===============================

app.post("/api/auth/signup", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        // Check empty fields
        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Please fill all fields!"
            });
        }

        // Check password length
        if (password.length < 6) {
            return res.status(400).json({
                message: "Password must be at least 6 characters!"
            });
        }

        // Check if email already exists
        const existingUser = await db.query(
            "SELECT id FROM users WHERE email = $1",
            [email.trim().toLowerCase()]
        );

        if (existingUser.rows.length > 0) {
            return res.status(409).json({
                message: "Email already registered!"
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Save user in PostgreSQL
        const result = await db.query(
            `INSERT INTO users (name, email, password)
             VALUES ($1, $2, $3)
             RETURNING id, name, email, role`,
            [
                name.trim(),
                email.trim().toLowerCase(),
                hashedPassword
            ]
        );

        res.status(201).json({
            message: "Account created successfully!",
            user: result.rows[0]
        });

    }
    catch (error) {
        console.log(error.message);

        res.status(500).json({
            message: "Signup failed!"
        });
    }
});

// ===============================
// LOGIN API
// ===============================

app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        // Check empty fields
        if (!email || !password) {
            return res.status(400).json({
                message: "Please enter email and password!"
            });
        }

        // Find user in database
        const result = await db.query(
            "SELECT * FROM users WHERE email = $1",
            [email.trim().toLowerCase()]
        );

        if (result.rows.length === 0) {
            return res.status(401).json({
                message: "Invalid email or password!"
            });
        }

        const user = result.rows[0];

        // Compare entered password with hashed password
        const passwordMatch = await bcrypt.compare(
            password,
            user.password
        );

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Invalid email or password!"
            });
        }

        // Create JWT token
        const token = jwt.sign(
            {
                id: user.id,
                email: user.email,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: "1d"
            }
        );

        // Send successful login response
        res.json({
            message: "Login successful!",
            token: token,
            user: {
                id: user.id,
                name: user.name,
                email: user.email,
                role: user.role
            }
        });

    }
    catch (error) {
        console.log(error.message);

        res.status(500).json({
            message: "Login failed!"
        });
    }
});

// ===============================
// PRODUCTS APIs
// ===============================

// GET API - Show all products
app.get("/api/products", async (req, res) => {
    try {
        const result = await db.query(
            "SELECT * FROM products"
        );

        res.json(result.rows);
    }
    catch (error) {
        console.log(error.message);
        res.status(500).send("Error getting products");
    }
});

// POST API - Add new product
app.post("/api/products", async (req, res) => {
    try {
        const { name, description, price, stock } = req.body;

        await db.query(
            `INSERT INTO products
            (name, description, price, stock)
            VALUES ($1, $2, $3, $4)`,
            [name, description, price, stock]
        );

        res.send("Product Added Successfully!");
    }
    catch (error) {
        console.log(error.message);
        res.status(500).send("Error adding product");
    }
});

// PUT API - Update product
app.put("/api/products/:id", async (req, res) => {
    try {
        const id = req.params.id;

        const { name, description, price, stock } = req.body;

        const result = await db.query(
            `UPDATE products
            SET name = $1, description = $2,
            price = $3, stock = $4
            WHERE id = $5 RETURNING *`,
            [name, description, price, stock, id]
        );

        if (result.rows.length === 0) {
            return res.status(404).send("Product Not Found!");
        }

        res.send("Product Updated Successfully!");
    }
    catch (error) {
        console.log(error.message);
        res.status(500).send("Error updating product");
    }
});

// DELETE API - Delete product
app.delete("/api/products/:id", async (req, res) => {
    try {
        const id = req.params.id;

        await db.query(
            "DELETE FROM products WHERE id = $1",
            [id]
        );

        res.send("Product Deleted Successfully!");
    }
    catch (error) {
        console.log(error.message);
        res.status(500).send("Error deleting product");
    }
});

// Start server
app.listen(5000, () => {
    console.log("Server running on port 5000");
});
