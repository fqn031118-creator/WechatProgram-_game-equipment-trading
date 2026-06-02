// 开发期固定优先走当前机器的小程序调试地址，避免前端命中历史缓存主机，
// 导致“后台改了价格，前台却还在读另一台/另一实例”的假象。
const PRIMARY_DEV_HOST = "10.175.9.248:3007"

const HOST_CANDIDATES = [
  PRIMARY_DEV_HOST,
  "10.172.169.199:3007",
  "127.0.0.1:3007",
  "localhost:3007"
]

let lastBaseUrl = ""
const responseCache = {}
const inflightRequests = {}

function getCacheKey(options) {
  return options.cacheKey || `${options.method || "GET"}:${options.url}:${JSON.stringify(options.data || {})}`
}

function getCachedResponse(cacheKey, ttl) {
  if (!ttl || !cacheKey) return null
  const cached = responseCache[cacheKey]
  if (!cached) return null
  if (Date.now() - cached.timestamp > ttl) {
    delete responseCache[cacheKey]
    return null
  }
  return cached.data
}

function setCachedResponse(cacheKey, data) {
  if (!cacheKey) return
  responseCache[cacheKey] = {
    data,
    timestamp: Date.now()
  }
}

function clearCacheByPrefix(prefixes) {
  const list = Array.isArray(prefixes) ? prefixes : [prefixes]
  Object.keys(responseCache).forEach((key) => {
    if (list.some((prefix) => key.indexOf(prefix) === 0)) {
      delete responseCache[key]
    }
  })
}

function getSessionToken() {
  const session = wx.getStorageSync("session") || null
  return session && session.token ? session.token : ""
}

function getHostCandidates() {
  const savedHost = wx.getStorageSync("apiHost")
  const hosts = []

  hosts.push(PRIMARY_DEV_HOST)

  if (savedHost && savedHost !== PRIMARY_DEV_HOST) {
    hosts.push(savedHost)
  }

  HOST_CANDIDATES.forEach((host) => {
    if (hosts.indexOf(host) === -1) {
      hosts.push(host)
    }
  })

  return hosts
}

function buildBaseUrl(host) {
  return `http://${host}/api`
}

function shouldRetry(statusCode) {
  return !statusCode || statusCode >= 500
}

function getAuthHeader() {
  const token = getSessionToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function requestOnce(baseUrl, options) {
  const token = getSessionToken()
  lastBaseUrl = baseUrl

  return new Promise((resolve, reject) => {
    const headers = {
      "Content-Type": "application/json"
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    wx.request({
      url: `${baseUrl}${options.url}`,
      method: options.method || "GET",
      data: options.data,
      header: headers,
      timeout: 4000,
      success(res) {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          wx.setStorageSync("apiHost", baseUrl.replace(/^http:\/\//, "").replace(/\/api$/, ""))
          resolve(res.data)
          return
        }

        const error = new Error(getErrorMessage(res))
        error.statusCode = res.statusCode
        reject(error)
      },
      fail(err) {
        const error = new Error(err && err.errMsg ? err.errMsg : "request failed")
        error.statusCode = 0
        reject(error)
      }
    })
  })
}

function getErrorMessage(res) {
  if (res && res.data && res.data.error) {
    return res.data.error
  }
  return `Request failed with ${res.statusCode}`
}

async function request(options) {
  const cacheKey = getCacheKey(options)
  const ttl = Number(options.ttl || 0)
  const useCache = (options.method || "GET") === "GET" && ttl > 0 && !options.forceRefresh

  if (useCache) {
    const cached = getCachedResponse(cacheKey, ttl)
    if (cached) {
      return cached
    }
    if (inflightRequests[cacheKey]) {
      return inflightRequests[cacheKey]
    }
  }

  const runner = (async () => {
  const hosts = getHostCandidates()
  let lastError = null

  for (let index = 0; index < hosts.length; index += 1) {
    const baseUrl = buildBaseUrl(hosts[index])

    try {
      const data = await requestOnce(baseUrl, options)
      if (useCache) {
        setCachedResponse(cacheKey, data)
      }
      return data
    } catch (error) {
      lastError = error
      if (!shouldRetry(error.statusCode) || index === hosts.length - 1) {
        break
      }
    }
  }

  throw lastError || new Error("request failed")
  })()

  if (!useCache) {
    return runner
  }

  inflightRequests[cacheKey] = runner
  try {
    return await runner
  } finally {
    delete inflightRequests[cacheKey]
  }
}

module.exports = {
  clearCacheByPrefix,
  resetSessionCache() {
    clearCacheByPrefix(["profile", "messages", "dashboard", "market", "appraisals", "asset:", "wallet:"])
  },
  getLastBaseUrl() {
    return lastBaseUrl
  },
  getHostCandidates,
  wxLogin(data) {
    this.resetSessionCache()
    return request({ url: "/auth/wx-login", method: "POST", data })
  },
  getDashboard() {
    return request({ url: "/dashboard", cacheKey: "dashboard", ttl: 10000 })
  },
  getMarket() {
    return request({ url: "/market", cacheKey: "market", ttl: 10000 })
  },
  getAppraisals(params) {
    const query = params && params.limit ? `?limit=${encodeURIComponent(params.limit)}` : ""
    return request({ url: `/appraisals${query}`, cacheKey: `appraisals:${query}`, ttl: 8000 })
  },
  createAppraisal(data) {
    clearCacheByPrefix(["appraisals", "dashboard", "profile"])
    return request({ url: "/appraisals", method: "POST", data })
  },
  getAssetDetail(id) {
    return request({ url: `/assets/${id}`, cacheKey: `asset:${id}`, ttl: 15000 })
  },
  createListing(id, data) {
    clearCacheByPrefix(["profile", "market", "dashboard", `asset:${id}`])
    return request({ url: `/assets/${id}/list`, method: "POST", data })
  },
  getProfile(options) {
    const nextOptions = options || {}
    return request({
      url: "/user/profile",
      cacheKey: "profile",
      ttl: 8000,
      forceRefresh: !!nextOptions.forceRefresh
    })
  },
  updateProfile(data) {
    clearCacheByPrefix(["profile"])
    return request({ url: "/user/profile", method: "PUT", data })
  },
  updatePhone(data) {
    clearCacheByPrefix(["profile"])
    return request({ url: "/user/phone", method: "POST", data })
  },
  getWalletHistory(options) {
    const nextOptions = options || {}
    return request({
      url: "/wallet/history",
      cacheKey: "wallet:history",
      ttl: 5000,
      forceRefresh: !!nextOptions.forceRefresh
    })
  },
  createRecharge(data) {
    clearCacheByPrefix(["profile", "wallet:", "messages"])
    return request({ url: "/wallet/recharge", method: "POST", data })
  },
  uploadFile(options) {
    const hosts = getHostCandidates()

    return new Promise((resolve, reject) => {
      const tryNext = (index) => {
        if (index >= hosts.length) {
          reject(new Error("upload failed"))
          return
        }

        const baseUrl = buildBaseUrl(hosts[index])
        lastBaseUrl = baseUrl

        wx.uploadFile({
          url: `${baseUrl}${options.url}`,
          filePath: options.filePath,
          name: options.name || "file",
          formData: options.formData || {},
          header: getAuthHeader(),
          timeout: 12000,
          success(res) {
            let data = {}
            try {
              data = JSON.parse(res.data || "{}")
            } catch (error) {
              data = {}
            }

            if (res.statusCode >= 200 && res.statusCode < 300) {
              wx.setStorageSync("apiHost", baseUrl.replace(/^http:\/\//, "").replace(/\/api$/, ""))
              resolve(data)
              return
            }

            if (shouldRetry(res.statusCode) && index < hosts.length - 1) {
              tryNext(index + 1)
              return
            }

            reject(new Error((data && data.error) || `Upload failed with ${res.statusCode}`))
          },
          fail(err) {
            if (index < hosts.length - 1) {
              tryNext(index + 1)
              return
            }
            reject(new Error(err && err.errMsg ? err.errMsg : "upload failed"))
          }
        })
      }

      tryNext(0)
    })
  },
  uploadAvatar(filePath) {
    return this.uploadFile({ url: "/uploads/avatar", filePath, name: "file" })
  },
  uploadAppraisalScreenshot(filePath) {
    return this.uploadFile({ url: "/uploads/appraisal", filePath, name: "file" })
  },
  getMessages() {
    return request({ url: "/messages", cacheKey: "messages", ttl: 10000 })
  },
  createOrder(data) {
    clearCacheByPrefix(["market", "dashboard", "profile"])
    return request({ url: "/orders", method: "POST", data })
  },
  payOrder(id) {
    clearCacheByPrefix(["profile", "market", "dashboard"])
    return request({ url: `/orders/${id}/pay`, method: "POST" })
  }
}
