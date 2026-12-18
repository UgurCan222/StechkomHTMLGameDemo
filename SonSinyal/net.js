// Same game protocol on two transports. Only multiplayer loads PeerJS.
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const full = 'Bu oda dolu. Aynı anda iki kişi oynayabilir.';
const notFound = 'Oda bulunamadı. Kodu ve oyunun açık olduğunu kontrol et.';
const lostHost = 'Odayı kuran oyuncuyla bağlantı kesildi.';
const failed = 'Bağlantı kurulamadı. İnternetini kontrol edip yeniden dene.';
const localOnly = 'Bu kod yerel sunucuya ait. Odayı kuran kişinin oyun adresini aç.';
const protocol = 'stech-island-v4';
const encoder = new TextEncoder();

function randomId(count) {
  const bytes = crypto.getRandomValues(new Uint8Array(count));
  // WebRTC codes start with the second half of the alphabet.
  return Array.from(bytes, (n,i) => alphabet[(n & 31) | (i ? 0 : 16)]).join('');
}

async function selectMode(s) {
  const peerCode = s.code && alphabet.indexOf(s.code[0]) >= 16;
  const page = new URL(location.href);
  if (peerCode || (s.host && (s.online || page.searchParams.get('online') === '1'))) return 'peer';
  const timer = setTimeout(() => s.abort.abort(), 3500);
  try {
    const r = await fetch(new URL('net.js', page), {
      method: 'HEAD', cache: 'no-store', signal: s.abort.signal
    });
    if (r.headers.get('X-Island-Relay') === '1') return 'relay';
  } catch { /* Static hosts may refuse HEAD. */ }
  finally { clearTimeout(timer); }
  return s.host ? 'peer' : '';
}

function openRelay(s) {
  const url = new URL('_island', location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(url);
  s.destroy = () => socket.close();
  let tag = '';
  socket.onopen = () => {
    if (!s.closed) socket.send(s.host ? 'H' : 'J' + s.code);
  };
  socket.onclose = ({code}) => {
    const errors = { 4001: lostHost, 4004: notFound, 4009: full };
    s.fail(errors[code] || 'Oyun sunucusuna bağlantı kesildi. Sunucunun açık olduğunu kontrol et.');
  };
  socket.onmessage = ({data}) => {
    if (s.closed) return;
    if (s.host && /^H[A-Z2-9]{6}$/.test(data)) {
      s.code = data.slice(1);
      s.ready();
    } else if (/^\+[a-f0-9]{12}$/.test(data)) {
      tag = 'D' + data.slice(1);
      s.joined();
    } else if (s.host && data === '-') {
      tag = '';
      s.left();
    } else if (tag && data.startsWith(tag)) {
      s.read(data.slice(tag.length));
    }
  };
  s.write = text => {
    if (!tag || socket.readyState !== WebSocket.OPEN || socket.bufferedAmount > 131072) return false;
    socket.send(tag + text);
    return true;
  };
}

async function openPeer(s) {
  if (!globalThis.RTCPeerConnection) return s.fail('Bu tarayıcı WebRTC desteklemiyor. Güncel Chrome, Edge veya Firefox ile dene.');
  await import('./vendor/network/peerjs.min.js');
  if (s.closed) return;
  if (s.host) s.code = randomId(6);
  const id = protocol + '-' + s.code;
  const peer = new window.peerjs.Peer(s.host ? id : protocol + '-guest-' + randomId(16), {
    secure: true, debug: 0
  });
  let channel, reconnectTimer, retries = 0;
  s.destroy = () => {
    clearTimeout(reconnectTimer);
    peer.destroy();
  };
  s.write = text => {
    if (!channel?.open || channel.dataChannel.bufferedAmount > 131072) return false;
    channel.send('D' + text);
    return true;
  };

  function useChannel(conn) {
    const handshake = setTimeout(() => conn.close(), 15000);
    conn.on('open', () => {
      clearTimeout(handshake);
      if (s.closed) return conn.close();
      if (!s.host) return;
      if (channel) {
        conn.send('!');
        setTimeout(() => conn.close(), 500);
        return;
      }
      channel = conn;
      conn.send('+');
      s.joined();
    });
    conn.on('data', msg => {
      if (s.closed || channel !== conn || typeof msg !== 'string') return;
      if (!s.host && !s.connected) {
        if (msg === '+') s.joined();
        else if (msg === '!') s.fail(full);
      } else if (msg[0] === 'D') s.read(msg.slice(1));
    });
    function ended() {
      clearTimeout(handshake);
      if (s.closed || channel !== conn) return;
      channel = null;
      if (!s.host) s.fail(s.connected ? lostHost : failed);
      else {
        s.left();
        if (peer.disconnected && retries >= 5) s.fail(failed);
      }
    }
    conn.on('error', () => { ended(); conn.close(); });
    conn.on('close', ended);
  }
  peer.on('call', call => call.close());
  peer.on('connection', conn => {
    if (s.host && conn.label === protocol && conn.serialization === 'raw') useChannel(conn);
    else conn.close();
  });
  peer.on('open', () => {
    if (s.closed) return;
    retries = 0;
    if (s.host) return s.ready();
    channel = peer.connect(id, { reliable: true, serialization: 'raw', label: protocol });
    if (channel) useChannel(channel);
    else s.fail(failed);
  });
  peer.on('error', err => {
    if (s.closed || s.connected) return;
    if (err.type === 'peer-unavailable') return s.fail(notFound);
    if (err.type === 'unavailable-id') return s.fail('Bu oda kodu kullanımda. Yeni oda oluştur.');
    if (!s.readyYet) s.fail(failed);
  });
  // Losing the signalling server needn't interrupt an existing RTC data channel.
  peer.on('disconnected', () => {
    if (s.closed || !s.host || !s.readyYet) return;
    if (retries >= 5) {
      if (!s.connected) s.fail(failed);
      return;
    }
    reconnectTimer = setTimeout(() => {
      if (!s.closed && peer.disconnected && !peer.destroyed) peer.reconnect();
    }, 1000 * ++retries);
  });
}

export function createNetwork({onJoin, onLeave, onError, onData} = {}) {
  let current;
  function close() {
    const s = current;
    if (!s) return;
    current = null;
    s.closed = true;
    clearTimeout(s.timeout);
    s.abort.abort();
    s.destroy?.();
    if (!s.readyYet) s.reject(new DOMException('Bağlantı iptal edildi.', 'AbortError'));
  }
  function connect(host, code, online) {
    close();
    return new Promise((resolve, reject) => {
      const s = current = {
        host, code, online, reject, abort: new AbortController(), readyYet: false, connected: false,
        ready() {
          if (s.closed || s.readyYet) return;
          s.readyYet = true;
          clearTimeout(s.timeout);
          resolve(s.code);
        },
        joined() {
          if (s.closed || s.connected) return;
          s.connected = true;
          s.ready();
          queueMicrotask(() => { if (!s.closed && s.connected) onJoin?.(); });
        },
        left() {
          if (s.closed || !s.connected) return;
          s.connected = false;
          onLeave?.();
        },
        fail(message) {
          if (s.closed) return;
          if (!s.readyYet) reject(new Error(message));
          close();
          if (s.readyYet) onError?.(message);
        },
        read(text) {
          if (!s.connected || text.length > 65520) return;
          let packet;
          try { packet = JSON.parse(text); } catch { return; }
          if (packet && typeof packet === 'object') onData?.(packet);
        }
      };
      s.timeout = setTimeout(() => s.fail('Bağlantı zaman aşımına uğradı. Kodu ve ağını kontrol et.'), 20000);
      selectMode(s).then(mode => {
        if (s.closed) return;
        s.mode = mode;
        if (mode === 'relay') return openRelay(s);
        if (mode === 'peer') return openPeer(s);
        s.fail(localOnly);
      }).catch(() => s.fail(failed));
    });
  }
  return {
    get code() { return current?.code || ''; },
    get connected() { return current?.connected || false; },
    get mode() { return current?.mode || ''; },
    host(online = false) { return connect(true, '', online === true); },
    join(input) {
      const code = String(input || '').trim().toUpperCase().replace(/[\s-]/g, '');
      if (code.length !== 6 || [...code].some(c => !alphabet.includes(c))) {
        return Promise.reject(new Error('Altı karakterli oda kodunu kontrol et.'));
      }
      return connect(false, code, false);
    },
    send(data) {
      if (!current?.connected || !data || typeof data !== 'object') return false;
      try {
        const text = JSON.stringify(data,(_,v)=>typeof v==='number'&&v%1!==0?Math.round(v*10000)/10000:v);
        if (text.length > 16380 && encoder.encode(text).length > 65520) return false;
        return current.write(text);
      } catch { return false; }
    },
    close,
  };
}