const { go, back } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    asset: null,
    assetId: "rtx-9090-quantum-arc",
    actionLoading: false
  },
  onLoad(options) {
    if (options && options.id) {
      this.setData({ assetId: options.id })
    }
    this.loadData()
  },
  onShow() {
    if (!this.data.asset) {
      this.loadData()
    }
  },
  async loadData() {
    try {
      const asset = await api.getAssetDetail(this.data.assetId)
      const normalizedAsset = {
        ...asset,
        imageUrl: asset.imageUrl || asset.image_url || "",
        imageKey: asset.imageKey || asset.image_key || ""
      }
      this.setData({ asset: normalizedAsset })
    } catch (error) {
      wx.showToast({
        title: "详情数据加载失败",
        icon: "none"
      })
    }
  },
  goTo(event) {
    const route = event.currentTarget.dataset.route
    if (route === "checkout") {
      wx.navigateTo({ url: `/pages/checkout/index?id=${this.data.assetId}` })
      return
    }
    go(route)
  },
  goBack() {
    back("home")
  },
  async handlePrimaryAction() {
    const asset = this.data.asset
    if (!asset || this.data.actionLoading) return

    if (asset.trading && asset.trading.canBuy) {
      wx.navigateTo({ url: `/pages/checkout/index?id=${this.data.assetId}` })
      return
    }

    if (!(asset.trading && asset.trading.canList)) {
      return
    }

    this.setData({ actionLoading: true })
    try {
      const response = await api.createListing(this.data.assetId)
      const nextAsset = response && response.asset
        ? {
            ...response.asset,
            imageUrl: response.asset.imageUrl || response.asset.image_url || "",
            imageKey: response.asset.imageKey || response.asset.image_key || ""
          }
        : null

      if (nextAsset) {
        this.setData({ asset: nextAsset })
      } else {
        this.loadData()
      }

      wx.showToast({
        title: "上架成功",
        icon: "success"
      })
    } catch (error) {
      wx.showToast({
        title: "上架失败",
        icon: "none"
      })
    } finally {
      this.setData({ actionLoading: false })
    }
  }
})
