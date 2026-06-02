const { go, back } = require("../../utils/nav")
const api = require("../../utils/api")

Page({
  data: {
    activeGame: "CS2",
    itemName: "",
    skinName: "",
    wearValue: "",
    mode: "standard",
    submitting: false,
    listing: false,
    uploadInfo: null,
    appraisalResult: null,
    recentAppraisals: [],
    games: ["CS2", "VALORANT", "DOTA 2", "PUBG"]
  },
  onLoad() {
    this.loadRecentAppraisals()
  },
  onShow() {
    if (!this.data.recentAppraisals.length) {
      this.loadRecentAppraisals()
    }
  },
  async loadRecentAppraisals() {
    try {
      const response = await api.getAppraisals({ limit: 4 })
      this.setData({
        recentAppraisals: response.items || []
      })
    } catch (error) {
      this.setData({
        recentAppraisals: []
      })
    }
  },
  goTo(event) {
    go(event.currentTarget.dataset.route)
  },
  goBack() {
    back("home")
  },
  setGame(event) {
    this.setData({
      activeGame: event.currentTarget.dataset.value
    })
  },
  setMode(event) {
    this.setData({
      mode: event.currentTarget.dataset.value
    })
  },
  onItemNameInput(event) {
    this.setData({ itemName: event.detail.value })
  },
  onSkinInput(event) {
    this.setData({ skinName: event.detail.value })
  },
  onWearInput(event) {
    this.setData({ wearValue: event.detail.value })
  },
  chooseFile() {
    wx.chooseMedia({
      count: 1,
      mediaType: ["image"],
      sourceType: ["album", "camera"],
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file) return
        this.setData({
          uploadInfo: {
            path: file.tempFilePath,
            size: file.size || 0,
            name: file.tempFilePath.split("/").pop(),
            sizeText: `${(((file.size || 0) / 1024)).toFixed(1)} KB`
          }
        })
      },
      fail: () => {
        wx.showToast({
          title: "未选择截图",
          icon: "none"
        })
      }
    })
  },
  buildPayload() {
    return {
      game: this.data.activeGame,
      itemName: this.data.itemName,
      skinName: this.data.skinName,
      wearValue: this.data.wearValue,
      mode: this.data.mode,
      upload: this.data.uploadInfo || {}
    }
  },
  async startAppraisal() {
    if (this.data.submitting) return

    if (!this.data.itemName && !this.data.uploadInfo) {
      wx.showToast({
        title: "请填写装备名或上传截图",
        icon: "none"
      })
      return
    }

    this.setData({ submitting: true })

    try {
      let uploadInfo = this.data.uploadInfo
      if (uploadInfo && uploadInfo.path && !uploadInfo.serverUrl) {
        const uploaded = await api.uploadAppraisalScreenshot(uploadInfo.path)
        uploadInfo = {
          ...uploadInfo,
          name: uploaded.fileName || uploadInfo.name,
          serverPath: uploaded.screenshotPath || "",
          serverUrl: uploaded.screenshotUrl || "",
          staticPath: uploaded.staticPath || ""
        }
        this.setData({ uploadInfo })
      }

      const response = await api.createAppraisal({
        ...this.buildPayload(),
        upload: uploadInfo || {}
      })
      const appraisalResult = response.appraisal
        ? {
            ...response.appraisal,
            assetId: response.asset && response.asset.id ? response.asset.id : response.appraisal.assetId || "",
            assetStatus: response.asset && response.asset.status ? response.asset.status : response.appraisal.assetStatus || "",
            canList: !!(response.asset && response.asset.canList)
          }
        : null
      this.setData({
        appraisalResult
      })
      wx.showToast({
        title: "鉴定完成",
        icon: "success"
      })
      this.loadRecentAppraisals()
    } catch (error) {
      wx.showToast({
        title: "鉴定提交失败",
        icon: "none"
      })
    } finally {
      this.setData({ submitting: false })
    }
  },
  openAppraisedAsset() {
    const assetId = this.data.appraisalResult && this.data.appraisalResult.assetId
    if (!assetId) return
    wx.navigateTo({ url: `/pages/detail/index?id=${assetId}` })
  },
  async listAppraisedAsset() {
    const result = this.data.appraisalResult
    if (!result || !result.assetId || !result.canList || this.data.listing) return

    this.setData({ listing: true })
    try {
      await api.createListing(result.assetId)
      this.setData({
        appraisalResult: {
          ...result,
          assetStatus: "listed",
          canList: false
        }
      })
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
      this.setData({ listing: false })
    }
  }
})
