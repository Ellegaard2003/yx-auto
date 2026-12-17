// Cloudflare Worker - 简化版优选工具
// 仅保留优选域名、优选IP、GitHub、上报和节点生成功能
// 修复记录：已修正 VMess 协议下节点名称包含中文导致 Error 1101 的问题

// 默认配置
let customPreferredIPs = [];
let customPreferredDomains = [];
let ev = true;   // 启用VLESS协议
let et = false;  // 启用Trojan协议
let vm = false;  // 启用VMess协议
let scu = 'https://url.v1.mk/sub';  // 订阅转换地址
// ECH (Encrypted Client Hello)
let enableECH = false;
let customDNS = 'https://dns.joeyblog.eu.org/joeyblog';
let customECHDomain = 'cloudflare-ech.com';

// 默认优选域名列表
const directDomains = [
    { name: "cloudflare.182682.xyz", domain: "cloudflare.182682.xyz" },
    { domain: "freeyx.cloudflare88.eu.org" },
    { domain: "bestcf.top" },
    { domain: "cdn.2020111.xyz" },
    { domain: "cf.0sm.com" },
    { domain: "cf.090227.xyz" },
    { domain: "cf.zhetengsha.eu.org" },
    { domain: "cfip.1323123.xyz" },
    { domain: "cloudflare-ip.mofashi.ltd" },
    { domain: "cf.877771.xyz" },
    { domain: "xn--b6gac.eu.org" }
];

// 默认优选IP来源URL
const defaultIPURL = 'https://raw.githubusercontent.com/qwer-search/bestip/refs/heads/main/kejilandbestip.txt';

// UUID验证
function isValidUUID(str) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
}

// 从环境变量获取配置
function getConfigValue(key, defaultValue) {
    return defaultValue || '';
}

// 从 CleanIP 获取 8443 优选 IP，按订阅启用的运营商和 IP 版本过滤。
async function fetchDynamicIPs(ipv4Enabled, ipv6Enabled, operators) {
    if (!ipv4Enabled && !ipv6Enabled) return [];

    const labels = { telecom: '电信', unicom: '联通', mobile: '移动', other: '其他' };
    const carriers = ['telecom', 'unicom', 'mobile'];
    const selectedCarriers = carriers.filter(carrier => operators[carrier]);

    // 「全部」已包含各运营商。需要「其他」时请求一次总表；总表失败再请求已选运营商。
    const all = operators.other ? await fetchSource('all') : [];
    const sourceNodes = all.length ? all : (await Promise.all(selectedCarriers.map(fetchSource))).flat();
    const nodes = [];
    const seen = new Set();
    const counts = { telecom: 0, unicom: 0, mobile: 0, other: 0 };
    for (const { address, port, carrier } of sourceNodes) {
        if (!operators[carrier]) continue;
        const isIPv6 = address.startsWith('[');
        if (isIPv6 ? !ipv6Enabled : !ipv4Enabled) continue;
        // 同一 IP 可能同时被多个运营商推荐，先按选择筛选，再按地址和端口去重。
        const endpoint = `${address}:${port}`;
        if (seen.has(endpoint)) continue;
        seen.add(endpoint);
        // 多个节点的上游备注相同，用列表序号避免客户端按名称合并。
        const name = `CleanIP-${labels[carrier]}-${String(++counts[carrier]).padStart(2, '0')}`;
        nodes.push({ ip: isIPv6 ? address.slice(1, -1) : address, port, name });
    }
    return nodes;

    async function fetchSource(source) {
        const isp = source === 'all' ? '' : `&isp=${source}`;
        try {
            const response = await fetch(`https://cleanip.io/api/cf-best-ip?format=txt${isp}&port=8443`, {
                signal: AbortSignal.timeout(5000)
            });
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const rows = [];
            for (const line of (await response.text()).split(/\r?\n/)) {
                // 上游以 IP:端口#备注 返回节点，保留端口，跳过非节点行。
                const match = line.trim().match(/^(\[[\da-f:.]+\]|(?:\d{1,3}\.){3}\d{1,3}):(\d{1,5})(?:#(.*))?$/i);
                if (!match) continue;
                const [, address, portText, remark = ''] = match;
                const port = Number(portText);
                if (!port || !URL.canParse(`http://${address}:${port}`)) continue;
                // 专用列表以接口确定运营商；总表以备注确定，全网、IPv6 和未标记行归入「其他」。
                const parts = remark.split('|');
                const label = (parts[1] ?? parts[0]).trim();
                const carrier = source === 'all' ? carriers.find(key => labels[key] === label) ?? 'other' : source;
                rows.push({ address, port, carrier });
            }
            if (!rows.length) console.warn(`[CleanIP] ${source} 未返回有效节点`);
            return rows;
        } catch (error) {
            console.warn(`[CleanIP] ${source} 取源失败：${error.message}`);
            return [];
        }
    }
}

// 整理成数组
async function 整理成数组(内容) {
    var 替换后的内容 = 内容.replace(/[	"'\r\n]+/g, ',').replace(/,+/g, ',');
    if (替换后的内容.charAt(0) == ',') 替换后的内容 = 替换后的内容.slice(1);
    if (替换后的内容.charAt(替换后的内容.length - 1) == ',') 替换后的内容 = 替换后的内容.slice(0, 替换后的内容.length - 1);
    const 地址数组 = 替换后的内容.split(',');
    return 地址数组;
}

// 请求优选API
async function 请求优选API(urls, 默认端口 = '443', 超时时间 = 3000) {
    if (!urls?.length) return [];
    const results = new Set();
    await Promise.allSettled(urls.map(async (url) => {
        try {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 超时时间);
            const response = await fetch(url, { signal: controller.signal });
            clearTimeout(timeoutId);
            let text = '';
            try {
                const buffer = await response.arrayBuffer();
                const contentType = (response.headers.get('content-type') || '').toLowerCase();
                const charset = contentType.match(/charset=([^\s;]+)/i)?.[1]?.toLowerCase() || '';

                // 根据 Content-Type 响应头判断编码优先级
                let decoders = ['utf-8', 'gb2312']; // 默认优先 UTF-8
                if (charset.includes('gb') || charset.includes('gbk') || charset.includes('gb2312')) {
                    decoders = ['gb2312', 'utf-8']; // 如果明确指定 GB 系编码，优先尝试 GB2312
                }

                // 尝试多种编码解码
                let decodeSuccess = false;
                for (const decoder of decoders) {
                    try {
                        const decoded = new TextDecoder(decoder).decode(buffer);
                        // 验证解码结果的有效性
                        if (decoded && decoded.length > 0 && !decoded.includes('\ufffd')) {
                            text = decoded;
                            decodeSuccess = true;
                            break;
                        } else if (decoded && decoded.length > 0) {
                            // 如果有替换字符 (U+FFFD)，说明编码不匹配，继续尝试下一个编码
                            continue;
                        }
                    } catch (e) {
                        // 该编码解码失败，尝试下一个
                        continue;
                    }
                }

                // 如果所有编码都失败或无效，尝试 response.text()
                if (!decodeSuccess) {
                    text = await response.text();
                }

                // 如果返回的是空或无效数据，返回
                if (!text || text.trim().length === 0) {
                    return;
                }
            } catch (e) {
                console.error('Failed to decode response:', e);
                return;
            }
            const lines = text.trim().split('\n').map(l => l.trim()).filter(l => l);
            const isCSV = lines.length > 1 && lines[0].includes(',');
            const IPV6_PATTERN = /^[^\[\]]*:[^\[\]]*:[^\[\]]/;
            if (!isCSV) {
                lines.forEach(line => {
                    const hashIndex = line.indexOf('#');
                    const [hostPart, remark] = hashIndex > -1 ? [line.substring(0, hashIndex), line.substring(hashIndex)] : [line, ''];
                    let hasPort = false;
                    if (hostPart.startsWith('[')) {
                        hasPort = /\]:(\d+)$/.test(hostPart);
                    } else {
                        const colonIndex = hostPart.lastIndexOf(':');
                        hasPort = colonIndex > -1 && /^\d+$/.test(hostPart.substring(colonIndex + 1));
                    }
                    const port = new URL(url).searchParams.get('port') || 默认端口;
                    results.add(hasPort ? line : `${hostPart}:${port}${remark}`);
                });
            } else {
                const headers = lines[0].split(',').map(h => h.trim());
                const dataLines = lines.slice(1);
                if (headers.includes('IP地址') && headers.includes('端口') && headers.includes('数据中心')) {
                    const ipIdx = headers.indexOf('IP地址'), portIdx = headers.indexOf('端口');
                    const remarkIdx = headers.indexOf('国家') > -1 ? headers.indexOf('国家') :
                        headers.indexOf('城市') > -1 ? headers.indexOf('城市') : headers.indexOf('数据中心');
                    const tlsIdx = headers.indexOf('TLS');
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        if (tlsIdx !== -1 && cols[tlsIdx]?.toLowerCase() !== 'true') return;
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        results.add(`${wrappedIP}:${cols[portIdx]}#${cols[remarkIdx]}`);
                    });
                } else if (headers.some(h => h.includes('IP')) && headers.some(h => h.includes('延迟')) && headers.some(h => h.includes('下载速度'))) {
                    const ipIdx = headers.findIndex(h => h.includes('IP'));
                    const delayIdx = headers.findIndex(h => h.includes('延迟'));
                    const speedIdx = headers.findIndex(h => h.includes('下载速度'));
                    const port = new URL(url).searchParams.get('port') || 默认端口;
                    dataLines.forEach(line => {
                        const cols = line.split(',').map(c => c.trim());
                        const wrappedIP = IPV6_PATTERN.test(cols[ipIdx]) ? `[${cols[ipIdx]}]` : cols[ipIdx];
                        results.add(`${wrappedIP}:${port}#CF优选 ${cols[delayIdx]}ms ${cols[speedIdx]}MB/s`);
                    });
                }
            }
        } catch (e) { }
    }));
    return Array.from(results);
}

// 3X-UI 的流量计数是字节，客户端订阅头的到期时间是 Unix 秒。缺少额度不能当成不限量。
function normalizeUserInfo({ uploadByte, downloadByte, totalByte, expire }) {
    const bytes = [uploadByte, downloadByte, totalByte];
    if (!bytes.every(n => /^\d+$/.test(String(n)) && Number.isSafeInteger(Number(n)))) return null;
    const [upload, download, total] = bytes.map(Number);
    const time = Number(expire);
    const seconds = time >= 1e12 ? Math.floor(time / 1000) : time;
    return { upload, download, total, expire: Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 8640000000000 ? seconds : 0 };
}

// 从原始订阅链接获取流量信息
async function fetchSubscriptionUserInfo(originalSubUrl) {
    if (!originalSubUrl) return null;
    try {
        // 请求原始订阅，先取标准响应头，不下载或转存上游节点列表。
        if (!['http:', 'https:'].includes(new URL(originalSubUrl).protocol)) return null;
        const response = await fetch(originalSubUrl, {
            headers: { 'Accept': 'text/plain, */*', 'User-Agent': 'mihomo' },
            signal: AbortSignal.timeout(5000),
            cache: 'no-store'
        });
        if (!response.ok) {
            console.warn('[UserInfo] 请求失败:', response.status);
            return null;
        }
        const header = response.headers.get('subscription-userinfo') || '';
        const fields = {};
        for (const part of header.split(/[;,]/)) {
            const match = part.trim().match(/^(upload|download|total|expire)\s*=\s*(-?\d+)$/i);
            if (match) fields[match[1].toLowerCase()] = match[2];
        }
        const info = normalizeUserInfo({
            uploadByte: fields.upload, downloadByte: fields.download, totalByte: fields.total, expire: fields.expire
        });
        if (info) {
            response.body?.cancel().catch(() => {});
            return info;
        }

        // 兼容新版 3X-UI 的 ?format=info 和网页内嵌 JSON，不执行上游页面脚本。
        const html = await response.text();
        const embedded = html.match(/window\.__SUB_PAGE_DATA__\s*=\s*(\{[\s\S]*?\})\s*;?\s*<\/script>/i);
        if (embedded || html.trimStart().startsWith('{')) {
            const data = JSON.parse(embedded ? embedded[1] : html);
            return normalizeUserInfo(data.obj ?? data);
        }
        // 解析HTML中的data属性
        const templateTag = html.match(/<template\b[^>]*\bid\s*=\s*["']subscription-data["'][^>]*>/i)?.[0];
        if (!templateTag) return null;

        // 提取各个data属性
        const attrs = {};
        for (const [, key, value] of templateTag.matchAll(/data-(uploadbyte|downloadbyte|totalbyte|expire)\s*=\s*["'](-?\d+)["']/gi)) {
            attrs[key.toLowerCase()] = value;
        }
        return normalizeUserInfo({
            uploadByte: attrs.uploadbyte, downloadByte: attrs.downloadbyte, totalByte: attrs.totalbyte, expire: attrs.expire
        });
    } catch {
        // 流量接口不可用时，仍返回可用节点；日志不记录带令牌的原始订阅地址。
        console.warn('[UserInfo] 无法获取上游流量');
        return null;
    }
}

// 用于不读取订阅头的客户端；额度用完后显示 0，total=0 则表示不限量。
function remainingTraffic({ upload, download, total }) {
    if (!total) return '不限量';
    const bytes = Math.max(0, total - upload - download);
    return bytes >= 2 ** 30 ? (bytes / 2 ** 30).toFixed(2) + ' GiB' : (bytes / 2 ** 20).toFixed(2) + ' MiB';
}

// 从GitHub获取优选IP（保留原有功能，同时支持优选API）
async function fetchAndParseNewIPs(piu) {
    const url = piu || defaultIPURL;
    try {
        const response = await fetch(url);
        if (!response.ok) return [];
        const text = await response.text();
        const results = [];
        const lines = text.trim().replace(/\r/g, "").split('\n');
        const regex = /^(\[[\da-f:.]+\]|[^:]+):(\d+)#(.*)$/i;

        for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine) continue;
            const match = trimmedLine.match(regex);
            if (match) {
                results.push({
                    ip: match[1].replace(/^\[|\]$/g, ''),
                    port: parseInt(match[2], 10),
                    name: match[3].trim() || match[1]
                });
            }
        }
        return results;
    } catch (error) {
        return [];
    }
}

const XHTTP_MODES = ['packet-up', 'auto', 'stream-up', 'stream-one'];
const HTTP_PORTS = new Set([80, 8080, 8880, 2052, 2082, 2086, 2095]);

// 生成VLESS链接
function generateLinksFromSource(list, user, workerDomain, disableNonTLS, customPath, forcePort, echConfig, transport) {
    const links = [];
    const isXHTTP = transport.network === 'xhttp';
    for (const item of list) {
        let name = (item.isp || item.name || item.domain || item.ip).replace(/\s/g, '_');
        if (item.colo?.trim()) name += '-' + item.colo.trim();
        const address = item.ip.includes(':') ? '[' + item.ip + ']' : item.ip;
        // 强制端口只生成一次，并按最终端口判断 TLS，避免同一 8443 节点混入明文链接。
        const ports = forcePort ? [forcePort] : item.port ? [item.port] : [443, 80];
        for (const port of ports) {
            const tls = !HTTP_PORTS.has(port);
            if (!tls && disableNonTLS) continue;
            const params = new URLSearchParams({
                encryption: 'none', security: tls ? 'tls' : 'none',
                type: transport.network, host: workerDomain, path: customPath
            });
            if (tls) {
                params.set('sni', workerDomain);
                params.set('fp', 'chrome');
                if (echConfig) {
                    params.set('alpn', 'h3,h2,http/1.1');
                    params.set('ech', echConfig);
                }
            }
            if (isXHTTP) params.set('mode', transport.mode);
            const remark = name + '-' + port + (isXHTTP ? '-XHTTP' : '-WS') + (tls ? '-TLS' : '');
            links.push('vless://' + user + '@' + address + ':' + port + '?' + params + '#' + encodeURIComponent(remark));
        }
    }
    return links;
}

// 生成Trojan链接
async function generateTrojanLinksFromSource(list, user, workerDomain, disableNonTLS = false, customPath = '/', forcePort = null, echConfig = null) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const defaultHttpsPorts = [443];
    const defaultHttpPorts = disableNonTLS ? [] : [80];
    const links = [];
    const wsPath = customPath || '/';
    const password = user;  // Trojan使用UUID作为密码

    list.forEach(item => {
        let nodeNameBase = item.isp ? item.isp.replace(/\s/g, '_') : (item.name || item.domain || item.ip);
        if (item.colo && item.colo.trim()) {
            nodeNameBase = `${nodeNameBase}-${item.colo.trim()}`;
        }
        const safeIP = item.ip.includes(':') ? `[${item.ip}]` : item.ip;

        let portsToGenerate = [];

        if (item.port) {
            const port = item.port;
            if (CF_HTTPS_PORTS.includes(port)) {
                portsToGenerate.push({ port: port, tls: true });
            } else if (CF_HTTP_PORTS.includes(port)) {
                if (!disableNonTLS) {
                    portsToGenerate.push({ port: port, tls: false });
                }
            } else {
                portsToGenerate.push({ port: port, tls: true });
            }
        } else {
            defaultHttpsPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: true });
            });
            defaultHttpPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: false });
            });
        }

        portsToGenerate.forEach(({ port, tls }) => {
            const actualPort = forcePort ? parseInt(forcePort) : port;
            if (tls) {
                const wsNodeName = `${nodeNameBase}-${actualPort}-Trojan-WS-TLS`;
                const wsParams = new URLSearchParams({
                    security: 'tls',
                    sni: workerDomain,
                    fp: 'chrome',
                    type: 'ws',
                    host: workerDomain,
                    path: wsPath
                });
                if (echConfig) {
                    wsParams.set('alpn', 'h3,h2,http/1.1');
                    wsParams.set('ech', echConfig);
                }
                links.push(`trojan://${password}@${safeIP}:${actualPort}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            } else {
                const wsNodeName = `${nodeNameBase}-${actualPort}-Trojan-WS`;
                const wsParams = new URLSearchParams({
                    security: 'none',
                    type: 'ws',
                    host: workerDomain,
                    path: wsPath
                });
                links.push(`trojan://${password}@${safeIP}:${actualPort}?${wsParams.toString()}#${encodeURIComponent(wsNodeName)}`);
            }
        });
    });
    return links;
}

// 生成VMess链接 (已修复中文名导致1101报错的问题)
function generateVMessLinksFromSource(list, user, workerDomain, disableNonTLS = false, customPath = '/', forcePort = null, echConfig = null) {
    const CF_HTTP_PORTS = [80, 8080, 8880, 2052, 2082, 2086, 2095];
    const CF_HTTPS_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
    const defaultHttpsPorts = [443];
    const defaultHttpPorts = disableNonTLS ? [] : [80];
    const links = [];
    const wsPath = customPath || '/';

    list.forEach(item => {
        let nodeNameBase = item.isp ? item.isp.replace(/\s/g, '_') : (item.name || item.domain || item.ip);
        if (item.colo && item.colo.trim()) {
            nodeNameBase = `${nodeNameBase}-${item.colo.trim()}`;
        }
        const safeIP = item.ip.includes(':') ? `[${item.ip}]` : item.ip;

        let portsToGenerate = [];

        if (item.port) {
            const port = item.port;
            if (CF_HTTPS_PORTS.includes(port)) {
                portsToGenerate.push({ port: port, tls: true });
            } else if (CF_HTTP_PORTS.includes(port)) {
                if (!disableNonTLS) {
                    portsToGenerate.push({ port: port, tls: false });
                }
            } else {
                portsToGenerate.push({ port: port, tls: true });
            }
        } else {
            defaultHttpsPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: true });
            });
            defaultHttpPorts.forEach(port => {
                portsToGenerate.push({ port: port, tls: false });
            });
        }

        portsToGenerate.forEach(({ port, tls }) => {
            const actualPort = forcePort ? parseInt(forcePort) : port;
            const vmessConfig = {
                v: "2",
                ps: tls ? `${nodeNameBase}-${actualPort}-VMess-WS-TLS` : `${nodeNameBase}-${actualPort}-VMess-WS`,
                add: safeIP,
                port: actualPort.toString(),
                id: user,
                aid: "0",
                scy: "auto",
                net: "ws",
                type: "none",
                host: workerDomain,
                path: wsPath,
                tls: tls ? "tls" : "none"
            };
            if (tls) {
                vmessConfig.sni = workerDomain;
                vmessConfig.fp = "chrome";
            }

            // 核心修复：处理中文编码，防止 btoa 报错
            const jsonStr = JSON.stringify(vmessConfig);
            const vmessBase64 = btoa(encodeURIComponent(jsonStr).replace(/%([0-9A-F]{2})/g,
                function toSolidBytes(match, p1) {
                    return String.fromCharCode('0x' + p1);
                }));

            links.push(`vmess://${vmessBase64}`);
        });
    });
    return links;
}

// 生成订阅内容
async function handleSubscriptionRequest(request, user, customDomain, piu, ipv4Enabled, ipv6Enabled, operators, evEnabled, etEnabled, vmEnabled, disableNonTLS, customPath, forcePort = null, echConfig = null) {
    const url = new URL(request.url);
    const finalLinks = [];
    const workerDomain = url.hostname;  // workerDomain始终是请求的hostname
    const nodeDomain = customDomain || workerDomain;  // 用户输入的域名用于生成节点时的host/sni
    const target = (url.searchParams.get('target') || 'base64').toLowerCase();
    const transportPath = customPath || '/';
    // 各订阅的来源和传输选项独立，避免 Worker 并发取源时互相覆盖。
    const epd = url.searchParams.get('epd') !== 'no';  // 启用优选域名
    const epi = url.searchParams.get('epi') !== 'no';  // 启用优选IP
    const egi = url.searchParams.get('egi') !== 'no';  // 启用GitHub优选
    const transport = {
        network: (url.searchParams.get('transport') || 'ws').toLowerCase(),
        mode: url.searchParams.get('mode') || url.searchParams.get('xhttpMode') || 'packet-up'
    };
    if (!['ws', 'xhttp'].includes(transport.network)) {
        return new Response('传输协议仅支持 ws 或 xhttp', { status: 400 });
    }
    if (transport.network === 'xhttp') {
        if (!XHTTP_MODES.includes(transport.mode)) {
            return new Response('不支持的 XHTTP 模式', { status: 400 });
        }
        if (!evEnabled || etEnabled || vmEnabled) {
            return new Response('XHTTP 请仅选择 VLESS 协议', { status: 400 });
        }
        if (!['base64', 'v2ray', 'mihomo', 'clash', 'clashr'].includes(target)) {
            return new Response('XHTTP 请使用 Mihomo 或 V2Ray 订阅', { status: 400 });
        }
        if (forcePort && HTTP_PORTS.has(forcePort)) {
            return new Response('XHTTP 需要 HTTPS 端口，例如 443 或 8443', { status: 400 });
        }
        disableNonTLS = true;
    }

    // 获取原始订阅链接（如果提供）
    const originalSubUrl = url.searchParams.get('originalSub');
    let userInfo = null;
    if (originalSubUrl) {
        userInfo = await fetchSubscriptionUserInfo(originalSubUrl);
    }

    // 确保至少有一个协议被启用
    const hasProtocol = evEnabled || etEnabled || vmEnabled;
    const useVL = hasProtocol ? evEnabled : true;  // 如果没有选择任何协议，默认使用VLESS

    function addVlessNodes(list) {
        if (useVL) {
            finalLinks.push(...generateLinksFromSource(list, user, nodeDomain, disableNonTLS, transportPath, forcePort, echConfig, transport));
        }
    }

    // 从GitHub IP生成链接（VLESS）
    function addPreferredNodes(list) {
        addVlessNodes(list.filter(item => isIPOperatorEnabled(item) && (item.ip.includes(':') ? ipv6Enabled : ipv4Enabled)));
    }

    async function addNodesFromList(list) {
        addVlessNodes(list);
        if (etEnabled) {
            finalLinks.push(...await generateTrojanLinksFromSource(list, user, nodeDomain, disableNonTLS, transportPath, forcePort, echConfig));
        }
        if (vmEnabled) {
            finalLinks.push(...generateVMessLinksFromSource(list, user, nodeDomain, disableNonTLS, transportPath, forcePort, echConfig));
        }
    }

    // 自定义和 GitHub IP 按来源备注识别运营商，没有明确标记的归入「其他」。
    function isIPOperatorEnabled({ name }) {
        if (/移动|\b(?:CMCC|China Mobile)\b/i.test(name)) return operators.mobile;
        if (/联通|\b(?:CUCC|China Unicom)\b/i.test(name)) return operators.unicom;
        if (/电信|\b(?:CTCC|China Telecom)\b/i.test(name)) return operators.telecom;
        return operators.other;
    }

    // 原生地址
    const nativeList = [{ ip: nodeDomain, isp: '原生地址' }];
    await addNodesFromList(nativeList);

    // 优选域名
    if (epd) {
        const domainList = directDomains.map(d => ({ ip: d.domain, isp: d.name || d.domain }));
        await addNodesFromList(domainList);
    }

    // 优选IP
    if (epi) {
        try {
            const dynamicIPList = await fetchDynamicIPs(ipv4Enabled, ipv6Enabled, operators);
            if (dynamicIPList.length > 0) {
                await addNodesFromList(dynamicIPList);
            }
        } catch (error) {
            console.error('获取动态IP失败:', error);
        }
    }

    // GitHub优选 / 优选API
    if (egi) {
        try {
            // 检查是否是优选API URL（以https://开头）
            if (piu && piu.toLowerCase().startsWith('https://')) {
                // 从优选API获取IP列表
                const 优选API的IP = await 请求优选API([piu]);
                if (优选API的IP && 优选API的IP.length > 0) {
                    // 解析IP字符串格式：IP:端口#备注
                    const IP列表 = 优选API的IP.map(原始地址 => {
                        // 统一正则: 匹配 域名/IPv4/IPv6地址 + 可选端口 + 可选备注
                        const regex = /^(\[[\da-fA-F:]+\]|[\d.]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*)(?::(\d+))?(?:#(.+))?$/;
                        const match = 原始地址.match(regex);

                        if (match) {
                            const 节点地址 = match[1].replace(/[\[\]]/g, ''); // 移除IPv6的方括号
                            const 节点端口 = match[2] || 443;
                            const 节点备注 = match[3] || 节点地址;
                            return {
                                ip: 节点地址,
                                port: parseInt(节点端口),
                                name: 节点备注
                            };
                        }
                        return null;
                    }).filter(item => item !== null);

                    addPreferredNodes(IP列表);
                }
            } else if (piu && piu.includes('\n')) {
                // 支持多行文本，包含混合格式（优选API URL + IP列表）
                const 完整优选列表 = await 整理成数组(piu);
                const 优选API = [], 优选IP = [], 其他节点 = [];

                for (const 元素 of 完整优选列表) {
                    if (元素.toLowerCase().startsWith('https://')) {
                        优选API.push(元素);
                    } else if (元素.toLowerCase().includes('://')) {
                        其他节点.push(元素);
                    } else {
                        优选IP.push(元素);
                    }
                }

                // 从优选API获取IP
                if (优选API.length > 0) {
                    const 优选API的IP = await 请求优选API(优选API);
                    优选IP.push(...优选API的IP);
                }

                // 解析所有IP并生成节点
                if (优选IP.length > 0) {
                    const IP列表 = 优选IP.map(原始地址 => {
                        const regex = /^(\[[\da-fA-F:]+\]|[\d.]+|[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?)*)(?::(\d+))?(?:#(.+))?$/;
                        const match = 原始地址.match(regex);

                        if (match) {
                            const 节点地址 = match[1].replace(/[\[\]]/g, '');
                            const 节点端口 = match[2] || 443;
                            const 节点备注 = match[3] || 节点地址;
                            return {
                                ip: 节点地址,
                                port: parseInt(节点端口),
                                name: 节点备注
                            };
                        }
                        return null;
                    }).filter(item => item !== null);

                    addPreferredNodes(IP列表);
                }
            } else {
                // 原有的GitHub优选逻辑（单URL）
                const newIPList = await fetchAndParseNewIPs(piu);
                addPreferredNodes(newIPList);
            }
        } catch (error) {
            console.error('获取优选IP失败:', error);
        }
    }

    if (finalLinks.length === 0) {
        const errorRemark = "所有节点获取失败";
        const errorLink = `vless://00000000-0000-0000-0000-000000000000@127.0.0.1:80?encryption=none&security=none&type=ws&host=error.com&path=%2F#${encodeURIComponent(errorRemark)}`;
        finalLinks.push(errorLink);
    }

    // 如果有流量信息，在第一个节点备注中添加流量信息
    if (userInfo && finalLinks.length > 0 && !['mihomo', 'clash', 'clashr'].includes(target)) {
        const firstLink = finalLinks[0];
        const linkParts = firstLink.split('#');
        if (linkParts.length === 2) {
            const originalRemark = decodeURIComponent(linkParts[1]);
            const uploadMB = (userInfo.upload / 1024 / 1024).toFixed(2);
            const downloadMB = (userInfo.download / 1024 / 1024).toFixed(2);
            const totalGB = userInfo.total > 0 ? (userInfo.total / 1024 / 1024 / 1024).toFixed(2) + 'GB' : '∞';
            const expireInfo = userInfo.expire > 0 ? new Date(userInfo.expire * 1000).toLocaleDateString('zh-CN') : '无期限';
            const trafficInfo = `[↑${uploadMB}MB ↓${downloadMB}MB 总${totalGB} 剩余${remainingTraffic(userInfo)} 到期${expireInfo}]`;
            finalLinks[0] = `${linkParts[0]}#${encodeURIComponent(trafficInfo + ' ' + originalRemark)}`;
            console.log('[Sub] 已在第一个节点添加流量信息');
        }
    }

    let subscriptionContent;
    let contentType = 'text/plain; charset=utf-8';

    switch (target) {
        case 'mihomo':
        case 'clash':
        case 'clashr': {
            const policy = url.searchParams.get('rules') || 'simple';
            if (!['simple', 'classic'].includes(policy)) return new Response('未知分流模板', { status: 400 });
            const template = policy === 'classic' ? await getClassicTemplate(url.origin) : null;
            // 新模板暂不可用时不要用精简规则覆盖客户端已有的分流策略。
            if (policy === 'classic' && !template) {
                return new Response('经典模板暂不可用，请稍后重试或选择精简分流', {
                    status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '300' }
                });
            }
            subscriptionContent = generateClashConfig(finalLinks, userInfo, template);
            contentType = 'text/yaml; charset=utf-8';
            break;
        }
        case 'surge':
        case 'surge2':
        case 'surge3':
        case 'surge4':
            subscriptionContent = generateSurgeConfig(finalLinks);
            break;
        case 'quantumult':
        case 'quanx':
            subscriptionContent = generateQuantumultConfig(finalLinks);
            break;
        default:
            subscriptionContent = btoa(finalLinks.join('\n'));
    }

    // 构建响应头
    const headers = {
        'Content-Type': contentType,
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
    };

    // 添加subscription-userinfo响应头
    if (userInfo) {
        const userInfoParts = [];
        userInfoParts.push(`upload=${userInfo.upload}`);
        userInfoParts.push(`download=${userInfo.download}`);
        userInfoParts.push(`total=${userInfo.total}`);
        if (userInfo.expire > 0) {
            userInfoParts.push(`expire=${userInfo.expire}`);
        }
        headers['subscription-userinfo'] = userInfoParts.join('; ');
        headers['Access-Control-Expose-Headers'] = 'Subscription-Userinfo';
    } else {
        console.log('[Sub] userInfo为空，未添加subscription-userinfo响应头');
    }

    return new Response(subscriptionContent, { headers });
}

// 将分享链接还原成 Mihomo 节点。URLSearchParams 只解码一次，保留路径中的查询串和字面量 %。
function parseMihomoProxy(link) {
    let proxy, path, host, mode, ech;
    if (link.startsWith('vmess://')) {
        const bytes = Uint8Array.from(atob(link.slice(8)), c => c.charCodeAt(0));
        const vmess = JSON.parse(new TextDecoder().decode(bytes));
        proxy = {
            name: vmess.ps, type: 'vmess', server: vmess.add, port: Number(vmess.port),
            uuid: vmess.id, alterId: Number(vmess.aid), cipher: vmess.scy,
            network: 'ws', tls: vmess.tls === 'tls'
        };
        path = vmess.path;
        host = vmess.host;
    } else {
        const uri = new URL(link);
        const params = uri.searchParams;
        const type = uri.protocol.slice(0, -1);
        proxy = {
            name: decodeURIComponent(uri.hash.slice(1)), type, server: uri.hostname, port: Number(uri.port),
            [type === 'trojan' ? 'password' : 'uuid']: decodeURIComponent(uri.username),
            network: params.get('type'), tls: params.get('security') === 'tls'
        };
        path = params.get('path') || '/';
        host = params.get('host');
        mode = params.get('mode');
        ech = params.get('ech');
    }
    // 订阅链接用方括号包住 IPv6；Clash 的 server 和 port 各自单独填写。
    proxy.server = proxy.server.replace(/^\[|\]$/g, '');
    proxy.udp = true;
    if (proxy.tls) {
        proxy[proxy.type === 'trojan' ? 'sni' : 'servername'] = host;
        proxy['client-fingerprint'] = 'chrome';
        proxy['skip-cert-verify'] = false;
        if (ech) proxy['ech-opts'] = { enable: true, 'query-server-name': ech.split('+')[0] };
    }
    if (proxy.network === 'xhttp') {
        proxy['xhttp-opts'] = { host, path, mode };
    } else {
        proxy['ws-opts'] = { path, headers: { Host: host } };
    }
    return proxy;
}

// 模板请求只使用文档保留地址和固定示例密码。此函数不接收用户请求、节点或订阅地址。
const TEMPLATE_NODE = 'YXTemplateProbe';

async function fetchClassicTemplate() {
    const placeholder = 'ss://' + btoa('aes-128-gcm:template-example').replace(/=+$/, '')
        + '@192.0.2.1:443#' + TEMPLATE_NODE;
    const params = new URLSearchParams({
        target: 'clash', url: placeholder, insert: 'false', emoji: 'true', list: 'false',
        xudp: 'false', udp: 'false', tfo: 'false', expand: 'true', scv: 'false',
        fdn: 'false', new_name: 'true'
    });
    const response = await fetch('https://url.v1.mk/sub?' + params, {
        headers: { 'User-Agent': 'Mihomo' },
        redirect: 'manual',
        signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) throw new Error('无法下载分流模板');
    return parseClassicTemplate(await response.text());
}

// 只接受该服务的分组列表和逐行规则。不要拼接第三方 YAML，也不继承节点、DNS 或控制端口。
function parseClassicTemplate(text) {
    const lines = text.replace(/\r/g, '').split('\n');
    const start = lines.indexOf('proxy-groups:');
    const end = lines.indexOf('rules:');
    if (start < 0 || end <= start || end - start > 1500) throw new Error('缺少分组');
    const groups = [];
    const targets = new Set(['DIRECT', 'REJECT']);
    let group;
    for (const line of lines.slice(start + 1, end)) {
        if (!line.trim()) continue;
        if (line.startsWith('  - name: ')) {
            const name = line.slice(10).trim();
            if (!name || name.length > 120 || name.includes(',') || targets.has(name) || name === TEMPLATE_NODE) {
                throw new Error('分组名称无效');
            }
            targets.add(name);
            group = { name, proxies: [] };
            groups.push(group);
        } else if (group && line.startsWith('    type: ')) {
            group.type = line.slice(10).trim();
        } else if (group && line.startsWith('      - ')) {
            group.proxies.push(line.slice(8).trim());
        } else if (group && /^    interval: \d+$/.test(line)) {
            group.interval = Number(line.slice(14));
        } else if (line !== '    proxies:' && !line.startsWith('    url: ')) {
            throw new Error('不支持的分组属性');
        }
    }
    // 仅允许引用组内节点、内置策略或其它已知分组，防止引入外部节点和循环依赖。
    const byName = new Map(groups.map(g => [g.name, g]));
    const visited = new Set();
    const active = new Set();
    function visit(g) {
        if (visited.has(g)) return;
        if (active.has(g)) throw new Error('分组循环引用');
        active.add(g);
        if (!['select', 'url-test'].includes(g.type) || !g.proxies.length) throw new Error('分组无效');
        if (g.type === 'url-test') {
            g.url = 'https://www.gstatic.com/generate_204';
            if (!(g.interval >= 60 && g.interval <= 86400)) g.interval = 300;
        } else {
            delete g.interval;
        }
        for (const ref of g.proxies) {
            if (ref === TEMPLATE_NODE || ref === 'DIRECT' || ref === 'REJECT') continue;
            if (!byName.has(ref)) throw new Error('分组引用了未知节点');
            visit(byName.get(ref));
        }
        active.delete(g);
        visited.add(g);
    }
    groups.forEach(visit);
    if (!groups.some(g => g.proxies.includes(TEMPLATE_NODE))) throw new Error('缺少占位节点');

    // 保留上游匹配顺序，只接收内联规则和已校验的目标，不加载远程规则集或脚本。
    const rules = [];
    const allowed = new Set(['DOMAIN', 'DOMAIN-SUFFIX', 'DOMAIN-KEYWORD', 'IP-CIDR', 'IP-CIDR6', 'GEOIP', 'PROCESS-NAME']);
    for (let i = end + 1; i < lines.length; i++) {
        const line = lines[i];
        if (!line.trim()) continue;
        if (!line.startsWith('  - ') || line.length > 1024 || rules.length >= 30000) throw new Error('规则格式无效');
        const rule = line.slice(4).trim();
        const parts = rule.split(',');
        if (parts[0] === 'MATCH') {
            if (parts.length !== 2 || !targets.has(parts[1])) throw new Error('兜底策略无效');
        } else if (!allowed.has(parts[0]) || !parts[1] || !targets.has(parts[2]) ||
                !(parts.length === 3 || (parts.length === 4 && parts[3] === 'no-resolve'))) {
            throw new Error('不支持的规则');
        }
        if (rules.at(-1)?.startsWith('MATCH,')) throw new Error('兜底策略必须位于末尾');
        rules.push(rule);
    }
    if (rules.length < 2 || !rules.at(-1).startsWith('MATCH,')) throw new Error('规则不完整');
    return { groups, rules };
}

// 边缘缓存只保存去除节点后的公共模板；6 小时更新，短暂故障最多沿用 7 天前的有效版本。
async function getClassicTemplate(origin) {
    const cache = globalThis.caches?.default;
    const key = origin + '/.yx-cache/classic-v1';
    let previous;
    if (cache) {
        try {
            const hit = await cache.match(key);
            if (hit) previous = await hit.json();
        } catch {
            // 缓存不可用时直接拉取，不改变模板请求内容。
        }
    }
    if (previous && Date.now() - previous.time < 6 * 3600000) return previous.template;
    try {
        const template = await fetchClassicTemplate();
        if (cache) {
            const body = JSON.stringify({ time: Date.now(), template });
            await cache.put(key, new Response(body, {
                headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=604800' }
            })).catch(() => console.warn('[Template] 缓存不可用'));
        }
        return template;
    } catch (error) {
        console.warn('[Template] 公共模板获取失败:', error.message);
        if (previous && Date.now() - previous.time < 7 * 86400000) return previous.template;
        return null;
    }
}

function renderClassicTemplate({ groups, rules }, proxyNames) {
    // 占位符只在组成员列表中展开。节点名与订阅参数不会进入模板请求或共享缓存。
    const expanded = groups.map(group => ({
        ...group,
        proxies: group.proxies.flatMap(name => name === TEMPLATE_NODE ? proxyNames : [name])
    }));
    return '\nproxy-groups:\n' + expanded.map(g => '  - ' + JSON.stringify(g)).join('\n')
        + '\n\nrules:\n' + rules.map(rule => '  - ' + JSON.stringify(rule)).join('\n') + '\n';
}

// 生成Clash配置（简化版，返回YAML格式）
function generateClashConfig(links, userInfo = null, template = null) {
    let yaml = '';

    // 添加流量信息注释
    if (userInfo) {
        yaml += `# Subscription User Info\n`;
        yaml += `# Upload: ${userInfo.upload} bytes\n`;
        yaml += `# Download: ${userInfo.download} bytes\n`;
        yaml += `# Total: ${userInfo.total} bytes\n`;
        yaml += `# 剩余流量: ${remainingTraffic(userInfo)}\n`;
        if (userInfo.expire > 0) {
            const expireDate = new Date(userInfo.expire * 1000).toISOString();
            yaml += `# Expire: ${expireDate}\n`;
        }
        yaml += '\n';
    }

    yaml += 'port: 7890\n';
    yaml += 'socks-port: 7891\n';
    yaml += 'allow-lan: false\n';
    yaml += 'mode: rule\n';
    yaml += 'log-level: info\n\n';
    yaml += 'proxies:\n';

    const proxyNames = [];
    const names = new Set(['PROXY', 'AUTO', 'DIRECT', 'REJECT', ...(template?.groups.map(g => g.name) || [])]);
    const seen = new Set();
    for (const link of links) {
        const proxy = parseMihomoProxy(link);
        // 多个来源可能推荐同一地址；不同地址同名时保留两者，并同步策略组引用。
        const key = JSON.stringify([proxy.type, proxy.server, proxy.port, proxy.network, proxy.tls]);
        if (seen.has(key)) continue;
        seen.add(key);
        const base = proxy.name || '节点';
        let suffix = 1;
        while (names.has(proxy.name)) proxy.name = base + ' (' + (++suffix) + ')';
        names.add(proxy.name);
        proxyNames.push(proxy.name);

        // 动态字符串按 JSON 双引号规则输出，防止备注、路径或密码被 YAML 解释成结构。
        yaml += '  - name: ' + JSON.stringify(proxy.name) + '\n';
        for (const [key, value] of Object.entries(proxy)) {
            if (key === 'name') continue;
            const scalar = key === 'server' && /^[a-f0-9:]+$/i.test(value) && value.includes(':')
                ? value : JSON.stringify(value);
            yaml += '    ' + key + ': ' + scalar + '\n';
        }
    }

    if (template) return yaml + renderClassicTemplate(template, proxyNames);

    yaml += '\nproxy-groups:\n';
    yaml += '  - name: PROXY\n';
    yaml += '    type: select\n';
    yaml += '    proxies: ' + JSON.stringify(['AUTO', ...proxyNames, 'DIRECT']) + '\n';
    yaml += '  - name: AUTO\n';
    yaml += '    type: url-test\n';
    yaml += '    url: https://www.gstatic.com/generate_204\n';
    yaml += '    interval: 600\n';
    yaml += '    tolerance: 50\n';
    yaml += '    proxies: ' + JSON.stringify(proxyNames) + '\n';
    yaml += '\nrules:\n';
    yaml += '  - DOMAIN-SUFFIX,local,DIRECT\n';
    yaml += '  - IP-CIDR,127.0.0.0/8,DIRECT\n';
    yaml += '  - GEOIP,CN,DIRECT\n';
    yaml += '  - MATCH,PROXY\n';

    return yaml;
}

// 生成Surge配置
function generateSurgeConfig(links) {
    let config = '[Proxy]\n';
    links.forEach(link => {
        const name = decodeURIComponent(link.split('#')[1] || '节点');
        config += `${name} = vless, ${link.match(/@([^:]+):(\d+)/)?.[1] || ''}, ${link.match(/@[^:]+:(\d+)/)?.[1] || '443'}, username=${link.match(/vless:\/\/([^@]+)@/)?.[1] || ''}, tls=${link.includes('security=tls')}, ws=true, ws-path=${link.match(/path=([^&#]+)/)?.[1] || '/'}, ws-headers=Host:${link.match(/host=([^&#]+)/)?.[1] || ''}\n`;
    });
    config += '\n[Proxy Group]\nPROXY = select, ' + links.map((_, i) => decodeURIComponent(links[i].split('#')[1] || `节点${i + 1}`)).join(', ') + '\n';
    return config;
}

// 生成Quantumult配置
function generateQuantumultConfig(links) {
    return btoa(links.join('\n'));
}

// 生成iOS 26风格的主页
function generateHomePage(scuValue) {
    const scu = scuValue || 'https://url.v1.mk/sub';
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <title>服务器优选工具</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
            -webkit-tap-highlight-color: transparent;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', 'Helvetica Neue', Arial, sans-serif;
            background: linear-gradient(180deg, #f5f5f7 0%, #ffffff 50%, #fafafa 100%);
            color: #1d1d1f;
            min-height: 100vh;
            padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left);
            overflow-x: hidden;
        }
        
        .container {
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        
        .header {
            text-align: center;
            padding: 48px 20px 32px;
        }
        
        .header h1 {
            font-size: 40px;
            font-weight: 700;
            letter-spacing: -0.3px;
            color: #1d1d1f;
            margin-bottom: 8px;
            line-height: 1.1;
        }
        
        .header p {
            font-size: 17px;
            color: #86868b;
            font-weight: 400;
            line-height: 1.5;
        }
        
        .card {
            background: rgba(255, 255, 255, 0.75);
            backdrop-filter: blur(30px) saturate(200%);
            -webkit-backdrop-filter: blur(30px) saturate(200%);
            border-radius: 24px;
            padding: 28px;
            margin-bottom: 20px;
            box-shadow: 0 4px 24px rgba(0, 0, 0, 0.06), 0 1px 3px rgba(0, 0, 0, 0.05);
            border: 0.5px solid rgba(0, 0, 0, 0.06);
            will-change: transform;
        }
        
        .form-group {
            margin-bottom: 24px;
        }
        
        .form-group:last-child {
            margin-bottom: 0;
        }
        
        .form-group label {
            display: block;
            font-size: 13px;
            font-weight: 600;
            color: #86868b;
            margin-bottom: 8px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        
        .form-group input,
        .form-group textarea,
        .form-group select {
            width: 100%;
            padding: 14px 16px;
            font-size: 17px;
            font-weight: 400;
            color: #1d1d1f;
            background: rgba(142, 142, 147, 0.12);
            border: 2px solid transparent;
            border-radius: 12px;
            outline: none;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            -webkit-appearance: none;
        }
        
        .form-group input:focus,
        .form-group textarea:focus,
        .form-group select:focus {
            background: rgba(142, 142, 147, 0.16);
            border-color: #007AFF;
            transform: scale(1.005);
        }
        
        .form-group select {
            appearance: auto;
            cursor: pointer;
            color-scheme: light dark;
        }

        .list-item.locked {
            opacity: 0.65;
            cursor: default;
            pointer-events: none;
        }

        .service-switch {
            width: 100%;
            border: 0;
            background: transparent;
            text-align: left;
            font: inherit;
            gap: 12px;
        }

        .service-switch:disabled {
            opacity: 0.6;
            cursor: not-allowed;
        }

        .service-switch[aria-checked="true"] + #serviceHint {
            color: #b45309;
        }

        @media (prefers-color-scheme: dark) {
            .service-switch[aria-checked="true"] + #serviceHint {
                color: #ffb454;
            }
        }

        .client-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
            gap: 10px;
            margin-top: 8px;
        }

        .client-btn.native-btn {
            width: 100%;
            white-space: normal;
            font-weight: 600;
        }

        .form-group input::placeholder,
        .form-group textarea::placeholder {
            color: #86868b;
        }
        
        .form-group small {
            display: block;
            margin-top: 8px;
            color: #86868b;
            font-size: 13px;
            line-height: 1.4;
        }
        
        .list-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 16px 0;
            min-height: 52px;
            cursor: pointer;
            border-bottom: 0.5px solid rgba(0, 0, 0, 0.08);
            transition: background-color 0.15s ease;
        }
        
        .list-item:last-child {
            border-bottom: none;
        }
        
        .list-item:active {
            background-color: rgba(142, 142, 147, 0.08);
            margin: 0 -28px;
            padding-left: 28px;
            padding-right: 28px;
        }
        
        .list-item-label {
            font-size: 17px;
            font-weight: 400;
            color: #1d1d1f;
            flex: 1;
        }
        
        .list-item-description {
            font-size: 13px;
            color: #86868b;
            margin-top: 4px;
            line-height: 1.4;
        }
        
        .switch {
            position: relative;
            width: 51px;
            height: 31px;
            background: rgba(142, 142, 147, 0.3);
            border-radius: 16px;
            transition: background 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            cursor: pointer;
            flex-shrink: 0;
        }
        
        .switch.active {
            background: #34C759;
        }
        
        .switch::after {
            content: '';
            position: absolute;
            top: 2px;
            left: 2px;
            width: 27px;
            height: 27px;
            background: #ffffff;
            border-radius: 50%;
            transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow: 0 2px 6px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0, 0, 0, 0.1);
        }
        
        .switch.active::after {
            transform: translateX(20px);
        }
        
        .btn {
            width: 100%;
            padding: 16px;
            font-size: 17px;
            font-weight: 600;
            color: #ffffff;
            background: #007AFF;
            border: none;
            border-radius: 14px;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            margin-top: 8px;
            -webkit-appearance: none;
            box-shadow: 0 4px 12px rgba(0, 122, 255, 0.25);
            will-change: transform;
        }
        
        .btn:hover {
            background: #0051D5;
            box-shadow: 0 6px 16px rgba(0, 122, 255, 0.3);
        }
        
        .btn:active {
            transform: scale(0.97);
            box-shadow: 0 2px 8px rgba(0, 122, 255, 0.2);
        }
        
        .btn:disabled {
            opacity: 0.5;
            cursor: not-allowed;
            transform: none;
        }
        
        .btn-secondary {
            background: rgba(142, 142, 147, 0.12);
            color: #007AFF;
            box-shadow: none;
        }
        
        .btn-secondary:hover {
            background: rgba(142, 142, 147, 0.16);
        }
        
        .btn-secondary:active {
            background: rgba(142, 142, 147, 0.2);
        }
        
        .result {
            margin-top: 20px;
            padding: 16px;
            background: rgba(142, 142, 147, 0.12);
            border-radius: 12px;
            font-size: 15px;
            color: #1d1d1f;
            word-break: break-all;
            display: none;
            line-height: 1.5;
        }
        
        .result.show {
            display: block;
        }
        
        .result-card {
            padding: 16px;
            background: rgba(255, 255, 255, 0.9);
            backdrop-filter: blur(20px);
            -webkit-backdrop-filter: blur(20px);
            border-radius: 12px;
            margin-bottom: 12px;
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
            border: 0.5px solid rgba(0, 0, 0, 0.06);
        }
        
        .result-url {
            margin-top: 12px;
            padding: 12px;
            background: rgba(0, 122, 255, 0.1);
            border-radius: 10px;
            font-size: 13px;
            color: #007aff;
            word-break: break-all;
            line-height: 1.5;
        }
        
        .copy-btn {
            margin-top: 8px;
            padding: 10px 16px;
            font-size: 15px;
            background: rgba(0, 122, 255, 0.1);
            color: #007aff;
            border: none;
            border-radius: 10px;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        
        .copy-btn:active {
            background: rgba(0, 122, 255, 0.2);
            transform: scale(0.98);
        }
        
        .client-btn {
            padding: 12px 16px;
            font-size: 14px;
            font-weight: 500;
            color: #007AFF;
            background: rgba(0, 122, 255, 0.1);
            border: 1px solid rgba(0, 122, 255, 0.2);
            border-radius: 12px;
            cursor: pointer;
            transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
            -webkit-appearance: none;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            min-width: 0;
        }
        
        .client-btn:active {
            transform: scale(0.97);
            background: rgba(0, 122, 255, 0.2);
            border-color: rgba(0, 122, 255, 0.3);
        }
        
        .checkbox-label {
            display: flex;
            align-items: center;
            cursor: pointer;
            font-size: 17px;
            font-weight: 400;
            user-select: none;
            -webkit-user-select: none;
            position: relative;
            z-index: 1;
            padding: 8px 0;
        }
        
        .checkbox-label input[type="checkbox"] {
            margin-right: 12px;
            width: 22px;
            height: 22px;
            cursor: pointer;
            flex-shrink: 0;
            position: relative;
            z-index: 2;
            -webkit-appearance: checkbox;
            appearance: checkbox;
        }
        
        .checkbox-label span {
            cursor: pointer;
            position: relative;
            z-index: 1;
        }
        
        .info-icon {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 16px;
            height: 16px;
            margin-right: 6px;
            background: rgba(0, 122, 255, 0.15);
            color: #007AFF;
            border-radius: 50%;
            font-size: 12px;
            font-weight: 600;
            cursor: help;
            position: relative;
        }
        
        .info-icon:hover::after {
            content: attr(data-tip);
            position: absolute;
            left: 50%;
            bottom: calc(100% + 8px);
            transform: translateX(-50%);
            padding: 8px 12px;
            background: rgba(28, 28, 30, 0.95);
            color: #ffffff;
            font-size: 13px;
            font-weight: 400;
            white-space: nowrap;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
            z-index: 1000;
            pointer-events: none;
        }
        
        .info-icon:hover::before {
            content: '';
            position: absolute;
            left: 50%;
            bottom: calc(100% + 2px);
            transform: translateX(-50%);
            border: 6px solid transparent;
            border-top-color: rgba(28, 28, 30, 0.95);
            z-index: 1000;
            pointer-events: none;
        }
        
        @media (max-width: 480px) {
            .client-btn {
                font-size: 12px;
                padding: 10px 12px;
            }
            
            .header h1 {
                font-size: 34px;
            }
        }
        
        .footer {
            text-align: center;
            padding: 32px 20px;
            color: #86868b;
            font-size: 13px;
        }
        
        .footer a {
            color: #007AFF;
            text-decoration: none;
            font-weight: 500;
            transition: opacity 0.2s ease;
        }
        
        .footer a:active {
            opacity: 0.6;
        }
        
        @media (prefers-color-scheme: dark) {
            body {
                background: linear-gradient(180deg, #000000 0%, #1c1c1e 50%, #2c2c2e 100%);
                color: #f5f5f7;
            }
            
            .card {
                background: rgba(28, 28, 30, 0.75);
                border: 0.5px solid rgba(255, 255, 255, 0.12);
                box-shadow: 0 4px 24px rgba(0, 0, 0, 0.3), 0 1px 3px rgba(0, 0, 0, 0.2);
            }
            
            .form-group input,
            .form-group textarea,
            .form-group select {
                background: rgba(142, 142, 147, 0.2);
                color: #f5f5f7;
            }
            
            .form-group input:focus,
            .form-group textarea:focus,
            .form-group select:focus {
                background: rgba(142, 142, 147, 0.25);
                border-color: #5ac8fa;
            }
            
            .list-item {
                border-bottom-color: rgba(255, 255, 255, 0.1);
            }
            
            .list-item:active {
                background-color: rgba(255, 255, 255, 0.08);
            }
            
            .list-item-label {
                color: #f5f5f7;
            }
            
            .switch {
                background: rgba(142, 142, 147, 0.4);
            }
            
            .switch.active {
                background: #30d158;
            }
            
            .switch::after {
                background: #ffffff;
            }
            
            .result {
                background: rgba(142, 142, 147, 0.2);
                color: #f5f5f7;
            }
            
            .result-card {
                background: rgba(28, 28, 30, 0.9);
                border-color: rgba(255, 255, 255, 0.1);
            }
            
            .checkbox-label span {
                color: #f5f5f7;
            }
            
            .client-btn {
                background: rgba(0, 122, 255, 0.15) !important;
                border-color: rgba(0, 122, 255, 0.3) !important;
                color: #5ac8fa !important;
            }
            
            .footer a {
                color: #5ac8fa !important;
            }
            
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>服务器优选工具</h1>
            <p>智能优选 • 一键生成</p>
        </div>
        
        <div class="card">
            <div class="form-group">
                <label>域名</label>
                <input type="text" id="domain" placeholder="请输入您的域名">
            </div>
            
            <div class="form-group">
                <label>UUID/Password</label>
                <input type="text" id="uuid" placeholder="请输入UUID或Password">
            </div>
            
            <div class="form-group">
                <label for="transport">传输协议</label>
                <select id="transport" onchange="syncTransport()">
                    <option value="ws">WebSocket</option>
                    <option value="xhttp">XHTTP</option>
                </select>
                <small id="transportTip">选择与服务器入站一致的传输协议。</small>
            </div>
            <div class="form-group" id="modeGroup" hidden>
                <label for="xhttpMode">XHTTP 模式</label>
                <select id="xhttpMode" onchange="updateModeHint()">
                    <option value="packet-up">packet-up · 分包上传</option>
                    <option value="auto">auto · 自动选择</option>
                    <option value="stream-up">stream-up · 流式上传</option>
                    <option value="stream-one">stream-one · 单流双向传输</option>
                </select>
                <small id="modeHint"></small>
            </div>
            <div class="form-group">
                <label for="customPath">传输路径（可选）</label>
                <input type="text" id="customPath" placeholder="留空则使用默认路径 /" value="/">
                <small>填写服务端配置的完整路径，例如 /proxy。默认使用 /。</small>
            </div>

            <div class="form-group">
                <label for="originalSub">
                    <span class="info-icon" data-tip="订阅刷新时同步上传、下载、总额度和到期时间">i</span>
                    原始订阅链接（可选）
                </label>
                <input type="text" id="originalSub" placeholder="留空则不添加流量信息">
                <small>填写 3X-UI 的客户端订阅地址（HTTP 或 HTTPS），可同步剩余流量。面板地址和节点分享链接不适用。</small>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchDomain')">
                <div>
                    <div class="list-item-label">启用优选域名</div>
                </div>
                <div class="switch active" id="switchDomain"></div>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchIP')">
                <div>
                    <div class="list-item-label">启用优选IP</div>
                </div>
                <div class="switch active" id="switchIP"></div>
            </div>
            
            <div class="list-item" onclick="toggleSwitch('switchGitHub')">
                <div>
                    <div class="list-item-label">启用GitHub优选</div>
                </div>
                <div class="switch active" id="switchGitHub"></div>
            </div>
            
            <div class="form-group" id="githubUrlGroup" style="margin-top: 12px;">
                <label>GitHub优选URL（可选）</label>
                <input type="text" id="githubUrl" placeholder="留空则使用默认地址" style="font-size: 15px;">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">自定义优选IP列表来源URL，留空则使用默认地址</small>
            </div>
            
            <div class="form-group" style="margin-top: 24px;">
                <label>协议选择</label>
                <div style="margin-top: 8px;">
                    <div class="list-item" onclick="toggleSwitch('switchVL')">
                        <div>
                            <div class="list-item-label">VLESS (vl)</div>
                        </div>
                        <div class="switch active" id="switchVL"></div>
                    </div>
                    <div class="list-item" onclick="toggleSwitch('switchTJ')">
                        <div>
                            <div class="list-item-label">Trojan (tj)</div>
                        </div>
                        <div class="switch" id="switchTJ"></div>
                    </div>
                    <div class="list-item" onclick="toggleSwitch('switchVM')">
                        <div>
                            <div class="list-item-label">VMess (vm)</div>
                        </div>
                        <div class="switch" id="switchVM"></div>
                    </div>
                </div>
            </div>
            
            <div class="form-group" style="margin-top: 24px;">
                <button type="button" id="useConverter" class="list-item service-switch" role="switch"
                        aria-checked="false" aria-describedby="serviceHint" onclick="toggleConverter()">
                    <span class="list-item-label">使用第三方转换服务</span>
                    <span class="switch" aria-hidden="true"></span>
                </button>
                <small id="serviceHint" aria-live="polite">本地生成：订阅由当前 Worker 生成。</small>
            </div>
            <div class="form-group" id="localRules">
                <label for="mihomoRules">Mihomo 分流规则</label>
                <select id="mihomoRules" onchange="updateRulesHint()">
                    <option value="classic">经典分流 · 分类规则和策略组</option>
                    <option value="simple">精简分流 · 手选与自动测速</option>
                </select>
                <small id="rulesHint"></small>
            </div>
            <div class="form-group">
                <label>客户端选择</label>
                <button type="button" id="mihomo" class="client-btn native-btn" onclick="generateClientLink('mihomo', 'Mihomo')">复制 Mihomo 原生订阅 · Clash Verge</button>
                <small id="clientHint">直接生成 YAML，保留传输参数、UDP 和上游流量信息。</small>
                <div class="client-grid">
                    <button type="button" class="client-btn" onclick="generateClientLink('clash', 'CLASH')">CLASH</button>
                    <button type="button" class="client-btn" data-local onclick="generateClientLink('v2ray', 'V2RAY')">V2RAY</button>
                    <button type="button" class="client-btn" data-local onclick="generateClientLink('v2ray', 'V2RAYNG')">V2RAYNG</button>
                    <button type="button" class="client-btn" data-local onclick="generateClientLink('v2ray', 'NEKORAY')">NEKORAY</button>
                    <button type="button" class="client-btn" data-local onclick="generateClientLink('v2ray', 'Shadowrocket')" style="font-size: 13px;">Shadowrocket</button>
                    <button type="button" class="client-btn" data-external hidden onclick="generateClientLink('clash', 'STASH')">STASH</button>
                    <button type="button" class="client-btn" data-external hidden onclick="generateClientLink('surge', 'SURGE')">SURGE</button>
                    <button type="button" class="client-btn" data-external hidden onclick="generateClientLink('sing-box', 'SING-BOX')">SING-BOX</button>
                    <button type="button" class="client-btn" data-external hidden onclick="generateClientLink('loon', 'LOON')">LOON</button>
                    <button type="button" class="client-btn" data-external hidden onclick="generateClientLink('quanx', 'QUANTUMULT X')" style="font-size: 13px;">QUANTUMULT X</button>
                </div>
                <div class="result-url" id="clientSubscriptionUrl" style="display: none; margin-top: 12px; padding: 12px; background: rgba(0, 122, 255, 0.1); border-radius: 8px; font-size: 13px; color: #007aff; word-break: break-all;"></div>
            </div>
            
            <div class="form-group">
                <label>IP版本选择</label>
                <div style="display: flex; gap: 16px; margin-top: 8px;">
                    <label class="checkbox-label">
                        <input type="checkbox" id="ipv4Enabled" checked>
                        <span>IPv4</span>
                    </label>
                    <label class="checkbox-label">
                        <input type="checkbox" id="ipv6Enabled" checked>
                        <span>IPv6</span>
                    </label>
                </div>
            </div>
            
            <div class="form-group">
                <label>运营商选择</label>
                <div style="display: flex; gap: 16px; flex-wrap: wrap; margin-top: 8px;">
                    <label class="checkbox-label"><input type="checkbox" id="ispMobile" checked><span>移动</span></label>
                    <label class="checkbox-label"><input type="checkbox" id="ispUnicom" checked><span>联通</span></label>
                    <label class="checkbox-label"><input type="checkbox" id="ispTelecom" checked><span>电信</span></label>
                    <label class="checkbox-label"><input type="checkbox" id="ispOther" checked><span>其他</span></label>
                </div>
                <small>全网、未标记运营商的优选 IP 归入「其他」。</small>
            </div>

            <div class="list-item" onclick="toggleSwitch('switchTLS')" style="margin-top: 8px;">
                <div>
                    <div class="list-item-label">仅TLS节点</div>
                    <div class="list-item-description">启用后只生成带TLS的节点，不生成非TLS节点（如80端口）</div>
                </div>
                <div class="switch" id="switchTLS"></div>
            </div>
            
            <div class="form-group" style="margin-top: 20px;">
                <label>
                    <span class="info-icon" data-tip="指定一个端口，强制覆盖解析结果中的端口，留空默认使用原始端口">i</span>
                    指定强制覆盖端口
                </label>
                <input type="number" id="forcePort" placeholder="留空则使用原始端口" min="1" max="65535">
                <small>填入端口后，所有节点将强制使用该端口，留空则使用原始端口</small>
            </div>
            <div class="list-item" onclick="toggleSwitch('switchECH')" style="margin-top: 8px;">
                <div>
                    <div class="list-item-label">ECH (Encrypted Client Hello)</div>
                    <div class="list-item-description">启用后节点链接将携带 ECH 参数，需客户端支持；开启时自动仅TLS</div>
                </div>
                <div class="switch" id="switchECH"></div>
            </div>
            <div class="form-group" id="echOptionsGroup" style="margin-top: 12px; display: none;">
                <label>ECH 自定义 DNS（可选）</label>
                <input type="text" id="customDNS" placeholder="例如: https://dns.joeyblog.eu.org/joeyblog" style="font-size: 14px;">
                <small style="display: block; margin-top: 6px; color: #86868b; font-size: 13px;">用于 ECH 配置查询的 DoH 地址</small>
                <label style="margin-top: 12px; display: block;">ECH 域名（可选）</label>
                <input type="text" id="customECHDomain" placeholder="例如: cloudflare-ech.com" style="font-size: 14px;">
            </div>
        </div>
        
        <div class="footer">
            <p>简化版优选工具 • 仅用于节点生成</p>
            <div style="margin-top: 20px; display: flex; justify-content: center; gap: 24px; flex-wrap: wrap;">
                <a href="https://github.com/byJoey/yx-auto" target="_blank" style="color: #007aff; text-decoration: none; font-size: 15px; font-weight: 500;">GitHub 项目</a>
                <a href="https://www.youtube.com/@joeyblog" target="_blank" style="color: #007aff; text-decoration: none; font-size: 15px; font-weight: 500;">YouTube @joeyblog</a>
            </div>
        </div>
    </div>
    
    <script>
        let switches = {
            switchDomain: true,
            switchIP: true,
            switchGitHub: true,
            switchVL: true,
            switchTJ: false,
            switchVM: false,
            switchTLS: false,
            switchECH: false
        };
        
        function toggleSwitch(id) {
            if (document.getElementById(id).parentElement.classList.contains('locked')) return;
            invalidateLink();
            const switchEl = document.getElementById(id);
            switches[id] = !switches[id];
            switchEl.classList.toggle('active');
            if (id === 'switchECH') {
                const echOpt = document.getElementById('echOptionsGroup');
                if (echOpt) echOpt.style.display = switches.switchECH ? 'block' : 'none';
                if (switches.switchECH && !switches.switchTLS) {
                    switches.switchTLS = true;
                    const tlsEl = document.getElementById('switchTLS');
                    if (tlsEl) tlsEl.classList.add('active');
                }
            }
        }
        
        
        // 订阅转换地址（从服务器注入）
        const SUB_CONVERTER_URL = ${JSON.stringify(scu).replace(/</g, '\\u003c')};
        const converterSwitch = document.getElementById('useConverter');
        let useThirdParty = false;

        function toggleConverter() {
            if (converterSwitch.disabled) return;
            useThirdParty = !useThirdParty;
            syncConverter();
        }

        function syncConverter() {
            const xhttp = document.getElementById('transport').value === 'xhttp';
            // 切换到 XHTTP 后撤销外发选择，切回 WebSocket 也需主动重新开启。
            if (xhttp) useThirdParty = false;
            converterSwitch.disabled = xhttp;
            converterSwitch.setAttribute('aria-checked', String(useThirdParty));
            converterSwitch.querySelector('.switch').classList.toggle('active', useThirdParty);
            const hint = document.getElementById('serviceHint');
            if (useThirdParty) {
                const provider = new URL(SUB_CONVERTER_URL, window.location.href).host;
                hint.textContent = '第三方转换：导入或刷新时，' + provider + ' 会收到完整订阅链接，包含 UUID / 密码和已填写的上游订阅地址。';
            } else {
                hint.textContent = xhttp ? 'XHTTP 仅支持本地生成，避免旧转换器丢失传输参数。'
                    : '本地生成：由当前 Worker 生成订阅。旧版 Clash 等客户端可开启第三方转换。';
            }
            document.getElementById('localRules').hidden = useThirdParty;
            document.querySelectorAll('[data-local]').forEach(el => el.hidden = useThirdParty);
            document.querySelectorAll('[data-external]').forEach(el => el.hidden = !useThirdParty);
            document.getElementById('mihomo').textContent = useThirdParty
                ? '复制 Clash 订阅 · 第三方转换' : '复制 Mihomo 原生订阅 · Clash Verge';
            document.getElementById('clientHint').textContent = useThirdParty
                ? '使用转换服务的规则和分组。切回本地生成可获取 V2Ray 原始订阅。'
                : '直接生成 YAML，保留传输参数、UDP 和上游流量信息。';
            invalidateLink();
        }

        // 外层转换链接只封装一次原始订阅，保留上游地址和传输路径里的查询参数。
        function buildConverterLink(subscriptionUrl, target) {
            const converter = new URL(SUB_CONVERTER_URL, window.location.href);
            const options = {
                target, url: subscriptionUrl, insert: false, emoji: true, list: false,
                xudp: false, udp: false, tfo: false, expand: true, scv: false, fdn: false, new_name: true
            };
            for (const [key, value] of Object.entries(options)) converter.searchParams.set(key, value);
            return converter.href;
        }

        function updateRulesHint() {
            const classic = document.getElementById('mihomoRules').value === 'classic';
            document.getElementById('rulesHint').textContent = classic
                ? '只用固定示例节点获取公共模板，真实节点由本站生成。'
                : '仅使用内置规则，不访问第三方转换服务。';
        }
        updateRulesHint();

        function updateModeHint() {
            const hints = {
                'packet-up': '适合经过 CDN 或反向代理的连接。',
                auto: '由客户端自动选择，实际行为取决于内核版本。',
                'stream-up': '需要中间代理支持流式上传。',
                'stream-one': '需要整条链路支持双向流，适合直连。'
            };
            document.getElementById('modeHint').textContent = hints[document.getElementById('xhttpMode').value];
        }

        // XHTTP 仅输出 VLESS + TLS，切回 WebSocket 时恢复用户原先的选择。
        let wsSelection;
        function syncTransport() {
            const xhttp = document.getElementById('transport').value === 'xhttp';
            document.getElementById('modeGroup').hidden = !xhttp;
            document.getElementById('transportTip').textContent = xhttp
                ? 'XHTTP 使用 VLESS + TLS。Clash Verge 请使用原生 Mihomo 订阅。'
                : '选择与服务器入站一致的传输协议。';
            const required = { switchVL: true, switchTJ: false, switchVM: false, switchTLS: true };
            if (xhttp && !wsSelection) wsSelection = { ...switches };
            for (const [id, value] of Object.entries(required)) {
                if (xhttp) switches[id] = value;
                else if (wsSelection) switches[id] = wsSelection[id] || (id === 'switchTLS' && switches.switchECH);
                const el = document.getElementById(id);
                el.classList.toggle('active', switches[id]);
                el.parentElement.classList.toggle('locked', xhttp);
            }
            if (!xhttp) wsSelection = null;
            syncConverter();
            updateModeHint();
        }

        syncTransport();
        // 参数修改后隐藏旧链接，避免把上一套协议的订阅误导入客户端。
        function invalidateLink() {
            const result = document.getElementById('clientSubscriptionUrl');
            result.textContent = '';
            result.style.display = 'none';
        }
        document.querySelector('.card').addEventListener('input', invalidateLink);

        function tryOpenApp(schemeUrl, fallbackCallback, timeout) {
            timeout = timeout || 2500;
            let appOpened = false;
            let callbackExecuted = false;
            const startTime = Date.now();
            
            const blurHandler = () => {
                const elapsed = Date.now() - startTime;
                if (elapsed < 3000 && !callbackExecuted) {
                    appOpened = true;
                }
            };
            
            window.addEventListener('blur', blurHandler);
            
            const hiddenHandler = () => {
                const elapsed = Date.now() - startTime;
                if (elapsed < 3000 && !callbackExecuted) {
                    appOpened = true;
                }
            };
            
            document.addEventListener('visibilitychange', hiddenHandler);
            
            const iframe = document.createElement('iframe');
            iframe.style.display = 'none';
            iframe.style.width = '1px';
            iframe.style.height = '1px';
            iframe.src = schemeUrl;
            document.body.appendChild(iframe);
            
            setTimeout(() => {
                if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
                window.removeEventListener('blur', blurHandler);
                document.removeEventListener('visibilitychange', hiddenHandler);
                
                if (!callbackExecuted) {
                    callbackExecuted = true;
                    if (!appOpened && fallbackCallback) {
                        fallbackCallback();
                    }
                }
            }, timeout);
        }
        
        function generateClientLink(clientType, clientName) {
            const domain = document.getElementById('domain').value.trim();
            const uuid = document.getElementById('uuid').value.trim();
            const customPath = document.getElementById('customPath').value.trim() || '/';
            const forcePort = document.getElementById('forcePort').value.trim();
            
            if (!domain || !uuid) {
                alert('请先填写域名和UUID/Password');
                return;
            }
            
            const network = document.getElementById('transport').value;
            const xhttp = network === 'xhttp';
            if (forcePort && !document.getElementById('forcePort').checkValidity()) {
                alert('请填写 1 到 65535 之间的整数端口');
                return;
            }
            if (xhttp && [80, 8080, 8880, 2052, 2082, 2086, 2095].includes(Number(forcePort))) {
                alert('XHTTP 请使用 HTTPS 端口，例如 443 或 8443');
                return;
            }
            if (!customPath.startsWith('/')) {
                alert('传输路径应以 / 开头');
                return;
            }

            // 检查至少选择一个协议
            if (!switches.switchVL && !switches.switchTJ && !switches.switchVM) {
                alert('请至少选择一个协议（VLESS、Trojan或VMess）');
                return;
            }
            
            const ipv4Enabled = document.getElementById('ipv4Enabled').checked;
            const ipv6Enabled = document.getElementById('ipv6Enabled').checked;
            
            const githubUrl = document.getElementById('githubUrl').value.trim();
            const originalSub = document.getElementById('originalSub').value.trim();
            if (originalSub && (!URL.canParse(originalSub) || !['http:', 'https:'].includes(new URL(originalSub).protocol))) {
                alert('请输入有效的 HTTP 或 HTTPS 客户端订阅地址');
                return;
            }
            
            const currentUrl = new URL(window.location.href);
            const baseUrl = currentUrl.origin;
            let subscriptionUrl = \`\${baseUrl}/\${uuid}/sub?domain=\${encodeURIComponent(domain)}&epd=\${switches.switchDomain ? 'yes' : 'no'}&epi=\${switches.switchIP ? 'yes' : 'no'}&egi=\${switches.switchGitHub ? 'yes' : 'no'}\`;
            
            // 添加GitHub优选URL
            if (githubUrl) {
                subscriptionUrl += \`&piu=\${encodeURIComponent(githubUrl)}\`;
            }
            
            // 添加原始订阅链接
            if (originalSub) {
                subscriptionUrl += \`&originalSub=\${encodeURIComponent(originalSub)}\`;
            }
            
            // 添加协议选择
            subscriptionUrl += '&ev=' + (switches.switchVL ? 'yes' : 'no');
            subscriptionUrl += '&transport=' + network;
            if (xhttp) subscriptionUrl += '&mode=' + document.getElementById('xhttpMode').value;
            if (switches.switchTJ) subscriptionUrl += '&et=yes';
            if (switches.switchVM) subscriptionUrl += '&mess=yes';
            
            if (!ipv4Enabled) subscriptionUrl += '&ipv4=no';
            if (!ipv6Enabled) subscriptionUrl += '&ipv6=no';
            // 默认包含所有运营商，只把取消勾选的分类写入订阅链接。
            for (const id of ['ispMobile', 'ispUnicom', 'ispTelecom', 'ispOther']) {
                if (!document.getElementById(id).checked) subscriptionUrl += '&' + id + '=no';
            }
            
            // 添加TLS控制（ECH 开启时也会在服务端强制仅 TLS）
            if (switches.switchTLS) subscriptionUrl += '&dkby=yes';
            if (switches.switchECH) {
                subscriptionUrl += '&ech=yes';
                const dnsVal = document.getElementById('customDNS') && document.getElementById('customDNS').value.trim();
                if (dnsVal) subscriptionUrl += \`&customDNS=\${encodeURIComponent(dnsVal)}\`;
                const domainVal = document.getElementById('customECHDomain') && document.getElementById('customECHDomain').value.trim();
                if (domainVal) subscriptionUrl += \`&customECHDomain=\${encodeURIComponent(domainVal)}\`;
            }
            
            // 添加强制覆盖端口
            if (forcePort && parseInt(forcePort) > 0 && parseInt(forcePort) <= 65535) {
                subscriptionUrl += '&forcePort=' + encodeURIComponent(forcePort);
            }
            
            // 添加自定义路径
            if (customPath && customPath !== '/') {
                subscriptionUrl += '&path=' + encodeURIComponent(customPath);
            }
            
            let finalUrl = subscriptionUrl;
            let schemeUrl = '';
            let displayName = clientName || '';
            
            const copyOnly = clientType === 'mihomo';
            const clash = copyOnly || clientName === 'CLASH';
            // 原生订阅使用当前 Worker，避免第三方转换丢失 XHTTP 参数和流量响应头。
            if (useThirdParty) {
                if (xhttp || clientType === 'v2ray') {
                    alert('此格式请使用本地生成');
                    return;
                }
                finalUrl = buildConverterLink(subscriptionUrl, copyOnly ? 'clash' : clientType);
            } else if (clash) {
                finalUrl += '&target=mihomo&rules=' + document.getElementById('mihomoRules').value;
            } else if (clientType !== 'v2ray') {
                alert('此客户端需要先开启第三方转换服务');
                return;
            }

            const result = document.getElementById('clientSubscriptionUrl');
            result.textContent = finalUrl;
            result.style.display = 'block';
            if (copyOnly) {
                displayName = useThirdParty ? 'Clash 第三方' : 'Mihomo 原生';
            } else if (clientName === 'CLASH') {
                schemeUrl = 'clash://install-config?url=';
            } else if (clientName === 'STASH') {
                schemeUrl = 'stash://install?url=';
            } else if (clientName === 'Shadowrocket') {
                schemeUrl = 'shadowrocket://add/';
            } else if (clientName === 'V2RAYNG') {
                schemeUrl = 'v2rayng://install?url=';
            } else if (clientName === 'NEKORAY') {
                schemeUrl = 'nekoray://install-config?url=';
            } else if (clientType === 'surge') {
                schemeUrl = 'surge:///install-config?url=';
            } else if (clientType === 'sing-box') {
                schemeUrl = 'sing-box://install-config?url=';
            } else if (clientType === 'loon') {
                schemeUrl = 'loon://install?url=';
            } else if (clientType === 'quanx') {
                schemeUrl = 'quantumult-x://install-config?url=';
            }

            async function copyLink() {
                // 客户端未唤起时，若已切换服务或修改参数，不再复制上一次的链接。
                if (result.textContent !== finalUrl) return;
                try {
                    await navigator.clipboard.writeText(finalUrl);
                    alert(displayName + ' 订阅链接已复制');
                } catch {
                    alert('请手动复制下方订阅链接');
                }
            }
            if (schemeUrl) tryOpenApp(schemeUrl + encodeURIComponent(finalUrl), copyLink);
            else copyLink();
        }
    </script>
</body>
</html>`;
}

// 主处理函数
export default {
    async fetch(request, env, ctx) {
        const url = new URL(request.url);
        const path = url.pathname;

        // 主页
        if (path === '/' || path === '') {
            const scuValue = env?.scu || scu;
            return new Response(generateHomePage(scuValue), {
                headers: { 'Content-Type': 'text/html; charset=utf-8' }
            });
        }

        // 测试优选API API: /test-optimize-api?url=xxx&port=443
        if (path === '/test-optimize-api') {
            if (request.method === 'OPTIONS') {
                return new Response(null, {
                    headers: {
                        'Access-Control-Allow-Origin': '*',
                        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
                        'Access-Control-Allow-Headers': 'Content-Type'
                    }
                });
            }

            const apiUrl = url.searchParams.get('url');
            const port = url.searchParams.get('port') || '443';
            const timeout = parseInt(url.searchParams.get('timeout') || '3000');

            if (!apiUrl) {
                return new Response(JSON.stringify({
                    success: false,
                    error: '缺少url参数'
                }), {
                    status: 400,
                    headers: {
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            }

            try {
                const results = await 请求优选API([apiUrl], port, timeout);
                return new Response(JSON.stringify({
                    success: true,
                    results: results,
                    total: results.length,
                    message: `成功获取 ${results.length} 个优选IP`
                }, null, 2), {
                    headers: {
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            } catch (error) {
                return new Response(JSON.stringify({
                    success: false,
                    error: error.message
                }), {
                    status: 500,
                    headers: {
                        'Content-Type': 'application/json; charset=utf-8',
                        'Access-Control-Allow-Origin': '*'
                    }
                });
            }
        }

        // 订阅请求格式: /{UUID或Password}/sub?domain=xxx&epd=yes&epi=yes&egi=yes
        const pathMatch = path.match(/^\/([^\/]+)\/sub$/);
        if (pathMatch) {
            const uuid = pathMatch[1];

            const domain = url.searchParams.get('domain');
            if (!domain) {
                return new Response('缺少域名参数', { status: 400 });
            }

            // 从URL参数获取配置
            const piu = url.searchParams.get('piu') || defaultIPURL;

            // 协议选择
            const evEnabled = url.searchParams.get('ev') === 'yes' || (url.searchParams.get('ev') === null && ev);
            const etEnabled = url.searchParams.get('et') === 'yes';
            const vmEnabled = url.searchParams.get('mess') === 'yes';

            // IPv4/IPv6选择
            const ipv4Enabled = url.searchParams.get('ipv4') !== 'no';
            const ipv6Enabled = url.searchParams.get('ipv6') !== 'no';

            // 旧订阅链接未指定的运营商分类默认开启。
            const operators = {
                mobile: url.searchParams.get('ispMobile') !== 'no',
                unicom: url.searchParams.get('ispUnicom') !== 'no',
                telecom: url.searchParams.get('ispTelecom') !== 'no',
                other: url.searchParams.get('ispOther') !== 'no'
            };
            // TLS控制（ECH 开启时强制仅 TLS）
            let disableNonTLS = url.searchParams.get('dkby') === 'yes';
            const echParam = url.searchParams.get('ech');
            const echEnabled = echParam === 'yes' || (echParam === null && enableECH);
            if (echEnabled) disableNonTLS = true;
            const customDNSParam = url.searchParams.get('customDNS') || customDNS;
            const customECHDomainParam = url.searchParams.get('customECHDomain') || customECHDomain;
            const echConfig = echEnabled ? `${customECHDomainParam}+${customDNSParam}` : null;

            // 强制覆盖端口
            const forcePortParam = url.searchParams.get('forcePort');
            const forcePort = forcePortParam ? Number(forcePortParam) : null;
            if (forcePort !== null && (!Number.isInteger(forcePort) || forcePort < 1 || forcePort > 65535)) {
                return new Response('端口应为 1 到 65535 之间的整数', { status: 400 });
            }

            // 自定义路径
            const customPath = url.searchParams.get('path') || '/';

            return await handleSubscriptionRequest(request, uuid, domain, piu, ipv4Enabled, ipv6Enabled, operators, evEnabled, etEnabled, vmEnabled, disableNonTLS, customPath, forcePort, echConfig);
        }

        return new Response('Not Found', { status: 404 });
    }
};
