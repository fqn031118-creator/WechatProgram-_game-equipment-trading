const { back } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    nickname: "",
    bio: "",
    tags: [],
    phone: "",
    phoneVerified: false,
    avatarUrl: "",
    displayName: "",
    uid: "",
    uidDisplay: "8820-XRAY-99",
    phoneDisplay: "未绑定"
  },
  onShow() {
    this.loadProfile()
  },
  async loadProfile() {
    try {
      const profile = await api.getProfile()
      this.setData({
        nickname: profile.user.nickname,
        bio: profile.user.bio,
        phone: profile.user.phone,
        phoneVerified: !!profile.user.phone_verified,
        avatarUrl: profile.user.avatar_url || "",
        displayName: profile.user.display_name || profile.user.username,
        uid: profile.user.uid || "",
        uidDisplay: profile.user.uid || "8820-XRAY-99",
        phoneDisplay: profile.user.phone || "未绑定",
        tags: profile.games.map((item) => ({
          name: item.active ? `• ${item.name} ×` : item.name,
          active: !!item.active,
          rawName: item.name
        }))
      })
    } catch (error) {
      wx.showToast({
        title: "资料加载失败",
        icon: "none"
      })
    }
  },
  goBack() {
    back("profile")
  },
  onNicknameInput(event) {
    this.setData({ nickname: event.detail.value })
  },
  onBioInput(event) {
    this.setData({ bio: event.detail.value })
  },
  toggleTag(event) {
    const index = event.currentTarget.dataset.index
    const tags = this.data.tags.map((tag, currentIndex) => {
      if (currentIndex !== index) return tag
      return {
        ...tag,
        active: !tag.active,
        name: !tag.active ? `• ${tag.rawName} ×` : tag.rawName
      }
    })
    this.setData({ tags })
  },
  async mockEditAvatar() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: ["album", "camera"],
      success: async (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file) return
        try {
          const uploadResult = await api.uploadAvatar(file.tempFilePath)
          const nextAvatarUrl = uploadResult.avatarUrl || file.tempFilePath
          this.setData({ avatarUrl: nextAvatarUrl })
          const app = getApp()
          const session = app.globalData.session || {}
          if (session.user) {
            session.user.avatarUrl = nextAvatarUrl
            if (session.profile) {
              session.profile.avatarUrl = nextAvatarUrl
            }
            app.setSession(session)
          }
          wx.showToast({
            title: "头像已上传",
            icon: "success"
          })
        } catch (error) {
          this.setData({ avatarUrl: file.tempFilePath })
          wx.showToast({
            title: "头像上传失败",
            icon: "none"
          })
        }
      },
      fail: () => {
        wx.showToast({
          title: "头像选择取消",
          icon: "none"
        })
      }
    })
  },
  async handlePhoneAuth(event) {
    const detail = event.detail || {}
    const hasEncryptedPayload = detail.encryptedData && detail.iv
    const hasCode = !!detail.code
    const fallbackPhoneNumber = detail.phoneNumber

    if (!hasCode && !hasEncryptedPayload && !fallbackPhoneNumber) {
      wx.showToast({
        title: "未完成手机号授权",
        icon: "none"
      })
      return
    }

    const mockPhone = fallbackPhoneNumber || "138 **** 9901"

    try {
      const profile = await api.updatePhone({
        code: detail.code || "",
        encryptedData: detail.encryptedData || "",
        iv: detail.iv || "",
        phoneNumber: mockPhone
      })
      this.setData({
        phone: profile.user.phone,
        phoneVerified: !!profile.user.phone_verified,
        phoneDisplay: profile.user.phone || "未绑定"
      })
      wx.showToast({
        title: "手机号已更新",
        icon: "success"
      })
    } catch (error) {
      wx.showToast({
        title: "手机号更新失败",
        icon: "none"
      })
    }
  },
  async saveProfile() {
    try {
      const profile = await api.updateProfile({
        nickname: this.data.nickname,
        bio: this.data.bio,
        avatarUrl: this.data.avatarUrl,
        displayName: this.data.displayName,
        games: this.data.tags.map((tag) => ({
          name: tag.rawName,
          active: tag.active
        }))
      })

      const app = getApp()
      const session = app.globalData.session || {}
      session.user = {
        ...(session.user || {}),
        nickname: profile.user.nickname,
        avatarUrl: profile.user.avatar_url,
        displayName: profile.user.display_name,
        phone: profile.user.phone,
        phoneVerified: !!profile.user.phone_verified
      }
      session.profile = {
        ...(session.profile || {}),
        nickName: profile.user.nickname,
        avatarUrl: profile.user.avatar_url
      }
      app.setSession(session)

      wx.showToast({
        title: "已保存修改",
        icon: "success"
      })
      setTimeout(() => {
        wx.reLaunch({ url: "/pages/profile/index" })
      }, 400)
    } catch (error) {
      wx.showToast({
        title: "保存失败",
        icon: "none"
      })
    }
  }
})
