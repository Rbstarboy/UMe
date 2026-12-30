module.exports = async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    return response.status(405).json({ error: 'Method not allowed' });
  }

  const baseUrl = process.env.XIRSYS_URL;
  const ident = process.env.XIRSYS_IDENT;
  const secret = process.env.XIRSYS_SECRET;
  const channel = process.env.XIRSYS_CHANNEL;

  if (!baseUrl || !ident || !secret || !channel) {
    return response.status(503).json({ error: 'TURN is not configured' });
  }

  try {
    const auth = Buffer.from(`${ident}:${secret}`).toString('base64');
    const turnUrl = `${baseUrl.replace(/\/+$/, '')}/_turn/${encodeURIComponent(channel)}`;
    const turnResponse = await fetch(turnUrl, {
      method: 'PUT',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ format: 'urls', expire: 600 }),
    });
    const payload = await turnResponse.json();
    const providerIceServers = payload?.v?.iceServers;
    const iceServers = Array.isArray(providerIceServers)
      ? providerIceServers
      : providerIceServers && typeof providerIceServers === 'object'
        ? [providerIceServers]
        : null;

    if (!turnResponse.ok || payload?.s !== 'ok' || !iceServers) {
      return response.status(502).json({ error: 'TURN provider rejected the request' });
    }

    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({ iceServers });
  } catch (error) {
    console.error('TURN provider unavailable', error instanceof Error ? error.message : String(error));
    return response.status(502).json({ error: 'TURN provider unavailable' });
  }
};
