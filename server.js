require("dotenv").config();
const express = require("express");
const session = require("express-session");
const SQLiteStore = require("connect-sqlite3")(session);
const Database = require("better-sqlite3");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const helmet = require("helmet");
const path = require("path");
const fs = require("fs");

const app = express();
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const UPLOADS = path.join(ROOT, "uploads");
fs.mkdirSync(DATA, { recursive: true });
fs.mkdirSync(UPLOADS, { recursive: true });

if (!process.env.SESSION_SECRET || !process.env.ADMIN_PASSWORD ||
    process.env.ADMIN_PASSWORD === "change-this-before-launch") {
  console.error("Set SESSION_SECRET and a strong ADMIN_PASSWORD in .env before starting.");
  process.exit(1);
}

const db = new Database(path.join(DATA, "emilia.sqlite"));
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS admins (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, description TEXT DEFAULT '', language TEXT NOT NULL,
  category TEXT NOT NULL, cover TEXT DEFAULT '', status TEXT DEFAULT 'published',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS episodes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  story_id INTEGER NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  season INTEGER DEFAULT 1, episode_number INTEGER NOT NULL,
  title TEXT NOT NULL, audio TEXT NOT NULL, duration TEXT DEFAULT '',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT, episode_id INTEGER NOT NULL,
  played_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);
const adminEmail = process.env.ADMIN_EMAIL || "admin@emiliastories.in";
const existing = db.prepare("SELECT id FROM admins WHERE email=?").get(adminEmail);
if (!existing) {
  db.prepare("INSERT INTO admins(email,password_hash) VALUES(?,?)")
    .run(adminEmail, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12));
}

app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));
app.use(session({
  store: new SQLiteStore({ db: "sessions.sqlite", dir: DATA }),
  secret: process.env.SESSION_SECRET,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: 1000 * 60 * 60 * 12 }
}));
app.use("/uploads", express.static(UPLOADS));
app.use(express.static(path.join(ROOT, "public")));

const storage = multer.diskStorage({
  destination: (_, __, cb) => cb(null, UPLOADS),
  filename: (_, file, cb) => {
    const safe = file.originalname.toLowerCase().replace(/[^a-z0-9._-]/g, "-").slice(-80);
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2,8)}-${safe}`);
  }
});
const upload = multer({
  storage,
  limits: { fileSize: 250 * 1024 * 1024 },
  fileFilter: (_, file, cb) => {
    const ok = file.mimetype.startsWith("audio/") || file.mimetype.startsWith("image/");
    cb(ok ? null : new Error("Only audio and image files are accepted."), ok);
  }
});
const adminOnly = (req, res, next) => req.session.admin ? next() : res.status(401).json({ error: "Admin login required." });

app.get("/api/session", (req,res) => res.json({ authenticated: !!req.session.admin, email: req.session.admin?.email || null }));
app.post("/api/login", (req,res) => {
  const { email, password } = req.body || {};
  const admin = db.prepare("SELECT * FROM admins WHERE email=?").get(String(email || "").trim().toLowerCase());
  if (!admin || !bcrypt.compareSync(String(password || ""), admin.password_hash))
    return res.status(401).json({ error: "Incorrect email or password." });
  req.session.admin = { id: admin.id, email: admin.email };
  res.json({ ok: true });
});
app.post("/api/logout", adminOnly, (req,res) => req.session.destroy(() => res.json({ ok: true })));

app.get("/api/stories", (req,res) => {
  const { q = "", language = "", category = "" } = req.query;
  let sql = `SELECT s.*, COUNT(e.id) episode_count FROM stories s
    LEFT JOIN episodes e ON e.story_id=s.id WHERE s.status='published'`;
  const args = [];
  if (q) { sql += " AND (s.title LIKE ? OR s.description LIKE ?)"; args.push(`%${q}%`,`%${q}%`); }
  if (language) { sql += " AND s.language=?"; args.push(language); }
  if (category) { sql += " AND s.category=?"; args.push(category); }
  sql += " GROUP BY s.id ORDER BY s.created_at DESC";
  res.json(db.prepare(sql).all(...args));
});
app.get("/api/stories/:id", (req,res) => {
  const story = db.prepare("SELECT * FROM stories WHERE id=? AND status='published'").get(req.params.id);
  if (!story) return res.status(404).json({ error: "Story not found." });
  const episodes = db.prepare("SELECT id,story_id,season,episode_number,title,audio,duration FROM episodes WHERE story_id=? ORDER BY season,episode_number").all(story.id);
  res.json({ ...story, episodes });
});
app.post("/api/stories", adminOnly, upload.single("cover"), (req,res) => {
  const { title, description, language, category } = req.body;
  if (!title || !language || !category) return res.status(400).json({ error: "Title, language and category are required." });
  const cover = req.file ? `/uploads/${req.file.filename}` : "";
  const result = db.prepare("INSERT INTO stories(title,description,language,category,cover) VALUES(?,?,?,?,?)")
    .run(title.trim(), description || "", language, category, cover);
  res.json({ id: result.lastInsertRowid });
});
app.post("/api/stories/:id/episodes", adminOnly, upload.single("audio"), (req,res) => {
  if (!req.file || !req.file.mimetype.startsWith("audio/")) return res.status(400).json({ error: "Choose an audio file." });
  const { title, season = 1, episode_number, duration = "" } = req.body;
  const story = db.prepare("SELECT id FROM stories WHERE id=?").get(req.params.id);
  if (!story) return res.status(404).json({ error: "Story not found." });
  if (!title || !episode_number) return res.status(400).json({ error: "Episode title and number are required." });
  const result = db.prepare("INSERT INTO episodes(story_id,season,episode_number,title,audio,duration) VALUES(?,?,?,?,?,?)")
    .run(story.id, Number(season), Number(episode_number), title, `/uploads/${req.file.filename}`, duration);
  res.json({ id: result.lastInsertRowid });
});
app.delete("/api/stories/:id", adminOnly, (req,res) => {
  const episodes = db.prepare("SELECT audio FROM episodes WHERE story_id=?").all(req.params.id);
  const story = db.prepare("SELECT cover FROM stories WHERE id=?").get(req.params.id);
  db.prepare("DELETE FROM episodes WHERE story_id=?").run(req.params.id);
  db.prepare("DELETE FROM stories WHERE id=?").run(req.params.id);
  for (const item of [...episodes.map(x=>x.audio), story?.cover]) {
    if (item && item.startsWith("/uploads/")) fs.rm(path.join(UPLOADS, path.basename(item)), { force: true }, ()=>{});
  }
  res.json({ ok: true });
});
app.post("/api/plays/:id", (req,res) => {
  const ep = db.prepare("SELECT id FROM episodes WHERE id=?").get(req.params.id);
  if (ep) db.prepare("INSERT INTO plays(episode_id) VALUES(?)").run(ep.id);
  res.json({ ok: true });
});
app.get("/api/admin/stats", adminOnly, (_,res) => {
  res.json({
    stories: db.prepare("SELECT COUNT(*) n FROM stories").get().n,
    episodes: db.prepare("SELECT COUNT(*) n FROM episodes").get().n,
    plays: db.prepare("SELECT COUNT(*) n FROM plays").get().n
  });
});
app.get("/api/admin/stories", adminOnly, (_,res) => {
  res.json(db.prepare("SELECT s.*,COUNT(e.id) episode_count FROM stories s LEFT JOIN episodes e ON e.story_id=s.id GROUP BY s.id ORDER BY s.created_at DESC").all());
});

app.use((err, req, res, next) => {
  console.error(err);
  res.status(400).json({ error: err.message || "Request failed." });
});
app.listen(PORT, () => console.log(`Emilia Stories running at http://localhost:${PORT}`));
