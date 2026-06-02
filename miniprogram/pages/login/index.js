const api = require("../../utils/api")

Page({
  data: {
    loading: false,
    agreed: false,
    userInfo: {
      nickName: "",
      avatarUrl: ""
    },
    phoneAuthorized: false,
    phoneNumber: "",
    sessionMode: "",
    loginNote: "",
    profileReady: false
  },
  onShow() {
    const app = getApp()
    if (app.globalData.session && app.globalData.session.token) {
      wx.reLaunch({ url: "/pages/home/index" })
    }
  },
  buildSessionUser(user) {
    return {
      id: user.id,
      username: user.username,
      nickname: user.nickname,
      avatarUrl: user.avatar_url || user.avatarUrl || "",
      displayName: user.display_name || user.displayName || user.nickname || user.username,
      phone: user.phone || "",
      phoneVerified: !!(user.phone_verified || user.phoneVerified)
    }
  },
  applyProfileToSession(profile) {
    const app = getApp()
    const session = app.globalData.session || {}
    const sessionUser = this.buildSessionUser(profile.user)

    app.setSession({
      ...session,
      user: sessionUser,
      profile: {
        nickName: sessionUser.displayName || sessionUser.nickname,
        avatarUrl: sessionUser.avatarUrl
      }
    })
  },
  async refreshProfileSession() {
    api.resetSessionCache()
    const profile = await api.getProfile({ forceRefresh: true })
    this.applyProfileToSession(profile)
    return profile
  },
  isUsableNickname(value) {
    const nickname = String(value || "").trim()
    return !!nickname && nickname !== "微信用户"
  },
  isUsableAvatar(value) {
    return !!String(value || "").trim()
  },
  updateProfileReady(nextUserInfo) {
    const userInfo = nextUserInfo || this.data.userInfo
    this.setData({
      profileReady: this.isUsableNickname(userInfo.nickName) && this.isUsableAvatar(userInfo.avatarUrl)
    })
  },
  toggleAgreement() {
    this.setData({
      agreed: !this.data.agreed
    })
  },
  handleChooseAvatar(event) {
    const avatarUrl = event.detail && event.detail.avatarUrl ? event.detail.avatarUrl : ""
    const userInfo = {
      ...this.data.userInfo,
      avatarUrl
    }
    this.setData({ userInfo })
    this.updateProfileReady(userInfo)
  },
  handleNicknameInput(event) {
    const nickName = event.detail && event.detail.value ? event.detail.value.trim() : ""
    const userInfo = {
      ...this.data.userInfo,
      nickName
    }
    this.setData({ userInfo })
    this.updateProfileReady(userInfo)
  },
  async performWechatLogin(profileOverride) {
    const loginProfile = profileOverride || this.data.userInfo
    const loginRes = await new Promise((resolve, reject) => {
      wx.login({
        success: resolve,
        fail: reject
      })
    })

    if (!loginRes.code) {
      throw new Error("wx.login did not return code")
    }

    const session = await api.wxLogin({
      code: loginRes.code,
      profile: loginProfile
    })

    const app = getApp()
    app.setSession({
      token: session.token,
      openid: session.openid,
      user: session.user,
      mode: session.mode,
      note: session.note,
      profile: {
        ...loginProfile
      }
    })

    let uploadedAvatarUrl = loginProfile.avatarUrl || ""
    if (uploadedAvatarUrl && !/^https?:\/\//.test(uploadedAvatarUrl)) {
      try {
        const uploadResult = await api.uploadAvatar(uploadedAvatarUrl)
        uploadedAvatarUrl = uploadResult.avatarUrl || uploadedAvatarUrl
        this.setData({
          userInfo: {
            ...loginProfile,
            avatarUrl: uploadedAvatarUrl
          }
        })

        await api.updateProfile({
          nickname: loginProfile.nickName || (session.user && session.user.nickname) || "",
          displayName: loginProfile.nickName || (session.user && session.user.displayName) || "",
          avatarUrl: uploadedAvatarUrl
        })
      } catch (error) {
        // Keep local avatar path for current session if upload fails.
      }
    }

    const profile = await this.refreshProfileSession()
    const currentUser = profile.user

    const syncedUserInfo = {
      nickName: currentUser.display_name || currentUser.nickname || loginProfile.nickName || "",
      avatarUrl: currentUser.avatar_url || uploadedAvatarUrl || loginProfile.avatarUrl || ""
    }

    this.setData({
      sessionMode: session.mode || "",
      loginNote: session.note || "",
      phoneAuthorized: !!currentUser.phone_verified,
      phoneNumber: currentUser.phone || "",
      userInfo: syncedUserInfo
    })
    this.updateProfileReady(syncedUserInfo)

    return {
      ...session,
      user: this.buildSessionUser(currentUser)
    }
  },
  async handlePhoneAuth(event) {
    const detail = event.detail || {}

    if (!this.data.agreed) {
      wx.showToast({
        title: "请先同意用户协议",
        icon: "none"
      })
      return
    }

    if (!detail.code && !(detail.encryptedData && detail.iv) && !detail.phoneNumber) {
      wx.showToast({
        title: "未完成手机号授权",
        icon: "none"
      })
      return
    }

    this.setData({ loading: true })

    try {
      await this.performWechatLogin()
      const profile = await api.updatePhone({
        code: detail.code || "",
        encryptedData: detail.encryptedData || "",
        iv: detail.iv || "",
        phoneNumber: detail.phoneNumber || ""
      })
      this.applyProfileToSession(profile)

      this.setData({
        phoneAuthorized: true,
        phoneNumber: profile.user.phone || ""
      })

      wx.showToast({
        title: "手机号已授权",
        icon: "success"
      })
    } catch (error) {
      wx.showToast({
        title: "手机号保存失败",
        icon: "none"
      })
    } finally {
      this.setData({ loading: false })
    }
  },
  async handleWechatLogin() {
    if (this.data.loading) return

    if (!this.data.agreed) {
      wx.showToast({
        title: "请先同意用户协议",
        icon: "none"
      })
      return
    }

    this.setData({ loading: true })
    try {
      let loginProfile = { ...this.data.userInfo }
      loginProfile.nickName = String(loginProfile.nickName || "").trim()
      loginProfile.avatarUrl = String(loginProfile.avatarUrl || "").trim()

      if (!this.isUsableAvatar(loginProfile.avatarUrl) || !this.isUsableNickname(loginProfile.nickName)) {
        wx.showToast({
          title: "请先选择头像并填写昵称",
          icon: "none"
        })
        return
      }

      this.setData({ userInfo: loginProfile })
      this.updateProfileReady(loginProfile)

      const session = await this.performWechatLogin(loginProfile)
      wx.showToast({
        title: session.mode === "wechat" ? "微信登录成功" : "开发模式登录成功",
        icon: "success"
      })
      setTimeout(() => {
        wx.reLaunch({ url: "/pages/home/index" })
      }, 300)
    } catch (error) {
      wx.showToast({
        title: "微信登录失败",
        icon: "none"
      })
    } finally {
      this.setData({ loading: false })
    }
  }
})
