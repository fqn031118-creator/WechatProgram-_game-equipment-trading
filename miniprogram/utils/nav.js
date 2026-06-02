const routes = {
  login: "/pages/login/index",
  home: "/pages/home/index",
  market: "/pages/market/index",
  appraise: "/pages/appraise/index",
  detail: "/pages/detail/index",
  checkout: "/pages/checkout/index",
  message: "/pages/message/index",
  profile: "/pages/profile/index",
  edit: "/pages/edit/index",
  recharge: "/pages/recharge/index"
}

const tabRoutes = new Set(["home", "market", "appraise", "message", "profile"])

function getCurrentRoute() {
  const pages = getCurrentPages()
  if (!pages.length) return ""
  return pages[pages.length - 1].route ? `/${pages[pages.length - 1].route}` : ""
}

function go(route) {
  const url = routes[route]
  if (!url) return
  if (getCurrentRoute() === url) return

  if (tabRoutes.has(route)) {
    wx.redirectTo({ url })
    return
  }

  wx.navigateTo({ url })
}

function back(fallback = "home") {
  const pages = getCurrentPages()
  if (pages.length > 1) {
    wx.navigateBack({ delta: 1 })
    return
  }

  wx.redirectTo({ url: routes[fallback] })
}

module.exports = {
  go,
  back,
  routes
}
