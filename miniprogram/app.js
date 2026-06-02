App({
  globalData: {
    session: null
  },
  onLaunch() {
    const session = wx.getStorageSync("session") || null
    this.globalData.session = session
  },
  setSession(session) {
    this.globalData.session = session
    wx.setStorageSync("session", session)
  },
  clearSession() {
    this.globalData.session = null
    wx.removeStorageSync("session")
  }
})
