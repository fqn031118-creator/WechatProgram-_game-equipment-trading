const PAGE_SIZE = 8

const state = {
  currentTab: "overview",
  adminToken: localStorage.getItem("exchange_admin_token") || "",
  adminProfile: null,
  data: {
    summary: null,
    users: [],
    assets: [],
    appraisals: [],
    orders: [],
    messages: []
  },
  filters: {
    users: { search: "", filter: "all", page: 1 },
    assets: { search: "", filter: "all", page: 1 },
    appraisals: { search: "", filter: "all", page: 1 },
    orders: { search: "", filter: "all", page: 1 },
    messages: { search: "", filter: "all", page: 1 }
  },
  editor: {
    type: "",
    mode: "",
    id: null
  },
  confirm: {
    action: null
  }
}

const titleMap = {
  overview: "总览",
  users: "用户管理",
  assets: "商品管理",
  appraisals: "鉴定管理",
  orders: "订单管理",
  messages: "站内消息"
}

const endpoints = {
  users: "/api/admin/users",
  assets: "/api/admin/assets",
  appraisals: "/api/admin/appraisals",
  orders: "/api/admin/orders",
  messages: "/api/admin/messages"
}

const toast = document.getElementById("toast")
const panelTitle = document.getElementById("panel-title")
const loginOverlay = document.getElementById("login-overlay")
const editorModal = document.getElementById("editor-modal")
const editorTitle = document.getElementById("editor-title")
const editorKicker = document.getElementById("editor-kicker")
const editorForm = document.getElementById("editor-form")
const confirmModal = document.getElementById("confirm-modal")
const confirmTitle = document.getElementById("confirm-title")
const confirmCopy = document.getElementById("confirm-copy")
const adminSessionInfo = document.getElementById("admin-session-info")

bindStaticEvents()
setTab("overview")
closeEditor()
closeConfirm()

if (state.adminToken) {
  loadAll().catch((error) => {
    showToast(error.message || "后台加载失败")
  })
} else {
  loginOverlay.classList.remove("hidden")
}

function bindStaticEvents() {
  document.getElementById("login-button").addEventListener("click", handleLogin)
  document.getElementById("refresh-button").addEventListener("click", () => loadAll())
  document.getElementById("logout-button").addEventListener("click", logout)
  document.getElementById("create-user-button").addEventListener("click", () => openEditor("users", "create"))
  document.getElementById("create-asset-button").addEventListener("click", () => openEditor("assets", "create"))
  document.getElementById("create-appraisal-button").addEventListener("click", () => openEditor("appraisals", "create"))
  document.getElementById("create-order-button").addEventListener("click", () => openEditor("orders", "create"))
  document.getElementById("create-message-button").addEventListener("click", () => openEditor("messages", "create"))
  document.getElementById("close-editor-button").addEventListener("click", closeEditor)
  document.getElementById("cancel-editor-button").addEventListener("click", closeEditor)
  document.getElementById("save-editor-button").addEventListener("click", submitEditor)
  document.getElementById("cancel-confirm-button").addEventListener("click", closeConfirm)
  document.getElementById("submit-confirm-button").addEventListener("click", submitConfirm)

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.addEventListener("click", () => setTab(button.dataset.tab))
  })

  bindFilter("users")
  bindFilter("assets")
  bindFilter("appraisals")
  bindFilter("orders")
  bindFilter("messages")
}

function bindFilter(type) {
  const searchEl = document.getElementById(`${type}-search`)
  const filterEl = document.getElementById(`${type}-filter`)

  if (searchEl) {
    searchEl.addEventListener("input", (event) => {
      state.filters[type].search = event.target.value.trim()
      state.filters[type].page = 1
      renderTab(type)
    })
  }

  if (filterEl) {
    filterEl.addEventListener("change", (event) => {
      state.filters[type].filter = event.target.value
      state.filters[type].page = 1
      renderTab(type)
    })
  }
}

async function handleLogin() {
  const username = document.getElementById("login-username").value.trim()
  const password = document.getElementById("login-password").value.trim()

  if (!username || !password) {
    showToast("请输入管理员账号和密码")
    return
  }

  try {
    const data = await request("/api/admin/auth/login", {
      method: "POST",
      skipAuth: true,
      body: JSON.stringify({ username, password })
    })
    state.adminToken = data.token
    state.adminProfile = data.admin
    localStorage.setItem("exchange_admin_token", data.token)
    loginOverlay.classList.add("hidden")
    updateAdminSessionInfo()
    await loadAll()
  } catch (error) {
    showToast(error.message || "管理员登录失败")
  }
}

async function logout() {
  try {
    if (state.adminToken) {
      await request("/api/admin/auth/logout", { method: "POST" })
    }
  } catch (error) {
    // noop
  }

  state.adminToken = ""
  state.adminProfile = null
  localStorage.removeItem("exchange_admin_token")
  updateAdminSessionInfo()
  loginOverlay.classList.remove("hidden")
}

function setTab(tab) {
  state.currentTab = tab
  panelTitle.textContent = titleMap[tab] || "后台管理"

  document.querySelectorAll(".nav-item").forEach((button) => {
    button.classList.toggle("active", button.dataset.tab === tab)
  })

  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.dataset.panel === tab)
  })
}

async function loadAll() {
  await ensureSession()
  await Promise.all([loadSummary(), loadUsers(), loadAssets(), loadAppraisals(), loadOrders(), loadMessages()])
  updateAdminSessionInfo()
  renderAllLists()
  showToast("后台数据已刷新")
}

async function ensureSession() {
  if (!state.adminToken) {
    loginOverlay.classList.remove("hidden")
    throw new Error("请先登录后台")
  }

  try {
    const data = await request("/api/admin/auth/session")
    state.adminProfile = data.admin
    loginOverlay.classList.add("hidden")
  } catch (error) {
    state.adminToken = ""
    state.adminProfile = null
    localStorage.removeItem("exchange_admin_token")
    loginOverlay.classList.remove("hidden")
    throw error
  }
}

function updateAdminSessionInfo() {
  if (!state.adminProfile) {
    adminSessionInfo.textContent = "未登录"
    return
  }

  adminSessionInfo.textContent = `${state.adminProfile.displayName} · ${state.adminProfile.role}`
}

async function loadSummary() {
  const data = await request("/api/admin/summary")
  state.data.summary = data
  renderSummary()
}

async function loadUsers() {
  const data = await request(endpoints.users)
  state.data.users = data.items || []
}

async function loadAssets() {
  const data = await request(endpoints.assets)
  state.data.assets = data.items || []
}

async function loadAppraisals() {
  const data = await request(endpoints.appraisals)
  state.data.appraisals = data.items || []
}

async function loadOrders() {
  const data = await request(endpoints.orders)
  state.data.orders = data.items || []
}

async function loadMessages() {
  const data = await request(endpoints.messages)
  state.data.messages = data.items || []
}

function renderAllLists() {
  renderTab("users")
  renderTab("assets")
  renderTab("appraisals")
  renderTab("orders")
  renderTab("messages")
}

function renderTab(type) {
  if (type === "users") renderUsers()
  if (type === "assets") renderAssets()
  if (type === "appraisals") renderAppraisals()
  if (type === "orders") renderOrders()
  if (type === "messages") renderMessages()
}

function renderSummary() {
  const metricsGrid = document.getElementById("metrics-grid")
  const recentLogins = document.getElementById("recent-logins")
  const summary = state.data.summary

  metricsGrid.innerHTML = (summary?.metrics || []).map((item) => `
    <article class="metric-card">
      <div class="label">${escapeHtml(item.label)}</div>
      <strong class="value">${escapeHtml(String(item.value))}</strong>
      <div class="subtle">${escapeHtml(item.hint)}</div>
    </article>
  `).join("")

  recentLogins.innerHTML = (summary?.recentLogins || []).map((item) => `
    <div class="list-item">
      <div><strong>${escapeHtml(item.display_name || item.nickname || "未命名用户")}</strong></div>
      <div class="subtle mono">${escapeHtml(item.last_login_at || "暂无登录记录")}</div>
    </div>
  `).join("") || `<div class="empty-state">暂无登录记录</div>`
}

function renderUsers() {
  const root = document.getElementById("users-table")
  const pagination = document.getElementById("users-pagination")
  const filtered = filterUsers(state.data.users)
  const pageData = paginate("users", filtered)

  root.innerHTML = renderTable(
    ["头像", "用户", "联系方式", "等级/信誉", "最近登录", "操作"],
    pageData.items.map((item) => `
      <tr>
        <td>${item.avatar_url ? `<img src="${escapeAttr(item.avatar_url)}" alt="">` : `<div class="pill">无头像</div>`}</td>
        <td>
          <div><strong>${escapeHtml(item.display_name || item.nickname || item.username)}</strong></div>
          <div class="subtle mono">UID: ${escapeHtml(item.uid || "-")}</div>
          <div class="subtle mono">用户名: ${escapeHtml(item.username || "-")}</div>
        </td>
        <td>
          <div>${escapeHtml(item.phone || "未绑定")}</div>
          <div class="pill ${item.phone_verified ? "success" : "warning"}">${item.phone_verified ? "已验证" : "未验证"}</div>
        </td>
        <td>
          <div>Lv.${escapeHtml(String(item.level ?? 1))}</div>
          <div class="subtle">信誉 ${escapeHtml(String(item.rating ?? 0))}</div>
        </td>
        <td class="mono">${escapeHtml(item.last_login_at || "-")}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-users" data-id="${item.id}">编辑</button>
            <button class="mini-button danger" data-action="delete-users" data-id="${item.id}">删除</button>
          </div>
        </td>
      </tr>
    `)
  )

  bindRowActions(root, "users")
  renderPagination("users", pagination, pageData.totalPages)
}

function renderAssets() {
  const root = document.getElementById("assets-table")
  const pagination = document.getElementById("assets-pagination")
  const filtered = filterAssets(state.data.assets)
  const pageData = paginate("assets", filtered)

  root.innerHTML = renderTable(
    ["图片", "商品", "所属游戏", "价格", "状态", "图片标识", "操作"],
    pageData.items.map((item) => `
      <tr>
        <td>
          ${item.image_url
            ? `<img src="${escapeAttr(item.image_url)}" alt="${escapeAttr(item.name || "商品图片")}">`
            : `<div class="pill">无图片</div>`
          }
        </td>
        <td>
          <div><strong>${escapeHtml(item.name)}</strong></div>
          <div class="subtle">${escapeHtml(item.subtitle || "")}</div>
          <div class="subtle mono">${escapeHtml(item.id)}</div>
        </td>
        <td>${escapeHtml(item.game || "-")}</td>
        <td class="mono">¥${escapeHtml(String(item.price ?? 0))}</td>
        <td><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status || "-")}</span></td>
        <td>
          <div class="mono">${escapeHtml(item.image_key || "-")}</div>
          <div class="subtle">${escapeHtml(item.list_context || "-")}</div>
        </td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-assets" data-id="${item.id}">编辑</button>
            <button class="mini-button danger" data-action="delete-assets" data-id="${item.id}">删除</button>
          </div>
        </td>
      </tr>
    `)
  )

  bindRowActions(root, "assets")
  renderPagination("assets", pagination, pageData.totalPages)
}

function renderAppraisals() {
  const root = document.getElementById("appraisals-table")
  const pagination = document.getElementById("appraisals-pagination")
  const filtered = filterAppraisals(state.data.appraisals)
  const pageData = paginate("appraisals", filtered)

  root.innerHTML = renderTable(
    ["鉴定单", "用户", "模式", "状态", "价格区间", "置信度", "操作"],
    pageData.items.map((item) => `
      <tr>
        <td>
          <div><strong>${escapeHtml(item.item_name || "-")}</strong></div>
          <div class="subtle">${escapeHtml(item.skin_name || "")}</div>
          <div class="subtle mono">${escapeHtml(item.id)}</div>
        </td>
        <td>${escapeHtml(item.display_name || item.nickname || `用户#${item.user_id}`)}</td>
        <td>${escapeHtml(item.mode || "-")}</td>
        <td><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status || "-")}</span></td>
        <td class="mono">¥${escapeHtml(String(item.estimated_price_low ?? 0))} - ¥${escapeHtml(String(item.estimated_price_high ?? 0))}</td>
        <td>${escapeHtml(item.confidence_label || "-")} / ${escapeHtml(String(item.authenticity_score ?? "-"))}</td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-appraisals" data-id="${item.id}">编辑</button>
            <button class="mini-button danger" data-action="delete-appraisals" data-id="${item.id}">删除</button>
          </div>
        </td>
      </tr>
    `)
  )

  bindRowActions(root, "appraisals")
  renderPagination("appraisals", pagination, pageData.totalPages)
}

function renderOrders() {
  const root = document.getElementById("orders-table")
  const pagination = document.getElementById("orders-pagination")
  const filtered = filterOrders(state.data.orders)
  const pageData = paginate("orders", filtered)

  root.innerHTML = renderTable(
    ["订单号", "商品", "支付方式", "金额", "状态", "操作"],
    pageData.items.map((item) => `
      <tr>
        <td class="mono">${escapeHtml(item.id)}</td>
        <td>${escapeHtml(item.asset_name || item.asset_id || "-")}</td>
        <td>${escapeHtml(item.payment_method || "-")}</td>
        <td class="mono">¥${escapeHtml(String(item.amount_cny ?? 0))}</td>
        <td><span class="pill ${statusClass(item.status)}">${escapeHtml(item.status || "-")}</span></td>
        <td>
          <div class="row-actions">
            <button class="mini-button" data-action="edit-orders" data-id="${item.id}">编辑</button>
            <button class="mini-button danger" data-action="delete-orders" data-id="${item.id}">删除</button>
          </div>
        </td>
      </tr>
    `)
  )

  bindRowActions(root, "orders")
  renderPagination("orders", pagination, pageData.totalPages)
}

function renderMessages() {
  const root = document.getElementById("messages-table")
  const pagination = document.getElementById("messages-pagination")
  const filtered = filterMessages(state.data.messages)
  const pageData = paginate("messages", filtered)

  root.innerHTML = pageData.items.length ? `
    <div class="list-stack">
      ${pageData.items.map((item) => `
        <article class="message-card">
          <div><strong>${escapeHtml(item.title)}</strong></div>
          <div class="subtle" style="margin-top:8px;">${escapeHtml(item.body)}</div>
          <div class="subtle mono" style="margin-top:10px;">${escapeHtml(item.created_at || "-")}</div>
          <div class="row-actions" style="margin-top:12px;">
            <button class="mini-button" data-action="edit-messages" data-id="${item.id}">编辑</button>
            <button class="mini-button danger" data-action="delete-messages" data-id="${item.id}">删除</button>
          </div>
        </article>
      `).join("")}
    </div>
  ` : `<div class="empty-state">暂无消息数据</div>`

  bindRowActions(root, "messages")
  renderPagination("messages", pagination, pageData.totalPages)
}

function renderTable(headers, rows) {
  if (!rows.length) {
    return `<div class="empty-state">当前条件下没有数据</div>`
  }

  return `
    <table>
      <thead>
        <tr>${headers.map((header) => `<th>${escapeHtml(header)}</th>`).join("")}</tr>
      </thead>
      <tbody>${rows.join("")}</tbody>
    </table>
  `
}

function renderPagination(type, root, totalPages) {
  if (!root) return
  const pageCount = Math.max(1, totalPages)
  root.innerHTML = Array.from({ length: pageCount }, (_, index) => {
    const page = index + 1
    return `<button class="page-chip ${state.filters[type].page === page ? "active" : ""}" data-page="${page}" data-type="${type}">${page}</button>`
  }).join("")

  root.querySelectorAll("[data-page]").forEach((button) => {
    button.addEventListener("click", () => {
      state.filters[type].page = Number(button.dataset.page)
      renderTab(type)
    })
  })
}

function paginate(type, items) {
  const totalPages = Math.max(1, Math.ceil(items.length / PAGE_SIZE))
  if (state.filters[type].page > totalPages) {
    state.filters[type].page = totalPages
  }
  const start = (state.filters[type].page - 1) * PAGE_SIZE
  return {
    items: items.slice(start, start + PAGE_SIZE),
    totalPages
  }
}

function bindRowActions(root, type) {
  root.querySelectorAll(`[data-action='edit-${type}']`).forEach((button) => {
    button.addEventListener("click", () => openEditor(type, "edit", button.dataset.id))
  })
  root.querySelectorAll(`[data-action='delete-${type}']`).forEach((button) => {
    button.addEventListener("click", () => openConfirm(type, button.dataset.id))
  })
}

function filterUsers(items) {
  const { search, filter } = state.filters.users
  return items.filter((item) => {
    const haystack = `${item.username || ""} ${item.nickname || ""} ${item.display_name || ""} ${item.phone || ""}`.toLowerCase()
    const searchMatch = !search || haystack.includes(search.toLowerCase())
    const filterMatch =
      filter === "all" ||
      (filter === "verified" && item.phone_verified) ||
      (filter === "unverified" && !item.phone_verified)
    return searchMatch && filterMatch
  })
}

function filterAssets(items) {
  const { search, filter } = state.filters.assets
  return items.filter((item) => {
    const haystack = `${item.name || ""} ${item.id || ""} ${item.game || ""}`.toLowerCase()
    const searchMatch = !search || haystack.includes(search.toLowerCase())
    const filterMatch = filter === "all" || item.status === filter
    return searchMatch && filterMatch
  })
}

function filterAppraisals(items) {
  const { search, filter } = state.filters.appraisals
  return items.filter((item) => {
    const haystack = `${item.id || ""} ${item.item_name || ""} ${item.display_name || ""} ${item.nickname || ""}`.toLowerCase()
    const searchMatch = !search || haystack.includes(search.toLowerCase())
    const filterMatch = filter === "all" || item.status === filter
    return searchMatch && filterMatch
  })
}

function filterOrders(items) {
  const { search, filter } = state.filters.orders
  return items.filter((item) => {
    const haystack = `${item.id || ""} ${item.asset_name || ""} ${item.asset_id || ""}`.toLowerCase()
    const searchMatch = !search || haystack.includes(search.toLowerCase())
    const filterMatch = filter === "all" || item.status === filter
    return searchMatch && filterMatch
  })
}

function filterMessages(items) {
  const { search } = state.filters.messages
  return items.filter((item) => {
    const haystack = `${item.title || ""} ${item.body || ""}`.toLowerCase()
    return !search || haystack.includes(search.toLowerCase())
  })
}

function openEditor(type, mode, id = null) {
  state.editor = { type, mode, id }
  editorModal.hidden = false
  editorModal.classList.remove("hidden")
  editorKicker.textContent = `${type.toUpperCase()} ${mode === "create" ? "CREATE" : "EDIT"}`
  editorTitle.textContent = `${mode === "create" ? "新增" : "编辑"}${titleMap[type]}`
  editorForm.innerHTML = buildEditorFields(type, mode, id)
}

function closeEditor() {
  editorModal.classList.add("hidden")
  editorModal.hidden = true
  editorForm.innerHTML = ""
}

function buildEditorFields(type, mode, id) {
  const item = mode === "edit" ? getItemByType(type, id) : {}

  if (type === "users") {
    return [
      field("username", "用户名", item.username || "", mode === "edit"),
      field("nickname", "昵称", item.nickname || ""),
      field("display_name", "展示名", item.display_name || ""),
      field("phone", "手机号", item.phone || ""),
      field("level", "等级", item.level || 1, false, "number"),
      field("rating", "信誉", item.rating || 100, false, "number"),
      field("balance_usd", "余额(USD)", item.balance_usd || 0, false, "number"),
      field("balance_eth", "余额(ETH)", item.balance_eth || 0, false, "number")
    ].join("")
  }

  if (type === "assets") {
    return [
      field("id", "商品ID", item.id || "", mode === "edit"),
      field("name", "商品名称", item.name || ""),
      field("game", "所属游戏", item.game || "CS2"),
      field("price", "价格", item.price || 0, false, "number"),
      field("image_key", "图片标识", item.image_key || "dragon"),
      field("image_url", "图片地址", item.image_url || "", false, "text", true),
      selectField("status", "状态", ["draft", "listed", "sold", "offline"], item.status || "draft"),
      field("subtitle", "副标题", item.subtitle || "", false, "text", true),
      field("appraisal_quote", "鉴定说明", item.appraisal_quote || "", false, "text", true),
      imagePreviewField(item.image_url || "")
    ].join("")
  }

  if (type === "appraisals") {
    return [
      field("user_id", "用户ID", item.user_id || 1, false, "number"),
      field("itemName", "装备名称", item.item_name || ""),
      field("game", "游戏", item.game || "CS2"),
      field("skinName", "皮肤/款式", item.skin_name || "Factory New"),
      field("wearValue", "磨损值", item.wear_value || "0.08"),
      selectField("status", "状态", ["completed", "expert_review", "rejected"], item.status || "completed"),
      field("risk_level", "风险等级", item.risk_level || "低"),
      field("summary", "摘要", item.summary || "", false, "text", true)
    ].join("")
  }

  if (type === "orders") {
    return [
      field("asset_id", "商品ID", item.asset_id || ""),
      field("payment_method", "支付方式", item.payment_method || "wechat"),
      field("amount_cny", "订单金额", item.amount_cny || 0, false, "number"),
      selectField("status", "状态", ["pending", "paid", "fulfilled", "cancelled"], item.status || "pending")
    ].join("")
  }

  return [
    field("title", "消息标题", item.title || "", false, "text", true),
    field("body", "消息正文", item.body || "", false, "text", true)
  ].join("")
}

function field(name, label, value, disabled = false, type = "text", wide = false) {
  const isTextarea = wide
  return `
    <label class="${wide ? "form-field-wide" : ""}">
      <div class="subtle" style="margin-bottom:8px;">${escapeHtml(label)}</div>
      ${isTextarea
        ? `<textarea class="field" name="${escapeAttr(name)}" ${disabled ? "disabled" : ""}>${escapeHtml(String(value ?? ""))}</textarea>`
        : `<input class="field" name="${escapeAttr(name)}" type="${escapeAttr(type)}" value="${escapeAttr(String(value ?? ""))}" ${disabled ? "disabled" : ""}>`
      }
    </label>
  `
}

function imagePreviewField(value) {
  const preview = String(value || "").trim()
  return `
    <div class="form-field-wide">
      <div class="subtle" style="margin-bottom:8px;">图片预览</div>
      <div class="asset-preview-card">
        ${preview
          ? `<img class="asset-preview-image" src="${escapeAttr(preview)}" alt="商品图片预览">`
          : `<div class="asset-preview-empty">当前未填写 image_url</div>`
        }
      </div>
    </div>
  `
}

function selectField(name, label, options, value) {
  return `
    <label>
      <div class="subtle" style="margin-bottom:8px;">${escapeHtml(label)}</div>
      <select class="field" name="${escapeAttr(name)}">
        ${options.map((option) => `<option value="${escapeAttr(option)}" ${option === value ? "selected" : ""}>${escapeHtml(option)}</option>`).join("")}
      </select>
    </label>
  `
}

async function submitEditor() {
  const { type, mode, id } = state.editor
  const formData = new FormData(editorForm)
  const payload = Object.fromEntries(formData.entries())

  Object.keys(payload).forEach((key) => {
    if (payload[key] !== "" && isNumericField(type, key)) {
      payload[key] = Number(payload[key])
    }
  })

  if (type === "users" && mode === "create") {
    payload.display_name = payload.display_name || payload.nickname
  }

  const url = mode === "create" ? endpoints[type] : `${endpoints[type]}/${id}`
  const method = mode === "create" ? "POST" : "PUT"

  try {
    await request(url, {
      method,
      body: JSON.stringify(payload)
    })
    closeEditor()
    await reloadType(type)
    showToast(`${mode === "create" ? "新增" : "编辑"}成功`)
  } catch (error) {
    showToast(error.message || "保存失败")
  }
}

function openConfirm(type, id) {
  state.confirm.action = async () => {
    await request(`${endpoints[type]}/${id}`, { method: "DELETE" })
    closeConfirm()
    await reloadType(type)
    showToast("删除成功")
  }

  confirmTitle.textContent = "确认删除"
  confirmCopy.textContent = "删除后将从真实数据库移除，且无法恢复。"
  confirmModal.hidden = false
  confirmModal.classList.remove("hidden")
}

function closeConfirm() {
  confirmModal.classList.add("hidden")
  confirmModal.hidden = true
  state.confirm.action = null
}

async function submitConfirm() {
  if (!state.confirm.action) return

  try {
    await state.confirm.action()
  } catch (error) {
    showToast(error.message || "删除失败")
  }
}

async function reloadType(type) {
  if (type === "users") await loadUsers()
  if (type === "assets") await loadAssets()
  if (type === "appraisals") await loadAppraisals()
  if (type === "orders") await loadOrders()
  if (type === "messages") await loadMessages()
  renderTab(type)
}

function getItemByType(type, id) {
  const map = {
    users: state.data.users,
    assets: state.data.assets,
    appraisals: state.data.appraisals,
    orders: state.data.orders,
    messages: state.data.messages
  }

  return (map[type] || []).find((item) => String(item.id) === String(id)) || {}
}

function isNumericField(type, key) {
  const numericFields = {
    users: ["level", "rating", "balance_usd", "balance_eth"],
    assets: ["price"],
    appraisals: ["user_id"],
    orders: ["amount_cny"],
    messages: []
  }
  return (numericFields[type] || []).includes(key)
}

function statusClass(status) {
  if (["listed", "completed", "paid", "fulfilled"].includes(status)) return "success"
  if (["rejected", "cancelled", "offline", "sold"].includes(status)) return "danger"
  return "warning"
}

async function request(url, options = {}) {
  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {})
  }

  if (!options.skipAuth && state.adminToken) {
    headers.Authorization = `Bearer ${state.adminToken}`
  }

  const response = await fetch(url, {
    headers,
    ...options
  })

  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(data.error || `Request failed: ${response.status}`)
  }
  return data
}

function showToast(message) {
  toast.textContent = message
  toast.classList.add("visible")
  clearTimeout(showToast.timer)
  showToast.timer = setTimeout(() => {
    toast.classList.remove("visible")
  }, 1800)
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

function escapeAttr(value) {
  return escapeHtml(value)
}
