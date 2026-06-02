const { go } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    activeTab: "selling",
    profile: null,
    visibleTrades: []
  },
  onLoad() {
    this.loadProfile()
  },
  onShow() {
    this.loadProfile()
  },
  async loadProfile() {
    try {
      const profile = await api.getProfile({ forceRefresh: true })
      this.setData({ profile })
      this.syncVisibleTrades(this.data.activeTab, profile)
    } catch (error) {
      wx.showToast({
        title: "个人中心加载失败",
        icon: "none"
      })
    }
  },
  goTo(event) {
    const { route, assetId } = event.currentTarget.dataset
    if (route === "detail" && assetId) {
      wx.navigateTo({ url: `/pages/detail/index?id=${assetId}` })
      return
    }
    go(route)
  },
  logout() {
    api.resetSessionCache()
    getApp().clearSession()
    wx.reLaunch({ url: "/pages/login/index" })
  },
  setTab(event) {
    const label = event.currentTarget.dataset.value
    this.setData({ activeTab: label })
    this.syncVisibleTrades(label)
  },
  syncVisibleTrades(activeTab, nextProfile) {
    const profile = nextProfile || this.data.profile
    if (!profile) return

    let visibleTrades = []
    if (activeTab === "selling") {
      visibleTrades = (profile.listings || []).map((item) => ({
        id: item.id,
        name: item.name,
        sub: `ID: ${item.template_index || item.id}`,
        price: item.price,
        statusLabel:
          item.status === "listed"
            ? "上架中"
            : item.status === "locked"
              ? "待付款"
              : item.status === "sold"
                ? "已售出"
                : "审核中",
        accentText: item.change_text,
        cardClass: item.status === "reviewing" ? "featured" : "",
        statusClass: item.status === "sold" ? "dark" : item.status === "reviewing" ? "purple" : "",
        accentClass: item.status === "reviewing" ? "" : item.status === "sold" ? "muted" : "accent",
        accentStyle: item.status === "reviewing" ? "color:#d1abff;" : "",
        imageKey: item.image_key || "keyboard",
        imageUrl: item.image_url || "",
        route: ""
      }))
    } else if (activeTab === "buying") {
      visibleTrades = (profile.buying || []).map((item) => ({
        id: item.id,
        name: item.name || item.asset_id,
        sub: `${item.payment_method || "wechat"} · ${item.created_at ? item.created_at.slice(0, 10) : ""}`,
        price: item.amount_cny,
        statusLabel: mapOrderStatusLabel(item.status),
        accentText: `订单 ${item.id}`,
        cardClass: "",
        statusClass: item.status === "fulfilled" ? "dark" : item.status === "paid" ? "" : "purple",
        accentClass: item.status === "fulfilled" ? "muted" : "accent",
        accentStyle: item.status === "pending" ? "color:#d1abff;" : "",
        imageKey: item.image_key || "power",
        imageUrl: item.image_url || "",
        route: ""
      }))
    } else {
      visibleTrades = (profile.appraised || []).map((item) => {
        const displayStatus = item.listing_status || item.asset_status || item.status
        return {
        id: item.id,
        name: `${item.item_name} ${item.skin_name ? `| ${item.skin_name}` : ""}`,
        sub: `${item.game} · ${item.confidence_label || "待定级"}`,
        price: item.estimated_price_high || item.estimated_price_low || 0,
        statusLabel: mapInventoryStatusLabel(displayStatus),
        accentText:
          displayStatus === "listed"
            ? "已进入市场"
            : displayStatus === "reviewing"
              ? "专家复核中"
              : item.wear_value
                ? `磨损 ${item.wear_value}`
                : "已完成鉴定",
        cardClass: displayStatus === "reviewing" || item.status === "expert_review" ? "featured" : "",
        statusClass:
          displayStatus === "sold"
            ? "dark"
            : displayStatus === "reviewing" || item.status === "expert_review"
              ? "purple"
              : "",
        accentClass: displayStatus === "sold" ? "muted" : "accent",
        accentStyle: displayStatus === "reviewing" ? "color:#d1abff;" : "",
        imageKey: item.image_key || (item.game === "CS2" ? "keyboard" : "board"),
        imageUrl: item.image_url || "",
        route: item.asset_id ? "detail" : "",
        assetId: item.asset_id || ""
        }
      })
    }

    this.setData({ visibleTrades })
  }
})

function mapOrderStatusLabel(status) {
  if (status === "pending") return "待支付"
  if (status === "paid") return "已支付"
  if (status === "fulfilled") return "已完成"
  if (status === "escrow") return "担保中"
  if (status === "cancelled") return "已取消"
  return "处理中"
}

function mapAppraisalStatusLabel(status) {
  if (status === "completed") return "已鉴定"
  if (status === "expert_review") return "复核中"
  if (status === "rejected") return "已驳回"
  return "处理中"
}

function mapInventoryStatusLabel(status) {
  if (status === "verified") return "待上架"
  if (status === "listed") return "已上架"
  if (status === "locked") return "待付款"
  if (status === "sold") return "已售出"
  if (status === "reviewing") return "复核中"
  return mapAppraisalStatusLabel(status)
}
