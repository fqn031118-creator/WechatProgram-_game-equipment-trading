const { back } = require("../../utils/nav")
const api = require("../../utils/api")

const PRESET_AMOUNTS = [
  { value: 68, label: "轻量补仓", badge: "" },
  { value: 188, label: "常用档位", badge: "" },
  { value: 388, label: "赠送 $3", badge: "HOT" },
  { value: 688, label: "赠送 $8", badge: "BONUS" },
  { value: 1288, label: "赠送 $18", badge: "MAX" },
  { value: 2588, label: "大额补充", badge: "" }
]

Page({
  data: {
    loading: false,
    selectedAmount: 188,
    customAmount: "",
    payment: "wechat",
    amountOptions: PRESET_AMOUNTS,
    balanceUsd: 0,
    balanceCny: 0,
    estimateUsd: 26,
    bonusUsd: 0,
    creditUsd: 26,
    history: []
  },
  onLoad() {
    this.refreshPage()
    this.syncEstimate()
  },
  onShow() {
    this.refreshPage()
  },
  goBack() {
    back("profile")
  },
  async refreshPage() {
    try {
      const [profile, wallet] = await Promise.all([
        api.getProfile({ forceRefresh: true }),
        api.getWalletHistory({ forceRefresh: true })
      ])
      this.setData({
        balanceUsd: Number(profile.user.balance_usd || 0),
        balanceCny: Number(profile.user.balance_cny || 0),
        history: (wallet.items || []).map((item) => ({
          ...item,
          paymentLabel: "微信支付演示"
        }))
      })
    } catch (error) {
      // noop
    }
  },
  selectAmount(event) {
    const value = Number(event.currentTarget.dataset.value || 0)
    this.setData({
      selectedAmount: value,
      customAmount: value ? "" : this.data.customAmount
    })
    this.syncEstimate()
  },
  onCustomAmountInput(event) {
    const raw = String(event.detail.value || "").replace(/[^\d.]/g, "")
    this.setData({
      customAmount: raw,
      selectedAmount: 0
    })
    this.syncEstimate()
  },
  selectPayment(event) {
    this.setData({
      payment: event.currentTarget.dataset.value || "wechat"
    })
  },
  getCurrentAmountCny() {
    const custom = Number(this.data.customAmount || 0)
    if (custom > 0) return custom
    return Number(this.data.selectedAmount || 0)
  },
  syncEstimate() {
    const amountCny = this.getCurrentAmountCny()
    const estimateUsd = amountCny > 0 ? Math.round((amountCny / 7.23) * 100) / 100 : 0
    const bonusUsd = amountCny >= 1288 ? 18 : amountCny >= 688 ? 8 : amountCny >= 388 ? 3 : 0
    const creditUsd = Math.round((estimateUsd + bonusUsd) * 100) / 100
    this.setData({
      estimateUsd,
      bonusUsd,
      creditUsd
    })
  },
  async submitRecharge() {
    if (this.data.loading) return

    const amountCny = Math.round(this.getCurrentAmountCny() * 100) / 100
    if (!amountCny || amountCny < 30) {
      wx.showToast({
        title: "充值金额至少 30 元",
        icon: "none"
      })
      return
    }

    this.setData({ loading: true })
    try {
      const response = await api.createRecharge({
        amountCny,
        paymentMethod: this.data.payment
      })

      this.setData({
        balanceUsd: Number(response.profile.user.balance_usd || 0),
        balanceCny: Number(response.profile.user.balance_cny || 0),
        history: response.recharge
          ? [{
              ...response.recharge,
              paymentLabel: "微信支付演示"
            }, ...(this.data.history || [])].slice(0, 12)
          : this.data.history
      })

      wx.showToast({
        title: "演示充值成功",
        icon: "success"
      })

      setTimeout(() => {
        wx.reLaunch({ url: "/pages/profile/index" })
      }, 350)
    } catch (error) {
      wx.showToast({
        title: error.message || "充值失败",
        icon: "none"
      })
    } finally {
      this.setData({ loading: false })
    }
  }
})
