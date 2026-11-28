/** Minimal fetch Response stand-in */
function jsonResponse(body, status = 200, headers = {}) {
    const lower = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]));
    return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (name) => lower[String(name).toLowerCase()] ?? null },
        json: async () => body
    };
}

module.exports = { jsonResponse };
