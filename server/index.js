const http = require("node:http")
const { URL } = require("node:url")
const { DatabaseSync } = require("node:sqlite")
const path = require("node:path")
const fs = require("node:fs")
const crypto = require("node:crypto")

const DB_DIR = path.join(__dirname, "data")
const DB_PATH = path.join(DB_DIR, "exchange.db")
const STATIC_DIR = path.join(__dirname, "public")
const UPLOADS_DIR = path.join(STATIC_DIR, "uploads")
const ADMIN_DIR = path.join(STATIC_DIR, "admin")
const ADMIN_INDEX_PATH = path.join(ADMIN_DIR, "index.html")
const PORT = Number(process.env.PORT || 3007)
const ADMIN_DEFAULT_USERNAME = process.env.ADMIN_USERNAME || "admin"
const ADMIN_DEFAULT_PASSWORD = process.env.ADMIN_PASSWORD || "Admin@123456"
const WECHAT_APP_ID = process.env.WECHAT_APP_ID || ""
const WECHAT_APP_SECRET = process.env.WECHAT_APP_SECRET || ""
const WECHAT_ALLOW_DEV_FALLBACK = process.env.WECHAT_ALLOW_DEV_FALLBACK !== "false"
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || ""
const OPENAI_BASE_URL = process.env.OPENAI_BASE_URL || "https://api.openai.com/v1"
const OPENAI_APPRAISAL_MODEL = process.env.OPENAI_APPRAISAL_MODEL || "gpt-4.1-mini"
const WXPAY_MCH_ID = process.env.WXPAY_MCH_ID || ""
const WXPAY_SERIAL_NO = process.env.WXPAY_SERIAL_NO || ""
const WXPAY_NOTIFY_URL = process.env.WXPAY_NOTIFY_URL || ""
const CNY_PER_USD = Number(process.env.CNY_PER_USD || 7.23)
const USD_PER_ETH = Number(process.env.USD_PER_ETH || 3468)
const DEFAULT_USER_GAMES = ["CS2", "无畏契约", "Dota 2", "英雄联盟"]
const ASSET_MODERATION_STATUSES = new Set(["draft", "pending_review", "approved", "rejected", "offline"])
const ASSET_SALE_STATUSES = new Set(["draft", "listed", "locked", "sold", "offline"])
const ASSET_INVENTORY_STATUSES = new Set(["draft", "reviewing", "verified", "sold"])
const APPRAISAL_REVIEW_STATUSES = new Set(["approved", "pending_manual_review", "rejected"])
const ORDER_WORKFLOW_STATUSES = new Set(["pending", "paid", "escrow", "fulfilled", "cancelled", "refunded"])
const LISTING_WORKFLOW_STATUSES = new Set(["active", "locked", "sold", "cancelled"])

const wechatAccessTokenCache = {
  token: "",
  expiresAt: 0
}

const DEFAULT_IMAGE_URLS = {
  dragon:
    "/static/items/dragon.png",
  knife:
    "/static/items/knife.png",
  howl:
    "/static/items/howl.png"
}

if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true })
}

if (!fs.existsSync(STATIC_DIR)) {
  fs.mkdirSync(STATIC_DIR, { recursive: true })
}

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true })
}

if (!fs.existsSync(ADMIN_DIR)) {
  fs.mkdirSync(ADMIN_DIR, { recursive: true })
}

const db = new DatabaseSync(DB_PATH)
db.exec("PRAGMA foreign_keys = ON;")

const MARKET_ASSET_SEEDS = [
  [
    "awp-dragon-lore",
    "AWP | 巨龙传说",
    "weapon",
    "CS2",
    "传说级",
    "纪念品版本 · 崭新出厂",
    12450,
    "磨损值 0.0031",
    "崭新出厂",
    "0.0031",
    "#DRAGON-991",
    "CERT-AWP-DRGN",
    "2024.02.20",
    "花纹分布完整，热度极高，具备非常强的展示价值与流动性。",
    "Source 2",
    "N/A",
    "清晰",
    "listed",
    "market",
    "dragon"
  ],
  [
    "karambit-doppler",
    "Karambit | Doppler",
    "weapon",
    "CS2",
    "传奇",
    "P2 相位 · 顶级光谱",
    5880,
    "模板 771",
    "略磨",
    "0.0314",
    "#DOPPLER-771",
    "CERT-KRM-DPLR",
    "2024.01.09",
    "相位呈现稳定，色泽集中，适合作为高溢价交易标的。",
    "Source 2",
    "N/A",
    "可追溯",
    "listed",
    "market",
    "knife"
  ],
  [
    "m4a4-howl",
    "M4A4 | 咆哮",
    "weapon",
    "CS2",
    "违禁品",
    "略有磨损 · iBUYPOWER 全息",
    9800,
    "磨损值 0.089",
    "略有磨损",
    "0.089",
    "#HOWL-441",
    "CERT-M4-HOWL",
    "2024.04.26",
    "图案完整度极高，因特殊稀缺性在收藏和交易市场均具备峰值热度。",
    "Source 2",
    "N/A",
    "已锁定",
    "listed",
    "market",
    "howl"
  ]
]

const MARKET_ITEM_SEEDS = [
  ["awp-dragon-lore", "极高", "S+", "清晰", 14, "已鉴定"],
  ["karambit-doppler", "稳定", "A", "1位所有者", 23, "已鉴定"],
  ["m4a4-howl", "峰值", "S", "已锁定", 8, "已鉴定"]
]

seedDatabase()

const routes = [
  { method: "GET", pattern: /^\/api\/health$/, handler: getHealth },
  { method: "GET", pattern: /^\/admin\/?$/, handler: serveAdminPage },
  { method: "POST", pattern: /^\/api\/admin\/auth\/login$/, handler: adminLogin },
  { method: "GET", pattern: /^\/api\/admin\/auth\/session$/, handler: getAdminSession },
  { method: "POST", pattern: /^\/api\/admin\/auth\/logout$/, handler: adminLogout },
  { method: "POST", pattern: /^\/api\/auth\/wx-login$/, handler: wxLogin },
  { method: "POST", pattern: /^\/api\/uploads\/avatar$/, handler: uploadAvatar, bodyType: "multipart" },
  { method: "POST", pattern: /^\/api\/uploads\/appraisal$/, handler: uploadAppraisalScreenshot, bodyType: "multipart" },
  { method: "GET", pattern: /^\/api\/dashboard$/, handler: getDashboard },
  { method: "GET", pattern: /^\/api\/market$/, handler: getMarket },
  { method: "GET", pattern: /^\/api\/appraisals$/, handler: getAppraisals },
  { method: "POST", pattern: /^\/api\/appraisals$/, handler: createAppraisal },
  { method: "GET", pattern: /^\/api\/assets\/([\w-]+)$/, handler: getAssetDetail },
  { method: "POST", pattern: /^\/api\/assets\/([\w-]+)\/list$/, handler: createListing },
  { method: "GET", pattern: /^\/api\/user\/profile$/, handler: getProfile },
  { method: "PUT", pattern: /^\/api\/user\/profile$/, handler: updateProfile },
  { method: "POST", pattern: /^\/api\/user\/phone$/, handler: updatePhone },
  { method: "GET", pattern: /^\/api\/wallet\/history$/, handler: getRechargeHistory },
  { method: "POST", pattern: /^\/api\/wallet\/recharge$/, handler: createRecharge },
  { method: "GET", pattern: /^\/api\/admin\/summary$/, handler: getAdminSummary },
  { method: "GET", pattern: /^\/api\/admin\/users$/, handler: getAdminUsers },
  { method: "POST", pattern: /^\/api\/admin\/users$/, handler: createAdminUser },
  { method: "PUT", pattern: /^\/api\/admin\/users\/(\d+)$/, handler: updateAdminUser },
  { method: "DELETE", pattern: /^\/api\/admin\/users\/(\d+)$/, handler: deleteAdminUser },
  { method: "GET", pattern: /^\/api\/admin\/assets$/, handler: getAdminAssets },
  { method: "POST", pattern: /^\/api\/admin\/assets$/, handler: createAdminAsset },
  { method: "PUT", pattern: /^\/api\/admin\/assets\/([\w-]+)$/, handler: updateAdminAsset },
  { method: "DELETE", pattern: /^\/api\/admin\/assets\/([\w-]+)$/, handler: deleteAdminAsset },
  { method: "GET", pattern: /^\/api\/admin\/appraisals$/, handler: getAdminAppraisals },
  { method: "POST", pattern: /^\/api\/admin\/appraisals$/, handler: createAdminAppraisal },
  { method: "PUT", pattern: /^\/api\/admin\/appraisals\/([\w-]+)$/, handler: updateAdminAppraisal },
  { method: "DELETE", pattern: /^\/api\/admin\/appraisals\/([\w-]+)$/, handler: deleteAdminAppraisal },
  { method: "GET", pattern: /^\/api\/admin\/orders$/, handler: getAdminOrders },
  { method: "POST", pattern: /^\/api\/admin\/orders$/, handler: createAdminOrder },
  { method: "PUT", pattern: /^\/api\/admin\/orders\/([\w-]+)$/, handler: updateAdminOrder },
  { method: "DELETE", pattern: /^\/api\/admin\/orders\/([\w-]+)$/, handler: deleteAdminOrder },
  { method: "GET", pattern: /^\/api\/admin\/messages$/, handler: getAdminMessages },
  { method: "POST", pattern: /^\/api\/admin\/messages$/, handler: createAdminMessage },
  { method: "PUT", pattern: /^\/api\/admin\/messages\/(\d+)$/, handler: updateAdminMessage },
  { method: "DELETE", pattern: /^\/api\/admin\/messages\/(\d+)$/, handler: deleteAdminMessage },
  { method: "GET", pattern: /^\/api\/messages$/, handler: getMessages },
  { method: "POST", pattern: /^\/api\/orders$/, handler: createOrder },
  { method: "POST", pattern: /^\/api\/orders\/([\w-]+)\/pay$/, handler: payOrder }
]

const server = http.createServer(async (req, res) => {
  setCorsHeaders(res)

  if (req.method === "OPTIONS") {
    res.writeHead(204)
    res.end()
    return
  }

  const requestUrl = new URL(req.url, `http://${req.headers.host}`)

  if (req.method === "GET" && requestUrl.pathname.startsWith("/static/")) {
    serveStaticAsset(req, res, requestUrl.pathname)
    return
  }

  const route = routes.find((item) => item.method === req.method && item.pattern.test(requestUrl.pathname))

  if (!route) {
    sendJson(res, 404, { error: "Not Found" })
    return
  }

  try {
    const params = requestUrl.pathname.match(route.pattern)
    const body = route.bodyType === "multipart" ? await readMultipartBody(req) : await readJsonBody(req)
    const result = await route.handler({ req, res, body, params, searchParams: requestUrl.searchParams })
    if (!res.writableEnded) {
      sendJson(res, 200, result)
    }
  } catch (error) {
    console.error(error)
    if (!res.writableEnded) {
      sendJson(res, error.statusCode || 500, { error: error.message || "Internal Server Error" })
    }
  }
})

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Exchange backend listening on http://0.0.0.0:${PORT}`)
})

function setCorsHeaders(res) {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,DELETE,OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization")
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { "Content-Type": "application/json; charset=utf-8" })
  res.end(JSON.stringify(payload))
}

function sendFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase()
  const contentTypeMap = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif"
  }
  const contentType = contentTypeMap[ext] || "application/octet-stream"
  const buffer = fs.readFileSync(filePath)
  const isAdminAsset = filePath.startsWith(ADMIN_DIR)
  const cacheControl = isAdminAsset ? "no-store, max-age=0" : "public, max-age=3600"
  res.writeHead(200, {
    "Content-Type": contentType,
    "Cache-Control": cacheControl
  })
  res.end(buffer)
}

function serveStaticAsset(req, res, pathname) {
  const relativePath = pathname.replace(/^\/static\//, "")
  const filePath = path.join(STATIC_DIR, relativePath)
  const normalized = path.normalize(filePath)

  if (!normalized.startsWith(STATIC_DIR)) {
    sendJson(res, 403, { error: "Forbidden" })
    return
  }

  if (!fs.existsSync(normalized) || !fs.statSync(normalized).isFile()) {
    sendJson(res, 404, { error: "Static asset not found" })
    return
  }

  sendFile(res, normalized)
}

function serveAdminPage({ res }) {
  if (!fs.existsSync(ADMIN_INDEX_PATH)) {
    throw Object.assign(new Error("Admin page not found"), { statusCode: 404 })
  }

  sendFile(res, ADMIN_INDEX_PATH)
}

function toPublicImageUrl(imageUrl, req) {
  const raw = String(imageUrl || "").trim()
  if (!raw) return ""
  if (/^https?:\/\//i.test(raw)) return raw
  if (!raw.startsWith("/")) return raw
  const host = req && req.headers && req.headers.host ? req.headers.host : `127.0.0.1:${PORT}`
  return `http://${host}${raw}`
}

function getActiveListingByAssetId(assetId) {
  return db.prepare(`
    SELECT *
    FROM listings
    WHERE asset_id = ?
      AND status IN ('active', 'locked')
    ORDER BY listed_at DESC, id DESC
    LIMIT 1
  `).get(assetId)
}

function getLatestListingByAssetId(assetId) {
  return db.prepare(`
    SELECT *
    FROM listings
    WHERE asset_id = ?
    ORDER BY
      CASE status
        WHEN 'active' THEN 4
        WHEN 'locked' THEN 3
        WHEN 'sold' THEN 2
        ELSE 1
      END DESC,
      COALESCE(NULLIF(sold_at, ''), NULLIF(cancelled_at, ''), NULLIF(locked_at, ''), listed_at) DESC,
      id DESC
    LIMIT 1
  `).get(assetId)
}

function mapListingStatusToAssetStatus(status) {
  if (status === "active") return "listed"
  if (status === "locked") return "locked"
  if (status === "sold") return "sold"
  return "offline"
}

function resolveTradingSnapshot(asset, currentUser) {
  const activeListing = getActiveListingByAssetId(asset.id)
  const latestListing = activeListing || getLatestListingByAssetId(asset.id)
  const sellerUserId = activeListing ? activeListing.seller_user_id : latestListing ? latestListing.seller_user_id : asset.owner_user_id
  const ownerId = Number(asset.owner_user_id || 0)
  const viewerId = currentUser ? Number(currentUser.id || 0) : 0
  const isOwner = ownerId > 0 && ownerId === viewerId
  const listingStatus = latestListing ? latestListing.status : ""
  const displayStatus = activeListing
    ? mapListingStatusToAssetStatus(activeListing.status)
    : asset.status === "reviewing"
      ? "reviewing"
      : listingStatus === "sold"
        ? "sold"
        : asset.status

  return {
    activeListing,
    latestListing,
    sellerUserId,
    isOwner,
    displayStatus,
    canList: isOwner && asset.status === "verified" && !activeListing,
    canBuy: !!activeListing && activeListing.status === "active" && sellerUserId !== viewerId,
    activePrice: activeListing ? Number(activeListing.asking_price || asset.price || 0) : Number(asset.price || 0)
  }
}

function guessFileExtension(filename, contentType) {
  const ext = path.extname(String(filename || "")).toLowerCase()
  if (ext) return ext
  if (/png/i.test(contentType || "")) return ".png"
  if (/jpe?g/i.test(contentType || "")) return ".jpg"
  if (/webp/i.test(contentType || "")) return ".webp"
  if (/gif/i.test(contentType || "")) return ".gif"
  return ".bin"
}

function persistUploadedFile(file, category) {
  if (!file || !file.buffer || !file.buffer.length) {
    throw Object.assign(new Error("upload file is required"), { statusCode: 400 })
  }

  const ext = guessFileExtension(file.filename, file.contentType)
  const safeCategory = String(category || "misc").replace(/[^\w-]/g, "") || "misc"
  const fileName = `${safeCategory}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`
  const categoryDir = path.join(UPLOADS_DIR, safeCategory)

  if (!fs.existsSync(categoryDir)) {
    fs.mkdirSync(categoryDir, { recursive: true })
  }

  const absolutePath = path.join(categoryDir, fileName)
  fs.writeFileSync(absolutePath, file.buffer)

  return {
    name: file.filename || fileName,
    size: file.buffer.length,
    path: absolutePath,
    staticPath: `/static/uploads/${safeCategory}/${fileName}`
  }
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    if (req.method === "GET" || req.method === "HEAD") {
      resolve(null)
      return
    }

    let raw = ""
    req.on("data", (chunk) => {
      raw += chunk
    })
    req.on("end", () => {
      if (!raw) {
        resolve(null)
        return
      }
      try {
        resolve(JSON.parse(raw))
      } catch (error) {
        reject(Object.assign(new Error("Invalid JSON body"), { statusCode: 400 }))
      }
    })
    req.on("error", reject)
  })
}

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (req.method === "GET" || req.method === "HEAD") {
      resolve(Buffer.alloc(0))
      return
    }

    const chunks = []
    req.on("data", (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    })
    req.on("end", () => {
      resolve(Buffer.concat(chunks))
    })
    req.on("error", reject)
  })
}

function splitBuffer(buffer, separator) {
  const parts = []
  let searchFrom = 0

  while (searchFrom <= buffer.length) {
    const index = buffer.indexOf(separator, searchFrom)
    if (index === -1) {
      parts.push(buffer.slice(searchFrom))
      break
    }
    parts.push(buffer.slice(searchFrom, index))
    searchFrom = index + separator.length
  }

  return parts
}

async function readMultipartBody(req) {
  const contentType = req.headers["content-type"] || ""
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i)

  if (!boundaryMatch) {
    throw Object.assign(new Error("multipart boundary is required"), { statusCode: 400 })
  }

  const boundary = boundaryMatch[1] || boundaryMatch[2]
  const rawBody = await readRawBody(req)
  const boundaryBuffer = Buffer.from(`--${boundary}`)
  const rawParts = splitBuffer(rawBody, boundaryBuffer)
  const fields = {}
  const files = []

  rawParts.forEach((part) => {
    if (!part.length) return

    let normalized = part
    if (normalized.slice(0, 2).equals(Buffer.from("\r\n"))) {
      normalized = normalized.slice(2)
    }
    if (normalized.slice(-2).equals(Buffer.from("\r\n"))) {
      normalized = normalized.slice(0, -2)
    }
    if (normalized.equals(Buffer.from("--"))) return
    if (normalized.slice(-2).equals(Buffer.from("--"))) {
      normalized = normalized.slice(0, -2)
    }
    if (!normalized.length) return

    const headerEnd = normalized.indexOf(Buffer.from("\r\n\r\n"))
    if (headerEnd === -1) return

    const headerText = normalized.slice(0, headerEnd).toString("utf8")
    const content = normalized.slice(headerEnd + 4)
    const disposition = headerText.match(/Content-Disposition:[^\n]*name="([^"]+)"/i)
    if (!disposition) return

    const name = disposition[1]
    const filenameMatch = headerText.match(/filename="([^"]*)"/i)
    const contentTypeMatch = headerText.match(/Content-Type:\s*([^\r\n]+)/i)

    if (filenameMatch && filenameMatch[1]) {
      files.push({
        fieldName: name,
        filename: path.basename(filenameMatch[1]),
        contentType: contentTypeMatch ? contentTypeMatch[1].trim() : "application/octet-stream",
        buffer: content
      })
      return
    }

    fields[name] = content.toString("utf8")
  })

  return { fields, files }
}

function seedDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      level INTEGER NOT NULL,
      rating REAL NOT NULL,
      balance_usd REAL NOT NULL,
      balance_eth REAL NOT NULL,
      uid TEXT NOT NULL,
      nickname TEXT NOT NULL,
      bio TEXT NOT NULL,
      phone TEXT NOT NULL,
      avatar_url TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      phone_verified INTEGER NOT NULL DEFAULT 0,
      openid TEXT NOT NULL DEFAULT '',
      unionid TEXT NOT NULL DEFAULT '',
      session_key TEXT NOT NULL DEFAULT '',
      auth_token TEXT NOT NULL DEFAULT '',
      last_login_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS user_games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS dashboard_stats (
      id INTEGER PRIMARY KEY,
      hot_category TEXT NOT NULL,
      market_change REAL NOT NULL,
      market_period TEXT NOT NULL,
      market_signal TEXT NOT NULL,
      volume_text TEXT NOT NULL,
      log_node TEXT NOT NULL,
      log_status TEXT NOT NULL,
      market_cap TEXT NOT NULL,
      latency TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS assets (
      id TEXT PRIMARY KEY,
      owner_user_id INTEGER NOT NULL DEFAULT 1,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      game TEXT NOT NULL,
      rarity TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      price REAL NOT NULL,
      change_text TEXT NOT NULL,
      wear_rating TEXT,
      wear_value TEXT,
      template_index TEXT,
      appraisal_id TEXT,
      appraisal_verified_at TEXT,
      appraisal_quote TEXT,
      architecture TEXT,
      memory TEXT,
      ownership_history TEXT,
      status TEXT NOT NULL,
      list_context TEXT NOT NULL,
      image_key TEXT NOT NULL,
      image_url TEXT NOT NULL DEFAULT '',
      listed_at TEXT NOT NULL DEFAULT '',
      sold_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS certificates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      image_key TEXT NOT NULL,
      accent TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS market_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      asset_id TEXT NOT NULL,
      heat TEXT NOT NULL,
      liquidity TEXT NOT NULL,
      trade_record TEXT NOT NULL,
      bids INTEGER DEFAULT 0,
      verified TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS listings (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      seller_user_id INTEGER NOT NULL,
      asking_price REAL NOT NULL,
      status TEXT NOT NULL,
      listed_at TEXT NOT NULL,
      locked_at TEXT NOT NULL DEFAULT '',
      sold_at TEXT NOT NULL DEFAULT '',
      cancelled_at TEXT NOT NULL DEFAULT '',
      lock_order_id TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
      FOREIGN KEY (seller_user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      buyer_user_id INTEGER NOT NULL DEFAULT 1,
      seller_user_id INTEGER NOT NULL DEFAULT 1,
      payment_method TEXT NOT NULL,
      amount_cny REAL NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recharge_orders (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      amount_cny REAL NOT NULL,
      amount_usd REAL NOT NULL,
      bonus_usd REAL NOT NULL DEFAULT 0,
      credited_usd REAL NOT NULL,
      payment_method TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      paid_at TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS appraisals (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      asset_id TEXT NOT NULL DEFAULT '',
      game TEXT NOT NULL,
      item_name TEXT NOT NULL,
      skin_name TEXT NOT NULL,
      wear_value TEXT NOT NULL,
      mode TEXT NOT NULL,
      status TEXT NOT NULL,
      screenshot_name TEXT NOT NULL DEFAULT '',
      screenshot_path TEXT NOT NULL DEFAULT '',
      screenshot_url TEXT NOT NULL DEFAULT '',
      screenshot_size INTEGER NOT NULL DEFAULT 0,
      estimated_price_low REAL NOT NULL,
      estimated_price_high REAL NOT NULL,
      reference_price REAL NOT NULL,
      liquidity_score INTEGER NOT NULL,
      authenticity_score INTEGER NOT NULL,
      rarity_label TEXT NOT NULL,
      detected_exterior TEXT NOT NULL,
      detected_stickers TEXT NOT NULL,
      risk_level TEXT NOT NULL,
      confidence_label TEXT NOT NULL,
      summary TEXT NOT NULL,
      report_quote TEXT NOT NULL,
      turnaround_text TEXT NOT NULL,
      created_at TEXT NOT NULL,
      completed_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_login_at TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admin_user_id INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      action TEXT NOT NULL,
      summary TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      FOREIGN KEY (admin_user_id) REFERENCES admin_users(id) ON DELETE CASCADE
    );
  `)

  migrateUsersTable()
  migrateAssetsTable()
  migrateAppraisalsTable()
  migrateOrdersTable()
  migrateListingsTable()
  seedAdminData()

  const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count
  if (userCount > 0) {
    backfillMarketData()
    normalizeTradingData()
    return
  }

  db.prepare(`
    INSERT INTO users (id, username, level, rating, balance_usd, balance_eth, uid, nickname, bio, phone, avatar_url, display_name, phone_verified)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    1,
    "Vanguard_Trading",
    42,
    99.8,
    14842,
    4.28,
    "8820-XRAY-99",
    "CYBER_VENDOR_01",
    "专注高端外设、CS2 纪念品级皮肤交易。信誉保证，价格透明。",
    "138 **** 9901",
    "",
    "Vanguard_Trading",
    0
  )

  const insertGame = db.prepare("INSERT INTO user_games (user_id, name, active) VALUES (?, ?, ?)")
  ;[
    ["CS2", 1],
    ["无畏契约", 0],
    ["Dota 2", 1],
    ["英雄联盟", 0]
  ].forEach(([name, active]) => insertGame.run(1, name, active))

  db.prepare(`
    INSERT INTO dashboard_stats (
      id, hot_category, market_change, market_period, market_signal, volume_text, log_node, log_status, market_cap, latency
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(1, "无畏契约 皮肤", 14.2, "近7日", "看涨", "8.4M", "0x4829", "同步正常", "$2.48B USD", "14ms")

  const insertAsset = db.prepare(`
    INSERT INTO assets (
      id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value, template_index,
      appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory, ownership_history, status, list_context, image_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  insertAsset.run(
    "rtx-9090-quantum-arc",
    "RTX-9090 QUANTUM ARC",
    "gpu",
    "硬件资产",
    "传奇级别",
    "鉴定级旗舰显卡",
    12450,
    "+2.4%",
    "崭新出厂",
    "0.0000428193",
    "#420-GOLD",
    "CERT-772-BX-001",
    "2023.10.24",
    "该项目展现出卓越的热稳定性且具零核心频率降级。独特的 Gold 模板索引使该单元位列前 0.1%。",
    "Ada Lovelace Next",
    "48GB GDDR7X",
    "2 次曾任主",
    "featured",
    "detail",
    "quantum"
  )

  insertAsset.run(
    "rtx-4090-strix-oc",
    "RTX 4090 STRIX OC",
    "gpu",
    "硬件资产",
    "经典",
    "高端整机旗舰配件",
    1842,
    "-0.4%",
    "收藏级",
    "0.0021",
    "#218-CYAN",
    "CERT-4090-STX",
    "2024.03.11",
    "风冷系统状态优秀，适合作为整机高端资产展示标的。",
    "Ada Lovelace",
    "24GB GDDR6X",
    "1 次曾任主",
    "hot",
    "home",
    "cube"
  )

  insertAsset.run(
    "superlight-2-pro",
    "Superlight 2 Pro",
    "mouse",
    "外设资产",
    "标准",
    "职业级无线鼠标",
    159,
    "+1.2%",
    "良好",
    "0.0129",
    "#MOUSE-27",
    "CERT-SP2P-MSE",
    "2024.05.01",
    "外壳和微动磨损控制良好，适合高频流转。",
    "Hero Sensor",
    "N/A",
    "3 次曾任主",
    "hot",
    "home",
    "mouse"
  )

  MARKET_ASSET_SEEDS.forEach((asset) => {
    insertAsset.run(...asset)
  })

  insertAsset.run(
    "dominator-platinum-64gb",
    "Dominator Platinum 64GB",
    "memory",
    "硬件资产",
    "标准",
    "出售中",
    420,
    "上架中",
    "良好",
    "0.0210",
    "#99283-TRD",
    "CERT-DOM-64G",
    "2024.05.04",
    "灯效、颗粒和散热结构完整，适合高端整机资产组合。",
    "DDR5",
    "64GB",
    "当前卖家持有",
    "selling",
    "profile",
    "ram"
  )

  insertAsset.run(
    "rog-thor-1200w",
    "ROG Thor 1200W Platinum",
    "power",
    "硬件资产",
    "标准",
    "已售出",
    285,
    "已完成 2天前",
    "良好",
    "0.0150",
    "#88124-TRD",
    "CERT-THOR-1200",
    "2024.04.12",
    "电源运行稳定，适合记录为已完成历史交易。",
    "ATX 3.0",
    "1200W",
    "已完成交易",
    "sold",
    "profile",
    "power"
  )

  insertAsset.run(
    "cyberboard-r3",
    "CyberBoard R3 E-White",
    "keyboard",
    "外设资产",
    "审核中",
    "预计 4小时",
    850,
    "审核中",
    "良好",
    "0.0110",
    "#77412-TRD",
    "CERT-CBRD-R3",
    "2024.05.29",
    "配色、灯效与机身完整度较高，适合作为高端定制外设交易样本。",
    "Custom Board",
    "N/A",
    "当前卖家持有",
    "reviewing",
    "profile",
    "keyboard"
  )

  const insertCertificate = db.prepare("INSERT INTO certificates (asset_id, title, subtitle, image_key, accent) VALUES (?, ?, ?, ?, ?)")
  insertCertificate.run("rtx-4090-strix-oc", "RTX 4090 FE", "官方认证", "board", "cyan")
  insertCertificate.run("rtx-9090-quantum-arc", "CORE I9 14900K", "极品之作", "chip", "purple")

  const insertMarket = db.prepare("INSERT INTO market_items (asset_id, heat, liquidity, trade_record, bids, verified) VALUES (?, ?, ?, ?, ?, ?)")
  MARKET_ITEM_SEEDS.forEach((item) => {
    insertMarket.run(...item)
  })

  const insertMessage = db.prepare("INSERT INTO messages (title, body, created_at) VALUES (?, ?, ?)")
  insertMessage.run("RTX-9090 Quantum Arc 已完成验真", "系统确认该装备已进入托管流程，预计 12 分钟内更新链上凭证与订单状态。", "2026-05-29 15:20")
  insertMessage.run("CyberBoard R3 E-White 正在审核", "平台风控预计在 4 小时内完成上架审核，你可以在个人中心继续跟进状态变化。", "2026-05-29 14:55")
  insertMessage.run("市场提醒：无畏契约皮肤指数上涨 14.2%", "建议补充热门标的库存或调整上架价格区间，以获得更高成交效率。", "2026-05-29 13:10")

  normalizeTradingData()
}

function migrateUsersTable() {
  const userColumns = new Set(db.prepare("PRAGMA table_info(users)").all().map((column) => column.name))

  if (!userColumns.has("avatar_url")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_url TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("display_name")) {
    db.exec("ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("phone_verified")) {
    db.exec("ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0")
  }
  if (!userColumns.has("openid")) {
    db.exec("ALTER TABLE users ADD COLUMN openid TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("unionid")) {
    db.exec("ALTER TABLE users ADD COLUMN unionid TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("session_key")) {
    db.exec("ALTER TABLE users ADD COLUMN session_key TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("auth_token")) {
    db.exec("ALTER TABLE users ADD COLUMN auth_token TEXT NOT NULL DEFAULT ''")
  }
  if (!userColumns.has("last_login_at")) {
    db.exec("ALTER TABLE users ADD COLUMN last_login_at TEXT NOT NULL DEFAULT ''")
  }

  db.exec(`
    UPDATE users
    SET
      avatar_url = COALESCE(avatar_url, ''),
      display_name = CASE
        WHEN display_name IS NULL OR display_name = '' THEN username
        ELSE display_name
      END,
      phone_verified = COALESCE(phone_verified, 0),
      openid = COALESCE(openid, ''),
      unionid = COALESCE(unionid, ''),
      session_key = COALESCE(session_key, ''),
      auth_token = COALESCE(auth_token, ''),
      last_login_at = COALESCE(last_login_at, '')
  `)
}

function migrateAssetsTable() {
  const assetColumns = new Set(db.prepare("PRAGMA table_info(assets)").all().map((column) => column.name))

  if (!assetColumns.has("owner_user_id")) {
    db.exec("ALTER TABLE assets ADD COLUMN owner_user_id INTEGER NOT NULL DEFAULT 1")
  }
  if (!assetColumns.has("image_url")) {
    db.exec("ALTER TABLE assets ADD COLUMN image_url TEXT NOT NULL DEFAULT ''")
  }
  if (!assetColumns.has("listed_at")) {
    db.exec("ALTER TABLE assets ADD COLUMN listed_at TEXT NOT NULL DEFAULT ''")
  }
  if (!assetColumns.has("sold_at")) {
    db.exec("ALTER TABLE assets ADD COLUMN sold_at TEXT NOT NULL DEFAULT ''")
  }

  db.exec(`
    UPDATE assets
    SET
      owner_user_id = COALESCE(NULLIF(owner_user_id, 0), 1),
      listed_at = COALESCE(listed_at, ''),
      sold_at = COALESCE(sold_at, '')
  `)

  db.exec(`
    UPDATE assets
    SET status = 'listed'
    WHERE list_context = 'market' AND status = 'market'
  `)

  Object.entries(DEFAULT_IMAGE_URLS).forEach(([imageKey, imageUrl]) => {
    db.prepare(`
      UPDATE assets
      SET image_url = ?
      WHERE image_key = ?
        AND (
          image_url IS NULL
          OR image_url = ''
          OR image_url LIKE 'https://lh3.googleusercontent.com/%'
        )
    `).run(imageUrl, imageKey)
  })
}

function migrateAppraisalsTable() {
  const appraisalColumns = new Set(db.prepare("PRAGMA table_info(appraisals)").all().map((column) => column.name))

  if (!appraisalColumns.has("asset_id")) {
    db.exec("ALTER TABLE appraisals ADD COLUMN asset_id TEXT NOT NULL DEFAULT ''")
  }
  if (!appraisalColumns.has("screenshot_path")) {
    db.exec("ALTER TABLE appraisals ADD COLUMN screenshot_path TEXT NOT NULL DEFAULT ''")
  }
  if (!appraisalColumns.has("screenshot_url")) {
    db.exec("ALTER TABLE appraisals ADD COLUMN screenshot_url TEXT NOT NULL DEFAULT ''")
  }
}

function migrateOrdersTable() {
  const orderColumns = new Set(db.prepare("PRAGMA table_info(orders)").all().map((column) => column.name))

  if (!orderColumns.has("buyer_user_id")) {
    db.exec("ALTER TABLE orders ADD COLUMN buyer_user_id INTEGER NOT NULL DEFAULT 1")
  }
  if (!orderColumns.has("seller_user_id")) {
    db.exec("ALTER TABLE orders ADD COLUMN seller_user_id INTEGER NOT NULL DEFAULT 1")
  }

  db.exec(`
    UPDATE orders
    SET
      buyer_user_id = COALESCE(NULLIF(buyer_user_id, 0), 1),
      seller_user_id = COALESCE(NULLIF(seller_user_id, 0), 1)
  `)
}

function migrateListingsTable() {
  const orderColumns = new Set(db.prepare("PRAGMA table_info(orders)").all().map((column) => column.name))
  if (!orderColumns.has("listing_id")) {
    db.exec("ALTER TABLE orders ADD COLUMN listing_id TEXT NOT NULL DEFAULT ''")
  }

  db.exec("CREATE INDEX IF NOT EXISTS idx_listings_asset_status ON listings(asset_id, status)")
  db.exec("CREATE INDEX IF NOT EXISTS idx_listings_seller_status ON listings(seller_user_id, status)")
  db.exec("CREATE INDEX IF NOT EXISTS idx_orders_listing_id ON orders(listing_id)")
}

function normalizeTradingData() {
  const assets = db.prepare("SELECT * FROM assets ORDER BY id").all()
  const latestOrderByAsset = db.prepare(`
    SELECT id, buyer_user_id, seller_user_id, status, created_at
    FROM orders
    WHERE asset_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `)
  const hasListingsByAsset = new Set(
    db.prepare("SELECT DISTINCT asset_id FROM listings").all().map((item) => item.asset_id)
  )
  const insertListing = db.prepare(`
    INSERT INTO listings (
      id, asset_id, seller_user_id, asking_price, status, listed_at, locked_at, sold_at, cancelled_at, lock_order_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)
  const latestListingByAsset = db.prepare(`
    SELECT *
    FROM listings
    WHERE asset_id = ?
    ORDER BY
      CASE status
        WHEN 'active' THEN 4
        WHEN 'locked' THEN 3
        WHEN 'sold' THEN 2
        ELSE 1
      END DESC,
      COALESCE(NULLIF(sold_at, ''), NULLIF(cancelled_at, ''), NULLIF(locked_at, ''), listed_at) DESC,
      id DESC
    LIMIT 1
  `)
  const updateAsset = db.prepare(`
    UPDATE assets
    SET owner_user_id = ?, price = ?, status = ?, list_context = ?, change_text = ?, listed_at = ?, sold_at = ?
    WHERE id = ?
  `)

  assets.forEach((asset) => {
    const latestOrder = latestOrderByAsset.get(asset.id)
    const currentListing = latestListingByAsset.get(asset.id)
    const normalizedAssetStatus = resolveInventoryStatusFromLegacyAsset(asset.status)
    const listingStatus = currentListing ? currentListing.status : resolveListingStatusFromLegacyAsset(asset.status)
    const listedAt = (currentListing && currentListing.listed_at) || asset.listed_at || asset.appraisal_verified_at || (latestOrder && latestOrder.created_at) || new Date().toISOString()
    const soldAt = (currentListing && currentListing.sold_at) || asset.sold_at || (listingStatus === "sold" && latestOrder ? latestOrder.created_at : "")
    const changeText = resolveNormalizedChangeText(asset, normalizedAssetStatus, listingStatus)

    if (!hasListingsByAsset.has(asset.id) && listingStatus) {
      insertListing.run(
        `LST-${asset.id}`,
        asset.id,
        Number(asset.owner_user_id || 1),
        Number(asset.price || 0),
        listingStatus,
        listedAt,
        listingStatus === "locked" ? listedAt : "",
        listingStatus === "sold" ? soldAt : "",
        "",
        latestOrder && latestOrder.status === "pending" ? latestOrder.id : ""
      )
      hasListingsByAsset.add(asset.id)
    }

    updateAsset.run(
      Number(asset.owner_user_id || 1),
      Number((currentListing && currentListing.asking_price) || asset.price || 0),
      normalizedAssetStatus,
      normalizedAssetStatus === "draft" ? "inventory" : "inventory",
      changeText,
      listingStatus ? listedAt : "",
      soldAt,
      asset.id
    )
  })

  const latestListingIdByAsset = db.prepare(`
    SELECT id, asset_id
    FROM listings
    WHERE asset_id = ?
    ORDER BY
      CASE status
        WHEN 'active' THEN 4
        WHEN 'locked' THEN 3
        WHEN 'sold' THEN 2
        ELSE 1
      END DESC,
      COALESCE(NULLIF(sold_at, ''), NULLIF(cancelled_at, ''), NULLIF(locked_at, ''), listed_at) DESC,
      id DESC
    LIMIT 1
  `)
  const updateOrderListing = db.prepare("UPDATE orders SET listing_id = ? WHERE id = ?")
  db.prepare("SELECT id, asset_id, listing_id FROM orders WHERE listing_id = '' OR listing_id IS NULL").all().forEach((order) => {
    const listing = latestListingIdByAsset.get(order.asset_id)
    if (listing) {
      updateOrderListing.run(listing.id, order.id)
    }
  })

  db.prepare(`
    UPDATE orders
    SET status = 'cancelled'
    WHERE (listing_id = '' OR listing_id IS NULL)
      AND status = 'pending'
  `).run()

  db.prepare("SELECT * FROM listings WHERE status = 'active'").all().forEach((listing) => {
    const asset = db.prepare("SELECT * FROM assets WHERE id = ?").get(listing.asset_id)
    if (asset) {
      upsertMarketItem(listing.asset_id, { ...asset, price: listing.asking_price })
    }
  })

  db.exec(`
    DELETE FROM market_items
    WHERE asset_id NOT IN (
      SELECT asset_id
      FROM listings
      WHERE status = 'active'
    )
  `)

  const soldListings = db.prepare("SELECT id FROM listings WHERE status = 'sold'").all()
  soldListings.forEach((listing) => {
    db.prepare(`
      UPDATE orders
      SET status = 'cancelled'
      WHERE listing_id = ?
        AND status = 'pending'
    `).run(listing.id)
  })

  const activeListings = db.prepare("SELECT id FROM listings WHERE status = 'active'").all()
  activeListings.forEach((listing) => {
    db.prepare(`
      UPDATE orders
      SET status = 'cancelled'
      WHERE listing_id = ?
        AND status IN ('pending', 'paid', 'escrow')
    `).run(listing.id)
  })

  const lockedListings = db.prepare("SELECT id, lock_order_id FROM listings WHERE status = 'locked'").all()
  lockedListings.forEach((listing) => {
    db.prepare(`
      UPDATE orders
      SET status = 'cancelled'
      WHERE listing_id = ?
        AND id != ?
        AND status = 'pending'
    `).run(listing.id, listing.lock_order_id || "")
  })
}

function resolveInventoryStatusFromLegacyAsset(status) {
  const normalized = String(status || "").trim()
  if (normalized === "draft") return "draft"
  if (normalized === "reviewing") return "reviewing"
  if (normalized === "sold") return "sold"
  if (ASSET_INVENTORY_STATUSES.has(normalized)) return normalized
  return "verified"
}

function resolveListingStatusFromLegacyAsset(status) {
  const normalized = String(status || "").trim()
  if (normalized === "listed" || normalized === "selling") return "active"
  if (normalized === "locked") return "locked"
  if (normalized === "sold") return "sold"
  return ""
}

function resolveNormalizedChangeText(asset, normalizedAssetStatus, listingStatus) {
  if (listingStatus === "active") return "上架中"
  if (listingStatus === "locked") return "买家待支付"
  if (listingStatus === "sold") return normalizedAssetStatus === "verified" ? "最近成交" : "已完成"
  if (normalizedAssetStatus === "reviewing") return "审核中"
  if (normalizedAssetStatus === "verified") return "待上架"
  return asset.change_text || "待处理"
}

function roundMoney(value) {
  const next = Number(value || 0)
  if (!Number.isFinite(next)) return 0
  return Math.round(next * 100) / 100
}

function roundEth(value) {
  const next = Number(value || 0)
  if (!Number.isFinite(next)) return 0
  return Math.round(next * 10000) / 10000
}

function updateUserWallet(userId, deltaUsd) {
  const safeDeltaUsd = roundMoney(deltaUsd)
  const deltaEth = USD_PER_ETH > 0 ? roundEth(safeDeltaUsd / USD_PER_ETH) : 0
  db.prepare(`
    UPDATE users
    SET
      balance_usd = ROUND(COALESCE(balance_usd, 0) + ?, 2),
      balance_eth = ROUND(COALESCE(balance_eth, 0) + ?, 4)
    WHERE id = ?
  `).run(safeDeltaUsd, deltaEth, userId)
}

function resolveRechargeBonusUsd(amountCny) {
  const value = Number(amountCny || 0)
  if (value >= 1288) return 18
  if (value >= 688) return 8
  if (value >= 388) return 3
  return 0
}

function formatRechargeRecord(record) {
  return {
    id: record.id,
    amountCny: Number(record.amount_cny || 0),
    amountUsd: Number(record.amount_usd || 0),
    bonusUsd: Number(record.bonus_usd || 0),
    creditedUsd: Number(record.credited_usd || 0),
    paymentMethod: record.payment_method,
    status: record.status,
    createdAt: record.created_at,
    paidAt: record.paid_at,
    note: record.note || ""
  }
}

function seedAdminData() {
  const count = db.prepare("SELECT COUNT(*) AS count FROM admin_users").get().count
  if (count > 0) return

  db.prepare(`
    INSERT INTO admin_users (username, password, role, display_name, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    ADMIN_DEFAULT_USERNAME,
    ADMIN_DEFAULT_PASSWORD,
    "super_admin",
    "平台管理员",
    "active",
    new Date().toISOString()
  )
}

function backfillMarketData() {
  const insertAsset = db.prepare(`
    INSERT OR IGNORE INTO assets (
      id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value, template_index,
      appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory, ownership_history, status, list_context, image_key
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `)

  MARKET_ASSET_SEEDS.forEach((asset) => {
    insertAsset.run(...asset)
  })

  const insertMarket = db.prepare(`
    INSERT INTO market_items (asset_id, heat, liquidity, trade_record, bids, verified)
    SELECT ?, ?, ?, ?, ?, ?
    WHERE NOT EXISTS (
      SELECT 1
      FROM market_items
      WHERE asset_id = ?
    )
  `)

  MARKET_ITEM_SEEDS.forEach((item) => {
    insertMarket.run(item[0], item[1], item[2], item[3], item[4], item[5], item[0])
  })
}

function generateAuthToken() {
  return crypto.randomBytes(24).toString("hex")
}

function normalizeDisplayName(profile, user = null) {
  return (
    (profile && typeof profile.nickName === "string" && profile.nickName.trim()) ||
    (profile && typeof profile.displayName === "string" && profile.displayName.trim()) ||
    (user && user.display_name) ||
    (user && user.username) ||
    `微信用户${Date.now().toString().slice(-4)}`
  )
}

function normalizeNickname(profile, user = null) {
  return (
    (profile && typeof profile.nickName === "string" && profile.nickName.trim()) ||
    (profile && typeof profile.nickname === "string" && profile.nickname.trim()) ||
    (user && user.nickname) ||
    normalizeDisplayName(profile, user)
  )
}

function normalizeAvatarUrl(profile, user = null) {
  return (
    (profile && typeof profile.avatarUrl === "string" && profile.avatarUrl.trim()) ||
    (profile && typeof profile.avatar_url === "string" && profile.avatar_url.trim()) ||
    (user && user.avatar_url) ||
    ""
  )
}

function createDefaultGamesForUser(userId) {
  const count = db.prepare("SELECT COUNT(*) AS count FROM user_games WHERE user_id = ?").get(userId).count
  if (count > 0) return

  const stmt = db.prepare("INSERT INTO user_games (user_id, name, active) VALUES (?, ?, ?)")
  DEFAULT_USER_GAMES.forEach((name, index) => {
    stmt.run(userId, name, index === 0 ? 1 : 0)
  })
}

function createWechatUser(sessionInfo, profile) {
  const displayName = normalizeDisplayName(profile)
  const nickname = normalizeNickname(profile)
  const avatarUrl = normalizeAvatarUrl(profile)
  const username = `wx_${crypto.randomBytes(4).toString("hex")}`
  const uid = `WX-${Date.now().toString().slice(-8)}`

  const result = db.prepare(`
    INSERT INTO users (
      username, level, rating, balance_usd, balance_eth, uid, nickname, bio, phone,
      avatar_url, display_name, phone_verified, openid, unionid, session_key, auth_token, last_login_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    username,
    1,
    100,
    0,
    0,
    uid,
    nickname,
    "这个用户还没有填写个人简介。",
    "",
    avatarUrl,
    displayName,
    0,
    sessionInfo.openid,
    sessionInfo.unionid || "",
    sessionInfo.sessionKey || "",
    "",
    new Date().toISOString()
  )

  const userId = Number(result.lastInsertRowid)
  createDefaultGamesForUser(userId)
  return db.prepare("SELECT * FROM users WHERE id = ?").get(userId)
}

function formatSessionUser(user) {
  return {
    id: user.id,
    username: user.username,
    nickname: user.nickname,
    avatarUrl: user.avatar_url,
    displayName: user.display_name,
    phone: user.phone,
    phoneVerified: !!user.phone_verified
  }
}

function formatProfileUser(user, req) {
  const balanceUsd = Number(user.balance_usd || 0)
  const balanceEth = Number(user.balance_eth || 0)
  return {
    ...user,
    balance_usd: Number(balanceUsd.toFixed(2)),
    balance_eth: Number(balanceEth.toFixed(4)),
    balance_cny: Number((balanceUsd * CNY_PER_USD).toFixed(2)),
    avatar_url: toPublicImageUrl(user.avatar_url, req)
  }
}

function getAuthToken(req) {
  const header = req && req.headers ? req.headers.authorization || "" : ""
  const match = /^Bearer\s+(.+)$/i.exec(header)
  return match ? match[1].trim() : ""
}

function getAdminToken(req) {
  return getAuthToken(req)
}

function getCurrentAdmin(req, required = false) {
  const token = getAdminToken(req)

  if (!token) {
    if (required) {
      throw Object.assign(new Error("Admin unauthorized"), { statusCode: 401 })
    }
    return null
  }

  const session = db.prepare(`
    SELECT s.*, u.username, u.role, u.display_name, u.status AS admin_status
    FROM admin_sessions s
    JOIN admin_users u ON u.id = s.admin_user_id
    WHERE s.token = ?
  `).get(token)

  if (!session || session.status !== "active" || session.admin_status !== "active") {
    if (required) {
      throw Object.assign(new Error("Admin unauthorized"), { statusCode: 401 })
    }
    return null
  }

  if (Date.parse(session.expires_at) <= Date.now()) {
    db.prepare("UPDATE admin_sessions SET status = 'expired' WHERE token = ?").run(token)
    if (required) {
      throw Object.assign(new Error("Admin session expired"), { statusCode: 401 })
    }
    return null
  }

  return {
    id: session.admin_user_id,
    username: session.username,
    role: session.role,
    displayName: session.display_name,
    token
  }
}

function getCurrentUser(req, required = false) {
  const token = getAuthToken(req)

  if (token) {
    const byToken = db.prepare("SELECT * FROM users WHERE auth_token = ?").get(token)
    if (byToken) return byToken
    if (required) {
      throw Object.assign(new Error("Unauthorized"), { statusCode: 401 })
    }
  }

  if (required) {
    throw Object.assign(new Error("Unauthorized"), { statusCode: 401 })
  }

  const fallbackUser = db.prepare("SELECT * FROM users ORDER BY id ASC LIMIT 1").get()
  if (fallbackUser) return fallbackUser

  return null
}

async function exchangeWechatCode(code) {
  if (WECHAT_APP_ID && WECHAT_APP_SECRET) {
    const requestUrl = new URL("https://api.weixin.qq.com/sns/jscode2session")
    requestUrl.searchParams.set("appid", WECHAT_APP_ID)
    requestUrl.searchParams.set("secret", WECHAT_APP_SECRET)
    requestUrl.searchParams.set("js_code", code)
    requestUrl.searchParams.set("grant_type", "authorization_code")

    try {
      const response = await fetch(requestUrl)
      const payload = await response.json()

      if (payload.openid && payload.session_key) {
        return {
          openid: payload.openid,
          unionid: payload.unionid || "",
          sessionKey: payload.session_key,
          mode: "wechat",
          note: "已通过微信 code2session 获取真实 openid / session_key。"
        }
      }

      if (!WECHAT_ALLOW_DEV_FALLBACK) {
        throw new Error(payload.errmsg || "code2session failed")
      }
    } catch (error) {
      if (!WECHAT_ALLOW_DEV_FALLBACK) {
        throw Object.assign(new Error(`WeChat code2session failed: ${error.message}`), { statusCode: 502 })
      }
    }
  }

  return {
    openid: `mock-openid-${code.slice(0, 12)}`,
    unionid: "",
    sessionKey: crypto.randomBytes(16).toString("base64"),
    mode: "development-fallback",
    note: "当前未配置微信 AppID / AppSecret，已回退到本地开发登录模式。"
  }
}

async function getWechatAccessToken() {
  if (!WECHAT_APP_ID || !WECHAT_APP_SECRET) {
    throw Object.assign(new Error("WeChat AppID/AppSecret is not configured"), { statusCode: 400 })
  }

  const now = Date.now()
  if (wechatAccessTokenCache.token && wechatAccessTokenCache.expiresAt > now + 60 * 1000) {
    return wechatAccessTokenCache.token
  }

  const requestUrl = new URL("https://api.weixin.qq.com/cgi-bin/token")
  requestUrl.searchParams.set("grant_type", "client_credential")
  requestUrl.searchParams.set("appid", WECHAT_APP_ID)
  requestUrl.searchParams.set("secret", WECHAT_APP_SECRET)

  const response = await fetch(requestUrl)
  const payload = await response.json()

  if (!payload.access_token) {
    throw Object.assign(new Error(payload.errmsg || "failed to get wechat access token"), { statusCode: 502 })
  }

  wechatAccessTokenCache.token = payload.access_token
  wechatAccessTokenCache.expiresAt = now + Number(payload.expires_in || 7200) * 1000
  return wechatAccessTokenCache.token
}

async function resolveWechatPhoneNumber(body, user) {
  if (body.code) {
    if ((!WECHAT_APP_ID || !WECHAT_APP_SECRET) && WECHAT_ALLOW_DEV_FALLBACK) {
      return body.phoneNumber ? String(body.phoneNumber).trim() : "13800001234"
    }

    const accessToken = await getWechatAccessToken()
    try {
      const response = await fetch(`https://api.weixin.qq.com/wxa/business/getuserphonenumber?access_token=${accessToken}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ code: body.code })
      })
      const payload = await response.json()
      if (payload.phone_info) {
        return payload.phone_info.purePhoneNumber || payload.phone_info.phoneNumber || ""
      }
      throw new Error(payload.errmsg || "failed to fetch phone number from wechat")
    } catch (error) {
      if (WECHAT_ALLOW_DEV_FALLBACK) {
        return body.phoneNumber ? String(body.phoneNumber).trim() : "13800001234"
      }
      throw Object.assign(new Error(error.message), { statusCode: 502 })
    }
  }

  if (body.encryptedData && body.iv) {
    if (!user.session_key) {
      throw Object.assign(new Error("session_key is missing for phone decryption"), { statusCode: 400 })
    }

    const decoded = decryptWechatEncryptedData(body.encryptedData, body.iv, user.session_key)
    return decoded.purePhoneNumber || decoded.phoneNumber || ""
  }

  if (body.phoneNumber) {
    return String(body.phoneNumber).trim()
  }

  return ""
}

function decryptWechatEncryptedData(encryptedData, iv, sessionKey) {
  const decipher = crypto.createDecipheriv(
    "aes-128-cbc",
    Buffer.from(sessionKey, "base64"),
    Buffer.from(iv, "base64")
  )
  decipher.setAutoPadding(true)
  let decoded = decipher.update(encryptedData, "base64", "utf8")
  decoded += decipher.final("utf8")
  return JSON.parse(decoded)
}

function getHealth() {
  return {
    ok: true,
    service: "exchange-backend",
    database: DB_PATH,
    ai: {
      provider: "openai",
      configured: !!OPENAI_API_KEY,
      model: OPENAI_APPRAISAL_MODEL
    },
    wechat: {
      configured: !!(WECHAT_APP_ID && WECHAT_APP_SECRET),
      devFallback: WECHAT_ALLOW_DEV_FALLBACK
    },
    wechatPay: {
      configured: !!(WXPAY_MCH_ID && WXPAY_SERIAL_NO && WXPAY_NOTIFY_URL),
      mchid: WXPAY_MCH_ID ? `${WXPAY_MCH_ID.slice(0, 4)}***` : "",
      notifyUrlConfigured: !!WXPAY_NOTIFY_URL
    }
  }
}

function uploadAvatar({ req, body }) {
  const currentUser = getCurrentUser(req, true)
  const file = body && Array.isArray(body.files) ? body.files[0] : null
  const saved = persistUploadedFile(file, "avatars")
  const avatarUrl = saved.staticPath

  db.prepare("UPDATE users SET avatar_url = ? WHERE id = ?").run(avatarUrl, currentUser.id)

  return {
    uploaded: true,
    fileName: saved.name,
    avatarUrl: toPublicImageUrl(avatarUrl, req)
  }
}

function uploadAppraisalScreenshot({ req, body }) {
  getCurrentUser(req, true)
  const file = body && Array.isArray(body.files) ? body.files[0] : null
  const saved = persistUploadedFile(file, "appraisals")

  return {
    uploaded: true,
    fileName: saved.name,
    size: saved.size,
    screenshotPath: saved.path,
    screenshotUrl: toPublicImageUrl(saved.staticPath, req),
    staticPath: saved.staticPath
  }
}

async function wxLogin({ body }) {
  const code = body && body.code ? String(body.code).trim() : ""
  const profile = body && body.profile ? body.profile : {}

  if (!code) {
    throw Object.assign(new Error("wx.login code is required"), { statusCode: 400 })
  }

  const sessionInfo = await exchangeWechatCode(code)
  let user = db.prepare("SELECT * FROM users WHERE openid = ?").get(sessionInfo.openid)

  if (!user) {
    user = createWechatUser(sessionInfo, profile)
  }

  const displayName = normalizeDisplayName(profile, user)
  const nickname = normalizeNickname(profile, user)
  const avatarUrl = normalizeAvatarUrl(profile, user)
  const authToken = generateAuthToken()

  db.prepare(`
    UPDATE users
    SET
      avatar_url = ?,
      display_name = ?,
      nickname = ?,
      openid = ?,
      unionid = ?,
      session_key = ?,
      auth_token = ?,
      last_login_at = ?
    WHERE id = ?
  `).run(
    avatarUrl,
    displayName,
    nickname,
    sessionInfo.openid,
    sessionInfo.unionid || "",
    sessionInfo.sessionKey || "",
    authToken,
    new Date().toISOString(),
    user.id
  )

  const latestUser = db.prepare("SELECT * FROM users WHERE id = ?").get(user.id)

  return {
    token: authToken,
    loginType: "wechat-mini-program",
    openid: latestUser.openid,
    user: formatSessionUser(latestUser),
    mode: sessionInfo.mode,
    note: sessionInfo.note
  }
}

function getDashboard({ req }) {
  const stats = db.prepare("SELECT * FROM dashboard_stats WHERE id = 1").get()
  const hotAssets = db.prepare(`
    SELECT
      a.id, a.name, a.subtitle, l.asking_price AS price, a.change_text, a.rarity, a.image_key, a.image_url, a.game
    FROM listings l
    JOIN assets a ON a.id = l.asset_id
    WHERE l.status = 'active'
    ORDER BY l.asking_price DESC, l.listed_at DESC
    LIMIT 3
  `).all()
  const market = buildLiveMarketStats()

  return {
    hero: {
      version: "V2.4",
      titleTop: "精密",
      titleAccent: "装备",
      titleBottom: "资产"
    },
    hotAssets: hotAssets.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    })),
    market,
    log: {
      nodeId: stats?.log_node || "0x4829",
      status: stats?.log_status || "同步正常",
      marketCap: stats?.market_cap || "$0.00 USD",
      latency: stats?.latency || "0ms"
    }
  }
}

function getMarket({ req }) {
  const items = db.prepare(`
    SELECT
      a.id, a.owner_user_id, a.name, a.category, a.subtitle, l.asking_price AS price, a.change_text, a.rarity, a.game, a.image_key, a.image_url,
      m.heat, m.liquidity, m.trade_record, m.bids, m.verified
    FROM listings l
    JOIN assets a ON a.id = l.asset_id
    LEFT JOIN market_items m ON m.asset_id = a.id
    WHERE l.status = 'active'
    ORDER BY l.asking_price DESC, l.listed_at DESC
  `).all()

  return {
    categories: ["武器", "皮肤", "账号", "稀有物品"],
    games: ["全部", "CS2", "无畏契约", "Dota 2", "英雄联盟"],
    items: items.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    }))
  }
}

function buildLiveMarketStats() {
  const marketItems = db.prepare(`
    SELECT
      a.id, a.game, a.category, l.asking_price AS price, a.change_text,
      m.bids, m.heat, m.liquidity
    FROM listings l
    JOIN assets a ON a.id = l.asset_id
    LEFT JOIN market_items m ON m.asset_id = a.id
    WHERE l.status = 'active'
    ORDER BY l.asking_price DESC, l.listed_at DESC
  `).all()

  const recentOrders = db.prepare(`
    SELECT o.asset_id, o.amount_cny, o.status, o.created_at, a.game, a.category
    FROM orders o
    LEFT JOIN assets a ON a.id = o.asset_id
    WHERE o.status NOT IN ('cancelled', 'refunded')
    ORDER BY o.created_at DESC
  `).all()

  const dominantMarket = resolveDominantMarket(marketItems, recentOrders)
  const weightedChange = resolveWeightedMarketChange(marketItems, recentOrders)
  const volume24h = resolve24hVolume(recentOrders)
  const chart = build7DayMarketChart(recentOrders, marketItems)

  return {
    category: dominantMarket.title,
    change: Number(weightedChange.toFixed(1)),
    period: "近7日",
    signal: weightedChange > 1 ? "看涨" : weightedChange < -1 ? "看跌" : "震荡",
    focusLabel: dominantMarket.focusLabel,
    volume: formatCompactNumber(volume24h),
    chart
  }
}

function resolveDominantMarket(marketItems, recentOrders) {
  const gameScores = new Map()
  const categoryScores = new Map()

  marketItems.forEach((item) => {
    const weight = Math.max(Number(item.bids || 0), 1)
    const game = String(item.game || "综合市场")
    const category = String(item.category || "weapon")
    gameScores.set(game, (gameScores.get(game) || 0) + weight)
    categoryScores.set(category, (categoryScores.get(category) || 0) + weight)
  })

  recentOrders.forEach((item) => {
    const weight = Math.max(Number(item.amount_cny || 0) / 1000, 1)
    const game = String(item.game || "综合市场")
    const category = String(item.category || "weapon")
    gameScores.set(game, (gameScores.get(game) || 0) + weight)
    categoryScores.set(category, (categoryScores.get(category) || 0) + weight)
  })

  const topGame = getTopMapKey(gameScores) || "综合市场"
  const topCategory = getTopMapKey(categoryScores) || "weapon"
  return {
    title: `${topGame} ${mapMarketCategoryLabel(topCategory)}`,
    focusLabel: `${topGame} 市场`
  }
}

function resolveWeightedMarketChange(marketItems, recentOrders) {
  let totalWeight = 0
  let weightedSum = 0

  marketItems.forEach((item) => {
    const value = parseMarketChangeValue(item.change_text)
    const weight = Math.max(Number(item.bids || 0), 1)
    weightedSum += value * weight
    totalWeight += weight
  })

  if (totalWeight > 0) {
    return weightedSum / totalWeight
  }

  const last24h = resolveVolumeInRange(recentOrders, 1)
  const last7d = resolveVolumeInRange(recentOrders, 7)
  if (last7d <= 0) return 0
  return Math.max(-99.9, Math.min(99.9, ((last24h / (last7d / 7 || 1)) - 1) * 100))
}

function resolve24hVolume(orders) {
  return resolveVolumeInRange(orders, 1)
}

function resolveVolumeInRange(orders, days) {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000
  return orders.reduce((sum, item) => {
    const time = Date.parse(item.created_at || "")
    if (!time || time < cutoff) return sum
    return sum + Number(item.amount_cny || 0)
  }, 0)
}

function build7DayMarketChart(orders, marketItems) {
  const today = new Date()
  const labels = []
  const values = []

  for (let offset = 6; offset >= 0; offset -= 1) {
    const day = new Date(today)
    day.setHours(0, 0, 0, 0)
    day.setDate(day.getDate() - offset)
    const nextDay = new Date(day)
    nextDay.setDate(nextDay.getDate() + 1)

    const value = orders.reduce((sum, item) => {
      const time = Date.parse(item.created_at || "")
      if (!time || time < day.getTime() || time >= nextDay.getTime()) return sum
      return sum + Number(item.amount_cny || 0)
    }, 0)

    labels.push(`${day.getMonth() + 1}/${day.getDate()}`)
    values.push(value)
  }

  if (values.every((item) => item <= 0)) {
    const fallback = marketItems
      .slice(0, 7)
      .map((item) => Math.max(Number(item.price || 0) * Math.max(Number(item.bids || 1), 1) * 0.1, 1))
    while (fallback.length < 7) {
      fallback.unshift(fallback[0] || 1)
    }
    return normalizeChartBars(labels, fallback.slice(-7))
  }

  return normalizeChartBars(labels, values)
}

function normalizeChartBars(labels, values) {
  const maxValue = Math.max(...values, 1)
  return values.map((value, index) => ({
    label: labels[index],
    value: Math.round(value),
    height: value <= 0 ? 12 : Math.max(18, Math.min(100, Math.round((value / maxValue) * 100))),
    active: index === values.length - 1
  }))
}

function parseMarketChangeValue(value) {
  const raw = String(value || "")
  const match = raw.match(/-?\d+(\.\d+)?/)
  if (!match) return 0
  const numeric = Number(match[0])
  return Number.isFinite(numeric) ? numeric : 0
}

function getTopMapKey(map) {
  let maxKey = ""
  let maxValue = -Infinity
  for (const [key, value] of map.entries()) {
    if (value > maxValue) {
      maxKey = key
      maxValue = value
    }
  }
  return maxKey
}

function mapMarketCategoryLabel(category) {
  const normalized = String(category || "").toLowerCase()
  if (normalized === "weapon") return "武器"
  if (normalized === "skin") return "皮肤"
  if (normalized === "account") return "账号"
  if (normalized === "rare") return "稀有物品"
  if (normalized === "gpu") return "硬件"
  if (normalized === "mouse") return "外设"
  if (normalized === "memory") return "硬件"
  return "市场"
}

function formatCompactNumber(value) {
  const number = Number(value || 0)
  if (!Number.isFinite(number) || number <= 0) return "0"
  if (number >= 100000000) return `${(number / 100000000).toFixed(1)}亿`
  if (number >= 1000000) return `${(number / 1000000).toFixed(1)}M`
  if (number >= 1000) return `${(number / 1000).toFixed(1)}K`
  return `${Math.round(number)}`
}

function getAppraisals({ req, searchParams }) {
  const currentUser = getCurrentUser(req)
  const limit = Math.min(Number(searchParams.get("limit") || 5), 20)
  const items = db.prepare(`
    SELECT
      a.id, a.asset_id, s.status AS asset_status, a.game, a.item_name, a.skin_name, a.wear_value, a.mode, a.status, a.screenshot_name,
      a.estimated_price_low, a.estimated_price_high, a.reference_price, a.liquidity_score,
      a.authenticity_score, a.rarity_label, a.detected_exterior, a.detected_stickers,
      a.risk_level, a.confidence_label, a.summary, a.report_quote, a.turnaround_text,
      a.created_at, a.completed_at, a.screenshot_path, a.screenshot_url
    FROM appraisals a
    LEFT JOIN assets s ON s.id = a.asset_id
    WHERE a.user_id = ?
    ORDER BY a.created_at DESC
    LIMIT ?
  `).all(currentUser.id, limit)

  return {
    items: items.map(formatAppraisalRecord)
  }
}

async function createAppraisal({ req, body }) {
  const currentUser = getCurrentUser(req)
  const initialPayload = normalizeAppraisalPayload(body || {})
  const analysis = await resolveAppraisalAnalysis(initialPayload)
  const payload = analysis.payload
  const result = analysis.result
  const appraisalId = `APR-${Date.now()}`
  const createdAt = new Date().toISOString()
  const completedAt = createdAt
  const asset = buildInventoryAssetFromAppraisal(currentUser, payload, result, appraisalId, createdAt)

  db.prepare(`
    INSERT INTO appraisals (
      id, user_id, asset_id, game, item_name, skin_name, wear_value, mode, status, screenshot_name, screenshot_path, screenshot_url, screenshot_size,
      estimated_price_low, estimated_price_high, reference_price, liquidity_score, authenticity_score,
      rarity_label, detected_exterior, detected_stickers, risk_level, confidence_label, summary, report_quote,
      turnaround_text, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    appraisalId,
    currentUser.id,
    asset.id,
    payload.game,
    payload.itemName,
    payload.skinName,
    payload.wearValue,
    payload.mode,
    result.status,
    payload.screenshotName,
    payload.screenshotPath,
    payload.screenshotUrl,
    payload.screenshotSize,
    result.priceRange.low,
    result.priceRange.high,
    result.referencePrice,
    result.liquidityScore,
    result.authenticityScore,
    result.rarityLabel,
    result.detectedExterior,
    result.detectedStickers.join(" / "),
    result.riskLevel,
    result.confidenceLabel,
    result.summary,
    result.reportQuote,
    result.turnaroundText,
    createdAt,
    completedAt
  )

  db.prepare(`
    INSERT INTO assets (
      id, owner_user_id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value, template_index,
      appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory, ownership_history, status, list_context, image_key, image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    asset.id,
    asset.ownerUserId,
    asset.name,
    asset.category,
    asset.game,
    asset.rarity,
    asset.subtitle,
    asset.price,
    asset.changeText,
    asset.wearRating,
    asset.wearValue,
    asset.templateIndex,
    asset.appraisalId,
    asset.appraisalVerifiedAt,
    asset.appraisalQuote,
    asset.architecture,
    asset.memory,
    asset.ownershipHistory,
    asset.status,
    asset.listContext,
    asset.imageKey,
    asset.imageUrl
  )

  db.prepare(`
    INSERT INTO messages (title, body, created_at)
    VALUES (?, ?, ?)
  `).run(
    `${payload.itemName} 鉴定完成`,
    `${payload.game} ${payload.itemName} 已生成${payload.mode === "pro" ? "专家" : "标准"}鉴定报告，估值区间约 ¥${result.priceRange.low} - ¥${result.priceRange.high}。`,
    createdAt
  )

  const record = db.prepare("SELECT * FROM appraisals WHERE id = ?").get(appraisalId)

  return {
    created: true,
    appraisal: {
      ...formatAppraisalRecord(record),
      analysisSource: result.analysisSource || "local_rules"
    },
    asset: {
      id: asset.id,
      status: asset.status,
      canList: asset.status === "verified"
    },
    queue: {
      position: payload.mode === "pro" ? 2 : 0,
      turnaroundText: result.turnaroundText
    }
  }
}

function normalizeAppraisalPayload(body) {
  const game = String(body.game || "CS2").trim() || "CS2"
  const mode = body.mode === "pro" ? "pro" : "standard"
  const upload = body.upload || {}
  const itemName = String(body.itemName || inferItemName(upload.name || upload.path || "") || `${game} 未命名装备`).trim()
  const skinName = String(body.skinName || inferSkinName(itemName) || "Factory New").trim()
  const wearValue = String(body.wearValue || inferWearValue(upload.name || "") || "0.00").trim()

  return {
    game,
    mode,
    itemName,
    skinName,
    wearValue,
    screenshotName: String(upload.name || "").trim(),
    screenshotPath: String(upload.serverPath || "").trim(),
    screenshotUrl: String(upload.serverUrl || "").trim(),
    screenshotStaticPath: String(upload.staticPath || "").trim(),
    screenshotSize: Number(upload.size || 0) || 0
  }
}

function inferItemName(raw) {
  const text = String(raw || "")
  if (/howl/i.test(text)) return "M4A4 | Howl"
  if (/dragon/i.test(text)) return "AWP | 巨龙传说"
  if (/doppler/i.test(text)) return "Karambit | Doppler"
  if (/valorant/i.test(text)) return "VALORANT 幻象皮肤"
  return ""
}

function inferSkinName(itemName) {
  const text = String(itemName || "")
  if (/howl/i.test(text)) return "Minimal Wear"
  if (/dragon|巨龙/i.test(text)) return "Factory New"
  if (/doppler/i.test(text)) return "Phase 2"
  return ""
}

function inferWearValue(raw) {
  const match = String(raw || "").match(/(\d\.\d{2,4})/)
  return match ? match[1] : ""
}

async function resolveAppraisalAnalysis(payload) {
  const fallbackResult = buildAppraisalResult(payload)

  if (!OPENAI_API_KEY || !payload.screenshotPath || !fs.existsSync(payload.screenshotPath)) {
    return {
      payload,
      result: {
        ...fallbackResult,
        analysisSource: OPENAI_API_KEY ? "rule_fallback" : "local_rules"
      }
    }
  }

  try {
    const aiOutput = await analyzeAppraisalWithOpenAI(payload)
    const nextPayload = {
      ...payload,
      game: normalizeDetectedGame(aiOutput.game, payload.game),
      itemName: String(aiOutput.itemName || payload.itemName || "").trim() || payload.itemName,
      skinName: String(aiOutput.skinName || payload.skinName || "").trim() || payload.skinName,
      wearValue: normalizeWearValue(aiOutput.wearValue, payload.wearValue)
    }
    const baseResult = buildAppraisalResult(nextPayload)
    return {
      payload: nextPayload,
      result: mergeAiAppraisalResult(baseResult, aiOutput, nextPayload)
    }
  } catch (error) {
    console.error("AI appraisal fallback:", error.message)
    return {
      payload,
      result: {
        ...fallbackResult,
        analysisSource: "rule_fallback"
      }
    }
  }
}

function buildAppraisalResult(payload) {
  const referencePrice = resolveReferencePrice(payload)
  const wearNumber = parseWearValue(payload.wearValue)
  const wearModifier = resolveWearModifier(wearNumber, payload.skinName)
  const modeMultiplier = payload.mode === "pro" ? 1.06 : 1
  const reference = Math.round(referencePrice * wearModifier * modeMultiplier)
  const spreadRatio = payload.mode === "pro" ? 0.06 : 0.1
  const low = Math.max(1, Math.round(reference * (1 - spreadRatio)))
  const high = Math.max(low + 1, Math.round(reference * (1 + spreadRatio)))
  const rarityLabel = resolveRarityLabel(payload.itemName, payload.skinName)
  const detectedExterior = resolveExterior(wearNumber, payload.skinName)
  const detectedStickers = resolveDetectedStickers(payload.itemName, payload.skinName)
  const liquidityScore = resolveLiquidityScore(reference, rarityLabel, payload.game)
  const authenticityScore = resolveAuthenticityScore(payload, detectedStickers)
  const riskLevel = resolveRiskLevel(authenticityScore, wearNumber, payload)
  const confidenceLabel = authenticityScore >= 93 ? "HIGH" : authenticityScore >= 86 ? "MEDIUM" : "CHECK_MANUALLY"
  const turnaroundText = payload.mode === "pro" ? "预计 30 分钟内完成专家复核" : "已完成秒级 AI 鉴定"
  const reportQuote = buildReportQuote(payload, reference, rarityLabel, detectedExterior, authenticityScore)
  const summary = `${payload.game} ${payload.itemName} 已识别为 ${detectedExterior}，当前参考价约 ¥${reference}，流动性评分 ${liquidityScore}/100。`

  return {
    status: payload.mode === "pro" ? "expert_review" : "completed",
    referencePrice: reference,
    priceRange: { low, high },
    liquidityScore,
    authenticityScore,
    rarityLabel,
    detectedExterior,
    detectedStickers,
    riskLevel,
    confidenceLabel,
    summary,
    reportQuote,
    turnaroundText,
    analysisSource: "local_rules"
  }
}

async function analyzeAppraisalWithOpenAI(payload) {
  const imageDataUrl = readImageAsDataUrl(payload.screenshotPath)
  const schema = {
    type: "object",
    additionalProperties: false,
    properties: {
      game: { type: "string" },
      itemName: { type: "string" },
      skinName: { type: "string" },
      wearValue: { type: "string" },
      detectedExterior: { type: "string" },
      detectedStickers: {
        type: "array",
        items: { type: "string" }
      },
      rarityLabel: { type: "string" },
      liquidityScore: { type: "integer" },
      authenticityScore: { type: "integer" },
      riskLevel: { type: "string" },
      confidenceLabel: { type: "string", enum: ["HIGH", "MEDIUM", "CHECK_MANUALLY"] },
      status: { type: "string", enum: ["completed", "expert_review"] },
      referencePrice: { type: "number" },
      priceLow: { type: "number" },
      priceHigh: { type: "number" },
      summary: { type: "string" },
      reportQuote: { type: "string" },
      turnaroundText: { type: "string" }
    },
    required: [
      "game",
      "itemName",
      "skinName",
      "wearValue",
      "detectedExterior",
      "detectedStickers",
      "rarityLabel",
      "liquidityScore",
      "authenticityScore",
      "riskLevel",
      "confidenceLabel",
      "status",
      "referencePrice",
      "priceLow",
      "priceHigh",
      "summary",
      "reportQuote",
      "turnaroundText"
    ]
  }

  const prompt = [
    "你是一个游戏装备交易平台的资深鉴定师。",
    "请根据用户上传的游戏装备截图，识别装备名称、皮肤、磨损/品相、稀有度、贴纸/附件，并给出适合交易平台展示的结构化结果。",
    "如果截图信息不足，请把 status 设为 expert_review，confidenceLabel 设为 CHECK_MANUALLY。",
    "如果用户已填了装备信息，只把它当作辅助线索；以截图视觉信息为主。",
    `用户填写的游戏：${payload.game || "未知"}`,
    `用户填写的装备名：${payload.itemName || "未填写"}`,
    `用户填写的皮肤：${payload.skinName || "未填写"}`,
    `用户填写的磨损：${payload.wearValue || "未填写"}`
  ].join("\n")

  const response = await fetch(`${OPENAI_BASE_URL.replace(/\/$/, "")}/responses`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: OPENAI_APPRAISAL_MODEL,
      input: [
        {
          role: "system",
          content: [
            {
              type: "input_text",
              text: "你输出给后端的内容必须是严格的 JSON，并且字段适合游戏装备鉴定与交易场景。"
            }
          ]
        },
        {
          role: "user",
          content: [
            { type: "input_text", text: prompt },
            { type: "input_image", image_url: imageDataUrl, detail: "high" }
          ]
        }
      ],
      text: {
        format: {
          type: "json_schema",
          name: "appraisal_result",
          strict: true,
          schema
        }
      }
    })
  })

  if (!response.ok) {
    const errorText = await response.text()
    throw new Error(`OpenAI request failed: ${response.status} ${errorText}`)
  }

  const payloadJson = await response.json()
  const rawText = extractResponseJsonText(payloadJson)
  const parsed = JSON.parse(rawText)

  return parsed
}

function readImageAsDataUrl(filePath) {
  const buffer = fs.readFileSync(filePath)
  const ext = path.extname(String(filePath || "")).toLowerCase()
  const mimeType = ext === ".png"
    ? "image/png"
    : ext === ".webp"
      ? "image/webp"
      : ext === ".gif"
        ? "image/gif"
        : "image/jpeg"
  return `data:${mimeType};base64,${buffer.toString("base64")}`
}

function extractResponseJsonText(responseBody) {
  if (responseBody && typeof responseBody.output_text === "string" && responseBody.output_text.trim()) {
    return responseBody.output_text
  }

  const outputs = Array.isArray(responseBody?.output) ? responseBody.output : []
  for (const output of outputs) {
    const contents = Array.isArray(output?.content) ? output.content : []
    for (const content of contents) {
      if (typeof content?.text === "string" && content.text.trim()) {
        return content.text
      }
    }
  }

  throw new Error("OpenAI response did not contain JSON text")
}

function normalizeDetectedGame(value, fallback) {
  const raw = String(value || "").trim()
  if (!raw) return fallback
  const normalized = raw.toLowerCase()
  if (normalized.includes("valorant") || normalized.includes("无畏")) return "VALORANT"
  if (normalized.includes("cs")) return "CS2"
  if (normalized.includes("dota")) return "Dota 2"
  if (normalized.includes("pubg")) return "PUBG"
  return raw
}

function normalizeWearValue(value, fallback) {
  const raw = String(value || "").trim()
  if (!raw) return fallback
  const match = raw.match(/(\d+(?:\.\d+)?)/)
  return match ? match[1] : raw
}

function normalizeAppraisalStatus(status, mode) {
  return status === "expert_review" || mode === "pro" ? "expert_review" : "completed"
}

function normalizeConfidenceLabel(value, fallback) {
  const text = String(value || "").trim().toUpperCase()
  if (text === "HIGH" || text === "MEDIUM" || text === "CHECK_MANUALLY") return text
  return fallback
}

function clampScore(value, fallback, min, max) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric)) return fallback
  return Math.max(min, Math.min(max, Math.round(numeric)))
}

function normalizePrice(value, fallback) {
  const numeric = Number(value)
  if (!Number.isFinite(numeric) || numeric <= 0) return fallback
  return Math.round(numeric)
}

function mergeAiAppraisalResult(baseResult, aiOutput, payload) {
  const referencePrice = normalizePrice(aiOutput.referencePrice, baseResult.referencePrice)
  const low = normalizePrice(aiOutput.priceLow, baseResult.priceRange.low)
  const highCandidate = normalizePrice(aiOutput.priceHigh, baseResult.priceRange.high)
  const high = Math.max(low + 1, highCandidate)
  const detectedStickers = Array.isArray(aiOutput.detectedStickers) && aiOutput.detectedStickers.length
    ? aiOutput.detectedStickers.map((item) => String(item || "").trim()).filter(Boolean)
    : baseResult.detectedStickers

  return {
    ...baseResult,
    status: normalizeAppraisalStatus(aiOutput.status, payload.mode),
    referencePrice,
    priceRange: { low, high },
    liquidityScore: clampScore(aiOutput.liquidityScore, baseResult.liquidityScore, 1, 100),
    authenticityScore: clampScore(aiOutput.authenticityScore, baseResult.authenticityScore, 1, 99),
    rarityLabel: String(aiOutput.rarityLabel || baseResult.rarityLabel).trim() || baseResult.rarityLabel,
    detectedExterior: String(aiOutput.detectedExterior || baseResult.detectedExterior).trim() || baseResult.detectedExterior,
    detectedStickers,
    riskLevel: String(aiOutput.riskLevel || baseResult.riskLevel).trim() || baseResult.riskLevel,
    confidenceLabel: normalizeConfidenceLabel(aiOutput.confidenceLabel, baseResult.confidenceLabel),
    summary: String(aiOutput.summary || baseResult.summary).trim() || baseResult.summary,
    reportQuote: String(aiOutput.reportQuote || baseResult.reportQuote).trim() || baseResult.reportQuote,
    turnaroundText: String(aiOutput.turnaroundText || baseResult.turnaroundText).trim() || baseResult.turnaroundText,
    analysisSource: "openai_vision"
  }
}

function resolveReferencePrice(payload) {
  const key = `${payload.game}|${payload.itemName}`.toLowerCase()
  const priceMap = {
    "cs2|awp | 巨龙传说": 12450,
    "cs2|m4a4 | howl": 9800,
    "cs2|m4a4 | how l": 9800,
    "cs2|karambit | doppler": 5880,
    "valorant|valorant 幻象皮肤": 1899,
    "dota 2|dota 2 未命名装备": 1299,
    "pubg|pubg 未命名装备": 999
  }

  if (priceMap[key]) return priceMap[key]
  if (/dragon|巨龙/i.test(payload.itemName)) return 12450
  if (/howl/i.test(payload.itemName)) return 9800
  if (/doppler/i.test(payload.itemName)) return 5880
  if (/knife|karambit/i.test(payload.itemName)) return 4600
  return 1688
}

function parseWearValue(value) {
  const parsed = Number.parseFloat(String(value || "").replace(/[^\d.]/g, ""))
  if (Number.isNaN(parsed)) return 0.08
  return parsed
}

function resolveWearModifier(wearNumber, skinName) {
  if (/factory new/i.test(skinName) || wearNumber <= 0.07) return 1.15
  if (/minimal wear/i.test(skinName) || wearNumber <= 0.15) return 1.08
  if (/field-tested/i.test(skinName) || wearNumber <= 0.38) return 1
  if (/well-worn/i.test(skinName) || wearNumber <= 0.45) return 0.92
  return 0.84
}

function resolveRarityLabel(itemName, skinName) {
  const text = `${itemName} ${skinName}`
  if (/howl|dragon|doppler/i.test(text)) return "收藏级"
  if (/knife|karambit/i.test(text)) return "高稀有"
  return "标准级"
}

function resolveExterior(wearNumber, skinName) {
  if (/factory new/i.test(skinName) || wearNumber <= 0.07) return "崭新出厂"
  if (/minimal wear/i.test(skinName) || wearNumber <= 0.15) return "略有磨损"
  if (/field-tested/i.test(skinName) || wearNumber <= 0.38) return "久经沙场"
  if (/well-worn/i.test(skinName) || wearNumber <= 0.45) return "破损不堪"
  return "战痕累累"
}

function resolveDetectedStickers(itemName, skinName) {
  const text = `${itemName} ${skinName}`
  const stickers = []
  if (/ibuypower/i.test(text)) stickers.push("iBUYPOWER 全息")
  if (/souvenir|纪念品/i.test(text)) stickers.push("纪念品签名")
  if (/phase 2|p2/i.test(text)) stickers.push("Phase 2 光谱")
  if (stickers.length === 0) stickers.push("未识别到特殊贴纸")
  return stickers
}

function resolveLiquidityScore(referencePrice, rarityLabel, game) {
  let score = game === "CS2" ? 82 : 68
  if (referencePrice > 8000) score -= 6
  if (referencePrice < 3000) score += 7
  if (rarityLabel === "收藏级") score += 4
  return Math.max(60, Math.min(98, score))
}

function resolveAuthenticityScore(payload, detectedStickers) {
  const raw = crypto
    .createHash("sha1")
    .update(`${payload.game}|${payload.itemName}|${payload.skinName}|${payload.wearValue}|${payload.screenshotName}`)
    .digest("hex")
  let score = 84 + (parseInt(raw.slice(0, 2), 16) % 13)
  if (payload.screenshotName) score += 2
  if (detectedStickers[0] !== "未识别到特殊贴纸") score += 1
  return Math.min(99, score)
}

function resolveRiskLevel(authenticityScore, wearNumber, payload) {
  if (!payload.screenshotName) return "中"
  if (authenticityScore < 88 || wearNumber > 0.45) return "中"
  if (payload.mode === "pro") return "低"
  return "低"
}

function buildReportQuote(payload, referencePrice, rarityLabel, detectedExterior, authenticityScore) {
  return `${payload.itemName} 当前识别结果显示为 ${detectedExterior}，稀有度归类为 ${rarityLabel}。综合磨损、市场深度与截图信息后，系统给出约 ${authenticityScore}% 的真伪置信度，建议参考价位约为 ¥${referencePrice}。`
}

function resolveAssetCategory(payload) {
  const name = `${payload.itemName} ${payload.skinName}`.toLowerCase()
  if (/awp|m4|ak|vandal|phantom|knife|karambit|butterfly/.test(name)) return "weapon"
  if (/board|keyboard/.test(name)) return "keyboard"
  if (/ram|memory/.test(name)) return "memory"
  if (/power|psu/.test(name)) return "power"
  if (/mouse/.test(name)) return "mouse"
  return payload.game === "CS2" || payload.game === "VALORANT" ? "weapon" : "skin"
}

function resolveAssetImageKey(payload) {
  const name = `${payload.itemName} ${payload.skinName}`.toLowerCase()
  if (/dragon|巨龙/.test(name)) return "dragon"
  if (/knife|karambit|butterfly/.test(name)) return "knife"
  if (/howl|咆哮/.test(name)) return "howl"
  if (/vandal|phantom/.test(name)) return "board"
  return "howl"
}

function buildInventoryAssetFromAppraisal(currentUser, payload, result, appraisalId, createdAt) {
  return {
    id: `AST-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`,
    ownerUserId: currentUser.id,
    name: payload.itemName,
    category: resolveAssetCategory(payload),
    game: payload.game,
    rarity: result.rarityLabel,
    subtitle: `${payload.skinName} · ${result.detectedExterior}`,
    price: result.referencePrice,
    changeText: result.status === "expert_review" ? "鉴定审核中" : "待上架",
    wearRating: result.detectedExterior,
    wearValue: payload.wearValue,
    templateIndex: `#${appraisalId.slice(-6).toUpperCase()}`,
    appraisalId,
    appraisalVerifiedAt: createdAt,
    appraisalQuote: result.reportQuote,
    architecture: payload.game,
    memory: payload.mode === "pro" ? "专家复核中" : "N/A",
    ownershipHistory: "当前卖家持有",
    status: result.status === "expert_review" ? "reviewing" : "verified",
    listContext: "inventory",
    imageKey: resolveAssetImageKey(payload),
    imageUrl: payload.screenshotStaticPath || payload.screenshotUrl || ""
  }
}

function formatAppraisalRecord(record) {
  return {
    id: record.id,
    assetId: record.asset_id || "",
    assetStatus: record.asset_status || "",
    game: record.game,
    itemName: record.item_name,
    skinName: record.skin_name,
    wearValue: record.wear_value,
    mode: record.mode,
    status: record.status,
    screenshotName: record.screenshot_name,
    screenshotPath: record.screenshot_path || "",
    screenshotUrl: record.screenshot_url || "",
    priceRange: {
      low: record.estimated_price_low,
      high: record.estimated_price_high
    },
    referencePrice: record.reference_price,
    liquidityScore: record.liquidity_score,
    authenticityScore: record.authenticity_score,
    rarityLabel: record.rarity_label,
    detectedExterior: record.detected_exterior,
    detectedStickers: record.detected_stickers ? record.detected_stickers.split(" / ") : [],
    riskLevel: record.risk_level,
    confidenceLabel: record.confidence_label,
    summary: record.summary,
    reportQuote: record.report_quote,
    turnaroundText: record.turnaround_text,
    createdAt: record.created_at,
    completedAt: record.completed_at
  }
}

function getAssetDetail({ params, req }) {
  const assetId = params[1]
  const currentUser = getCurrentUser(req)
  const asset = db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId)

  if (!asset) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 404 })
  }

  const trading = resolveTradingSnapshot(asset, currentUser)
  const owner = db.prepare("SELECT id, username, nickname, display_name FROM users WHERE id = ?").get(
    trading.sellerUserId || asset.owner_user_id
  )
  const detailPrice = trading.activeListing
    ? Number(trading.activeListing.asking_price || asset.price || 0)
    : Number(asset.price || 0)

  return {
    id: asset.id,
    name: asset.name,
    rarity: asset.rarity,
    price: detailPrice,
    subtitle: asset.subtitle,
    imageKey: asset.image_key,
    imageUrl: toPublicImageUrl(asset.image_url, req),
    hardware: {
      wearRating: asset.wear_rating,
      templateIndex: asset.template_index,
      wearValue: asset.wear_value
    },
    report: {
      appraisalId: asset.appraisal_id,
      verifiedAt: asset.appraisal_verified_at,
      quote: asset.appraisal_quote,
      expectedMove: trading.displayStatus === "listed"
        ? "已上架交易"
        : trading.displayStatus === "locked"
          ? "买家待支付"
          : trading.displayStatus === "sold"
            ? "最近已成交"
            : asset.change_text
    },
    specs: {
      architecture: asset.architecture,
      memory: asset.memory,
      ownershipHistory: asset.ownership_history
    },
    trading: {
      status: trading.displayStatus,
      inventoryStatus: asset.status,
      listingStatus: trading.latestListing ? trading.latestListing.status : "",
      listingId: trading.latestListing ? trading.latestListing.id : "",
      listContext: trading.activeListing ? "market" : "inventory",
      isOwner: trading.isOwner,
      canList: trading.canList,
      canBuy: trading.canBuy,
      listedAt: trading.latestListing ? trading.latestListing.listed_at : asset.listed_at || "",
      soldAt: trading.latestListing ? trading.latestListing.sold_at : asset.sold_at || "",
      sellerName: owner ? (owner.display_name || owner.nickname || owner.username) : ""
    }
  }
}

function upsertMarketItem(assetId, asset) {
  const exists = db.prepare("SELECT id FROM market_items WHERE asset_id = ?").get(assetId)
  const heat = Number(asset.price || 0) >= 8000 ? "极高" : Number(asset.price || 0) >= 2000 ? "高" : "稳定"
  const liquidity = Number(asset.price || 0) >= 8000 ? "S" : Number(asset.price || 0) >= 2000 ? "A" : "B+"
  const tradeRecord = asset.ownership_history || "当前卖家持有"
  const bids = Math.max(3, Math.min(36, Math.round(Number(asset.price || 0) / 400)))
  const verified = asset.appraisal_id ? "已鉴定" : "待审核"

  if (exists) {
    db.prepare(`
      UPDATE market_items
      SET heat = ?, liquidity = ?, trade_record = ?, bids = ?, verified = ?
      WHERE asset_id = ?
    `).run(heat, liquidity, tradeRecord, bids, verified, assetId)
    return
  }

  db.prepare(`
    INSERT INTO market_items (asset_id, heat, liquidity, trade_record, bids, verified)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(assetId, heat, liquidity, tradeRecord, bids, verified)
}

function createListing({ params, req, body }) {
  const currentUser = getCurrentUser(req, true)
  const assetId = params[1]
  const asset = db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId)

  if (!asset) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 404 })
  }
  if (asset.owner_user_id !== currentUser.id) {
    throw Object.assign(new Error("Only the owner can list this asset"), { statusCode: 403 })
  }
  if (asset.status === "reviewing") {
    throw Object.assign(new Error("Asset is still under review"), { statusCode: 409 })
  }
  if (asset.status === "draft") {
    throw Object.assign(new Error("Asset is still incomplete"), { statusCode: 409 })
  }
  if (asset.status === "sold") {
    throw Object.assign(new Error("Sold assets cannot be listed again"), { statusCode: 409 })
  }
  const currentListing = getActiveListingByAssetId(assetId)
  if (currentListing && currentListing.status === "active") {
    throw Object.assign(new Error("Asset is already listed"), { statusCode: 409 })
  }
  if (currentListing && currentListing.status === "locked") {
    throw Object.assign(new Error("Asset is locked by an order"), { statusCode: 409 })
  }

  const nextPrice = Number(body?.price || asset.price || 0)
  if (!Number.isFinite(nextPrice) || nextPrice <= 0) {
    throw Object.assign(new Error("Valid listing price is required"), { statusCode: 400 })
  }

  const listedAt = new Date().toISOString()
  const listingId = `LST-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`
  db.prepare(`
    INSERT INTO listings (
      id, asset_id, seller_user_id, asking_price, status, listed_at, locked_at, sold_at, cancelled_at, lock_order_id
    ) VALUES (?, ?, ?, ?, 'active', ?, '', '', '', '')
  `).run(listingId, assetId, currentUser.id, nextPrice, listedAt)
  db.prepare(`
    UPDATE assets
    SET price = ?, status = 'verified', list_context = 'inventory', change_text = ?, listed_at = ?, sold_at = ''
    WHERE id = ?
  `).run(
    nextPrice,
    "上架中",
    listedAt,
    assetId
  )

  const latestAsset = db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId)
  upsertMarketItem(assetId, latestAsset)

  db.prepare(`
    INSERT INTO messages (title, body, created_at)
    VALUES (?, ?, ?)
  `).run(
    `${latestAsset.name} 已上架`,
    `${latestAsset.name} 已进入市场，当前挂售价为 ¥${Math.round(nextPrice)}。`,
    listedAt
  )

  return {
    listed: true,
    asset: getAssetDetail({ params, req })
  }
}

function getProfile({ req }) {
  const currentUser = getCurrentUser(req)
  const user = db.prepare(`
    SELECT
      id, username, level, rating, balance_usd, balance_eth, uid, nickname, bio, phone,
      avatar_url, display_name, phone_verified, openid, unionid, last_login_at
    FROM users
    WHERE id = ?
  `).get(currentUser.id)
  const games = db.prepare("SELECT name, active FROM user_games WHERE user_id = ? ORDER BY id").all(currentUser.id)
  const certificates = db.prepare(`
    SELECT c.title, c.subtitle, c.image_key, c.accent
    FROM certificates c
    ORDER BY c.id
  `).all()
  const selling = db.prepare(`
    SELECT
      l.id, l.asset_id, a.name, a.subtitle, l.asking_price AS price, a.change_text,
      CASE l.status
        WHEN 'active' THEN 'listed'
        WHEN 'locked' THEN 'locked'
        WHEN 'sold' THEN 'sold'
        ELSE 'offline'
      END AS status,
      a.image_key, a.image_url, a.template_index, l.listed_at, l.sold_at
    FROM listings l
    JOIN assets a ON a.id = l.asset_id
    WHERE l.seller_user_id = ?
    ORDER BY
      CASE l.status
        WHEN 'active' THEN 4
        WHEN 'locked' THEN 3
        WHEN 'sold' THEN 2
        ELSE 1
      END DESC,
      COALESCE(NULLIF(l.sold_at, ''), NULLIF(l.locked_at, ''), l.listed_at) DESC
    LIMIT 12
  `).all(currentUser.id)
  const buying = db.prepare(`
    SELECT
      o.id, o.asset_id, o.payment_method, o.amount_cny, o.status, o.created_at,
      a.name, a.image_key, a.image_url, a.template_index
    FROM orders o
    LEFT JOIN assets a ON a.id = o.asset_id
    WHERE o.buyer_user_id = ?
      AND o.status != 'cancelled'
    ORDER BY o.created_at DESC
    LIMIT 12
  `).all(currentUser.id)
  const appraised = db.prepare(`
    SELECT
      a.id, a.asset_id, a.game, a.item_name, a.skin_name, a.wear_value, a.status, a.confidence_label,
      a.estimated_price_low, a.estimated_price_high, a.created_at, s.status AS asset_status,
      (
        SELECT CASE l.status
          WHEN 'active' THEN 'listed'
          WHEN 'locked' THEN 'locked'
          WHEN 'sold' THEN 'sold'
          ELSE ''
        END
        FROM listings l
        WHERE l.asset_id = s.id
        ORDER BY
          CASE l.status
            WHEN 'active' THEN 4
            WHEN 'locked' THEN 3
            WHEN 'sold' THEN 2
            ELSE 1
          END DESC,
          COALESCE(NULLIF(l.sold_at, ''), NULLIF(l.cancelled_at, ''), NULLIF(l.locked_at, ''), l.listed_at) DESC
        LIMIT 1
      ) AS listing_status,
      s.image_key, s.image_url
    FROM appraisals a
    LEFT JOIN assets s ON s.id = a.asset_id
    WHERE a.user_id = ?
    ORDER BY a.created_at DESC
    LIMIT 12
  `).all(currentUser.id)

  return {
    user: formatProfileUser(user, req),
    games,
    certificates,
    listings: selling.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    })),
    buying: buying.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    })),
    appraised: appraised.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    }))
  }
}

function updateProfile({ req, body }) {
  const currentUser = getCurrentUser(req, true)
  const current = db.prepare("SELECT nickname, bio, avatar_url, display_name FROM users WHERE id = ?").get(currentUser.id)

  if (!current) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 })
  }

  const hasNickname = typeof body?.nickname === "string"
  const hasBio = typeof body?.bio === "string"
  const hasAvatar = typeof body?.avatarUrl === "string" && body.avatarUrl.trim() !== ""
  const hasDisplayName = typeof body?.displayName === "string" && body.displayName.trim() !== ""
  const hasGames = Array.isArray(body?.games)

  if (!hasNickname && !hasBio && !hasAvatar && !hasDisplayName && !hasGames) {
    throw Object.assign(new Error("No profile fields to update"), { statusCode: 400 })
  }

  const nextNickname = hasNickname ? String(body.nickname).trim() : current.nickname
  const nextBio = hasBio ? String(body.bio) : current.bio
  const nextAvatarUrl = hasAvatar ? String(body.avatarUrl).trim() : current.avatar_url
  const nextDisplayName = hasDisplayName
    ? String(body.displayName).trim()
    : (hasNickname && nextNickname ? nextNickname : current.display_name)

  if (!nextNickname) {
    throw Object.assign(new Error("nickname is required"), { statusCode: 400 })
  }

  db.prepare(`
    UPDATE users
    SET nickname = ?, bio = ?, avatar_url = ?, display_name = ?
    WHERE id = ?
  `).run(
    nextNickname,
    nextBio,
    nextAvatarUrl,
    nextDisplayName,
    currentUser.id
  )

  if (hasGames) {
    db.prepare("DELETE FROM user_games WHERE user_id = ?").run(currentUser.id)
    const stmt = db.prepare("INSERT INTO user_games (user_id, name, active) VALUES (?, ?, ?)")
    body.games.forEach((game) => {
      stmt.run(currentUser.id, game.name, game.active ? 1 : 0)
    })
  }

  return getProfile({ req })
}

async function updatePhone({ req, body }) {
  const currentUser = getCurrentUser(req, true)
  const phoneNumber = await resolveWechatPhoneNumber(body || {}, currentUser)

  if (!phoneNumber) {
    throw Object.assign(new Error("phoneNumber is required"), { statusCode: 400 })
  }

  db.prepare("UPDATE users SET phone = ?, phone_verified = 1 WHERE id = ?").run(phoneNumber, currentUser.id)
  return getProfile({ req })
}

function getRechargeHistory({ req }) {
  const currentUser = getCurrentUser(req, true)
  const items = db.prepare(`
    SELECT
      id, amount_cny, amount_usd, bonus_usd, credited_usd,
      payment_method, status, created_at, paid_at, note
    FROM recharge_orders
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT 12
  `).all(currentUser.id)

  return {
    items: items.map(formatRechargeRecord)
  }
}

function createRecharge({ req, body }) {
  const currentUser = getCurrentUser(req, true)
  const amountCny = roundMoney(body?.amountCny)
  const paymentMethod = String(body?.paymentMethod || "wechat").trim()
  const note = String(body?.note || "").trim()

  if (paymentMethod !== "wechat") {
    throw Object.assign(new Error("当前充值仅支持微信支付演示"), { statusCode: 400 })
  }
  if (!Number.isFinite(amountCny) || amountCny < 30 || amountCny > 50000) {
    throw Object.assign(new Error("充值金额需在 30 - 50000 元之间"), { statusCode: 400 })
  }

  const amountUsd = roundMoney(amountCny / CNY_PER_USD)
  const bonusUsd = roundMoney(resolveRechargeBonusUsd(amountCny))
  const creditedUsd = roundMoney(amountUsd + bonusUsd)
  const rechargeId = `RCG-${Date.now()}`
  const createdAt = new Date().toISOString()
  const paidAt = createdAt

  db.prepare(`
    INSERT INTO recharge_orders (
      id, user_id, amount_cny, amount_usd, bonus_usd, credited_usd,
      payment_method, status, created_at, paid_at, note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    rechargeId,
    currentUser.id,
    amountCny,
    amountUsd,
    bonusUsd,
    creditedUsd,
    paymentMethod,
    "paid",
    createdAt,
    paidAt,
    note
  )

  updateUserWallet(currentUser.id, creditedUsd)

  db.prepare(`
    INSERT INTO messages (title, body, created_at)
    VALUES (?, ?, ?)
  `).run(
    "演示充值成功",
    `你的账户已完成一笔 ¥${amountCny.toFixed(2)} 演示充值，到账 $${creditedUsd.toFixed(2)}。${bonusUsd > 0 ? `其中包含 $${bonusUsd.toFixed(2)} 赠送额度。` : ""}`,
    createdAt
  )

  const record = db.prepare("SELECT * FROM recharge_orders WHERE id = ?").get(rechargeId)

  return {
    created: true,
    recharge: formatRechargeRecord(record),
    profile: getProfile({ req })
  }
}

function adminLogin({ body }) {
  const username = String(body?.username || "").trim()
  const password = String(body?.password || "").trim()

  if (!username || !password) {
    throw Object.assign(new Error("username and password are required"), { statusCode: 400 })
  }

  const admin = db.prepare(`
    SELECT id, username, password, role, display_name, status
    FROM admin_users
    WHERE username = ?
  `).get(username)

  if (!admin || admin.status !== "active" || admin.password !== password) {
    throw Object.assign(new Error("Invalid admin credentials"), { statusCode: 401 })
  }

  const token = `adm_${generateAuthToken()}`
  const createdAt = new Date().toISOString()
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString()

  db.prepare(`
    INSERT INTO admin_sessions (admin_user_id, token, status, created_at, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(admin.id, token, "active", createdAt, expiresAt)

  db.prepare("UPDATE admin_users SET last_login_at = ? WHERE id = ?").run(createdAt, admin.id)

  return {
    token,
    admin: {
      id: admin.id,
      username: admin.username,
      role: admin.role,
      displayName: admin.display_name
    },
    expiresAt
  }
}

function getAdminSession({ req }) {
  const admin = getCurrentAdmin(req, true)
  return {
    authenticated: true,
    admin
  }
}

function adminLogout({ req }) {
  const token = getAdminToken(req)
  if (token) {
    db.prepare("UPDATE admin_sessions SET status = 'logged_out' WHERE token = ?").run(token)
  }

  return { loggedOut: true }
}

function getAdminSummary({ req }) {
  assertAdminAuthorized(req)
  const userCount = db.prepare("SELECT COUNT(*) AS count FROM users").get().count
  const assetCount = db.prepare("SELECT COUNT(*) AS count FROM assets").get().count
  const appraisalCount = db.prepare("SELECT COUNT(*) AS count FROM appraisals").get().count
  const pendingOrders = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status != 'paid'").get().count
  const paidOrders = db.prepare("SELECT COUNT(*) AS count FROM orders WHERE status = 'paid'").get().count
  const totalOrderAmount = db.prepare("SELECT COALESCE(SUM(amount_cny), 0) AS total FROM orders").get().total
  const manualReviewCount = db.prepare("SELECT COUNT(*) AS count FROM appraisals WHERE status = 'expert_review'").get().count
  const listedAssetCount = db.prepare("SELECT COUNT(*) AS count FROM listings WHERE status = 'active'").get().count
  const auditLogCount = db.prepare("SELECT COUNT(*) AS count FROM admin_audit_logs").get().count
  const recentLogins = db.prepare(`
    SELECT display_name, nickname, last_login_at
    FROM users
    ORDER BY last_login_at DESC
    LIMIT 5
  `).all()

  return {
    metrics: [
      { key: "users", label: "用户总数", value: userCount, hint: "已注册用户" },
      { key: "assets", label: "商品总数", value: assetCount, hint: `${listedAssetCount} 个可售商品` },
      { key: "appraisals", label: "鉴定记录", value: appraisalCount, hint: `${manualReviewCount} 个待人工审核` },
      { key: "orders", label: "订单流水", value: `¥${Number(totalOrderAmount).toFixed(2)}`, hint: `${paidOrders} 笔已支付 / ${pendingOrders} 笔待处理` }
    ],
    recentLogins,
    governance: {
      auditLogCount
    }
  }
}

function getAdminUsers({ req }) {
  assertAdminAuthorized(req)
  const users = db.prepare(`
    SELECT
      id, username, uid, nickname, display_name, phone, phone_verified, avatar_url,
      level, rating, balance_usd, balance_eth, openid, unionid, last_login_at
    FROM users
    ORDER BY id DESC
  `).all()

  return {
    items: users.map((item) => ({
      ...item,
      avatar_url: toPublicImageUrl(item.avatar_url, req)
    }))
  }
}

function createAdminUser({ req, body }) {
  const admin = assertAdminAuthorized(req)
  const username = String(body?.username || "").trim()
  const nickname = String(body?.nickname || "").trim()
  const displayName = String(body?.display_name || nickname || username).trim()
  const phone = String(body?.phone || "").trim()

  if (!username || !nickname) {
    throw Object.assign(new Error("username and nickname are required"), { statusCode: 400 })
  }

  const exists = db.prepare("SELECT id FROM users WHERE username = ?").get(username)
  if (exists) {
    throw Object.assign(new Error("username already exists"), { statusCode: 400 })
  }

  const uid = `USR-${Date.now().toString().slice(-8)}`
  const result = db.prepare(`
    INSERT INTO users (
      username, level, rating, balance_usd, balance_eth, uid, nickname, bio, phone,
      avatar_url, display_name, phone_verified, openid, unionid, session_key, auth_token, last_login_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    username,
    normalizeAdminNumber(body?.level, 1),
    normalizeAdminNumber(body?.rating, 100),
    0,
    0,
    uid,
    nickname,
    String(body?.bio || "该用户暂未填写简介。").trim(),
    phone,
    String(body?.avatar_url || "").trim(),
    displayName,
    phone ? 1 : 0,
    "",
    "",
    "",
    "",
    ""
  )

  const userId = Number(result.lastInsertRowid)
  createDefaultGamesForUser(userId)
  logAdminAction(admin, "user", userId, "create_user", `创建用户 ${username}`, { username, nickname, display_name: displayName })

  return {
    created: true,
    user: db.prepare(`
      SELECT
        id, username, uid, nickname, display_name, phone, phone_verified, avatar_url,
        level, rating, balance_usd, balance_eth, openid, unionid, last_login_at
      FROM users
      WHERE id = ?
    `).get(userId)
  }
}

function updateAdminUser({ req, body, params }) {
  const admin = assertAdminAuthorized(req)
  const userId = Number(params[1])
  const current = db.prepare("SELECT * FROM users WHERE id = ?").get(userId)
  if (!current) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 })
  }

  const nickname = normalizeAdminText(body?.nickname, current.nickname)
  const displayName = normalizeAdminText(body?.display_name, current.display_name)
  const phone = normalizeAdminText(body?.phone, current.phone)
  const phoneVerified = typeof body?.phone_verified === "boolean" ? (body.phone_verified ? 1 : 0) : current.phone_verified
  const level = normalizeAdminNumber(body?.level, current.level)
  const rating = normalizeAdminNumber(body?.rating, current.rating)
  const balanceUsd = normalizeAdminNumber(body?.balance_usd, current.balance_usd)
  const balanceEth = normalizeAdminNumber(body?.balance_eth, current.balance_eth)

  db.prepare(`
    UPDATE users
    SET nickname = ?, display_name = ?, phone = ?, phone_verified = ?, level = ?, rating = ?, balance_usd = ?, balance_eth = ?
    WHERE id = ?
  `).run(nickname, displayName, phone, phoneVerified, level, rating, balanceUsd, balanceEth, userId)

  logAdminAction(
    admin,
    "user",
    userId,
    "update_profile",
    `更新用户 ${current.username} 的资料信息`,
    {
      before: {
        nickname: current.nickname,
        display_name: current.display_name,
        phone: current.phone,
        phone_verified: current.phone_verified,
        level: current.level,
        rating: current.rating,
        balance_usd: current.balance_usd,
        balance_eth: current.balance_eth
      },
      after: {
        nickname,
        display_name: displayName,
        phone,
        phone_verified: phoneVerified,
        level,
        rating,
        balance_usd: balanceUsd,
        balance_eth: balanceEth
      }
    }
  )

  return {
    updated: true,
    user: db.prepare(`
      SELECT
        id, username, uid, nickname, display_name, phone, phone_verified, avatar_url,
        level, rating, balance_usd, balance_eth, openid, unionid, last_login_at
      FROM users
      WHERE id = ?
    `).get(userId)
  }
}

function deleteAdminUser({ req, params }) {
  const admin = assertAdminAuthorized(req)
  const userId = Number(params[1])
  const current = db.prepare("SELECT id, username FROM users WHERE id = ?").get(userId)
  if (!current) {
    throw Object.assign(new Error("User not found"), { statusCode: 404 })
  }

  db.prepare("DELETE FROM users WHERE id = ?").run(userId)
  logAdminAction(admin, "user", userId, "delete_user", `删除用户 ${current.username}`, {})
  return { deleted: true, id: userId }
}

function getAdminAssets({ req }) {
  assertAdminAuthorized(req)
  const assets = db.prepare(`
    SELECT
      id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value,
      template_index, appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory,
      ownership_history, status, list_context, image_key, image_url
    FROM assets
    ORDER BY price DESC, id DESC
  `).all()

  return {
    items: assets.map((item) => ({
      ...item,
      image_url: toPublicImageUrl(item.image_url, req)
    }))
  }
}

function createAdminAsset({ req, body }) {
  const admin = assertAdminAuthorized(req)
  const id = String(body?.id || `asset-${Date.now()}`).trim()
  const name = String(body?.name || "").trim()

  if (!id || !name) {
    throw Object.assign(new Error("id and name are required"), { statusCode: 400 })
  }

  const exists = db.prepare("SELECT id FROM assets WHERE id = ?").get(id)
  if (exists) {
    throw Object.assign(new Error("asset id already exists"), { statusCode: 400 })
  }

  const price = normalizeAdminNumber(body?.price, 0)
  const game = String(body?.game || "CS2").trim()
  const subtitle = String(body?.subtitle || "后台新建商品").trim()
  const rarity = String(body?.rarity || "标准").trim()
  const statusMap = mapAssetAdminStatus(body?.status || "draft", { list_context: "profile", moderation_status: "draft" })

  db.prepare(`
    INSERT INTO assets (
      id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value, template_index,
      appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory, ownership_history, status, list_context, image_key, image_url
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name,
    String(body?.category || "weapon").trim(),
    game,
    rarity,
    subtitle,
    price,
    String(body?.change_text || "新建").trim(),
    String(body?.wear_rating || "待鉴定").trim(),
    String(body?.wear_value || "0").trim(),
    String(body?.template_index || `#${Date.now().toString().slice(-6)}`).trim(),
    "",
    "",
    String(body?.appraisal_quote || "后台创建商品，待补充说明。").trim(),
    String(body?.architecture || "N/A").trim(),
    String(body?.memory || "N/A").trim(),
    String(body?.ownership_history || "后台创建").trim(),
    statusMap.saleStatus,
    statusMap.listContext,
    String(body?.image_key || "dragon").trim(),
    String(body?.image_url || "").trim()
  )

  logAdminAction(admin, "asset", id, "create_asset", `创建商品 ${name}`, { id, name, price, game })
  return {
    created: true,
    asset: db.prepare("SELECT * FROM assets WHERE id = ?").get(id)
  }
}

function updateAdminAsset({ req, body, params }) {
  const admin = assertAdminAuthorized(req)
  const assetId = params[1]
  const current = db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId)
  if (!current) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 404 })
  }

  const hasStatusUpdate = typeof body?.status === "string" && String(body.status).trim()
  const mappedStatus = hasStatusUpdate
    ? mapAssetAdminStatus(body?.status || current.status, current)
    : {
        saleStatus: current.status,
        listContext: current.list_context,
        moderationStatus: current.moderation_status || "approved"
      }
  const nextPrice = normalizeAdminNumber(body?.price, current.price)
  const nextQuote = normalizeAdminText(body?.appraisal_quote, current.appraisal_quote)

  db.prepare(`
    UPDATE assets
    SET
      name = ?, game = ?, rarity = ?, subtitle = ?, price = ?, status = ?, list_context = ?,
      appraisal_quote = ?, ownership_history = ?, image_url = COALESCE(?, image_url)
    WHERE id = ?
  `).run(
    normalizeAdminText(body?.name, current.name),
    normalizeAdminText(body?.game, current.game),
    normalizeAdminText(body?.rarity, current.rarity),
    normalizeAdminText(body?.subtitle, current.subtitle),
    nextPrice,
    mappedStatus.saleStatus,
    mappedStatus.listContext,
    nextQuote,
    normalizeAdminText(body?.ownership_history, current.ownership_history),
    body?.image_url ? String(body.image_url).trim() : null,
    assetId
  )

  logAdminAction(
    admin,
    "asset",
    assetId,
    "change_sale_status",
    `更新商品 ${current.name} 的售卖状态为 ${mappedStatus.saleStatus}`,
    {
      before: {
        status: current.status,
        list_context: current.list_context,
        price: current.price,
        appraisal_quote: current.appraisal_quote
      },
      after: {
        status: mappedStatus.saleStatus,
        list_context: mappedStatus.listContext,
        moderation_status: mappedStatus.moderationStatus,
        price: nextPrice,
        appraisal_quote: nextQuote
      }
    }
  )

  return {
    updated: true,
    asset: db.prepare("SELECT * FROM assets WHERE id = ?").get(assetId)
  }
}

function deleteAdminAsset({ req, params }) {
  const admin = assertAdminAuthorized(req)
  const assetId = params[1]
  const current = db.prepare("SELECT id, name FROM assets WHERE id = ?").get(assetId)
  if (!current) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 404 })
  }

  db.prepare("DELETE FROM assets WHERE id = ?").run(assetId)
  logAdminAction(admin, "asset", assetId, "delete_asset", `删除商品 ${current.name}`, {})
  return { deleted: true, id: assetId }
}

function getAdminAppraisals({ req }) {
  assertAdminAuthorized(req)
  const items = db.prepare(`
    SELECT
      a.id, a.user_id, u.display_name, u.nickname, a.game, a.item_name, a.skin_name, a.wear_value,
      a.mode, a.status, a.screenshot_name, a.screenshot_url, a.estimated_price_low,
      a.estimated_price_high, a.reference_price, a.liquidity_score, a.authenticity_score,
      a.rarity_label, a.detected_exterior, a.detected_stickers, a.risk_level,
      a.confidence_label, a.summary, a.report_quote, a.turnaround_text, a.created_at, a.completed_at
    FROM appraisals a
    JOIN users u ON u.id = a.user_id
    ORDER BY a.created_at DESC
  `).all()

  return { items }
}

function createAdminAppraisal({ req, body }) {
  const admin = assertAdminAuthorized(req)
  const userId = normalizeAdminNumber(body?.user_id, 1)
  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(userId)
  if (!user) {
    throw Object.assign(new Error("User not found"), { statusCode: 400 })
  }

  const payload = normalizeAppraisalPayload({
    ...body,
    upload: {
      name: body?.screenshot_name || "",
      serverPath: body?.screenshot_path || "",
      serverUrl: body?.screenshot_url || "",
      size: body?.screenshot_size || 0
    }
  })
  const result = buildAppraisalResult(payload)
  const appraisalId = String(body?.id || `APR-${Date.now()}`).trim()
  const createdAt = new Date().toISOString()

  db.prepare(`
    INSERT INTO appraisals (
      id, user_id, game, item_name, skin_name, wear_value, mode, status, screenshot_name, screenshot_path, screenshot_url, screenshot_size,
      estimated_price_low, estimated_price_high, reference_price, liquidity_score, authenticity_score,
      rarity_label, detected_exterior, detected_stickers, risk_level, confidence_label, summary, report_quote,
      turnaround_text, created_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    appraisalId,
    userId,
    payload.game,
    payload.itemName,
    payload.skinName,
    payload.wearValue,
    payload.mode,
    result.status,
    payload.screenshotName,
    payload.screenshotPath,
    payload.screenshotUrl,
    payload.screenshotSize,
    result.priceRange.low,
    result.priceRange.high,
    result.referencePrice,
    result.liquidityScore,
    result.authenticityScore,
    result.rarityLabel,
    result.detectedExterior,
    result.detectedStickers.join(" / "),
    result.riskLevel,
    result.confidenceLabel,
    result.summary,
    result.reportQuote,
    result.turnaroundText,
    createdAt,
    createdAt
  )

  logAdminAction(admin, "appraisal", appraisalId, "create_appraisal", `创建鉴定单 ${appraisalId}`, { user_id: userId, item_name: payload.itemName })
  return { created: true, appraisal: db.prepare("SELECT * FROM appraisals WHERE id = ?").get(appraisalId) }
}

function updateAdminAppraisal({ req, body, params }) {
  const admin = assertAdminAuthorized(req)
  const appraisalId = params[1]
  const current = db.prepare("SELECT * FROM appraisals WHERE id = ?").get(appraisalId)
  if (!current) {
    throw Object.assign(new Error("Appraisal not found"), { statusCode: 404 })
  }

  const mapped = mapAppraisalAdminStatus(body?.status || current.status)
  const nextSummary = normalizeAdminText(body?.summary, current.summary)
  const nextRiskLevel = normalizeAdminText(body?.risk_level, current.risk_level)

  db.prepare(`
    UPDATE appraisals
    SET status = ?, risk_level = ?, confidence_label = ?, summary = ?, report_quote = ?, turnaround_text = ?, completed_at = ?
    WHERE id = ?
  `).run(
    mapped.status,
    nextRiskLevel,
    normalizeAdminText(body?.confidence_label, current.confidence_label),
    nextSummary,
    normalizeAdminText(body?.report_quote, current.report_quote),
    normalizeAdminText(body?.turnaround_text, current.turnaround_text),
    new Date().toISOString(),
    appraisalId
  )

  logAdminAction(
    admin,
    "appraisal",
    appraisalId,
    "review_appraisal",
    `审核鉴定单 ${appraisalId}，结果为 ${mapped.reviewStatus}`,
    {
      before: {
        status: current.status,
        risk_level: current.risk_level,
        summary: current.summary
      },
      after: {
        status: mapped.status,
        review_status: mapped.reviewStatus,
        risk_level: nextRiskLevel,
        summary: nextSummary
      }
    }
  )

  return {
    updated: true,
    appraisal: db.prepare("SELECT * FROM appraisals WHERE id = ?").get(appraisalId)
  }
}

function deleteAdminAppraisal({ req, params }) {
  const admin = assertAdminAuthorized(req)
  const appraisalId = params[1]
  const current = db.prepare("SELECT id FROM appraisals WHERE id = ?").get(appraisalId)
  if (!current) {
    throw Object.assign(new Error("Appraisal not found"), { statusCode: 404 })
  }

  db.prepare("DELETE FROM appraisals WHERE id = ?").run(appraisalId)
  logAdminAction(admin, "appraisal", appraisalId, "delete_appraisal", `删除鉴定单 ${appraisalId}`, {})
  return { deleted: true, id: appraisalId }
}

function getAdminOrders({ req }) {
  assertAdminAuthorized(req)
  const items = db.prepare(`
    SELECT
      o.id, o.asset_id, a.name AS asset_name, o.payment_method, o.amount_cny, o.status, o.created_at
    FROM orders o
    LEFT JOIN assets a ON a.id = o.asset_id
    ORDER BY o.created_at DESC
  `).all()

  return { items }
}

function createAdminOrder({ req, body }) {
  const admin = assertAdminAuthorized(req)
  const assetId = String(body?.asset_id || body?.assetId || "").trim()
  const asset = db.prepare("SELECT id, name, price FROM assets WHERE id = ?").get(assetId)
  if (!asset) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 400 })
  }

  const orderId = String(body?.id || `ORD-${Date.now()}`).trim()
  const amountCny = normalizeAdminNumber(body?.amount_cny, Math.round(asset.price * 100) / 100)
  const status = mapOrderAdminStatus(body?.status || "pending")

  db.prepare(`
    INSERT INTO orders (id, asset_id, payment_method, amount_cny, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    assetId,
    String(body?.payment_method || "wechat").trim(),
    amountCny,
    status,
    new Date().toISOString()
  )

  logAdminAction(admin, "order", orderId, "create_order", `创建订单 ${orderId}`, { asset_id: assetId, amount_cny: amountCny, status })
  return { created: true, order: db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) }
}

function updateAdminOrder({ req, body, params }) {
  const admin = assertAdminAuthorized(req)
  const orderId = params[1]
  const current = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId)
  if (!current) {
    throw Object.assign(new Error("Order not found"), { statusCode: 404 })
  }

  const nextStatus = mapOrderAdminStatus(body?.status || current.status)
  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(nextStatus, orderId)

  logAdminAction(
    admin,
    "order",
    orderId,
    "change_order_status",
    `更新订单 ${orderId} 状态为 ${nextStatus}`,
    {
      before: { status: current.status },
      after: { status: nextStatus }
    }
  )

  return {
    updated: true,
    order: db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId)
  }
}

function deleteAdminOrder({ req, params }) {
  const admin = assertAdminAuthorized(req)
  const orderId = params[1]
  const current = db.prepare("SELECT id FROM orders WHERE id = ?").get(orderId)
  if (!current) {
    throw Object.assign(new Error("Order not found"), { statusCode: 404 })
  }

  db.prepare("DELETE FROM orders WHERE id = ?").run(orderId)
  logAdminAction(admin, "order", orderId, "delete_order", `删除订单 ${orderId}`, {})
  return { deleted: true, id: orderId }
}

function getAdminMessages({ req }) {
  assertAdminAuthorized(req)
  const items = db.prepare("SELECT id, title, body, created_at FROM messages ORDER BY created_at DESC, id DESC").all()
  return { items }
}

function createAdminMessage({ req, body }) {
  const admin = assertAdminAuthorized(req)
  const title = String(body?.title || "").trim()
  const messageBody = String(body?.body || "").trim()

  if (!title || !messageBody) {
    throw Object.assign(new Error("title and body are required"), { statusCode: 400 })
  }

  const createdAt = new Date().toISOString()
  const result = db.prepare("INSERT INTO messages (title, body, created_at) VALUES (?, ?, ?)").run(title, messageBody, createdAt)

  logAdminAction(
    admin,
    "message",
    result.lastInsertRowid,
    "publish_message",
    `发布站内消息《${title}》`,
    {
      title,
      body: messageBody
    }
  )

  return {
    created: true,
    message: db.prepare("SELECT id, title, body, created_at FROM messages WHERE id = ?").get(result.lastInsertRowid)
  }
}

function updateAdminMessage({ req, body, params }) {
  const admin = assertAdminAuthorized(req)
  const messageId = Number(params[1])
  const current = db.prepare("SELECT id, title, body FROM messages WHERE id = ?").get(messageId)
  if (!current) {
    throw Object.assign(new Error("Message not found"), { statusCode: 404 })
  }

  const title = normalizeAdminText(body?.title, current.title)
  const messageBody = normalizeAdminText(body?.body, current.body)
  db.prepare("UPDATE messages SET title = ?, body = ? WHERE id = ?").run(title, messageBody, messageId)
  logAdminAction(admin, "message", messageId, "update_message", `更新站内消息《${title}》`, { before: current, after: { title, body: messageBody } })

  return {
    updated: true,
    message: db.prepare("SELECT id, title, body, created_at FROM messages WHERE id = ?").get(messageId)
  }
}

function deleteAdminMessage({ req, params }) {
  const admin = assertAdminAuthorized(req)
  const messageId = Number(params[1])
  const current = db.prepare("SELECT id, title FROM messages WHERE id = ?").get(messageId)
  if (!current) {
    throw Object.assign(new Error("Message not found"), { statusCode: 404 })
  }

  db.prepare("DELETE FROM messages WHERE id = ?").run(messageId)
  logAdminAction(admin, "message", messageId, "delete_message", `删除站内消息《${current.title}》`, {})
  return { deleted: true, id: messageId }
}

function normalizeAdminText(value, fallback) {
  if (typeof value !== "string") return fallback
  const next = value.trim()
  return next || fallback
}

function normalizeAdminNumber(value, fallback) {
  const next = Number(value)
  return Number.isFinite(next) ? next : fallback
}

function assertAdminAuthorized(req) {
  return getCurrentAdmin(req, true)
}

function logAdminAction(admin, entityType, entityId, action, summary, detail = {}) {
  db.prepare(`
    INSERT INTO admin_audit_logs (admin_user_id, entity_type, entity_id, action, summary, detail_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    admin.id,
    entityType,
    String(entityId),
    action,
    summary,
    JSON.stringify(detail),
    new Date().toISOString()
  )
}

function ensureAllowedStatus(nextStatus, allowedStatuses, label) {
  if (!allowedStatuses.has(nextStatus)) {
    throw Object.assign(new Error(`${label} status is invalid`), { statusCode: 400 })
  }
}

function mapAssetAdminStatus(nextStatus, current) {
  const normalized = String(nextStatus || "").trim()
  ensureAllowedStatus(normalized, ASSET_SALE_STATUSES, "Asset")

  const listContext = normalized === "listed" ? "market" : normalized === "sold" ? "profile" : current.list_context
  const moderationStatus =
    normalized === "draft" ? "draft" :
    normalized === "listed" ? "approved" :
    normalized === "offline" ? "offline" :
    current.moderation_status || "approved"

  return {
    saleStatus: normalized,
    moderationStatus,
    listContext
  }
}

function mapAppraisalAdminStatus(nextStatus) {
  const normalized = String(nextStatus || "").trim()
  ensureAllowedStatus(normalized, APPRAISAL_REVIEW_STATUSES, "Appraisal")

  if (normalized === "approved") {
    return { status: "completed", reviewStatus: "approved" }
  }
  if (normalized === "rejected") {
    return { status: "rejected", reviewStatus: "rejected" }
  }
  return { status: "expert_review", reviewStatus: "pending_manual_review" }
}

function mapOrderAdminStatus(nextStatus) {
  const normalized = String(nextStatus || "").trim()
  ensureAllowedStatus(normalized, ORDER_WORKFLOW_STATUSES, "Order")
  return normalized
}

function getMessages() {
  const items = db.prepare("SELECT id, title, body, created_at FROM messages ORDER BY id DESC").all()
  return { items }
}

function createOrder({ req, body }) {
  const currentUser = getCurrentUser(req, true)
  const assetId = body?.assetId
  const paymentMethod = String(body?.paymentMethod || "wechat").trim()
  if (!["wechat", "balance"].includes(paymentMethod)) {
    throw Object.assign(new Error("当前仅支持微信支付演示或账户余额支付"), { statusCode: 400 })
  }

  const asset = db.prepare("SELECT id, owner_user_id, price, status, list_context, name FROM assets WHERE id = ?").get(assetId)
  if (!asset) {
    throw Object.assign(new Error("Asset not found"), { statusCode: 404 })
  }
  if (!currentUser) {
    throw Object.assign(new Error("Unauthorized"), { statusCode: 401 })
  }
  const listing = getActiveListingByAssetId(assetId)
  if (!listing || listing.status !== "active") {
    throw Object.assign(new Error("Asset is not available for purchase"), { statusCode: 409 })
  }
  if (listing.seller_user_id === currentUser.id) {
    throw Object.assign(new Error("You cannot buy your own asset"), { statusCode: 409 })
  }

  const orderId = `ORD-${Date.now()}`
  const amountUsd = roundMoney(Number(listing.asking_price || asset.price || 0))
  const amountCny = roundMoney(amountUsd * CNY_PER_USD)
  const lockAt = new Date().toISOString()
  const lockResult = db.prepare(`
    UPDATE listings
    SET status = 'locked', locked_at = ?, lock_order_id = ?
    WHERE id = ? AND status = 'active'
  `).run(lockAt, orderId, listing.id)
  if (!lockResult.changes) {
    throw Object.assign(new Error("Asset is not available for purchase"), { statusCode: 409 })
  }
  if (paymentMethod === "balance") {
    const buyer = db.prepare("SELECT balance_usd FROM users WHERE id = ?").get(currentUser.id)
    if (!buyer || Number(buyer.balance_usd || 0) < amountUsd) {
      db.prepare(`
        UPDATE listings
        SET status = 'active', locked_at = '', lock_order_id = ''
        WHERE id = ?
      `).run(listing.id)
      throw Object.assign(new Error("账户余额不足"), { statusCode: 409 })
    }
  }

  db.prepare("UPDATE assets SET price = ?, change_text = '买家待支付' WHERE id = ?").run(amountUsd, assetId)
  db.prepare(`
    INSERT INTO orders (id, asset_id, listing_id, buyer_user_id, seller_user_id, payment_method, amount_cny, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    orderId,
    assetId,
    listing.id,
    currentUser.id,
    Number(listing.seller_user_id || asset.owner_user_id || 1),
    paymentMethod,
    amountCny,
    "pending",
    new Date().toISOString()
  )

  return {
    id: orderId,
    assetId,
    listingId: listing.id,
    paymentMethod,
    amountCny,
    status: "pending"
  }
}

function payOrder({ params, req }) {
  const orderId = params[1]
  const currentUser = getCurrentUser(req, true)
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId)
  if (!order) {
    throw Object.assign(new Error("Order not found"), { statusCode: 404 })
  }
  if (order.buyer_user_id !== currentUser.id) {
    throw Object.assign(new Error("Only the buyer can pay this order"), { statusCode: 403 })
  }
  if (order.status !== "pending") {
    throw Object.assign(new Error("Order is not payable"), { statusCode: 409 })
  }

  const listing = order.listing_id ? db.prepare("SELECT * FROM listings WHERE id = ?").get(order.listing_id) : getLatestListingByAssetId(order.asset_id)
  const paidAt = new Date().toISOString()
  const assetAmountUsd = roundMoney(Number(listing && listing.asking_price ? listing.asking_price : order.amount_cny / CNY_PER_USD))
  if (order.payment_method === "balance") {
    const buyer = db.prepare("SELECT balance_usd FROM users WHERE id = ?").get(currentUser.id)
    if (!buyer || Number(buyer.balance_usd || 0) < assetAmountUsd) {
      throw Object.assign(new Error("账户余额不足"), { statusCode: 409 })
    }
    updateUserWallet(currentUser.id, -assetAmountUsd)
  }

  db.prepare("UPDATE orders SET status = 'paid' WHERE id = ?").run(orderId)
  if (listing) {
    db.prepare(`
      UPDATE listings
      SET status = 'sold', sold_at = ?, lock_order_id = ?
      WHERE id = ?
    `).run(paidAt, orderId, listing.id)
  }
  updateUserWallet(order.seller_user_id, assetAmountUsd)
  db.prepare(`
    UPDATE assets
    SET owner_user_id = ?, status = 'verified', list_context = 'inventory', change_text = '最近成交', sold_at = ?, price = ?
    WHERE id = ?
  `).run(currentUser.id, paidAt, assetAmountUsd, order.asset_id)
  db.prepare(`
    INSERT INTO messages (title, body, created_at)
    VALUES (?, ?, ?)
  `).run(
    "订单支付成功",
    `订单 ${orderId} 已完成支付，平台正在同步托管与鉴定凭证。`,
    paidAt
  )

  return {
    id: orderId,
    status: "paid"
  }
}
