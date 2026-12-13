# 内部 Account Services 后台

这是独立于客户网站的内部维护站。默认地址是 `http://localhost:3001`。

它会连接根目录客户网站的 API；若客户网站不是 `http://localhost:3000`，在本目录新建 `.env.local`：

```bash
CUSTOMER_SITE_URL=http://你的客户网站地址
```

上线时应仅允许内部人员访问本后台（例如 VPN、IP 白名单或公司 SSO）。
