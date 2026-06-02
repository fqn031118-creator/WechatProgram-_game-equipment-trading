const { go } = require("../../utils/nav")
const api = require("../../utils/api")

const DASHBOARD_CACHE_KEY = "page_home_dashboard_cache_v1"

Page({
  data: {
    dashboard: null
  },
  onLoad() {
    const app = getApp()
    if (!app.globalData.session || !app.globalData.session.token) {
      wx.reLaunch({ url: "/pages/login/index" })
      return
    }
    this.hydrateCachedDashboard()
    this.loadData({ silent: !!this.data.dashboard })
  },
  onShow() {
    if (!this.data.dashboard) {
      this.hydrateCachedDashboard()
      this.loadData({ silent: !!this.data.dashboard })
    }
  },
  normalizeDashboard(dashboard) {
    if (!dashboard) return null
    const hotAssets = (dashboard.hotAssets || []).map((item) => ({
      ...item,
      imageUrl: item.image_url || item.imageUrl || "",
      imageKey: item.image_key || item.imageKey || ""
    }))
    return {
      ...dashboard,
      hotAssets
    }
  },
  hydrateCachedDashboard() {
    try {
      const cached = wx.getStorageSync(DASHBOARD_CACHE_KEY)
      const normalized = this.normalizeDashboard(cached)
      if (normalized) {
        this.setData({ dashboard: normalized })
      }
    } catch (error) {
      // noop
    }
  },
  async loadData(options = {}) {
    if (this.loadingDashboard) return
    this.loadingDashboard = true
    try {
      const dashboard = await api.getDashboard()
      const normalized = this.normalizeDashboard(dashboard)
      this.setData({ dashboard: normalized })
      wx.setStorageSync(DASHBOARD_CACHE_KEY, normalized)
    } catch (error) {
      if (!options.silent && !this.data.dashboard) {
        wx.showToast({
          title: "首页数据加载失败",
          icon: "none"
        })
      }
    } finally {
      this.loadingDashboard = false
    }
  },
  goTo(event) {
    go(event.currentTarget.dataset.route)
  },
  openDetail(event) {
    const id = event.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/detail/index?id=${id}` })
  }
})
