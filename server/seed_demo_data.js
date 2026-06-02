const path = require("node:path")
const { DatabaseSync } = require("node:sqlite")

const DB_PATH = path.join(__dirname, "data", "exchange.db")
const db = new DatabaseSync(DB_PATH)
db.exec("PRAGMA foreign_keys = ON;")

const baseNow = new Date("2026-05-31T12:30:00+08:00")

function isoDaysAgo(days, hour = 12, minute = 0) {
  const date = new Date(baseNow)
  date.setDate(date.getDate() - days)
  date.setHours(hour, minute, 0, 0)
  return date.toISOString()
}

function textDaysAgo(days, hour = 12, minute = 0) {
  const date = new Date(baseNow)
  date.setDate(date.getDate() - days)
  date.setHours(hour, minute, 0, 0)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  const hh = String(date.getHours()).padStart(2, "0")
  const mm = String(date.getMinutes()).padStart(2, "0")
  return `${y}-${m}-${d} ${hh}:${mm}`
}

function run() {
  const demoUserIds = [101, 102, 103]
  const demoAssetIds = [
    "demo-awp-asiimov",
    "demo-ak47-fire-serpent",
    "demo-butterfly-fade",
    "demo-phantom-ion",
    "demo-vandal-prime",
    "demo-dragon-lore-souvenir"
  ]
  const demoOrderPrefix = "DEMO-ORD-"
  const demoAppraisalPrefix = "DEMO-APR-"
  const demoMessagePrefix = "[演示]"

  try {
    db.exec("BEGIN")
    db.prepare("DELETE FROM market_items WHERE asset_id IN (?, ?, ?, ?, ?, ?)").run(...demoAssetIds)
    db.prepare("DELETE FROM orders WHERE id LIKE ?").run(`${demoOrderPrefix}%`)
    db.prepare("DELETE FROM appraisals WHERE id LIKE ?").run(`${demoAppraisalPrefix}%`)
    db.prepare("DELETE FROM messages WHERE title LIKE ?").run(`${demoMessagePrefix}%`)
    db.prepare("DELETE FROM assets WHERE id IN (?, ?, ?, ?, ?, ?)").run(...demoAssetIds)
    db.prepare("DELETE FROM user_games WHERE user_id IN (?, ?, ?)").run(...demoUserIds)
    db.prepare("DELETE FROM users WHERE id IN (?, ?, ?)").run(...demoUserIds)

    const insertUser = db.prepare(`
      INSERT INTO users (
        id, username, level, rating, balance_usd, balance_eth, uid, nickname, bio, phone,
        avatar_url, display_name, phone_verified, openid, unionid, session_key, auth_token, last_login_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    ;[
      [
        101, "demo_seller_alpha", 29, 97.2, 3800, 0.52, "DM-SELL-001", "夜航星", "主做 CS2 稀有皮肤与高端刀类交易。",
        "13900001111", "", "夜航星", 1, "", "", "", "", isoDaysAgo(0, 10, 12)
      ],
      [
        102, "demo_seller_beta", 24, 95.4, 2650, 0.18, "DM-SELL-002", "霓虹切片", "长期挂售无畏契约与 CS2 热门资产。",
        "13900002222", "", "霓虹切片", 1, "", "", "", "", isoDaysAgo(1, 20, 16)
      ],
      [
        103, "demo_collector", 33, 99.1, 12800, 1.26, "DM-BUY-003", "馆藏局", "偏好收藏纪念品级与高溢价刀类。",
        "13900003333", "", "馆藏局", 1, "", "", "", "", isoDaysAgo(2, 21, 45)
      ]
    ].forEach((row) => insertUser.run(...row))

    const insertGame = db.prepare("INSERT INTO user_games (user_id, name, active) VALUES (?, ?, ?)")
    ;[
      [101, "CS2", 1], [101, "无畏契约", 0], [101, "Dota 2", 0], [101, "英雄联盟", 0],
      [102, "CS2", 1], [102, "无畏契约", 1], [102, "Dota 2", 0], [102, "英雄联盟", 0],
      [103, "CS2", 1], [103, "无畏契约", 1], [103, "Dota 2", 0], [103, "英雄联盟", 0]
    ].forEach((row) => insertGame.run(...row))

    const insertAsset = db.prepare(`
      INSERT INTO assets (
        id, name, category, game, rarity, subtitle, price, change_text, wear_rating, wear_value, template_index,
        appraisal_id, appraisal_verified_at, appraisal_quote, architecture, memory, ownership_history, status, list_context, image_key, image_url
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    ;[
      [
        "demo-awp-asiimov", "AWP | 二西莫夫", "weapon", "CS2", "隐秘", "久经沙场 · 热门成交款", 2680, "+4.2%",
        "久经沙场", "0.1812", "#ASI-204", "CERT-DEMO-AWP-01", "2026.05.30",
        "花纹与枪身磨损分布均衡，属于近期高频成交的标准热门标的。", "Source 2", "N/A", "2 次曾任主", "listed", "market", "howl", "/static/items/howl.png"
      ],
      [
        "demo-ak47-fire-serpent", "AK-47 | 火蛇", "weapon", "CS2", "隐秘", "略有磨损 · 收藏向", 7350, "+7.8%",
        "略有磨损", "0.0821", "#FIRE-661", "CERT-DEMO-AK-02", "2026.05.29",
        "火蛇图案完整度高，近一周收藏向询单明显增多。", "Source 2", "N/A", "1 次曾任主", "listed", "market", "dragon", "/static/items/dragon.png"
      ],
      [
        "demo-butterfly-fade", "蝴蝶刀 | 渐变之色", "weapon", "CS2", "传奇", "崭新出厂 · 高热度", 12880, "+11.4%",
        "崭新出厂", "0.0088", "#BF-009", "CERT-DEMO-BF-03", "2026.05.31",
        "渐变覆盖率高，属于近期高价成交里最稳定的一档。", "Source 2", "N/A", "可追溯", "listed", "market", "knife", "/static/items/knife.png"
      ],
      [
        "demo-phantom-ion", "Phantom | Ion", "skin", "无畏契约", "典藏", "离子系列 · 热门枪皮", 420, "+3.1%",
        "收藏级", "0.0100", "#ION-VAL-1", "CERT-DEMO-PH-04", "2026.05.28",
        "无畏契约热门枪皮，近 7 日成交热度持续提升。", "VALORANT", "N/A", "1 次曾任主", "listed", "market", "knife", "/static/items/knife.png"
      ],
      [
        "demo-vandal-prime", "Vandal | Prime", "skin", "无畏契约", "超稀有", "Prime 套装 · 高频流通", 399, "+2.6%",
        "收藏级", "0.0100", "#VND-VAL-2", "CERT-DEMO-VN-05", "2026.05.27",
        "Prime 皮肤的成交量稳定，适合作为市场基准观察项。", "VALORANT", "N/A", "3 次曾任主", "listed", "market", "dragon", "/static/items/dragon.png"
      ],
      [
        "demo-dragon-lore-souvenir", "AWP | 巨龙传说（纪念品）", "weapon", "CS2", "传说级", "纪念品版本 · 展示级", 18800, "+15.6%",
        "崭新出厂", "0.0042", "#DL-SVR-99", "CERT-DEMO-DL-06", "2026.05.31",
        "纪念品级巨龙传说，近几日询价和成交都显著走高。", "Source 2", "N/A", "馆藏局持有", "listed", "market", "dragon", "/static/items/dragon.png"
      ]
    ].forEach((row) => insertAsset.run(...row))

    const insertMarket = db.prepare(`
      INSERT INTO market_items (asset_id, heat, liquidity, trade_record, bids, verified)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    ;[
      ["demo-awp-asiimov", "高", "A", "2位所有者", 37, "已鉴定"],
      ["demo-ak47-fire-serpent", "极高", "S", "可追溯", 22, "已鉴定"],
      ["demo-butterfly-fade", "峰值", "S+", "馆藏流转", 41, "已鉴定"],
      ["demo-phantom-ion", "高", "A", "热门枪皮", 58, "已鉴定"],
      ["demo-vandal-prime", "稳定", "A", "高频成交", 49, "已鉴定"],
      ["demo-dragon-lore-souvenir", "爆发", "S+", "纪念品级", 16, "已鉴定"]
    ].forEach((row) => insertMarket.run(...row))

    const insertAppraisal = db.prepare(`
      INSERT INTO appraisals (
        id, user_id, game, item_name, skin_name, wear_value, mode, status, screenshot_name, screenshot_path, screenshot_url, screenshot_size,
        estimated_price_low, estimated_price_high, reference_price, liquidity_score, authenticity_score, rarity_label, detected_exterior,
        detected_stickers, risk_level, confidence_label, summary, report_quote, turnaround_text, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)

    ;[
      [
        "DEMO-APR-001", 101, "CS2", "AK-47", "火蛇", "0.0821", "expert", "completed", "fire-serpent.png", "", "", 0,
        6980, 7580, 7350, 91, 97, "高价值收藏", "略有磨损", "无", "低", "高", "图案完整、价格带稳定，适合高端陈列与交易。",
        "该件资产热度和收藏溢价都很稳定。", "12 分钟内完成", isoDaysAgo(0, 9, 15), isoDaysAgo(0, 9, 27)
      ],
      [
        "DEMO-APR-002", 102, "无畏契约", "Phantom", "Ion", "0.0100", "standard", "completed", "phantom-ion.png", "", "", 0,
        380, 445, 420, 88, 95, "热门枪皮", "收藏级", "无", "低", "高", "近期成交稳定，属于无畏契约市场里的高频款。",
        "该枪皮适合走量，不是纯收藏挂单。", "3 分钟内完成", isoDaysAgo(1, 20, 5), isoDaysAgo(1, 20, 9)
      ],
      [
        "DEMO-APR-003", 103, "CS2", "蝴蝶刀", "渐变之色", "0.0088", "expert", "expert_review", "butterfly-fade.png", "", "", 0,
        12100, 13200, 12880, 93, 98, "高热度刀类", "崭新出厂", "无", "中", "高", "已进入人工复核阶段，预计短时内可完成定级。",
        "高价刀类建议继续走专家复核。", "预计 30 分钟内完成", isoDaysAgo(0, 11, 10), isoDaysAgo(0, 11, 40)
      ],
      [
        "DEMO-APR-004", 101, "CS2", "AWP", "二西莫夫", "0.1812", "standard", "rejected", "awp-asiimov.png", "", "", 0,
        2400, 2780, 2680, 72, 81, "标准流通款", "久经沙场", "无", "中", "中", "提交信息与样本存在轻微偏差，已驳回重新提交。",
        "建议补充更清晰的全图截图。", "已完成", isoDaysAgo(2, 18, 10), isoDaysAgo(2, 18, 22)
      ]
    ].forEach((row) => insertAppraisal.run(...row))

    const insertOrder = db.prepare(`
      INSERT INTO orders (id, asset_id, payment_method, amount_cny, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `)

    ;[
      ["DEMO-ORD-001", "demo-butterfly-fade", "wechat", 12880, "paid", isoDaysAgo(0, 10, 5)],
      ["DEMO-ORD-002", "demo-ak47-fire-serpent", "balance", 7350, "fulfilled", isoDaysAgo(0, 14, 20)],
      ["DEMO-ORD-003", "demo-phantom-ion", "wechat", 420, "paid", isoDaysAgo(1, 16, 15)],
      ["DEMO-ORD-004", "demo-vandal-prime", "alipay", 399, "paid", isoDaysAgo(1, 19, 30)],
      ["DEMO-ORD-005", "demo-awp-asiimov", "wechat", 2680, "paid", isoDaysAgo(2, 12, 45)],
      ["DEMO-ORD-006", "demo-dragon-lore-souvenir", "balance", 18800, "escrow", isoDaysAgo(2, 21, 0)],
      ["DEMO-ORD-007", "demo-butterfly-fade", "wechat", 12880, "paid", isoDaysAgo(3, 13, 18)],
      ["DEMO-ORD-008", "demo-ak47-fire-serpent", "alipay", 7350, "paid", isoDaysAgo(4, 11, 6)],
      ["DEMO-ORD-009", "demo-phantom-ion", "wechat", 420, "fulfilled", isoDaysAgo(4, 20, 10)],
      ["DEMO-ORD-010", "demo-vandal-prime", "balance", 399, "paid", isoDaysAgo(5, 15, 35)],
      ["DEMO-ORD-011", "demo-awp-asiimov", "wechat", 2680, "pending", isoDaysAgo(6, 9, 42)],
      ["DEMO-ORD-012", "demo-dragon-lore-souvenir", "wechat", 18800, "paid", isoDaysAgo(6, 22, 25)]
    ].forEach((row) => insertOrder.run(...row))

    const insertMessage = db.prepare("INSERT INTO messages (title, body, created_at) VALUES (?, ?, ?)")
    ;[
      [`${demoMessagePrefix} CS2 稀有刀类成交热度上升`, "近 7 日蝴蝶刀与高端 AK 系列询价显著增加，建议及时跟进热门挂单。", textDaysAgo(0, 9, 40)],
      [`${demoMessagePrefix} 无畏契约枪皮活跃度上涨`, "Phantom Ion 与 Vandal Prime 成交频率提升，适合补充展示位与推荐位。", textDaysAgo(1, 18, 10)],
      [`${demoMessagePrefix} 专家鉴定队列提醒`, "当前有 1 条高价刀类资产正在等待专家复核，请优先处理。", textDaysAgo(0, 11, 45)],
      [`${demoMessagePrefix} 今日订单播报`, "今日已新增多笔高价值订单，后台可前往订单管理查看支付与履约状态。", textDaysAgo(0, 15, 5)],
      [`${demoMessagePrefix} 演示数据已就绪`, "已补充用户、商品、鉴定、订单与消息示例数据，便于后台演示与前台联调。", textDaysAgo(0, 15, 30)]
    ].forEach((row) => insertMessage.run(...row))
    db.exec("COMMIT")
  } catch (error) {
    db.exec("ROLLBACK")
    throw error
  }
}

run()

const counts = db.prepare(`
  SELECT 'users' AS label, COUNT(*) AS count FROM users WHERE id BETWEEN 101 AND 103
  UNION ALL
  SELECT 'assets', COUNT(*) FROM assets WHERE id LIKE 'demo-%'
  UNION ALL
  SELECT 'market_items', COUNT(*) FROM market_items WHERE asset_id LIKE 'demo-%'
  UNION ALL
  SELECT 'appraisals', COUNT(*) FROM appraisals WHERE id LIKE 'DEMO-APR-%'
  UNION ALL
  SELECT 'orders', COUNT(*) FROM orders WHERE id LIKE 'DEMO-ORD-%'
  UNION ALL
  SELECT 'messages', COUNT(*) FROM messages WHERE title LIKE '[演示]%'
`).all()

console.log("Demo data seeded:")
counts.forEach((item) => {
  console.log(`- ${item.label}: ${item.count}`)
})
