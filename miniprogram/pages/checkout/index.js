const { go, back } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    payment: "wechat",
    order: null,
    assetId: "rtx-9090-quantum-arc",
    assetName: "RTX-9090 Quantum Arc",
    asset: null,
    payableAmount: "...",
    balanceUsd: 0,
    balanceCny: 0
  },
  onLoad(options) {
    if (options && options.id) {
      this.setData({ assetId: options.id })
    }
    this.loadPageData()
  },
  onShow() {
    if (!this.data.asset) {
      this.loadPageData()
    }
  },
  async loadPageData() {
    await Promise.allSettled([
      this.loadAsset(),
      this.loadProfileBalance()
    ])
  },
  async loadAsset() {
    try {
      const asset = await api.getAssetDetail(this.data.assetId)
      this.setData({
        asset: {
          ...asset,
          imageUrl: asset.imageUrl || asset.image_url || "",
          imageKey: asset.imageKey || asset.image_key || ""
        },
        assetName: asset.name || this.data.assetName,
        payableAmount: asset.price ? (Math.round(Number(asset.price || 0) * 7.23 * 100) / 100).toFixed(2) : "..."
      })
    } catch (error) {
      // noop
    }
  },
  async loadProfileBalance() {
    try {
      const profile = await api.getProfile({ forceRefresh: true })
      this.setData({
        balanceUsd: Number(profile.user.balance_usd || 0),
        balanceCny: Number(profile.user.balance_cny || 0)
      })
    } catch (error) {
      // noop
    }
  },
  async ensureOrder() {
    if (this.data.order) return

    try {
      const order = await api.createOrder({
        assetId: this.data.assetId,
        paymentMethod: this.data.payment
      })
      this.setData({
        order,
        payableAmount: order.amountCny || this.data.payableAmount
      })
    } catch (error) {
      wx.showToast({
        title: "订单创建失败",
        icon: "none"
      })
    }
  },
  goBack() {
    back("detail")
  },
  selectPayment(event) {
    this.setData({
      payment: event.currentTarget.dataset.value,
      order: null
    })
  },
  async confirmPay() {
    try {
      if (this.data.payment === "balance" && Number(this.data.balanceUsd || 0) < Number(this.data.asset && this.data.asset.price ? this.data.asset.price : 0)) {
        wx.showToast({
          title: "余额不足，请选择微信支付演示",
          icon: "none"
        })
        return
      }

      let order = this.data.order
      if (!order || !order.id) {
        order = await api.createOrder({
          assetId: this.data.assetId,
          paymentMethod: this.data.payment
        })
        this.setData({ order })
      }

      await api.payOrder(order.id)
      await this.loadProfileBalance()
      wx.showToast({
        title: this.data.payment === "balance" ? "支付成功" : "演示支付成功",
        icon: "success"
      })
      setTimeout(() => {
        wx.reLaunch({ url: "/pages/profile/index" })
      }, 400)
    } catch (error) {
      wx.showToast({
        title: "支付失败",
        icon: "none"
      })
    }
  },
  goTo(event) {
    go(event.currentTarget.dataset.route)
  }
})
