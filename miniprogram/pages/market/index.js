const { go } = require("../../utils/nav")
const api = require("../../utils/api")

const MARKET_CACHE_KEY = "page_market_cache_v1"
const CATEGORY_OPTIONS = [
  { value: "all", label: "全部" },
  { value: "weapon", label: "武器" },
  { value: "skin", label: "皮肤" },
  { value: "hardware", label: "硬件" },
  { value: "peripheral", label: "外设" },
  { value: "rare", label: "稀有" },
  { value: "account", label: "账号" }
]
const GAME_OPTIONS = [
  { value: "all", label: "全部" },
  { value: "cs2", label: "CS2" },
  { value: "valorant", label: "无畏契约" },
  { value: "dota2", label: "Dota 2" },
  { value: "lol", label: "英雄联盟" }
]
const PRICE_OPTIONS = [
  { value: "default", label: "价格" },
  { value: "price_desc", label: "价格从高到低" },
  { value: "price_asc", label: "价格从低到高" }
]
const RARITY_OPTIONS = [
  { value: "all", label: "全部稀有度" },
  { value: "top", label: "高稀有" },
  { value: "mid", label: "中高稀有" },
  { value: "basic", label: "标准款" }
]

Page({
  data: {
    activeCategory: "all",
    activeGame: "all",
    activePriceSort: "default",
    activeRarity: "all",
    priceSortLabel: "价格",
    rarityLabel: "全部稀有度",
    showAdvancedFilters: false,
    loading: false,
    loadError: "",
    debugBaseUrl: "",
    categoryOptions: CATEGORY_OPTIONS,
    gameOptions: GAME_OPTIONS,
    priceOptions: PRICE_OPTIONS,
    rarityOptions: RARITY_OPTIONS,
    market: {
      items: []
    },
    filteredItems: []
  },
  onLoad() {
    this.syncFilterLabels()
    this.hydrateCachedMarket()
    this.loadData({ silent: !!(this.data.market && this.data.market.items && this.data.market.items.length) })
  },
  onShow() {
    if (!(this.data.market && this.data.market.items && this.data.market.items.length)) {
      this.hydrateCachedMarket()
      this.loadData({ silent: !!(this.data.market && this.data.market.items && this.data.market.items.length) })
    }
  },
  decorateItem(item) {
    return {
      ...item,
      imageUrl: item.image_url || "",
      badgeText: item.rarity || "",
      priceText: this.formatPrice(item.price),
      wearText: this.resolveWearText(item.change_text),
      categoryBucket: this.resolveCategoryBucket(item),
      rarityBucket: this.resolveRarityBucket(item.rarity)
    }
  },
  resolveCategoryBucket(item) {
    const category = String(item && item.category ? item.category : "").toLowerCase()
    if (category === "gpu" || category === "memory" || category === "power") return "hardware"
    if (category === "mouse" || category === "keyboard" || category === "board") return "peripheral"
    if (category === "weapon" || category === "skin" || category === "account" || category === "rare") return category
    if (/传说|传奇|收藏|违禁|纪念品/.test(String(item && item.rarity ? item.rarity : ""))) return "rare"
    return category || "other"
  },
  resolveRarityBucket(rarity) {
    const text = String(rarity || "")
    if (/违禁|传说|传奇|纪念品/.test(text)) return "top"
    if (/收藏|隐秘|典藏|超稀有|高稀有/.test(text)) return "mid"
    return "basic"
  },
  formatPrice(value) {
    return `$${Number(value || 0).toLocaleString("en-US")}`
  },
  resolveWearText(changeText) {
    const text = String(changeText || "")
    const match = text.match(/(\d+\.\d+)/)
    if (match) {
      return match[1]
    }
    return text.replace(/模板\s*/g, "")
  },
  applyFilters() {
    const items = this.data.market && this.data.market.items ? this.data.market.items : []
    const category = this.data.activeCategory
    const game = this.data.activeGame
    const priceSort = this.data.activePriceSort
    const rarity = this.data.activeRarity

    const filteredItems = items
      .map((item) => this.decorateItem(item))
      .filter((item) => {
        const categoryMatch = category === "all" || item.categoryBucket === category
        const gameMatch =
          game === "all" ||
          (game === "cs2" && item.game === "CS2") ||
          (game === "valorant" && (item.game === "无畏契约" || item.game === "VALORANT")) ||
          (game === "dota2" && item.game === "Dota 2") ||
          (game === "lol" && item.game === "英雄联盟")
        const rarityMatch = rarity === "all" || item.rarityBucket === rarity

        return categoryMatch && gameMatch && rarityMatch
      })

    if (priceSort === "price_desc") {
      filteredItems.sort((left, right) => Number(right.price || 0) - Number(left.price || 0))
    } else if (priceSort === "price_asc") {
      filteredItems.sort((left, right) => Number(left.price || 0) - Number(right.price || 0))
    }

    this.setData({ filteredItems })
  },
  getCurrentPriceLabel() {
    const current = PRICE_OPTIONS.find((item) => item.value === this.data.activePriceSort)
    return current ? current.label : "价格"
  },
  getCurrentRarityLabel() {
    const current = RARITY_OPTIONS.find((item) => item.value === this.data.activeRarity)
    return current ? current.label : "稀有度"
  },
  syncFilterLabels() {
    this.setData({
      priceSortLabel: this.getCurrentPriceLabel(),
      rarityLabel: this.getCurrentRarityLabel()
    })
  },
  hydrateCachedMarket() {
    try {
      const market = wx.getStorageSync(MARKET_CACHE_KEY)
      if (market && market.items && market.items.length) {
        this.setData({ market })
        this.applyFilters()
      }
    } catch (error) {
      // noop
    }
  },
  async loadData(options = {}) {
    if (this.loadingMarket) return
    this.loadingMarket = true
    const hasExistingItems = !!(this.data.market && this.data.market.items && this.data.market.items.length)

    this.setData({
      loading: !hasExistingItems,
      loadError: ""
    })

    try {
      const market = await api.getMarket()
      this.setData({
        market,
        debugBaseUrl: api.getLastBaseUrl()
      })
      wx.setStorageSync(MARKET_CACHE_KEY, market)
      this.applyFilters()
    } catch (error) {
      this.setData({
        loadError: error.message || "市场数据加载失败",
        debugBaseUrl: api.getLastBaseUrl()
      })
      if (!options.silent && !hasExistingItems) {
        this.setData({ filteredItems: [] })
        wx.showToast({
          title: "市场数据加载失败",
          icon: "none"
        })
      }
    } finally {
      this.setData({ loading: false })
      this.loadingMarket = false
    }
  },
  goTo(event) {
    go(event.currentTarget.dataset.route)
  },
  openDetail(event) {
    const id = event.currentTarget.dataset.id
    if (!id) return
    wx.navigateTo({ url: `/pages/detail/index?id=${id}` })
  },
  setCategory(event) {
    this.setData({ activeCategory: event.currentTarget.dataset.value })
    this.applyFilters()
  },
  setGame(event) {
    this.setData({ activeGame: event.currentTarget.dataset.value })
    this.applyFilters()
  },
  toggleAdvancedFilters() {
    this.setData({
      showAdvancedFilters: !this.data.showAdvancedFilters
    })
  },
  setPriceSort(event) {
    this.setData({
      activePriceSort: event.currentTarget.dataset.value
    })
    this.syncFilterLabels()
    this.applyFilters()
  },
  setRarity(event) {
    this.setData({
      activeRarity: event.currentTarget.dataset.value
    })
    this.syncFilterLabels()
    this.applyFilters()
  },
  resetFilters() {
    this.setData({
      activeCategory: "all",
      activeGame: "all",
      activePriceSort: "default",
      activeRarity: "all"
    })
    this.syncFilterLabels()
    this.applyFilters()
  }
})
