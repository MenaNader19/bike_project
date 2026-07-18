import express from "express";
import path from "path";
import fs from "fs";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";

// Load environment variables
dotenv.config();

// Initialize Express
const app = express();
const PORT = 3000;

// Shared Gemini Client Utility on the Server
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || "",
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Custom simple cookie parser middleware
app.use(express.json());
app.use((req: any, res, next) => {
  const cookieHeader = req.headers.cookie || '';
  const cookies: Record<string, string> = {};
  cookieHeader.split(';').forEach((cookie: string) => {
    const parts = cookie.split('=');
    if (parts.length === 2) {
      cookies[parts[0].trim()] = decodeURIComponent(parts[1].trim());
    }
  });
  req.cookies = cookies;
  next();
});

// TYPES & INTERFACES FOR BUSINESS ENTITIES
interface Account {
  id: string;
  email: string;
  username: string;
  password?: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  is_confirmed: boolean;
  is_staff: boolean;
  account_type: string;
  role: string;
  picture: string;
  date_joined: string;
}

interface Category {
  id: string;
  name: string;
  slug: string;
  parent: string | null; // category id
  children: Category[];
  display_order: number;
}

interface Product {
  id: string;
  category: string | null; // category id
  name: string;
  brand: string;
  description: string;
  slug: string;
  attributes: Record<string, any>;
  created_at: string;
  updated_at: string;
  primary_image?: string | null;
  images?: string[];
}

interface SaleObject {
  id: string;
  product: Product;
  price: string;
  discount_price: string | null;
  stock_quantity: number;
  sku: string;
  status: "available" | "unavailable";
  warranty_months: number;
  created_at: string;
  updated_at: string;
}

interface RentalObject {
  id: string;
  product: Product;
  price_per_hour: string | null;
  price_per_day: string | null;
  price_per_week: string | null;
  price_per_month: string | null;
  deposit_amount: string;
  status: "available" | "unavailable";
  created_at: string;
  updated_at: string;
}

interface Order {
  id: string;
  user_id: string;
  user_email: string;
  type: "sale" | "rental";
  item_id: string; // sale or rental id
  product_name: string;
  price_details: string; // descriptive price string
  status: "pending" | "confirmed" | "cancelled";
  created_at: string;
}

interface Inventory {
  id: string;
  name: string;
  location: string;
  description: string;
  capacity: number;
  is_active: boolean;
  created_at: string;
}

interface BicyclesInventory {
  id: string;
  product_id: string;
  inventory_id: string;
  quantity: number;
  serial_numbers: string[];
}

interface DeliveryRequest {
  id: string;
  order_id: string;
  status: "pending" | "assigned" | "in_transit" | "delivered" | "cancelled";
  assigned_staff_id: string | null;
  delivery_address: string;
  delivery_notes: string;
  created_at: string;
  updated_at: string;
}

// IN-MEMORY DATA STORAGE
const db = {
  accounts: [] as Account[],
  categories: [] as Category[],
  products: [] as Product[],
  sales: [] as SaleObject[],
  rentals: [] as RentalObject[],
  orders: [] as Order[],
  inventories: [] as Inventory[],
  bicyclesInventory: [] as BicyclesInventory[],
  deliveries: [] as DeliveryRequest[],
  sessions: {} as Record<string, string>, // session_id -> email
  otps: {} as Record<string, string> // email -> otp
};

// HELPERS
const generateUUID = () => {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
};

const slugify = (text: string) => {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-") // Replace spaces with -
    .replace(/[^\w\-]+/g, "") // Remove all non-word chars
    .replace(/\-\-+/g, "-"); // Replace multiple - with single -
};

// SEED INITIAL DATA
const seedData = () => {
  // Accounts
  const clientAcct: Account = {
    id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da1",
    email: "client@bicycle.com",
    username: "alex_morgan",
    password: "password",
    first_name: "Alex",
    last_name: "Morgan",
    is_active: true,
    is_confirmed: true,
    is_staff: false,
    account_type: "customer",
    role: "user",
    picture: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150",
    date_joined: new Date().toISOString()
  };

  const staffAcct: Account = {
    id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da2",
    email: "staff@bicycle.com",
    username: "sarah_connor",
    password: "password",
    first_name: "Sarah",
    last_name: "Connor",
    is_active: true,
    is_confirmed: true,
    is_staff: true,
    account_type: "staff",
    role: "manager",
    picture: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150",
    date_joined: new Date().toISOString()
  };

  db.accounts.push(clientAcct, staffAcct);

  // Categories
  const catMountain: Category = {
    id: "aa74010a-2909-443f-b50b-c6de93b08d32",
    name: "Mountain Bikes",
    slug: "mountain-bikes",
    parent: null,
    children: [],
    display_order: 1
  };

  const catRoad: Category = {
    id: "29ab4b1e-f903-48ca-be76-2c5588c67ef6",
    name: "Road Bikes",
    slug: "road-bikes",
    parent: null,
    children: [
      {
        id: "ab789b99-afd2-4682-b0a1-f5ac767d78be",
        name: "Carbon Road",
        slug: "carbon-road",
        parent: "29ab4b1e-f903-48ca-be76-2c5588c67ef6",
        children: [],
        display_order: 1
      }
    ],
    display_order: 2
  };

  const catElectric: Category = {
    id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da3",
    name: "Electric Bikes",
    slug: "electric-bikes",
    parent: null,
    children: [],
    display_order: 3
  };

  const catAccessories: Category = {
    id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da4",
    name: "Accessories",
    slug: "accessories",
    parent: null,
    children: [],
    display_order: 4
  };

  db.categories.push(catMountain, catRoad, catElectric, catAccessories);

  // Products
  const prod1: Product = {
    id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631890",
    category: "aa74010a-2909-443f-b50b-c6de93b08d32",
    name: "Trail Blazer M3",
    brand: "Trek",
    description: "High-performance full suspension mountain bike built for rugged terrains.",
    slug: "trail-blazer-m3",
    attributes: { weight: 14, gears: 21, suspension: "full", wheel_size: '29"' },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    primary_image: "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=500"
  };

  const prod2: Product = {
    id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631891",
    category: "ab789b99-afd2-4682-b0a1-f5ac767d78be",
    name: "Carbon Swift X",
    brand: "Specialized",
    description: "Ultra-light carbon fiber racing bike designed for maximum velocity.",
    slug: "carbon-swift-x",
    attributes: { weight: 7.8, frame: "Carbon", size: "54cm", gears: 22 },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    primary_image: "https://images.unsplash.com/photo-1532298229144-0ec0c57515c7?w=500"
  };

  const prod3: Product = {
    id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631892",
    category: "3c1b2053-c28b-4bed-8715-15c3ce2b6da3",
    name: "VoltCommute E1",
    brand: "Giant",
    description: "Eco-friendly electric bike with pedal assist and long battery life.",
    slug: "voltcommute-e1",
    attributes: { battery: "500Wh", range: "80km", motor: "250W" },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    primary_image: "https://images.unsplash.com/photo-1571068316344-75bc76f77891?w=500"
  };

  const prod4: Product = {
    id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631893",
    category: "3c1b2053-c28b-4bed-8715-15c3ce2b6da4",
    name: "Pro Shield Helmet",
    brand: "Giro",
    description: "Aerodynamic safety helmet with advanced impact protection.",
    slug: "pro-shield-helmet",
    attributes: { size: "M", color: "Black", certification: "MIPS" },
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    primary_image: "https://images.unsplash.com/photo-1599819811279-d5ad9cccf838?w=500"
  };

  db.products.push(prod1, prod2, prod3, prod4);

  // Commerce Sales
  const sale1: SaleObject = {
    id: "620d695b-146c-4f4a-be76-e8b790c24680",
    product: prod2,
    price: "1200.00",
    discount_price: "1050.00",
    stock_quantity: 4,
    sku: "SW-X-CARB-54",
    status: "available",
    warranty_months: 24,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const sale2: SaleObject = {
    id: "620d695b-146c-4f4a-be76-e8b790c24681",
    product: prod4,
    price: "85.00",
    discount_price: null,
    stock_quantity: 12,
    sku: "GI-PRO-HELM-M",
    status: "available",
    warranty_months: 12,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.sales.push(sale1, sale2);

  // Commerce Rentals
  const rent1: RentalObject = {
    id: "a9d454cc-ecc0-4128-bfea-5e17d2603ce5",
    product: prod1,
    price_per_hour: "8.00",
    price_per_day: "35.00",
    price_per_week: "150.00",
    price_per_month: "450.00",
    deposit_amount: "100.00",
    status: "available",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const rent2: RentalObject = {
    id: "a9d454cc-ecc0-4128-bfea-5e17d2603ce6",
    product: prod3,
    price_per_hour: "12.00",
    price_per_day: "50.00",
    price_per_week: "200.00",
    price_per_month: "550.00",
    deposit_amount: "150.00",
    status: "available",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.rentals.push(rent1, rent2);

  // Inventories
  const inv1: Inventory = {
    id: "inv-01",
    name: "Central Warehouse",
    location: "456 Logistics Blvd, Sector 7",
    description: "Primary distribution center for bicycles and core parts",
    capacity: 250,
    is_active: true,
    created_at: new Date().toISOString()
  };

  const inv2: Inventory = {
    id: "inv-02",
    name: "Northside Hub",
    location: "789 Express Rd, Sector 2",
    description: "Rapid delivery storage for metropolitan rental fleet",
    capacity: 120,
    is_active: true,
    created_at: new Date().toISOString()
  };

  db.inventories.push(inv1, inv2);

  // Bicycles Inventory Assignments
  db.bicyclesInventory.push(
    {
      id: "bi-01",
      product_id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631890",
      inventory_id: "inv-01",
      quantity: 10,
      serial_numbers: ["TRK-10023", "TRK-10024", "TRK-10025"]
    },
    {
      id: "bi-02",
      product_id: "fbfd5d6d-e9f2-44ef-bb26-0dd6f8631891",
      inventory_id: "inv-01",
      quantity: 5,
      serial_numbers: ["SPZ-54011", "SPZ-54012"]
    }
  );

  // Orders
  const order1: Order = {
    id: "ord-1001",
    user_id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da1",
    user_email: "client@bicycle.com",
    type: "rental",
    item_id: "a9d454cc-ecc0-4128-bfea-5e17d2603ce5",
    product_name: "Trail Blazer M3",
    price_details: "$35.00 / day",
    status: "pending",
    created_at: new Date(Date.now() - 3600000).toISOString()
  };

  const order2: Order = {
    id: "ord-1002",
    user_id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da1",
    user_email: "client@bicycle.com",
    type: "sale",
    item_id: "620d695b-146c-4f4a-be76-e8b790c24680",
    product_name: "Carbon Swift X",
    price_details: "$1050.00 (Promo)",
    status: "confirmed",
    created_at: new Date(Date.now() - 7200000).toISOString()
  };

  db.orders.push(order1, order2);

  // Delivery Requests
  const deliv1: DeliveryRequest = {
    id: "del-5001",
    order_id: "ord-1002",
    status: "assigned",
    assigned_staff_id: "3c1b2053-c28b-4bed-8715-15c3ce2b6da2",
    delivery_address: "742 Evergreen Terrace, Springfield",
    delivery_notes: "Leave with front desk assistant. Handle carbon frame with extra care.",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.deliveries.push(deliv1);
};

// Execute Seeder
seedData();

// HELPER MIDDLEWARE FOR ROUTING AUTHENTICATION
const getLoggedInUser = (req: any): Account | null => {
  // Support both cookie session and manual headers
  const sessionId = req.cookies.session_id || req.headers.authorization;
  if (!sessionId) return null;
  const email = db.sessions[sessionId];
  if (!email) return null;
  return db.accounts.find(acc => acc.email === email) || null;
};

const requireAuth = (req: any, res: express.Response, next: express.NextFunction) => {
  const user = getLoggedInUser(req);
  if (!user) {
    return res.status(401).json({ detail: "Authentication credentials were not provided." });
  }
  req.user = user;
  next();
};

const requireStaff = (req: any, res: express.Response, next: express.NextFunction) => {
  const user = getLoggedInUser(req);
  if (!user) {
    return res.status(401).json({ detail: "Authentication credentials were not provided." });
  }
  if (!user.is_staff) {
    return res.status(403).json({ detail: "You do not have permission to perform this action." });
  }
  req.user = user;
  next();
};

// ==========================================
// 1. ACCOUNTS & AUTH ENDPOINTS
// ==========================================

// Register a new user
app.post(["/user/register/", "/api/user/register/"], (req, res) => {
  const { username, email, password, first_name, last_name, picture } = req.body;
  
  if (!username || !email || !password || !first_name || !last_name) {
    return res.status(400).json({ detail: "All required fields must be supplied." });
  }

  const existingEmail = db.accounts.some(acc => acc.email.toLowerCase() === email.toLowerCase());
  const existingUsername = db.accounts.some(acc => acc.username.toLowerCase() === username.toLowerCase());

  if (existingEmail) {
    return res.status(400).json({ email: ["A user with this email already exists."] });
  }
  if (existingUsername) {
    return res.status(400).json({ username: ["A user with this username already exists."] });
  }

  const newUser: Account = {
    id: generateUUID(),
    email: email.toLowerCase(),
    username: username.toLowerCase(),
    password,
    first_name,
    last_name,
    is_active: true,
    is_confirmed: false,
    is_staff: false,
    account_type: "customer",
    role: "user",
    picture: picture || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150",
    date_joined: new Date().toISOString()
  };

  db.accounts.push(newUser);
  
  // Auto-login upon registration
  const sessionId = generateUUID();
  db.sessions[sessionId] = newUser.email;
  res.cookie("session_id", sessionId, { httpOnly: true, secure: true, maxAge: 86400000 });
  
  const { password: _, ...cleanUser } = newUser;
  res.status(201).json({ user: cleanUser, token: sessionId });
});

// Check username availability
app.post(["/user/register/username/", "/api/user/register/username/"], (req, res) => {
  const { username } = req.body;
  if (!username) {
    return res.status(400).json({ detail: "Username is required." });
  }
  const exists = db.accounts.some(acc => acc.username.toLowerCase() === username.toLowerCase());
  res.json({ details: !exists }); // true if available, false if exists
});

// Login
app.post(["/login/", "/api/login/"], (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ detail: "Email and password are required." });
  }

  const user = db.accounts.find(
    acc => acc.email.toLowerCase() === email.toLowerCase() && acc.password === password
  );

  if (!user) {
    return res.status(401).json({ detail: "No active account found with the given credentials" });
  }

  const sessionId = generateUUID();
  db.sessions[sessionId] = user.email;
  res.cookie("session_id", sessionId, { httpOnly: true, secure: true, maxAge: 86400000 });

  const { password: _, ...cleanUser } = user;
  res.json({ user: cleanUser, token: sessionId });
});

// Google Login
app.post(["/auth/google/", "/api/auth/google/"], (req, res) => {
  const { credential } = req.body;
  if (!credential) {
    return res.status(400).json({ detail: "Credential token is required." });
  }

  // Simulate parsing the Google credential and logging/signing up the user
  const mockEmail = "google_user@gmail.com";
  let user = db.accounts.find(acc => acc.email === mockEmail);

  if (!user) {
    user = {
      id: generateUUID(),
      email: mockEmail,
      username: "google_cyclist",
      first_name: "Google",
      last_name: "Cyclist",
      is_active: true,
      is_confirmed: true,
      is_staff: false,
      account_type: "customer",
      role: "user",
      picture: "https://images.unsplash.com/photo-1570295999919-56ceb5ecca61?w=150",
      date_joined: new Date().toISOString()
    };
    db.accounts.push(user);
  }

  const sessionId = generateUUID();
  db.sessions[sessionId] = user.email;
  res.cookie("session_id", sessionId, { httpOnly: true, secure: true, maxAge: 86400000 });

  res.json({ user, token: sessionId });
});

// Logout
app.post(["/logout/", "/api/logout/"], (req: any, res) => {
  const sessionId = req.cookies.session_id || req.headers.authorization;
  if (sessionId) {
    delete db.sessions[sessionId];
  }
  res.clearCookie("session_id");
  res.json({ detail: "Successfully logged out." });
});

// Get profile info
app.get(["/user/info/", "/api/user/info/"], (req: any, res) => {
  const user = getLoggedInUser(req);
  if (!user) {
    return res.status(401).json({ detail: "Authentication credentials were not provided." });
  }
  const { password: _, ...cleanUser } = user;
  res.json(cleanUser);
});

// Refresh Token
app.get(["/token/refresh/", "/api/token/refresh/"], (req, res) => {
  res.json({ detail: "Token refreshed successfully." });
});

// Request Confirmation OTP
app.get(["/email/confirm/request/", "/api/email/confirm/request/"], (req: any, res) => {
  const user = getLoggedInUser(req);
  const email = user ? user.email : "guest@bicycle.com";
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  db.otps[email] = otp;
  res.json({ detail: `OTP generated. Use verification code: ${otp}`, otp });
});

// Verify Email OTP
app.post(["/email/confirm/verify/", "/api/email/confirm/verify/"], (req: any, res) => {
  const user = getLoggedInUser(req);
  const email = user ? user.email : "guest@bicycle.com";
  const { otp } = req.body;

  if (db.otps[email] && db.otps[email] === otp) {
    if (user) {
      user.is_confirmed = true;
    }
    delete db.otps[email];
    return res.json({ detail: "Email verified successfully." });
  }
  res.status(400).json({ detail: "Invalid OTP code." });
});

// Request Password Reset OTP
app.get(["/password/reset/request/", "/api/password/reset/request/"], (req: any, res) => {
  const email = req.query.email || "guest@bicycle.com";
  const otp = Math.floor(100000 + Math.random() * 900000).toString();
  db.otps[email] = otp;
  res.json({ detail: `Password reset OTP generated. Use code: ${otp}`, otp });
});

// Verify Password Reset OTP
app.post(["/password/reset/verify/", "/api/password/reset/verify/"], (req: any, res) => {
  const { email, otp } = req.body;
  if (!email || !otp) {
    return res.status(400).json({ detail: "Email and OTP are required." });
  }
  if (db.otps[email] && db.otps[email] === otp) {
    return res.json({ detail: "OTP verified. Proceed to update password." });
  }
  res.status(400).json({ detail: "Invalid OTP code." });
});

// Complete Password Reset
app.post(["/password/reset/updated/", "/api/password/reset/updated/"], (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ detail: "Email and password are required." });
  }
  const user = db.accounts.find(acc => acc.email === email);
  if (user) {
    user.password = password;
    delete db.otps[email];
    return res.json({ detail: "Password updated successfully." });
  }
  res.status(404).json({ detail: "User not found." });
});


// ==========================================
// 2. CATEGORIES ENDPOINTS
// ==========================================

// Get all categories nested
app.get(["/api/categories/", "/categories/"], (req, res) => {
  res.json(db.categories);
});

// Create category
app.post(["/api/categories/", "/categories/"], requireStaff, (req: any, res) => {
  const { name, parent, display_order } = req.body;
  if (!name) {
    return res.status(400).json({ detail: "Category name is required." });
  }

  const newCat: Category = {
    id: generateUUID(),
    name,
    slug: slugify(name),
    parent: parent || null,
    children: [],
    display_order: display_order || 0
  };

  if (parent) {
    const parentCat = db.categories.find(c => c.id === parent);
    if (parentCat) {
      parentCat.children.push(newCat);
    }
  } else {
    db.categories.push(newCat);
  }

  res.status(201).json(newCat);
});

// Get specific category
app.get(["/api/categories/:slug/", "/categories/:slug/"], (req, res) => {
  const { slug } = req.params;
  
  // Recursively search for slug
  const findCat = (cats: Category[]): Category | undefined => {
    for (const c of cats) {
      if (c.slug === slug) return c;
      if (c.children && c.children.length > 0) {
        const found = findCat(c.children);
        if (found) return found;
      }
    }
    return undefined;
  };

  const category = findCat(db.categories);
  if (!category) {
    return res.status(404).json({ detail: "Category not found." });
  }
  res.json(category);
});

// Update category
app.patch(["/api/categories/:slug/", "/categories/:slug/"], requireStaff, (req: any, res) => {
  const { slug } = req.params;
  const { name, parent, display_order } = req.body;

  let matched: Category | null = null;
  const findAndModify = (cats: Category[]): boolean => {
    for (const c of cats) {
      if (c.slug === slug) {
        matched = c;
        if (name) {
          c.name = name;
          c.slug = slugify(name);
        }
        if (display_order !== undefined) c.display_order = display_order;
        if (parent !== undefined) c.parent = parent;
        return true;
      }
      if (c.children && c.children.length > 0) {
        if (findAndModify(c.children)) return true;
      }
    }
    return false;
  };

  findAndModify(db.categories);
  if (!matched) {
    return res.status(404).json({ detail: "Category not found." });
  }
  res.json(matched);
});

// Delete category
app.delete(["/api/categories/:slug/", "/categories/:slug/"], requireStaff, (req: any, res) => {
  const { slug } = req.params;
  
  const removeCat = (cats: Category[]): boolean => {
    for (let i = 0; i < cats.length; i++) {
      if (cats[i].slug === slug) {
        cats.splice(i, 1);
        return true;
      }
      if (cats[i].children && cats[i].children.length > 0) {
        if (removeCat(cats[i].children)) return true;
      }
    }
    return false;
  };

  const deleted = removeCat(db.categories);
  if (!deleted) {
    return res.status(404).json({ detail: "Category not found." });
  }
  res.json({ detail: "Deleted this item successfully" });
});


// ==========================================
// 3. PRODUCTS ENDPOINTS
// ==========================================

// Get all products (with filters & search)
app.get(["/api/products/", "/products/"], (req, res) => {
  const { name, brand, description, category, search } = req.query;

  let results = [...db.products];

  if (name) {
    results = results.filter(p => p.name.toLowerCase().includes((name as string).toLowerCase()));
  }
  if (brand) {
    results = results.filter(p => p.brand.toLowerCase().includes((brand as string).toLowerCase()));
  }
  if (description) {
    results = results.filter(p => p.description.toLowerCase().includes((description as string).toLowerCase()));
  }
  if (category) {
    results = results.filter(p => p.category === category);
  }
  if (search) {
    const s = (search as string).toLowerCase();
    results = results.filter(
      p => p.name.toLowerCase().includes(s) ||
           p.brand.toLowerCase().includes(s) ||
           p.description.toLowerCase().includes(s)
    );
  }

  // Populate category info for each product
  const catsMap: Record<string, Category> = {};
  const cacheCats = (cats: Category[]) => {
    cats.forEach(c => {
      catsMap[c.id] = c;
      if (c.children) cacheCats(c.children);
    });
  };
  cacheCats(db.categories);

  const populatedResults = results.map(p => {
    const fullCat = p.category ? catsMap[p.category] : null;
    return {
      ...p,
      category: fullCat ? {
        id: fullCat.id,
        name: fullCat.name,
        slug: fullCat.slug,
        parent: fullCat.parent,
        children: [],
        display_order: fullCat.display_order
      } : null
    };
  });

  // Apply basic mock pagination
  const page = parseInt(req.query.page as string) || 1;
  const pageSize = parseInt(req.query.page_size as string) || 10;
  const totalItems = populatedResults.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  const startIndex = (page - 1) * pageSize;
  const paginatedResults = populatedResults.slice(startIndex, startIndex + pageSize);

  res.json({
    total_items: totalItems,
    total_pages: totalPages,
    current_page: page,
    next: page < totalPages ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: paginatedResults
  });
});

// Add new product
app.post(["/api/products/", "/products/"], requireStaff, (req: any, res) => {
  const { name, brand, description, category, attributes, primary_image, images } = req.body;
  if (!name || !brand || !description) {
    return res.status(400).json({ detail: "Name, brand, and description are required." });
  }

  const newProd: Product = {
    id: generateUUID(),
    name,
    brand,
    description,
    category: category || null,
    slug: slugify(name),
    attributes: attributes || {},
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    primary_image: primary_image || "https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=500",
    images: images || []
  };

  db.products.push(newProd);
  res.status(201).json(newProd);
});

// Get specific product
app.get(["/api/products/:slug/", "/products/:slug/"], (req, res) => {
  const { slug } = req.params;
  const product = db.products.find(p => p.slug === slug);
  if (!product) {
    return res.status(404).json({ detail: "Product not found." });
  }

  // Populate category
  const catsMap: Record<string, Category> = {};
  const cacheCats = (cats: Category[]) => {
    cats.forEach(c => {
      catsMap[c.id] = c;
      if (c.children) cacheCats(c.children);
    });
  };
  cacheCats(db.categories);
  const fullCat = product.category ? catsMap[product.category] : null;

  res.json({
    ...product,
    category: fullCat ? {
      id: fullCat.id,
      name: fullCat.name,
      slug: fullCat.slug,
      parent: fullCat.parent,
      children: [],
      display_order: fullCat.display_order
    } : null
  });
});

// Update product
app.patch(["/api/products/:slug/", "/products/:slug/"], requireStaff, (req: any, res) => {
  const { slug } = req.params;
  const product = db.products.find(p => p.slug === slug);
  if (!product) {
    return res.status(404).json({ detail: "Product not found." });
  }

  const { name, brand, description, category, attributes, primary_image, images } = req.body;
  
  if (name) {
    product.name = name;
    product.slug = slugify(name);
  }
  if (brand) product.brand = brand;
  if (description) product.description = description;
  if (category !== undefined) product.category = category;
  if (attributes) product.attributes = attributes;
  if (primary_image) product.primary_image = primary_image;
  if (images) product.images = images;
  
  product.updated_at = new Date().toISOString();

  res.json(product);
});

// Delete product
app.delete(["/api/products/:slug/", "/products/:slug/"], requireStaff, (req: any, res) => {
  const { slug } = req.params;
  const index = db.products.findIndex(p => p.slug === slug);
  if (index === -1) {
    return res.status(404).json({ detail: "Product not found." });
  }
  db.products.splice(index, 1);
  res.json({ detail: "this product deleted successfully" });
});


// ==========================================
// 4. COMMERCE (SALE) ENDPOINTS
// ==========================================

// Get all products in sale
app.get(["/api/commerce/sale/", "/commerce/sale/"], (req, res) => {
  const { min_price, max_price, product_name, product_brand, description, search } = req.query;

  let results = [...db.sales];

  if (min_price) {
    results = results.filter(s => parseFloat(s.price) >= parseFloat(min_price as string));
  }
  if (max_price) {
    results = results.filter(s => parseFloat(s.price) <= parseFloat(max_price as string));
  }
  if (product_name) {
    results = results.filter(s => s.product.name.toLowerCase().includes((product_name as string).toLowerCase()));
  }
  if (product_brand) {
    results = results.filter(s => s.product.brand.toLowerCase().includes((product_brand as string).toLowerCase()));
  }
  if (description) {
    results = results.filter(s => s.product.description.toLowerCase().includes((description as string).toLowerCase()));
  }
  if (search) {
    const srch = (search as string).toLowerCase();
    results = results.filter(
      s => s.product.name.toLowerCase().includes(srch) ||
           s.product.brand.toLowerCase().includes(srch) ||
           s.sku.toLowerCase().includes(srch)
    );
  }

  // Populate category of nested product
  const catsMap: Record<string, Category> = {};
  const cacheCats = (cats: Category[]) => {
    cats.forEach(c => {
      catsMap[c.id] = c;
      if (c.children) cacheCats(c.children);
    });
  };
  cacheCats(db.categories);

  const populatedSales = results.map(s => {
    const fullCat = s.product.category ? catsMap[s.product.category] : null;
    return {
      ...s,
      product: {
        ...s.product,
        category: fullCat ? {
          id: fullCat.id,
          name: fullCat.name,
          slug: fullCat.slug,
          parent: fullCat.parent,
          children: [],
          display_order: fullCat.display_order
        } : null
      }
    };
  });

  const page = parseInt(req.query.page as string) || 1;
  const pageSize = 10;
  const totalItems = populatedSales.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  const startIndex = (page - 1) * pageSize;
  const paginatedSales = populatedSales.slice(startIndex, startIndex + pageSize);

  res.json({
    total_items: totalItems,
    total_pages: totalPages,
    current_page: page,
    next: page < totalPages ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: paginatedSales
  });
});

// Assign product to sale
app.post(["/api/commerce/sale/", "/commerce/sale/"], requireStaff, (req: any, res) => {
  const { product, price, discount_price, stock_quantity, sku, warranty_months } = req.body;
  if (!product || !price || !sku) {
    return res.status(400).json({ detail: "Product ID, price, and SKU are required." });
  }

  const prodObj = db.products.find(p => p.id === product);
  if (!prodObj) {
    return res.status(404).json({ detail: "Source product not found." });
  }

  const newSale: SaleObject = {
    id: generateUUID(),
    product: prodObj,
    price: parseFloat(price).toFixed(2),
    discount_price: discount_price ? parseFloat(discount_price).toFixed(2) : null,
    stock_quantity: stock_quantity !== undefined ? parseInt(stock_quantity) : 0,
    sku,
    status: "available",
    warranty_months: warranty_months !== undefined ? parseInt(warranty_months) : 12,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.sales.push(newSale);
  res.status(201).json(newSale);
});

// Get specific sale
app.get(["/api/commerce/sale/:uuid/", "/commerce/sale/:uuid/"], (req, res) => {
  const { uuid } = req.params;
  const sale = db.sales.find(s => s.id === uuid);
  if (!sale) {
    return res.status(404).json({ detail: "Sale item not found." });
  }
  res.json(sale);
});

// Update sale
app.patch(["/api/commerce/sale/:uuid/", "/commerce/sale/:uuid/"], requireStaff, (req: any, res) => {
  const { uuid } = req.params;
  const sale = db.sales.find(s => s.id === uuid);
  if (!sale) {
    return res.status(404).json({ detail: "Sale item not found." });
  }

  const { price, discount_price, stock_quantity, sku, warranty_months, status } = req.body;

  if (price !== undefined) sale.price = parseFloat(price).toFixed(2);
  if (discount_price !== undefined) {
    sale.discount_price = discount_price ? parseFloat(discount_price).toFixed(2) : null;
  }
  if (stock_quantity !== undefined) sale.stock_quantity = parseInt(stock_quantity);
  if (sku !== undefined) sale.sku = sku;
  if (warranty_months !== undefined) sale.warranty_months = parseInt(warranty_months);
  if (status !== undefined) sale.status = status;

  sale.updated_at = new Date().toISOString();
  res.json(sale);
});

// Delete sale
app.delete(["/api/commerce/sale/:uuid/", "/commerce/sale/:uuid/"], requireStaff, (req: any, res) => {
  const { uuid } = req.params;
  const index = db.sales.findIndex(s => s.id === uuid);
  if (index === -1) {
    return res.status(404).json({ detail: "Sale item not found." });
  }
  db.sales.splice(index, 1);
  res.json({ detail: "this product in sale deleted successfully" });
});


// ==========================================
// 5. COMMERCE (RENTAL) ENDPOINTS
// ==========================================

// Get all products in rental
app.get(["/api/commerce/rental/", "/commerce/rental/"], (req, res) => {
  const { min_price, max_price, product_name, product_brand, description, search, period } = req.query;

  let results = [...db.rentals];

  if (product_name) {
    results = results.filter(r => r.product.name.toLowerCase().includes((product_name as string).toLowerCase()));
  }
  if (product_brand) {
    results = results.filter(r => r.product.brand.toLowerCase().includes((product_brand as string).toLowerCase()));
  }
  if (description) {
    results = results.filter(r => r.product.description.toLowerCase().includes((description as string).toLowerCase()));
  }
  if (search) {
    const srch = (search as string).toLowerCase();
    results = results.filter(
      r => r.product.name.toLowerCase().includes(srch) ||
           r.product.brand.toLowerCase().includes(srch)
    );
  }

  // Filter by rental rate max values depending on requested period
  if (max_price) {
    const maxVal = parseFloat(max_price as string);
    results = results.filter(r => {
      if (period === "hour" && r.price_per_hour) return parseFloat(r.price_per_hour) <= maxVal;
      if (period === "day" && r.price_per_day) return parseFloat(r.price_per_day) <= maxVal;
      if (period === "week" && r.price_per_week) return parseFloat(r.price_per_week) <= maxVal;
      if (period === "month" && r.price_per_month) return parseFloat(r.price_per_month) <= maxVal;
      // Default fallback check any rate
      return (r.price_per_day && parseFloat(r.price_per_day) <= maxVal) || 
             (r.price_per_hour && parseFloat(r.price_per_hour) <= maxVal);
    });
  }

  const populatedRentals = results.map(r => {
    return { ...r };
  });

  const page = parseInt(req.query.page as string) || 1;
  const pageSize = 10;
  const totalItems = populatedRentals.length;
  const totalPages = Math.ceil(totalItems / pageSize);
  const startIndex = (page - 1) * pageSize;
  const paginatedRentals = populatedRentals.slice(startIndex, startIndex + pageSize);

  res.json({
    total_items: totalItems,
    total_pages: totalPages,
    current_page: page,
    next: page < totalPages ? `?page=${page + 1}` : null,
    previous: page > 1 ? `?page=${page - 1}` : null,
    results: paginatedRentals
  });
});

// Assign product to rental
app.post(["/api/commerce/rental/", "/commerce/rental/"], requireStaff, (req: any, res) => {
  const { product, price_per_hour, price_per_day, price_per_week, price_per_month, deposit_amount } = req.body;
  if (!product) {
    return res.status(400).json({ detail: "Product ID is required." });
  }

  const prodObj = db.products.find(p => p.id === product);
  if (!prodObj) {
    return res.status(404).json({ detail: "Source product not found." });
  }

  const newRental: RentalObject = {
    id: generateUUID(),
    product: prodObj,
    price_per_hour: price_per_hour ? parseFloat(price_per_hour).toFixed(2) : null,
    price_per_day: price_per_day ? parseFloat(price_per_day).toFixed(2) : null,
    price_per_week: price_per_week ? parseFloat(price_per_week).toFixed(2) : null,
    price_per_month: price_per_month ? parseFloat(price_per_month).toFixed(2) : null,
    deposit_amount: deposit_amount ? parseFloat(deposit_amount).toFixed(2) : "0.00",
    status: "available",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.rentals.push(newRental);
  res.status(201).json(newRental);
});

// Get specific rental
app.get(["/api/commerce/rental/:uuid/", "/commerce/rental/:uuid/"], (req, res) => {
  const { uuid } = req.params;
  const rental = db.rentals.find(r => r.id === uuid);
  if (!rental) {
    return res.status(404).json({ detail: "Rental item not found." });
  }
  res.json(rental);
});

// Update rental
app.patch(["/api/commerce/rental/:uuid/", "/commerce/rental/:uuid/"], requireStaff, (req: any, res) => {
  const { uuid } = req.params;
  const rental = db.rentals.find(r => r.id === uuid);
  if (!rental) {
    return res.status(404).json({ detail: "Rental item not found." });
  }

  const { price_per_hour, price_per_day, price_per_week, price_per_month, deposit_amount, status } = req.body;

  if (price_per_hour !== undefined) rental.price_per_hour = price_per_hour ? parseFloat(price_per_hour).toFixed(2) : null;
  if (price_per_day !== undefined) rental.price_per_day = price_per_day ? parseFloat(price_per_day).toFixed(2) : null;
  if (price_per_week !== undefined) rental.price_per_week = price_per_week ? parseFloat(price_per_week).toFixed(2) : null;
  if (price_per_month !== undefined) rental.price_per_month = price_per_month ? parseFloat(price_per_month).toFixed(2) : null;
  if (deposit_amount !== undefined) rental.deposit_amount = deposit_amount ? parseFloat(deposit_amount).toFixed(2) : "0.00";
  if (status !== undefined) rental.status = status;

  rental.updated_at = new Date().toISOString();
  res.json(rental);
});

// Delete rental
app.delete(["/api/commerce/rental/:uuid/", "/commerce/rental/:uuid/"], requireStaff, (req: any, res) => {
  const { uuid } = req.params;
  const index = db.rentals.findIndex(r => r.id === uuid);
  if (index === -1) {
    return res.status(404).json({ detail: "Rental item not found." });
  }
  db.rentals.splice(index, 1);
  res.json({ detail: "this product rental deleted successfully" });
});


// ==========================================
// 6. ORDERS ENDPOINTS
// ==========================================

// Create new order
app.post(["/orders/client/newBikeOrder/", "/api/orders/client/newBikeOrder/"], requireAuth, (req: any, res) => {
  const { type, item_id, price_details } = req.body;
  if (!type || !item_id) {
    return res.status(400).json({ detail: "Order type and item ID are required." });
  }

  let productName = "";
  if (type === "sale") {
    const sale = db.sales.find(s => s.id === item_id);
    if (!sale) return res.status(404).json({ detail: "Sale item not found." });
    productName = sale.product.name;
    // Decrement stock if available
    if (sale.stock_quantity > 0) {
      sale.stock_quantity--;
    }
  } else {
    const rental = db.rentals.find(r => r.id === item_id);
    if (!rental) return res.status(404).json({ detail: "Rental item not found." });
    productName = rental.product.name;
  }

  const newOrder: Order = {
    id: "ord-" + Math.floor(1000 + Math.random() * 9000).toString(),
    user_id: req.user.id,
    user_email: req.user.email,
    type,
    item_id,
    product_name: productName,
    price_details: price_details || (type === "sale" ? "Purchase Price" : "Rental Rate"),
    status: "pending",
    created_at: new Date().toISOString()
  };

  db.orders.push(newOrder);

  // Auto create a delivery request assignment
  const newDelivery: DeliveryRequest = {
    id: "del-" + Math.floor(5000 + Math.random() * 4999).toString(),
    order_id: newOrder.id,
    status: "pending",
    assigned_staff_id: null,
    delivery_address: "Customer Address on File",
    delivery_notes: `Delivery assigned for ${type} order ${newOrder.id}`,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };
  db.deliveries.push(newDelivery);

  res.status(201).json(newOrder);
});

// Get current user orders/requests
app.get(["/orders/client/requests", "/api/orders/client/requests"], requireAuth, (req: any, res) => {
  const userOrders = db.orders.filter(o => o.user_id === req.user.id);
  res.json(userOrders);
});

// Cancel client order
app.delete(["/orders/client/delete/:id", "/api/orders/client/delete/:id"], requireAuth, (req: any, res) => {
  const { id } = req.params;
  const order = db.orders.find(o => o.id === id && o.user_id === req.user.id);
  if (!order) {
    return res.status(404).json({ detail: "Order not found." });
  }
  
  order.status = "cancelled";
  
  // Mark delivery cancelled as well
  const deliv = db.deliveries.find(d => d.order_id === id);
  if (deliv) {
    deliv.status = "cancelled";
    deliv.updated_at = new Date().toISOString();
  }

  res.json({ detail: "Order cancelled successfully.", order });
});

// Staff confirm request
app.put(["/orders/staff/confirm/:id", "/api/orders/staff/confirm/:id"], requireStaff, (req: any, res) => {
  const { id } = req.params;
  const order = db.orders.find(o => o.id === id);
  if (!order) {
    return res.status(404).json({ detail: "Order not found." });
  }

  order.status = "confirmed";

  // Auto assign delivery to staff that confirmed it
  const deliv = db.deliveries.find(d => d.order_id === id);
  if (deliv) {
    deliv.status = "assigned";
    deliv.assigned_staff_id = req.user.id;
    deliv.updated_at = new Date().toISOString();
  }

  res.json({ detail: "Order confirmed successfully.", order });
});

// Staff cancel/delete request
app.delete(["/orders/staff/delete/:id", "/api/orders/staff/delete/:id"], requireStaff, (req, res) => {
  const { id } = req.params;
  const order = db.orders.find(o => o.id === id);
  if (!order) {
    return res.status(404).json({ detail: "Order not found." });
  }

  order.status = "cancelled";

  // Mark delivery cancelled
  const deliv = db.deliveries.find(d => d.order_id === id);
  if (deliv) {
    deliv.status = "cancelled";
    deliv.updated_at = new Date().toISOString();
  }

  res.json({ detail: "Staff cancelled order successfully.", order });
});

// Staff get all orders
app.get(["/orders/staff/getAll", "/api/orders/staff/getAll"], requireStaff, (req, res) => {
  res.json(db.orders);
});


// ==========================================
// 7. INVENTORY ENDPOINTS
// ==========================================

// Get all inventories
app.get(["/inventory/getAll", "/api/inventory/getAll"], requireStaff, (req, res) => {
  res.json(db.inventories);
});

// Get specific inventory
app.get(["/inventory/get/:id", "/api/inventory/get/:id"], requireStaff, (req, res) => {
  const { id } = req.params;
  const inventory = db.inventories.find(inv => inv.id === id);
  if (!inventory) {
    return res.status(404).json({ detail: "Inventory warehouse not found." });
  }
  res.json(inventory);
});

// Update specific inventory
app.patch(["/inventory/update/:id", "/api/inventory/update/:id"], requireStaff, (req: any, res) => {
  const { id } = req.params;
  const inventory = db.inventories.find(inv => inv.id === id);
  if (!inventory) {
    return res.status(404).json({ detail: "Inventory warehouse not found." });
  }

  const { name, location, description, capacity, is_active } = req.body;
  if (name !== undefined) inventory.name = name;
  if (location !== undefined) inventory.location = location;
  if (description !== undefined) inventory.description = description;
  if (capacity !== undefined) inventory.capacity = parseInt(capacity);
  if (is_active !== undefined) inventory.is_active = is_active;

  res.json(inventory);
});

// Delete specific inventory
app.delete(["/inventory/delete/:id", "/api/inventory/delete/:id"], requireStaff, (req, res) => {
  const { id } = req.params;
  const idx = db.inventories.findIndex(inv => inv.id === id);
  if (idx === -1) {
    return res.status(404).json({ detail: "Inventory warehouse not found." });
  }
  db.inventories.splice(idx, 1);
  res.json({ detail: "Inventory warehouse deleted successfully." });
});


// ==========================================
// 8. BICYCLES INVENTORY ENDPOINTS
// ==========================================

// Get all inventory bicycle distributions
app.get(["/inventoryBicycles", "/api/inventoryBicycles"], requireStaff, (req, res) => {
  res.json(db.bicyclesInventory);
});

// Add bicycle inventory entry
app.post(["/inventoryBicycles", "/api/inventoryBicycles"], requireStaff, (req, res) => {
  const { product_id, inventory_id, quantity, serial_numbers } = req.body;
  if (!product_id || !inventory_id) {
    return res.status(400).json({ detail: "product_id and inventory_id are required." });
  }

  const newAssoc: BicyclesInventory = {
    id: generateUUID(),
    product_id,
    inventory_id,
    quantity: parseInt(quantity) || 0,
    serial_numbers: serial_numbers || []
  };

  db.bicyclesInventory.push(newAssoc);
  res.status(201).json(newAssoc);
});


// ==========================================
// 9. DELIVERY REQUESTS ENDPOINTS
// ==========================================

// Staff assign/create delivery request
app.post(["/delivery/staff/addRequest", "/api/delivery/staff/addRequest"], requireStaff, (req: any, res) => {
  const { order_id, assigned_staff_id, delivery_address, delivery_notes } = req.body;
  if (!order_id || !delivery_address) {
    return res.status(400).json({ detail: "order_id and delivery_address are required." });
  }

  const newDeliv: DeliveryRequest = {
    id: "del-" + Math.floor(5000 + Math.random() * 4999).toString(),
    order_id,
    status: assigned_staff_id ? "assigned" : "pending",
    assigned_staff_id: assigned_staff_id || null,
    delivery_address,
    delivery_notes: delivery_notes || "",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  db.deliveries.push(newDeliv);
  res.status(201).json(newDeliv);
});

// Staff update delivery
app.put(["/delivery/staff/update/:id", "/api/delivery/staff/update/:id"], requireStaff, (req: any, res) => {
  const { id } = req.params;
  const deliv = db.deliveries.find(d => d.id === id);
  if (!deliv) {
    return res.status(404).json({ detail: "Delivery request not found." });
  }

  const { status, assigned_staff_id, delivery_address, delivery_notes } = req.body;

  if (status !== undefined) deliv.status = status;
  if (assigned_staff_id !== undefined) deliv.assigned_staff_id = assigned_staff_id;
  if (delivery_address !== undefined) deliv.delivery_address = delivery_address;
  if (delivery_notes !== undefined) deliv.delivery_notes = delivery_notes;

  deliv.updated_at = new Date().toISOString();
  res.json(deliv);
});

// Staff delete delivery
app.delete(["/delivery/staff/delete/:id", "/api/delivery/staff/delete/:id"], requireStaff, (req, res) => {
  const { id } = req.params;
  const idx = db.deliveries.findIndex(d => d.id === id);
  if (idx === -1) {
    return res.status(404).json({ detail: "Delivery request not found." });
  }
  db.deliveries.splice(idx, 1);
  res.json({ detail: "Delivery request deleted successfully." });
});

// Staff get all deliveries
app.get(["/delivery/staff/get", "/api/delivery/staff/get"], requireStaff, (req, res) => {
  res.json(db.deliveries);
});

// Staff get specific delivery
app.get(["/delivery/staff/get/:id", "/api/delivery/staff/get/:id"], requireStaff, (req, res) => {
  const { id } = req.params;
  const deliv = db.deliveries.find(d => d.id === id);
  if (!deliv) {
    return res.status(404).json({ detail: "Delivery request not found." });
  }
  res.json(deliv);
});


// ==========================================
// 10. AI ASSISTANT CHAT ENDPOINT (GEMINI SDK)
// ==========================================
app.post("/api/gemini/chat", async (req, res) => {
  try {
    const { message, isStaff, context } = req.body;
    if (!message) {
      return res.status(400).json({ error: "Message is required." });
    }

    let systemPrompt = "";

    if (isStaff) {
      systemPrompt = `You are the expert AI Assistant built into the Bicycle App staff administration portal.
You help managers and staff coordinate bicycle sales, rentals, warehouses, and logistics.
Here is the active system state to base your answers on:
- Categories: ${JSON.stringify(db.categories.map(c => ({ name: c.name, slug: c.slug })))}
- Products: ${JSON.stringify(db.products.map(p => ({ name: p.name, brand: p.brand, slug: p.slug })))}
- Sales Inventory: ${JSON.stringify(db.sales.map(s => ({ name: s.product.name, price: s.price, stock: s.stock_quantity })))}
- Rental Fleet: ${JSON.stringify(db.rentals.map(r => ({ name: r.product.name, daily_rate: r.price_per_day })))}
- Active Warehouses: ${JSON.stringify(db.inventories.map(i => ({ name: i.name, capacity: i.capacity })))}

You can:
1. Recommend optimal rental pricing or markdown strategies.
2. Suggest product descriptions or specification titles for new bicycles.
3. Assist with logistics routing and delivery priority assessments.
Keep answers professional, structured, scannable, and helpful.`;
    } else {
      systemPrompt = `You are the friendly, expert AI Assistant at the Bicycle Hub customer store.
You help customers select the perfect bicycle to buy or rent based on their preferences, size, terrain, or budget.
Here are the current bicycles available in our inventory:
- For Purchase (Sale Catalog):
${db.sales.map(s => `  * ${s.product.name} (Brand: ${s.product.brand}) - Price: $${s.price}${s.discount_price ? ` (Promo: $${s.discount_price})` : ""}. Details: ${s.product.description}`).join("\n")}

- For Rental:
${db.rentals.map(r => `  * ${r.product.name} (Brand: ${r.product.brand}) - Rates: Hourly $${r.price_per_hour || "N/A"}, Daily $${r.price_per_day || "N/A"}, Weekly $${r.price_per_week || "N/A"}. Deposit: $${r.deposit_amount}`).join("\n")}

Be engaging, warm, and highlight specific bike traits (weight, suspension, frame material, etc.). Help them narrow down their perfect fit. Keep your reply concise and formatted in clean markdown.`;
    }

    if (context) {
      systemPrompt += `\nAdditional Session Context: ${JSON.stringify(context)}`;
    }

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: message,
      config: {
        systemInstruction: systemPrompt,
        temperature: 0.7,
      },
    });

    res.json({ text: response.text });
  } catch (error: any) {
    console.error("Gemini Assistant Error:", error);
    res.status(500).json({ error: error.message || "An error occurred with the AI assistant." });
  }
});


// ==========================================
// VITE INTEGRATION & STATIC SERVING
// ==========================================
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
