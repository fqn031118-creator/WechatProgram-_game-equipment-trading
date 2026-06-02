const { go } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    messages: []
  },
  onLoad() {
    this.loadMessages()
  },
  onShow() {
    if (!this.data.messages.length) {
      this.loadMessages()
    }
  },
  async loadMessages() {
    try {
      const { items } = await api.getMessages()
      this.setData({ messages: items })
    } catch (error) {
      wx.showToast({
        title: "消息加载失败",
        icon: "none"
      })
    }
  },
  goTo(event) {
    go(event.currentTarget.dataset.route)
  }
})
