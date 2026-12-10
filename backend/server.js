
// Import packages
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");

// Create server
const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Check login token
function verifyToken(req, res, next) {
    const token = req.headers.authorization;

    if (!token) {
        return res.status(401).send("Please Login!");
    }

    try {
        req.user = jwt.verify(
            token.replace("Bearer ", ""),
            process.env.JWT_SECRET
        );
        next();
    } catch {
        res.status(401).send("Invalid Token!");
    }
}

// Check admin role
function adminOnly(req, res, next) {
    if (req.user.role !== "admin") {
        return res.status(403).send("Admin Only!");
    }
    next();
}

// Home route
app.get("/", (req, res) => {
    res.send("Sweet Shop Server Running!");
});

// Test database
app.get("/test-db", async (req, res) => {
    try {
        await db.query("SELECT NOW()");
        res.send("Database Connected!");
    } catch {
        res.send("Database Failed!");
    }
});

// Customer Signup
// Customer Signup
app.post("/api/auth/signup", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        // Check if email already exists
        const checkUser = await db.query(
            "SELECT * FROM users WHERE email = $1",
            [email]
        );

        if (checkUser.rows.length > 0) {
            return res.status(400).json({
                message: "Email already registered! Please Login."
            });
        }

        // Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // Save new customer
        await db.query(
            `INSERT INTO users (name, email, password, role)
             VALUES ($1, $2, $3, 'customer')`,
            [name, email, hashedPassword]
        );

        res.json({ message: "Account Created!" });

    } catch (error) {
        console.log("Signup Error:", error);

        res.status(500).json({
            message: "Signup Failed!"
        });
    }
});
// User Login
app.post("/api/auth/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const result = await db.query(
            "SELECT * FROM users WHERE email = $1",
            [email]
        );

        if (result.rows.length === 0) {
            return res.status(401).send("User Not Found!");
        }

        const user = result.rows[0];

        const match = await bcrypt.compare(
            password, user.password
        );

        if (!match) {
            return res.status(401).send("Wrong Password!");
        }

        const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET
        );

        res.json({ token, user });
    } catch {
        res.status(500).send("Login Failed!");
    }
});

// Get Products
app.get("/api/products", async (req, res) => {
    const result = await db.query(
        "SELECT * FROM products WHERE is_active = TRUE"
    );
    res.json(result.rows);
});

// Add Product
app.post("/api/products", verifyToken, adminOnly,
async (req, res) => {
    const { name, description, price, stock } = req.body;

    await db.query(
        `INSERT INTO products
         (name, description, price, stock)
         VALUES ($1, $2, $3, $4)`,
        [name, description, price, stock]
    );

    res.send("Product Added!");
});

// Update Product
app.put("/api/products/:id", verifyToken, adminOnly,
async (req, res) => {
    const { name, description, price, stock } = req.body;

    await db.query(
        `UPDATE products
         SET name=$1, description=$2, price=$3, stock=$4
         WHERE id=$5`,
        [name, description, price, stock, req.params.id]
    );

    res.send("Product Updated!");
});

// Delete Product (Soft Delete)
app.delete("/api/products/:id", verifyToken, adminOnly,
async (req, res) => {
    await db.query(
        "UPDATE products SET is_active=FALSE WHERE id=$1",
        [req.params.id]
    );

    res.send("Product Deleted!");
});

// Create Admin
app.post("/api/create-admin", async (req, res) => {
    const { name, email, password } = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);

    await db.query(
        `INSERT INTO users (name, email, password, role)
         VALUES ($1, $2, $3, 'admin')`,
        [name, email, hashedPassword]
    );

    res.send("Admin Created!");
});

// Place Order
app.post("/api/orders", verifyToken, async (req, res) => {
    const { full_name, phone, address, city, cart } = req.body;
    const client = await db.connect();

    try {
        await client.query("BEGIN");

        let total = 0;

        for (const item of cart) {
            const product = await client.query(
                "SELECT price, stock FROM products WHERE id=$1 AND is_active=TRUE FOR UPDATE",
                [item.id]
            );

            if (product.rows.length === 0 ||
                product.rows[0].stock < item.quantity) {
                throw new Error("Product unavailable!");
            }

            total += Number(product.rows[0].price) *
                     Number(item.quantity);
        }

        const order = await client.query(
            `INSERT INTO orders
             (user_id, full_name, phone, address, city,
              total_price, payment_method, status)
             VALUES ($1,$2,$3,$4,$5,$6,'COD','Pending')
             RETURNING id`,
            [req.user.id, full_name, phone, address, city, total]
        );

        const orderId = order.rows[0].id;

        for (const item of cart) {
            const product = await client.query(
                "SELECT price FROM products WHERE id=$1",
                [item.id]
            );

            await client.query(
                `INSERT INTO order_items
                 (order_id, product_id, quantity, price)
                 VALUES ($1,$2,$3,$4)`,
                [orderId, item.id, item.quantity,
                 product.rows[0].price]
            );

            await client.query(
                "UPDATE products SET stock=stock-$1 WHERE id=$2",
                [item.quantity, item.id]
            );
        }

        await client.query("COMMIT");

        res.json({
            message: "Order Placed Successfully!",
            order_id: orderId
        });

    } catch (error) {
        await client.query("ROLLBACK");
        res.status(500).json({ message: error.message });
    } finally {
        client.release();
    }
});

// Admin View Orders

// Admin View Orders
app.get("/api/admin/orders", verifyToken, adminOnly,
async (req, res) => {
    try {
        const result = await db.query(`
            SELECT
                o.id AS order_id,
                u.name AS customer_name,
                o.full_name,
                o.phone,
                o.address,
                o.city,
                o.payment_method,
                o.status,
                o.total_price,
                o.created_at,

                COALESCE(
                    json_agg(
                        json_build_object(
                            'product_name', p.name,
                            'quantity', oi.quantity,
                            'price', oi.price
                        )
                    ) FILTER (WHERE oi.product_id IS NOT NULL),
                    '[]'
                ) AS items

            FROM orders o

            LEFT JOIN users u
                ON o.user_id = u.id

            LEFT JOIN order_items oi
                ON o.id = oi.order_id

            LEFT JOIN products p
                ON oi.product_id = p.id

            GROUP BY o.id, u.name

            ORDER BY o.id DESC
        `);

        res.json(result.rows);

    } catch (error) {
        console.log("Admin Orders Error:", error);
        res.status(500).json({
            message: "Error loading customer orders"
        });
    }
});


// Start Server
app.listen(5000, () => {
    console.log("Server running on port 5000");
});
