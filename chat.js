
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const SUPABASE_URL = 'https://sifqrfikosbbgsjnpctt.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_u3QogFAkmT1I92Qzh-lklw_Jqz9c2Le';
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);

const params = new URLSearchParams(window.location.search);
const isPlus = params.get('plus') === 'true';
const initialMinutes = Number(params.get('minutes')) || 10;
const clientId = globalThis.crypto?.randomUUID?.() || `ume-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const matchProfiles = [
  { name: 'Aarav', location: 'Pune, India · 2 km away', interest: 'Film nerd · chai enthusiast', topic: 'Music & late-night thoughts', letter: 'A' },
  { name: 'Mira', location: 'Bengaluru, India · 7 km away', interest: 'Illustrator · weekend explorer', topic: 'Places worth getting lost in', letter: 'M' },
  { name: 'Noah', location: 'Singapore · 3,900 km away', interest: 'Home cook · curious human', topic: 'The best comfort food', letter: 'N' },
];

let profileIndex = 0;
let remainingSeconds = isPlus ? null : initialMinutes * 60;
let toastHandle;
let lobbyChannel;
let roomChannel;
let peerConnection;
let currentPeerId = null;
let localStream = null;
let pendingCandidates = [];
let roomSubscribed = false;
let makingOffer = false;
let ignoreOffer = false;
let isSettingRemoteAnswerPending = false;
let reconnectTimer;
let reconnectAttempt = 0;
let iceServers = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];
const mediaConstraints = {
  audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
  video: {
        width: { ideal: 3840, max: 3840 },
        height: { ideal: 2160, max: 2160 },
        frameRate: { ideal: 30, max: 60 },
    facingMode: { ideal: 'user' },
  },
};

let realtimeReady = false;
let fallbackMode = false;
const skippedPeers = new Set();

const sessionState = document.querySelector('#session-state');
const sessionMode = document.querySelector('#session-mode');
const timer = document.querySelector('#session-timer');
const timerCaption = document.querySelector('#timer-caption');
const remoteName = document.querySelector('#remote-name');
const remoteLocation = document.querySelector('#remote-location');
const remoteInterest = document.querySelector('#remote-interest');
const roomTopic = document.querySelector('#room-topic');
const conversation = document.querySelector('#conversation');
const toast = document.querySelector('#toast');
const toastMessage = document.querySelector('#toast-message');
const remoteVideo = document.querySelector('#remote-video');
const localVideo = document.querySelector('#local-video');
const remoteStage = document.querySelector('.remote-stage');
const localStage = document.querySelector('.local-stage');
const connectionChip = document.querySelector('.connection-chip');

const turnServersPromise = fetch('/api/turn', { cache: 'no-store' })
  .then(async (response) => {
    if (!response.ok) throw new Error('TURN server is unavailable');
    const payload = await response.json();
    if (!Array.isArray(payload.iceServers) || !payload.iceServers.length) throw new Error('TURN server returned no ICE servers');
    iceServers = [...iceServers, ...payload.iceServers];
  })
  .catch((error) => console.warn('TURN unavailable; using STUN only', error));

function showToast(message, duration = 3000) {
  toastMessage.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => toast.classList.remove('show'), duration);
}

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const secs = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${secs}`;
}

function setTimer() {
  if (isPlus) {
    timer.textContent = '∞';
    timerCaption.textContent = 'UMe Plus · unlimited chats';
    sessionMode.textContent = 'UMe Plus active';
    return;
  }
  timer.textContent = formatTime(Math.max(remainingSeconds, 0));
  if (remainingSeconds <= 60) timer.style.color = 'var(--coral-soft)';
}

function setConnectionState(label, connected = false) {
  connectionChip.innerHTML = `<i></i> ${label}`;
  sessionState.textContent = connected ? 'Session active' : label;
}

function endSession() {
  sessionState.textContent = 'Session ended';
  document.querySelector('.session-pill').classList.add('session-ended');
  document.querySelectorAll('.room-control, #next-button, #message-input, .message-form button').forEach((control) => { control.disabled = true; });
  timerCaption.textContent = 'Your free time is up';
  leaveRoom();
  stopRealtime();
  showToast('Your free time is up. Watch another ad to chat again.', 5500);
}

function renderProfile(profile) {
  remoteName.textContent = profile.name;
  remoteLocation.textContent = profile.location;
  remoteInterest.textContent = profile.interest;
  roomTopic.textContent = profile.topic;
  const avatar = document.querySelector('.message-avatar');
  if (avatar) avatar.textContent = profile.letter;
}

function addMessage(kind, name, text, letter) {
  const message = document.createElement('div');
  message.className = `${kind}-message`;
  message.innerHTML = `<span class="message-avatar">${letter}</span><div><small>${name}</small><p></p></div>`;
  message.querySelector('p').textContent = text;
  conversation.appendChild(message);
  conversation.scrollTop = conversation.scrollHeight;
}

function closePeerConnection() {
  if (peerConnection) {
    peerConnection.ontrack = null;
    peerConnection.onicecandidate = null;
    peerConnection.close();
    peerConnection = null;
  }
  remoteVideo.srcObject = null;
  remoteVideo.classList.remove('is-live');
  remoteStage.classList.remove('live-video');
  pendingCandidates = [];
  roomSubscribed = false;
  makingOffer = false;
  ignoreOffer = false;
  isSettingRemoteAnswerPending = false;
}

function leaveRoom() {
    clearReconnectTimer();
closePeerConnection();
  if (roomChannel) {
    supabase.removeChannel(roomChannel);
    roomChannel = null;
  }
  currentPeerId = null;
}

function stopRealtime() {
  if (lobbyChannel) {
    supabase.removeChannel(lobbyChannel);
      clearReconnectTimer();
lobbyChannel = null;
  }
  realtimeReady = false;
}

function presenceIds() {
  if (!lobbyChannel) return [];
  return Object.keys(lobbyChannel.presenceState()).sort();
}

function choosePeer(ids) {
  const eligible = ids.filter((id) => id === clientId || !skippedPeers.has(id));
  const index = eligible.indexOf(clientId);
  if (index < 0) return null;
  const peerIndex = index % 2 === 0 ? index + 1 : index - 1;
  return eligible[peerIndex] || null;
}

async function sendSignal(payload) {
  if (!roomChannel || !roomSubscribed || !currentPeerId) return;
  await roomChannel.send({ type: 'broadcast', event: 'signal', payload: { from: clientId, ...payload } });
}

function clearReconnectTimer() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect() {
  if (!currentPeerId || reconnectTimer) return;
  const retryPeerId = currentPeerId;
  const delay = Math.min(1500 * (2 ** reconnectAttempt), 8000);
  reconnectAttempt = Math.min(reconnectAttempt + 1, 4);
  setConnectionState('Reconnecting…');
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (currentPeerId !== retryPeerId) return;
    leaveRoom();
    syncPresence();
  }, delay);
}

function createPeerConnection(peerId) {
  if (peerConnection) return peerConnection;
  peerConnection = new RTCPeerConnection({
    iceServers,
  });
  if (localStream) localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));
  tuneVideoSenders(peerConnection);

  peerConnection.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
    remoteVideo.classList.add('is-live');
    remoteStage.classList.add('live-video');
  };
  peerConnection.onicecandidate = (event) => { if (event.candidate) sendSignal({ candidate: event.candidate }); };
  peerConnection.onconnectionstatechange = () => {
    if (peerConnection.connectionState === 'connected') setConnectionState('Connected', true);
    if (['failed', 'disconnected'].includes(peerConnection.connectionState)) setConnectionState('Connection unstable');
        if (['failed', 'disconnected'].includes(peerConnection.connectionState)) scheduleReconnect();
  };
  peerConnection.oniceconnectionstatechange = () => {
    const state = peerConnection?.iceConnectionState;
    if (['connected', 'completed'].includes(state)) setConnectionState('Connected', true);
    if (['failed', 'disconnected'].includes(state)) setConnectionState('Connection unstable');
        if (['failed', 'disconnected'].includes(state)) scheduleReconnect();
  };
  return peerConnection;
}

function getPreferredVideoBitrate() {
  const network = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  const downlink = Number(network?.downlink) || 0;
  if (!network || downlink >= 8) return 8000000;
  if (downlink >= 3) return 3500000;
  return 1200000;
}
    async function tuneVideoSenders(connection) {
  const sender = connection?.getSenders?.().find((item) => item.track?.kind === 'video');
  if (!sender?.setParameters) return;
  try {
    const parameters = sender.getParameters();
    parameters.degradationPreference = 'maintain-framerate';
    parameters.encodings = parameters.encodings?.length ? parameters.encodings : [{}];
    parameters.encodings[0].maxBitrate = getPreferredVideoBitrate();
    parameters.encodings[0].maxFramerate = 30;
    await sender.setParameters(parameters);
  } catch (error) {
    console.debug('Video sender tuning skipped', error);
  }
}

async function createOffer() {
  if (!currentPeerId || !roomChannel || !roomSubscribed || makingOffer) return;
  const connection = createPeerConnection(currentPeerId);
  if (connection.signalingState !== 'stable') return;
  try {
    makingOffer = true;
    const offer = await connection.createOffer();
    await connection.setLocalDescription(offer);
    await sendSignal({ description: connection.localDescription });
  } catch (error) {
    console.warn('WebRTC offer failed', error);
  } finally {
    makingOffer = false;
  }
}

async function handleSignal(payload) {
  if (!payload || payload.from === clientId || payload.from !== currentPeerId) return;
  const connection = createPeerConnection(currentPeerId);
  if (payload.description) {
    const description = payload.description;
    const polite = clientId > currentPeerId;
    const offerCollision = description.type === 'offer'
      && (makingOffer || isSettingRemoteAnswerPending || connection.signalingState !== 'stable');
    if (offerCollision && !polite) return;
    ignoreOffer = false;
    isSettingRemoteAnswerPending = description.type === 'answer';
    await connection.setRemoteDescription(description);
    isSettingRemoteAnswerPending = false;
    if (description.type === 'offer') {
      const answer = await connection.createAnswer();
      await connection.setLocalDescription(answer);
      await sendSignal({ description: connection.localDescription });
    }
    for (const candidate of pendingCandidates.splice(0)) {
      try { await connection.addIceCandidate(candidate); } catch (error) { console.warn('Queued ICE candidate ignored', error); }
    }
  } else if (payload.candidate) {
    if (!connection.remoteDescription) {
      pendingCandidates.push(payload.candidate);
      return;
    }
    try { await connection.addIceCandidate(payload.candidate); } catch (error) { console.warn('ICE candidate ignored', error); }
  }
}

async function joinRoom(peerId) {
  currentPeerId = peerId;
  const roomId = `ume-room-${[clientId, peerId].sort().join('-')}`;
  roomChannel = supabase.channel(roomId, { config: { broadcast: { self: false } } });
  roomChannel.on('broadcast', { event: 'signal' }, ({ payload }) => handleSignal(payload));
  roomChannel.on('broadcast', { event: 'chat' }, ({ payload }) => {
    if (payload?.from !== clientId && payload?.text) addMessage('stranger', 'Someone new', payload.text, 'U');
  });
  roomChannel.on('broadcast', { event: 'hello' }, async ({ payload }) => {
    if (payload?.from !== currentPeerId) return;
    await roomChannel.send({ type: 'broadcast', event: 'hello-ack', payload: { from: clientId } });
  });
  roomChannel.on('broadcast', { event: 'hello-ack' }, ({ payload }) => {
    if (payload?.from !== currentPeerId || clientId > currentPeerId || !localStream) return;
    createOffer().catch(() => setConnectionState('Trying to connect…'));
  });
  roomChannel.subscribe(async (status) => {
    if (status !== 'SUBSCRIBED') return;
    roomSubscribed = true;
    setConnectionState('Matched — turn on camera');
    createPeerConnection(peerId);
    await roomChannel.send({ type: 'broadcast', event: 'hello', payload: { from: clientId } });
    if (localStream) createOffer();
  });
}

function syncPresence() {
  if (!realtimeReady) return;
  const peerId = choosePeer(presenceIds());
  if (!peerId) {
    if (currentPeerId) leaveRoom();
    setConnectionState('Waiting for someone…');
    remoteName.textContent = 'Looking for someone new';
    remoteLocation.textContent = 'Your next conversation is close';
    return;
  }
  if (currentPeerId === peerId) return;
  if (currentPeerId) leaveRoom();
  renderProfile({ name: 'Someone new', location: 'Somewhere in the world', interest: 'A curious human · ready to chat', topic: 'What are you into today?', letter: 'U' });
  joinRoom(peerId).catch(() => setConnectionState('Trying to connect…'));
}

async function startRealtime() {
  await turnServersPromise;
  setConnectionState('Connecting…');
  lobbyChannel = supabase.channel('ume-lobby', { config: { presence: { key: clientId } } });
  lobbyChannel.on('presence', { event: 'sync' }, syncPresence);
  lobbyChannel.subscribe(async (status) => {
    if (status === 'SUBSCRIBED') {
      realtimeReady = true;
      await lobbyChannel.track({ online_at: new Date().toISOString(), client: 'web' });
      setConnectionState('Looking for someone…');
      syncPresence();
    } else if (['CHANNEL_ERROR', 'TIMED_OUT'].includes(status)) {
      startFallbackMode();
    }
  });
}

function startFallbackMode() {
  if (fallbackMode) return;
  fallbackMode = true;
  realtimeReady = false;
  setConnectionState('Preview mode', true);
  renderProfile(matchProfiles[profileIndex]);
  showToast('Live matching is connecting — preview mode is active.', 4500);
}

async function enableMedia() {
  if (localStream) return localStream;
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not supported in this browser.');
  localStream = await navigator.mediaDevices.getUserMedia(mediaConstraints);
  localVideo.srcObject = localStream;
  if (document.querySelector('#camera-toggle').classList.contains('is-off')) localStream.getVideoTracks().forEach((track) => { track.enabled = false; });
  localVideo.classList.add('is-live');
  await tuneVideoSenders(peerConnection);

  localStage.classList.add('live-video');
  if (peerConnection) {
    localStream.getTracks().forEach((track) => {
      if (!peerConnection.getSenders().some((sender) => sender.track?.kind === track.kind)) peerConnection.addTrack(track, localStream);
    });
    await tuneVideoSenders(peerConnection);

    if (currentPeerId) await createOffer();
  }
  return localStream;
}

function toggleRoomControl(button, onLabel, offLabel) {
  const isOff = button.classList.toggle('is-off');
  button.setAttribute('aria-pressed', String(!isOff));
  button.setAttribute('aria-label', isOff ? onLabel : offLabel);
  return isOff;
}

function nextMatch() {
  if (fallbackMode || !realtimeReady) {
    profileIndex = (profileIndex + 1) % matchProfiles.length;
    renderProfile(matchProfiles[profileIndex]);
    showToast('New preview match found — say hey 👋');
    return;
  }
  if (currentPeerId) skippedPeers.add(currentPeerId);
  leaveRoom();
  setConnectionState('Finding someone…');
  showToast('Looking for a fresh conversation…', 1400);
  syncPresence();
}

document.querySelector('#next-button').addEventListener('click', nextMatch);
document.querySelector('#end-button').addEventListener('click', () => { leaveRoom(); stopRealtime(); window.location.href = './index.html'; });
document.querySelector('#report-button').addEventListener('click', () => showToast('Thanks — this match has been reported.'));

document.querySelector('#mic-toggle').addEventListener('click', async (event) => {
  try {
    await enableMedia();
    const off = toggleRoomControl(event.currentTarget, 'Turn microphone on', 'Mute microphone');
    localStream.getAudioTracks().forEach((track) => { track.enabled = !off; });
    showToast(off ? 'Microphone muted.' : 'Microphone is on.');
  } catch (error) { showToast(error.message); }
});

document.querySelector('#camera-toggle').addEventListener('click', async (event) => {
  try {
    await enableMedia();
    const off = toggleRoomControl(event.currentTarget, 'Turn camera on', 'Turn camera off');
    localStream.getVideoTracks().forEach((track) => { track.enabled = !off; });
    document.querySelector('#local-camera-label').textContent = off ? 'Camera off' : 'Camera on';
    showToast(off ? 'Camera is off.' : 'Camera is on.');
  } catch (error) { showToast(error.message); }
});

document.querySelector('#speaker-toggle').addEventListener('click', (event) => {
  const off = toggleRoomControl(event.currentTarget, 'Turn speaker on', 'Turn speaker off');
  remoteVideo.muted = off;
  showToast(off ? 'Speaker muted.' : 'Speaker is on.');
});

document.querySelector('#message-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = document.querySelector('#message-input');
  const message = input.value.trim();
  if (!message) return;
  addMessage('you', 'You', message, 'Y');
  input.value = '';
  if (roomChannel && currentPeerId) await roomChannel.send({ type: 'broadcast', event: 'chat', payload: { from: clientId, text: message } });
  else setTimeout(() => addMessage('stranger', matchProfiles[profileIndex].name, 'That’s a good one — tell me more.', matchProfiles[profileIndex].letter), 650);
});

document.querySelector('#theme-toggle').addEventListener('click', () => {
  document.documentElement.classList.toggle('light-mode');
  document.querySelector('#theme-toggle').setAttribute('aria-label', document.documentElement.classList.contains('light-mode') ? 'Toggle dark mode' : 'Toggle light mode');
});

if (isPlus) document.querySelector('.session-pill').classList.add('plus-session');
window.addEventListener('pagehide', stopRealtime);
setTimer();
setInterval(() => {
  if (remainingSeconds === null || remainingSeconds <= 0) return;
  remainingSeconds -= 1;
  setTimer();
  if (remainingSeconds === 0) endSession();
}, 1000);

startRealtime().catch((error) => { console.warn('Supabase realtime unavailable', error); startFallbackMode(); });
