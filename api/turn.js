const https = require('https');
const net = require('net');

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
    const requestBody = JSON.stringify({ format: 'urls' });
    const requestOptions = {
      method: 'PUT',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(requestBody),
      },
    };
    const configuredIp = process.env.XIRSYS_IP;
    const pinnedIp = net.isIP(configuredIp) ? configuredIp : '134.209.159.89';
    requestOptions.agent = new https.Agent({
      lookup: (_hostname, options, callback) => {
        if (options && options.all) {
          return callback(null, [{ address: pinnedIp, family: 4 }]);
        }
        return callback(null, pinnedIp, 4);
      },
    });

    const upstream = await new Promise((resolve, reject) => {
      const upstreamRequest = https.request(turnUrl, requestOptions, (upstreamResponse) => {
        let responseBody = '';
        upstreamResponse.setEncoding('utf8');
        upstreamResponse.on('data', (chunk) => { responseBody += chunk; });
        upstreamResponse.on('end', () => {
          try {
            resolve({ status: upstreamResponse.statusCode || 0, payload: JSON.parse(responseBody) });
          } catch (error) {
            reject(new Error(`Xirsys returned invalid JSON (${upstreamResponse.statusCode || 0})`));
          }
        });
      });
      upstreamRequest.on('error', reject);
      upstreamRequest.write(requestBody);
      upstreamRequest.end();
    });

    const providerIceServers = upstream.payload?.v?.iceServers;
    const iceServers = Array.isArray(providerIceServers)
      ? providerIceServers
      : providerIceServers && typeof providerIceServers === 'object'
        ? [providerIceServers]
        : null;

    if (upstream.status < 200 || upstream.status >= 300 || upstream.payload?.s !== 'ok' || !iceServers) {
      console.error('TURN provider rejected', upstream.status, upstream.payload?.s, upstream.payload?.e || upstream.payload?.error || (typeof upstream.payload?.v === 'string' ? upstream.payload.v.slice(0, 200) : 'no-details'));
      return response.status(502).json({ error: 'TURN provider rejected the request' });
    }

    response.setHeader('Cache-Control', 'no-store');
    return response.status(200).json({ iceServers });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('TURN provider unavailable', message);
    return response.status(502).json({ error: 'TURN provider unavailable' });
  }
};
